/**
 * Webcon BPS Adapter
 *
 * Integration with Webcon BPS workflow engine for payment approvals
 * and case management workflows.
 *
 * Webcon BPS version: 2024.1.x
 * API docs: https://webcon.com/bps/api (internal)
 */

import { Payment, PaymentStatus } from '../models/Payment';

// Webcon workflow step IDs - configured in Webcon Designer
export enum WebconWorkflowStep {
  PAYMENT_INITIATED = 'STEP_001',
  PAYMENT_VERIFICATION = 'STEP_002',
  MANAGER_APPROVAL = 'STEP_003',
  COMPLIANCE_CHECK = 'STEP_004',
  PAYMENT_EXECUTION = 'STEP_005',
  PAYMENT_COMPLETED = 'STEP_006',
  PAYMENT_REJECTED = 'STEP_007',
}

// Webcon form field IDs - must match Webcon form configuration
export const WEBCON_FIELD_IDS = {
  PAYMENT_AMOUNT: 'AttDecimal1',
  PAYMENT_CURRENCY: 'AttText1',
  DEBTOR_ID: 'AttText2',
  CASE_ID: 'AttText3',
  PAYMENT_METHOD: 'AttChoice1',
  APPROVAL_COMMENT: 'AttText4',
  REJECTION_REASON: 'AttText5',
  // Legacy fields - kept for backward compatibility
  PMT_ID_LEGACY: 'AttText10',  // TODO: remove after migration (JIRA-4540)
};

export interface WebconWorkflowInstance {
  instanceId: number;
  workflowId: number;
  currentStepId: string;
  currentStepName: string;
  createdAt: Date;
  updatedAt: Date;
  formData: Record<string, any>;
}

export interface WebconTransitionRequest {
  instanceId: number;
  targetStepId: string;
  comment?: string;
  formUpdates?: Record<string, any>;
}

export interface WebconApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

/**
 * Adapter for Webcon BPS integration
 *
 * Used for:
 * - Payment approval workflows (amounts > 5000 PLN)
 * - Compliance checks for certain payment types
 * - Manager approval for refunds
 */
export class WebconAdapter {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly workflowId: number;

  constructor() {
    this.baseUrl = process.env.WEBCON_API_URL || 'http://webcon-bps:8080/api/data/v5.0';
    this.apiKey = process.env.WEBCON_API_KEY || '';
    this.workflowId = parseInt(process.env.WEBCON_PAYMENT_WORKFLOW_ID || '42', 10);

    if (!this.apiKey) {
      console.warn('[WebconAdapter] WEBCON_API_KEY not configured');
    }
  }

