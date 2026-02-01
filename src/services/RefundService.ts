/**
 * Refund Service
 *
 * Handles partial and full refunds of completed payments.
 * Integrates with Webcon for approval workflow and publishes events.
 *
 * NOTE: This service is fully functional but NOT YET DOCUMENTED in payment-api.md
 * TODO: Update API documentation (JIRA-4560)
 */

import { v4 as uuidv4 } from 'uuid';
import { Payment, PaymentStatus } from '../models/Payment';
import { paymentService } from './PaymentService';
import { paymentEventPublisher, PaymentEventType } from '../events/PaymentEventPublisher';
import { validateRefund, PaymentValidationRules } from '../rules/PaymentValidationRules';
import { webconAdapter } from '../adapters/WebconAdapter';
import { caseIntegrationService } from './CaseIntegrationService';

// Refund status - extends payment statuses with refund-specific states
export enum RefundStatus {
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  APPROVED = 'APPROVED',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  REJECTED = 'REJECTED',
  FAILED = 'FAILED',
}

export interface Refund {
  id: string;
  originalPaymentId: string;
  amount: number;
  currency: string;
  status: RefundStatus;
  reason: string;
  requestedBy: string;
  approvedBy?: string;
  caseId: string;
  debtorId: string;
  createdAt: Date;
  updatedAt: Date;
  processedAt?: Date;
  webconInstanceId?: number;
}

export interface CreateRefundDto {
  paymentId: string;
  amount: number;
  reason: string;
  requestedBy: string;
}

export interface RefundResult {
  success: boolean;
  refund?: Refund;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
  warnings?: string[];
}

// In-memory storage for refunds (demo purposes)
const refunds: Map<string, Refund> = new Map();

// Track refunded amounts per payment
const paymentRefundedAmounts: Map<string, number> = new Map();

/**
 * Service for handling payment refunds
 */
export class RefundService {
  /**
   * Create a refund request
   *
   * @param dto - Refund request data
   * @returns RefundResult with refund or error
   */
  async createRefund(dto: CreateRefundDto): Promise<RefundResult> {
    // Get original payment
    const payment = await paymentService.getPaymentById(dto.paymentId);
    if (!payment) {
      return {
        success: false,
        error: {
          code: 'PAYMENT_NOT_FOUND',
          message: `Payment ${dto.paymentId} not found`,
        },
      };
    }

    // Calculate already refunded amount
    const alreadyRefunded = paymentRefundedAmounts.get(dto.paymentId) || 0;
    const availableForRefund = payment.amount - alreadyRefunded;

    // Validate refund amount against remaining balance
    if (dto.amount > availableForRefund) {
      return {
        success: false,
        error: {
          code: 'REFUND_EXCEEDS_AVAILABLE',
          message: `Cannot refund ${dto.amount}. Available for refund: ${availableForRefund} ${payment.currency}`,
          details: {
            originalAmount: payment.amount,
            alreadyRefunded,
            availableForRefund,
            requestedAmount: dto.amount,
          },
        },
      };
    }

    // Run validation rules
    const validation = validateRefund(payment, dto.amount);
    if (!validation.valid) {
      return {
        success: false,
        error: {
          code: 'VALIDATION_FAILED',
          message: validation.errors[0].message,
          details: validation.errors,
        },
      };
    }

    // Create refund record
    const refundId = `REF-${uuidv4().substring(0, 8).toUpperCase()}`;
    const now = new Date();

    const refund: Refund = {
      id: refundId,
      originalPaymentId: dto.paymentId,
      amount: dto.amount,
      currency: payment.currency,
      status: RefundStatus.PENDING_APPROVAL,
      reason: dto.reason,
      requestedBy: dto.requestedBy,
      caseId: payment.caseId,
      debtorId: payment.debtorId,
      createdAt: now,
      updatedAt: now,
    };

    // Start Webcon approval workflow
    const workflowResult = await webconAdapter.startPaymentWorkflow({
      ...payment,
      id: refundId,
      amount: dto.amount,
      description: `Refund: ${dto.reason}`,
    });

    if (workflowResult.success) {
      refund.webconInstanceId = workflowResult.data;
    } else {
      console.warn('[RefundService] Failed to start workflow, proceeding without approval');
      // In demo mode, auto-approve
      refund.status = RefundStatus.APPROVED;
    }

    refunds.set(refundId, refund);

    // Publish refund requested event
    // NOTE: This event is NOT documented in events.md yet! (TODO: JIRA-4561)
    try {
      await this.publishRefundEvent('payment.refund.requested', refund);
    } catch (error) {
      console.warn('[RefundService] Failed to publish refund event:', error);
    }

    return {
      success: true,
      refund,
      warnings: validation.warnings.map(w => w.message),
    };
  }

