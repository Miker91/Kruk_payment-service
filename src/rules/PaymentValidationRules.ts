/**
 * Payment Validation Rules
 *
 * Business rules for payment validation according to Kruk S.A. policies.
 * These rules are checked before any payment is processed.
 */

import { Payment, PaymentStatus, CreatePaymentDto } from '../models/Payment';

// Case statuses from case-service
export enum CaseStatus {
  ACTIVE = 'ACTIVE',
  SETTLEMENT = 'SETTLEMENT',
  LEGAL_ACTION = 'LEGAL_ACTION',
  CLOSED = 'CLOSED',
  WRITTEN_OFF = 'WRITTEN_OFF',
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

export interface ValidationError {
  code: string;
  message: string;
  field?: string;
}

export interface ValidationWarning {
  code: string;
  message: string;
}

// In-memory tracking for daily payment limits (demo purposes)
// TODO: Move to Redis for production (JIRA-4550)
const dailyPaymentCounts: Map<string, { count: number; date: string }> = new Map();

/**
 * Payment validation rules engine
 */
export class PaymentValidationRules {
  // Configuration - should be moved to config service
  private static readonly MAX_PAYMENTS_PER_DAY = 3;
  private static readonly AUTO_SPLIT_THRESHOLD = 10000;  // PLN
  private static readonly MIN_INSTALLMENT_AMOUNT = 100;  // PLN
  private static readonly MAX_INSTALLMENTS = 12;