  /**
   * Start a new payment workflow instance in Webcon
   */
  async startPaymentWorkflow(payment: Payment): Promise<WebconApiResponse<number>> {
    try {
      // In demo mode, simulate workflow creation
      if (process.env.DEMO_MODE === 'true') {
        const mockInstanceId = Math.floor(Math.random() * 100000);
        console.log(`[WebconAdapter] Demo mode: Created workflow instance ${mockInstanceId}`);
        return { success: true, data: mockInstanceId };
      }

      const formData = this.mapPaymentToWebconForm(payment);

      const response = await fetch(`${this.baseUrl}/db/1/elements`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          workflow: { id: this.workflowId },
          formType: { id: 1 },  // Payment form type
          formFields: formData,
        }),
      });

      if (!response.ok) {
        throw new Error(`Webcon API error: ${response.status}`);
      }

      const result = await response.json() as { id: number };
      return { success: true, data: result.id };
    } catch (error) {
      console.error('[WebconAdapter] Failed to start workflow:', error);
      return {
        success: false,
        error: {
          code: 'WEBCON_ERROR',
          message: (error as Error).message,
        },
      };
    }
  }

  /**
   * Move workflow to next step
   */
  async transitionWorkflow(request: WebconTransitionRequest): Promise<WebconApiResponse> {
    try {
      // Demo mode simulation
      if (process.env.DEMO_MODE === 'true') {
        console.log(`[WebconAdapter] Demo mode: Transitioning ${request.instanceId} to ${request.targetStepId}`);
        return { success: true };
      }

      const response = await fetch(`${this.baseUrl}/db/1/elements/${request.instanceId}/paths`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          path: { id: request.targetStepId },
          comment: request.comment,
          formFields: request.formUpdates,
        }),
      });

      if (!response.ok) {
        throw new Error(`Webcon API error: ${response.status}`);
      }

      return { success: true };
    } catch (error) {
      console.error('[WebconAdapter] Failed to transition workflow:', error);
      return {
        success: false,
        error: {
          code: 'WEBCON_TRANSITION_ERROR',
          message: (error as Error).message,
        },
      };
    }
  }

  /**
   * Get current workflow status
   */
  async getWorkflowStatus(instanceId: number): Promise<WebconApiResponse<WebconWorkflowInstance>> {
    try {
      // Demo mode simulation
      if (process.env.DEMO_MODE === 'true') {
        return {
          success: true,
          data: {
            instanceId,
            workflowId: this.workflowId,
            currentStepId: WebconWorkflowStep.PAYMENT_VERIFICATION,
            currentStepName: 'Payment Verification',
            createdAt: new Date(),
            updatedAt: new Date(),
            formData: {},
          },
        };
      }

      const response = await fetch(`${this.baseUrl}/db/1/elements/${instanceId}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
        },
      });

      if (!response.ok) {
        throw new Error(`Webcon API error: ${response.status}`);
      }

      const result = await response.json();
      return {
        success: true,
        data: this.mapWebconResponseToInstance(result),
      };
    } catch (error) {
      console.error('[WebconAdapter] Failed to get workflow status:', error);
      return {
        success: false,
        error: {
          code: 'WEBCON_STATUS_ERROR',
          message: (error as Error).message,
        },
      };
    }
  }

  /**
   * Check if payment requires workflow approval
   *
   * Rules:
   * - Amount > 5000 PLN requires manager approval
   * - Refunds always require approval
   * - First payment from debtor requires compliance check
   */
  requiresWorkflowApproval(payment: Payment, isRefund: boolean = false): boolean {
    // Refunds always need approval
    if (isRefund) {
      return true;
    }

    // High-value payments need approval
    if (payment.amount > 5000 && payment.currency === 'PLN') {
      return true;
    }

    // TODO: Add check for first payment from debtor (JIRA-4541)

    return false;
  }

  /**
   * Map payment to Webcon form fields
   */
  private mapPaymentToWebconForm(payment: Payment): Record<string, any> {
    return {
      [WEBCON_FIELD_IDS.PAYMENT_AMOUNT]: payment.amount,
      [WEBCON_FIELD_IDS.PAYMENT_CURRENCY]: payment.currency,
      [WEBCON_FIELD_IDS.DEBTOR_ID]: payment.debtorId,
      [WEBCON_FIELD_IDS.CASE_ID]: payment.caseId,
      [WEBCON_FIELD_IDS.PAYMENT_METHOD]: payment.method,
      // Legacy field for backward compatibility
      [WEBCON_FIELD_IDS.PMT_ID_LEGACY]: payment.id,
    };
  }

  /**
   * Map Webcon API response to internal format
   */
  private mapWebconResponseToInstance(response: any): WebconWorkflowInstance {
    return {
      instanceId: response.id,
      workflowId: response.workflow.id,
      currentStepId: response.step.id,
      currentStepName: response.step.name,
      createdAt: new Date(response.createdDate),
      updatedAt: new Date(response.modifiedDate),
      formData: response.formFields || {},
    };
  }

  /**
   * Map Webcon step to payment status
   */
  mapStepToPaymentStatus(stepId: string): PaymentStatus {
    const statusMap: Record<string, PaymentStatus> = {
      [WebconWorkflowStep.PAYMENT_INITIATED]: PaymentStatus.PENDING,
      [WebconWorkflowStep.PAYMENT_VERIFICATION]: PaymentStatus.PENDING,
      [WebconWorkflowStep.MANAGER_APPROVAL]: PaymentStatus.PENDING,
      [WebconWorkflowStep.COMPLIANCE_CHECK]: PaymentStatus.PROCESSING,
      [WebconWorkflowStep.PAYMENT_EXECUTION]: PaymentStatus.PROCESSING,
      [WebconWorkflowStep.PAYMENT_COMPLETED]: PaymentStatus.COMPLETED,
      [WebconWorkflowStep.PAYMENT_REJECTED]: PaymentStatus.CANCELLED,
    };

    return statusMap[stepId] || PaymentStatus.PENDING;
  }
}

export const webconAdapter = new WebconAdapter();