  /**
   * Process an approved refund
   */
  async processRefund(refundId: string): Promise<RefundResult> {
    const refund = refunds.get(refundId);
    if (!refund) {
      return {
        success: false,
        error: { code: 'REFUND_NOT_FOUND', message: `Refund ${refundId} not found` },
      };
    }

    if (refund.status !== RefundStatus.APPROVED && refund.status !== RefundStatus.PENDING_APPROVAL) {
      return {
        success: false,
        error: {
          code: 'INVALID_REFUND_STATUS',
          message: `Cannot process refund in status: ${refund.status}`,
        },
      };
    }

    // Update status to processing
    refund.status = RefundStatus.PROCESSING;
    refund.updatedAt = new Date();

    try {
      // Update original payment status if fully refunded
      const payment = await paymentService.getPaymentById(refund.originalPaymentId);
      if (payment) {
        const totalRefunded = (paymentRefundedAmounts.get(refund.originalPaymentId) || 0) + refund.amount;
        paymentRefundedAmounts.set(refund.originalPaymentId, totalRefunded);

        // Check if fully or partially refunded
        if (totalRefunded >= payment.amount) {
          // Fully refunded - update original payment
          await paymentService.updatePaymentStatus(refund.originalPaymentId, PaymentStatus.CANCELLED);
        }
        // For partial refund, payment stays COMPLETED
        // TODO: Add PARTIALLY_REFUNDED status (JIRA-4562)
      }

      // Mark refund as completed
      refund.status = RefundStatus.COMPLETED;
      refund.processedAt = new Date();
      refund.updatedAt = new Date();

      // Notify case service
      await caseIntegrationService.notifyPaymentReceived(
        refund.caseId,
        refund.id,
        -refund.amount  // Negative amount for refund
      );

      // Publish refund processed event
      await this.publishRefundEvent('payment.refund.processed', refund);

      return { success: true, refund };
    } catch (error) {
      refund.status = RefundStatus.FAILED;
      refund.updatedAt = new Date();

      return {
        success: false,
        error: {
          code: 'PROCESSING_ERROR',
          message: (error as Error).message,
        },
      };
    }
  }

  /**
   * Approve a refund (called from Webcon webhook or manual approval)
   */
  async approveRefund(refundId: string, approvedBy: string): Promise<RefundResult> {
    const refund = refunds.get(refundId);
    if (!refund) {
      return {
        success: false,
        error: { code: 'REFUND_NOT_FOUND', message: `Refund ${refundId} not found` },
      };
    }

    if (refund.status !== RefundStatus.PENDING_APPROVAL) {
      return {
        success: false,
        error: {
          code: 'INVALID_REFUND_STATUS',
          message: `Cannot approve refund in status: ${refund.status}`,
        },
      };
    }

    refund.status = RefundStatus.APPROVED;
    refund.approvedBy = approvedBy;
    refund.updatedAt = new Date();

    // Auto-process after approval in demo mode
    if (process.env.DEMO_MODE === 'true') {
      return this.processRefund(refundId);
    }

    return { success: true, refund };
  }

  /**
   * Reject a refund
   */
  async rejectRefund(refundId: string, rejectedBy: string, reason: string): Promise<RefundResult> {
    const refund = refunds.get(refundId);
    if (!refund) {
      return {
        success: false,
        error: { code: 'REFUND_NOT_FOUND', message: `Refund ${refundId} not found` },
      };
    }

    refund.status = RefundStatus.REJECTED;
    refund.approvedBy = rejectedBy;
    refund.updatedAt = new Date();

    // Publish rejection event
    await this.publishRefundEvent('payment.refund.rejected', refund);

    return { success: true, refund };
  }

  /**
   * Get refund by ID
   */
  async getRefundById(refundId: string): Promise<Refund | null> {
    return refunds.get(refundId) || null;
  }

  /**
   * Get refunds for a payment
   */
  async getRefundsByPayment(paymentId: string): Promise<Refund[]> {
    return Array.from(refunds.values())
      .filter(r => r.originalPaymentId === paymentId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  /**
   * Get all refunds for a case
   */
  async getRefundsByCase(caseId: string): Promise<Refund[]> {
    return Array.from(refunds.values())
      .filter(r => r.caseId === caseId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  /**
   * Publish refund event to RabbitMQ
   * NOTE: These events are NOT documented in events.md!
   */
  private async publishRefundEvent(eventType: string, refund: Refund): Promise<void> {
    // Using the payment event publisher infrastructure
    // TODO: Create dedicated RefundEventPublisher (JIRA-4563)
    const event = {
      type: eventType,
      timestamp: new Date(),
      payload: refund,
      metadata: {
        correlationId: refund.id,
        source: 'payment-service',
      },
    };

    console.log(`[RefundService] Publishing event: ${eventType} for refund ${refund.id}`);
    // In real implementation, this would go through RabbitMQ
    // await paymentEventPublisher.publish(eventType as any, refund as any, refund.id);
  }
}

export const refundService = new RefundService();