  /**
   * Validate payment creation request
   */
  static async validatePayment(
    dto: CreatePaymentDto,
    caseStatus: CaseStatus,
    existingPaymentsToday?: Payment[]
  ): Promise<ValidationResult> {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    // Rule 1: Basic field validation
    if (!dto.caseId) {
      errors.push({ code: 'MISSING_CASE_ID', message: 'Case ID is required', field: 'caseId' });
    }
    if (!dto.debtorId) {
      errors.push({ code: 'MISSING_DEBTOR_ID', message: 'Debtor ID is required', field: 'debtorId' });
    }
    if (!dto.amount || dto.amount <= 0) {
      errors.push({ code: 'INVALID_AMOUNT', message: 'Amount must be greater than 0', field: 'amount' });
    }

    // Rule 2: Case status check - LEGAL_ACTION blocks payments
    if (caseStatus === CaseStatus.LEGAL_ACTION) {
      errors.push({
        code: 'CASE_IN_LEGAL_ACTION',
        message: 'Payments are blocked for cases in legal action. Contact legal department.',
        field: 'caseId',
      });
    }

    // Rule 3: WRITTEN_OFF cases require special handling
    if (caseStatus === CaseStatus.WRITTEN_OFF) {
      warnings.push({
        code: 'CASE_WRITTEN_OFF',
        message: 'This case was written off. Payment will trigger case reopening process.',
      });
    }

    // Rule 4: CLOSED cases need verification
    if (caseStatus === CaseStatus.CLOSED) {
      warnings.push({
        code: 'CASE_CLOSED',
        message: 'This case is closed. Please verify if this payment is expected.',
      });
    }

    // Rule 5: Daily payment limit (max 3 per debtor per day)
    const paymentsToday = existingPaymentsToday || [];
    const todayCount = this.getDailyPaymentCount(dto.debtorId, paymentsToday);

    if (todayCount >= this.MAX_PAYMENTS_PER_DAY) {
      errors.push({
        code: 'DAILY_LIMIT_EXCEEDED',
        message: `Maximum ${this.MAX_PAYMENTS_PER_DAY} payments per day per debtor. Current count: ${todayCount}`,
        field: 'debtorId',
      });
    } else if (todayCount === this.MAX_PAYMENTS_PER_DAY - 1) {
      warnings.push({
        code: 'DAILY_LIMIT_APPROACHING',
        message: `This is the last allowed payment today for this debtor.`,
      });
    }

    // Rule 6: Large amount warning
    if (dto.amount > this.AUTO_SPLIT_THRESHOLD) {
      warnings.push({
        code: 'LARGE_AMOUNT',
        message: `Amount exceeds ${this.AUTO_SPLIT_THRESHOLD} PLN. Consider splitting into installments.`,
      });
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Calculate installment plan for large payments
   * Auto-splits payments > 10000 PLN into monthly installments
   */
  static calculateInstallmentPlan(
    totalAmount: number,
    preferredInstallments?: number
  ): InstallmentPlan | null {
    if (totalAmount <= this.AUTO_SPLIT_THRESHOLD) {
      return null; // No split needed
    }

    // Calculate number of installments
    let installments = preferredInstallments || Math.ceil(totalAmount / this.AUTO_SPLIT_THRESHOLD);
    installments = Math.min(installments, this.MAX_INSTALLMENTS);

    // Calculate installment amount
    const baseAmount = Math.floor(totalAmount / installments);
    const remainder = totalAmount - (baseAmount * installments);

    // First installment includes remainder
    const plan: InstallmentPlan = {
      totalAmount,
      numberOfInstallments: installments,
      installments: [],
    };

    for (let i = 0; i < installments; i++) {
      const amount = i === 0 ? baseAmount + remainder : baseAmount;
      const dueDate = new Date();
      dueDate.setMonth(dueDate.getMonth() + i + 1);
      dueDate.setDate(1); // First of each month

      plan.installments.push({
        number: i + 1,
        amount,
        dueDate,
        status: 'SCHEDULED',
      });
    }

    return plan;
  }

  /**
   * Validate refund request
   */
  static validateRefund(
    originalPayment: Payment,
    refundAmount: number
  ): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    // Rule 1: Original payment must be completed
    if (originalPayment.status !== PaymentStatus.COMPLETED) {
      errors.push({
        code: 'PAYMENT_NOT_COMPLETED',
        message: `Cannot refund payment in status: ${originalPayment.status}`,
      });
    }

    // Rule 2: Refund amount validation
    if (refundAmount <= 0) {
      errors.push({
        code: 'INVALID_REFUND_AMOUNT',
        message: 'Refund amount must be greater than 0',
        field: 'refundAmount',
      });
    }

    if (refundAmount > originalPayment.amount) {
      errors.push({
        code: 'REFUND_EXCEEDS_PAYMENT',
        message: `Refund amount (${refundAmount}) cannot exceed original payment (${originalPayment.amount})`,
        field: 'refundAmount',
      });
    }

    // Rule 3: Partial refund warning
    if (refundAmount < originalPayment.amount) {
      warnings.push({
        code: 'PARTIAL_REFUND',
        message: `This is a partial refund. Remaining: ${originalPayment.amount - refundAmount} ${originalPayment.currency}`,
      });
    }

    // Rule 4: Time-based restrictions
    const paymentAge = Date.now() - originalPayment.createdAt.getTime();
    const daysSincePayment = paymentAge / (1000 * 60 * 60 * 24);

    if (daysSincePayment > 90) {
      warnings.push({
        code: 'OLD_PAYMENT_REFUND',
        message: `Payment is ${Math.floor(daysSincePayment)} days old. Refunds over 90 days require manager approval.`,
      });
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Get daily payment count for debtor
   */
  private static getDailyPaymentCount(debtorId: string, existingPayments: Payment[]): number {
    const today = new Date().toISOString().split('T')[0];

    // Count from existing payments (from database)
    const todayPayments = existingPayments.filter(p => {
      const paymentDate = p.createdAt.toISOString().split('T')[0];
      return paymentDate === today && p.debtorId === debtorId;
    });

    // Also check in-memory counter (for demo without DB)
    const key = `${debtorId}-${today}`;
    const cached = dailyPaymentCounts.get(key);

    return Math.max(todayPayments.length, cached?.count || 0);
  }

  /**
   * Increment daily payment counter (call after successful payment)
   */
  static incrementDailyCount(debtorId: string): void {
    const today = new Date().toISOString().split('T')[0];
    const key = `${debtorId}-${today}`;
    const current = dailyPaymentCounts.get(key);

    dailyPaymentCounts.set(key, {
      count: (current?.count || 0) + 1,
      date: today,
    });

    // Clean up old entries
    for (const [k, v] of dailyPaymentCounts.entries()) {
      if (v.date !== today) {
        dailyPaymentCounts.delete(k);
      }
    }
  }
}

export interface InstallmentPlan {
  totalAmount: number;
  numberOfInstallments: number;
  installments: Installment[];
}

export interface Installment {
  number: number;
  amount: number;
  dueDate: Date;
  status: 'SCHEDULED' | 'PAID' | 'OVERDUE';
}

// Export singleton-style validation function for convenience
export const validatePayment = PaymentValidationRules.validatePayment.bind(PaymentValidationRules);
export const validateRefund = PaymentValidationRules.validateRefund.bind(PaymentValidationRules);
export const calculateInstallments = PaymentValidationRules.calculateInstallmentPlan.bind(PaymentValidationRules);
