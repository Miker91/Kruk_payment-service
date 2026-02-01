/**
 * @deprecated This module is deprecated and will be removed in v3.0
 * Use PaymentService instead. See JIRA-4521 for migration plan.
 *
 * Legacy payment processor using callback-based async pattern.
 * Originally written for integration with old Webcon BPS workflow (v2.x)
 *
 * WARNING: This code still handles ~15% of payments from legacy systems
 * DO NOT DELETE until migration is complete!
 */

// TODO: migrate to new event system (JIRA-4521)
// TODO: remove callback pattern, use async/await (JIRA-4522)
// TODO: consolidate with PaymentService (JIRA-4523)

import { Payment, PaymentStatus } from '../models/Payment';

// Legacy types - inconsistent naming kept for backward compatibility
export interface LegacyPaymentRequest {
  case_id: string;       // NOTE: uses snake_case, new API uses camelCase
  debtor_id: string;     // TODO: rename to debtorId after migration
  amt: number;           // Legacy field name, don't change!
  curr: string;          // Legacy field name
  pmt_method: 'TRANSFER' | 'CARD' | 'DEBIT';  // Old enum values
  desc?: string;
  // Webcon workflow fields
  wf_instance_id?: string;
  wf_step_id?: string;
}

export interface LegacyPaymentResponse {
  success: boolean;
  pmt_id?: string;        // Legacy naming
  error_code?: string;
  error_msg?: string;
  wf_next_step?: string;  // Webcon workflow next step
}

type PaymentCallback = (error: Error | null, result?: LegacyPaymentResponse) => void;

/**
 * @deprecated Use PaymentService.createPayment() instead
 */
export class LegacyPaymentProcessor {
  private static instance: LegacyPaymentProcessor;

  // Old config format - kept for compatibility with legacy systems
  private config = {
    max_retries: 3,
    timeout_ms: 30000,
    legacy_api_url: process.env.LEGACY_PAYMENT_API || 'http://legacy-payment:8080',
  };

  private constructor() {
    console.warn(
      '[DEPRECATED] LegacyPaymentProcessor is deprecated. ' +
      'Migrate to PaymentService. See JIRA-4521.'
    );
  }

  /**
   * @deprecated
   */
  static getInstance(): LegacyPaymentProcessor {
    if (!LegacyPaymentProcessor.instance) {
      LegacyPaymentProcessor.instance = new LegacyPaymentProcessor();
    }
    return LegacyPaymentProcessor.instance;
  }

  /**
   * Process payment using legacy callback pattern
   * @deprecated Use async PaymentService.createPayment() instead
   */
  processPayment(request: LegacyPaymentRequest, callback: PaymentCallback): void {
    // TODO: migrate to new event system (JIRA-4521)

    console.warn('[DEPRECATED] Using legacy payment processing');

    // Simulate async processing with callbacks (old pattern)
    setTimeout(() => {
      try {
        // Validate legacy request
        if (!request.case_id || !request.debtor_id || !request.amt) {
          callback(new Error('Missing required fields'), {
            success: false,
            error_code: 'VALIDATION_ERROR',
            error_msg: 'Missing case_id, debtor_id or amt',
          });
          return;
        }

        // Map legacy method to new format
        const methodMap: Record<string, string> = {
          'TRANSFER': 'BANK_TRANSFER',
          'CARD': 'CREDIT_CARD',
          'DEBIT': 'DIRECT_DEBIT',
        };

        const mappedMethod = methodMap[request.pmt_method];
        if (!mappedMethod) {
          callback(new Error('Invalid payment method'), {
            success: false,
            error_code: 'INVALID_METHOD',
            error_msg: `Unknown method: ${request.pmt_method}`,
          });
          return;
        }

        // Generate legacy-style payment ID
        const pmtId = `LPAY-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

        // Log for legacy audit trail
        this.logLegacyAudit(request, pmtId);

        callback(null, {
          success: true,
          pmt_id: pmtId,
          wf_next_step: request.wf_instance_id ? 'PAYMENT_VERIFIED' : undefined,
        });
      } catch (error) {
        callback(error as Error, {
          success: false,
          error_code: 'PROCESSING_ERROR',
          error_msg: (error as Error).message,
        });
      }
    }, 100); // Simulate network delay
  }

  /**
   * Legacy audit logging - writes to old format
   * @deprecated New system uses structured event logging
   */
  private logLegacyAudit(request: LegacyPaymentRequest, pmtId: string): void {
    // Old audit format - DO NOT CHANGE without updating legacy reports
    const auditEntry = {
      ts: new Date().toISOString(),
      pmt_id: pmtId,
      case_id: request.case_id,
      debtor_id: request.debtor_id,
      amt: request.amt,
      curr: request.curr || 'PLN',
      wf_id: request.wf_instance_id,
      type: 'LEGACY_PAYMENT',
    };

    // TODO: migrate to new event stream (JIRA-4524)
    console.log('[LEGACY_AUDIT]', JSON.stringify(auditEntry));
  }

  /**
   * Check payment status using legacy polling
   * @deprecated Use event-based status updates instead
   */
  checkPaymentStatus(pmtId: string, callback: PaymentCallback): void {
    // Simulate legacy status check
    setTimeout(() => {
      callback(null, {
        success: true,
        pmt_id: pmtId,
      });
    }, 50);
  }

  /**
   * Cancel payment (legacy flow through Webcon)
   * @deprecated Use PaymentService.updatePaymentStatus() with CANCELLED
   */
  cancelPayment(pmtId: string, wfInstanceId: string, callback: PaymentCallback): void {
    console.warn('[DEPRECATED] Legacy payment cancellation via Webcon');

    setTimeout(() => {
      callback(null, {
        success: true,
        pmt_id: pmtId,
        wf_next_step: 'PAYMENT_CANCELLED',
      });
    }, 100);
  }
}

// Legacy singleton export - maintained for backward compatibility
// TODO: Remove after migration (JIRA-4525)
export const legacyPaymentProcessor = LegacyPaymentProcessor.getInstance();

// Legacy helper functions - used by old integration scripts
// DO NOT USE IN NEW CODE

/**
 * @deprecated
 */
export function convertToLegacyFormat(payment: Payment): LegacyPaymentRequest {
  const methodMap: Record<string, 'TRANSFER' | 'CARD' | 'DEBIT'> = {
    'BANK_TRANSFER': 'TRANSFER',
    'CREDIT_CARD': 'CARD',
    'DIRECT_DEBIT': 'DEBIT',
  };

  return {
    case_id: payment.caseId,
    debtor_id: payment.debtorId,
    amt: payment.amount,
    curr: payment.currency,
    pmt_method: methodMap[payment.method] || 'TRANSFER',
    desc: payment.description,
  };
}

/**
 * @deprecated
 */
export function convertFromLegacyFormat(legacy: LegacyPaymentRequest): Partial<Payment> {
  const methodMap: Record<string, string> = {
    'TRANSFER': 'BANK_TRANSFER',
    'CARD': 'CREDIT_CARD',
    'DEBIT': 'DIRECT_DEBIT',
  };

  return {
    caseId: legacy.case_id,
    debtorId: legacy.debtor_id,
    amount: legacy.amt,
    currency: legacy.curr || 'PLN',
    method: methodMap[legacy.pmt_method] as any,
    description: legacy.desc,
  };
}
