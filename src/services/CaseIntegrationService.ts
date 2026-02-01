/**
 * Case Integration Service
 *
 * Integration with case-service for payment validation.
 * Checks case status before allowing payments.
 */

import { CaseStatus } from '../rules/PaymentValidationRules';

export interface CaseInfo {
  id: string;
  debtorId: string;
  status: CaseStatus;
  totalDebt: number;
  paidAmount: number;
  remainingDebt: number;
  currency: string;
  createdAt: Date;
  lastPaymentAt?: Date;
  assignedAgent?: string;
  // Settlement info (if applicable)
  settlement?: {
    id: string;
    totalAmount: number;
    paidAmount: number;
    installmentsPaid: number;
    installmentsTotal: number;
  };
}

export interface CaseServiceResponse<T = any> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

// Demo data - simulates case-service responses
const DEMO_CASES: Map<string, CaseInfo> = new Map([
  ['CASE-2024-001', {
    id: 'CASE-2024-001',
    debtorId: 'DBT-12345',
    status: CaseStatus.SETTLEMENT,
    totalDebt: 18000,
    paidAmount: 3000,
    remainingDebt: 15000,
    currency: 'PLN',
    createdAt: new Date('2023-06-15'),
    lastPaymentAt: new Date('2024-01-15'),
    assignedAgent: 'Anna K.',
    settlement: {
      id: 'SETT-001',
      totalAmount: 15000,
      paidAmount: 3000,
      installmentsPaid: 2,
      installmentsTotal: 12,
    },
  }],
  ['CASE-2024-002', {
    id: 'CASE-2024-002',
    debtorId: 'DBT-67890',
    status: CaseStatus.ACTIVE,
    totalDebt: 5200.50,
    paidAmount: 0,
    remainingDebt: 5200.50,
    currency: 'PLN',
    createdAt: new Date('2024-01-10'),
    assignedAgent: 'Jan M.',
  }],
  ['CASE-2024-003', {
    id: 'CASE-2024-003',
    debtorId: 'DBT-11111',
    status: CaseStatus.LEGAL_ACTION,
    totalDebt: 45000,
    paidAmount: 5000,
    remainingDebt: 40000,
    currency: 'PLN',
    createdAt: new Date('2022-03-20'),
    lastPaymentAt: new Date('2023-08-10'),
    assignedAgent: 'Legal Team',
  }],
  ['CASE-2024-004', {
    id: 'CASE-2024-004',
    debtorId: 'DBT-22222',
    status: CaseStatus.CLOSED,
    totalDebt: 8500,
    paidAmount: 8500,
    remainingDebt: 0,
    currency: 'PLN',
    createdAt: new Date('2023-01-05'),
    lastPaymentAt: new Date('2024-01-20'),
    assignedAgent: 'Piotr S.',
  }],
]);

/**
 * Service for integrating with case-service
 */
export class CaseIntegrationService {
  private readonly baseUrl: string;

  constructor() {
    this.baseUrl = process.env.CASE_SERVICE_URL || 'http://case-service:3001/api';
  }

  /**
   * Get case information by ID
   */
  async getCaseById(caseId: string): Promise<CaseServiceResponse<CaseInfo>> {
    try {
      // Demo mode - return mock data
      if (process.env.DEMO_MODE === 'true' || !process.env.CASE_SERVICE_URL) {
        const demoCase = DEMO_CASES.get(caseId);
        if (demoCase) {
          return { success: true, data: demoCase };
        }
        return {
          success: false,
          error: { code: 'CASE_NOT_FOUND', message: `Case ${caseId} not found` },
        };
      }

      const response = await fetch(`${this.baseUrl}/cases/${caseId}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        if (response.status === 404) {
          return {
            success: false,
            error: { code: 'CASE_NOT_FOUND', message: `Case ${caseId} not found` },
          };
        }
        throw new Error(`Case service error: ${response.status}`);
      }

      const data = await response.json() as { data: CaseInfo };
      return { success: true, data: data.data };
    } catch (error) {
      console.error('[CaseIntegrationService] Failed to get case:', error);
      return {
        success: false,
        error: { code: 'SERVICE_ERROR', message: (error as Error).message },
      };
    }
  }

  /**
   * Get case status only (lightweight call)
   */
  async getCaseStatus(caseId: string): Promise<CaseServiceResponse<CaseStatus>> {
    try {
      // Demo mode
      if (process.env.DEMO_MODE === 'true' || !process.env.CASE_SERVICE_URL) {
        const demoCase = DEMO_CASES.get(caseId);
        if (demoCase) {
          return { success: true, data: demoCase.status };
        }
        // Default to ACTIVE for unknown cases in demo
        return { success: true, data: CaseStatus.ACTIVE };
      }

      const response = await fetch(`${this.baseUrl}/cases/${caseId}/status`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`Case service error: ${response.status}`);
      }

      const data = await response.json() as { data: { status: CaseStatus } };
      return { success: true, data: data.data.status };
    } catch (error) {
      console.error('[CaseIntegrationService] Failed to get case status:', error);
      // Fallback to ACTIVE if service is down (fail-open for payments)
      console.warn('[CaseIntegrationService] Falling back to ACTIVE status');
      return { success: true, data: CaseStatus.ACTIVE };
    }
  }

  /**
   * Check if payment is allowed for case
   */
  async isPaymentAllowed(caseId: string): Promise<{ allowed: boolean; reason?: string }> {
    const statusResult = await this.getCaseStatus(caseId);

    if (!statusResult.success) {
      // If we can't check, allow payment (fail-open)
      return { allowed: true };
    }

    const status = statusResult.data!;

    if (status === CaseStatus.LEGAL_ACTION) {
      return {
        allowed: false,
        reason: 'Case is in legal action. Payments must go through legal department.',
      };
    }

    return { allowed: true };
  }

  /**
   * Notify case-service about new payment
   */
  async notifyPaymentReceived(
    caseId: string,
    paymentId: string,
    amount: number
  ): Promise<CaseServiceResponse> {
    try {
      // Demo mode - just log
      if (process.env.DEMO_MODE === 'true' || !process.env.CASE_SERVICE_URL) {
        console.log(`[CaseIntegrationService] Demo: Payment ${paymentId} (${amount}) for case ${caseId}`);
        return { success: true };
      }

      const response = await fetch(`${this.baseUrl}/cases/${caseId}/payments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          paymentId,
          amount,
          receivedAt: new Date().toISOString(),
        }),
      });

      if (!response.ok) {
        throw new Error(`Case service error: ${response.status}`);
      }

      return { success: true };
    } catch (error) {
      console.error('[CaseIntegrationService] Failed to notify case service:', error);
      // Don't fail the payment if notification fails
      return {
        success: false,
        error: { code: 'NOTIFICATION_FAILED', message: (error as Error).message },
      };
    }
  }

  /**
   * Get all cases for a debtor
   */
  async getCasesByDebtor(debtorId: string): Promise<CaseServiceResponse<CaseInfo[]>> {
    try {
      // Demo mode
      if (process.env.DEMO_MODE === 'true' || !process.env.CASE_SERVICE_URL) {
        const cases = Array.from(DEMO_CASES.values())
          .filter(c => c.debtorId === debtorId);
        return { success: true, data: cases };
      }

      const response = await fetch(`${this.baseUrl}/cases?debtorId=${debtorId}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`Case service error: ${response.status}`);
      }

      const data = await response.json() as { data: CaseInfo[] };
      return { success: true, data: data.data };
    } catch (error) {
      console.error('[CaseIntegrationService] Failed to get cases by debtor:', error);
      return {
        success: false,
        error: { code: 'SERVICE_ERROR', message: (error as Error).message },
      };
    }
  }
}

export const caseIntegrationService = new CaseIntegrationService();
