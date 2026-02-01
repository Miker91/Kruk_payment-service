import { v4 as uuidv4 } from 'uuid';
import {
  Payment,
  PaymentStatus,
  CreatePaymentDto,
  PaymentFilter,
} from '../models/Payment';
import { paymentEventPublisher, PaymentEventType } from '../events/PaymentEventPublisher';

// In-memory storage for demo purposes
const payments: Map<string, Payment> = new Map();

// Initialize with sample data
function initializeSampleData(): void {
  const samplePayments: Payment[] = [
    {
      id: 'PAY-001',
      caseId: 'CASE-2024-001',
      debtorId: 'DBT-12345',
      amount: 1500.0,
      currency: 'PLN',
      status: PaymentStatus.COMPLETED,
      method: 'BANK_TRANSFER' as any,
      reference: 'REF-2024-001-A',
      description: 'Rata 1/12 - Umowa restrukturyzacyjna',
      createdAt: new Date('2024-01-15'),
      updatedAt: new Date('2024-01-15'),
      processedAt: new Date('2024-01-15'),
    },
    {
      id: 'PAY-002',
      caseId: 'CASE-2024-001',
      debtorId: 'DBT-12345',
      amount: 1500.0,
      currency: 'PLN',
      status: PaymentStatus.PENDING,
      method: 'BANK_TRANSFER' as any,
      reference: 'REF-2024-001-B',
      description: 'Rata 2/12 - Umowa restrukturyzacyjna',
      createdAt: new Date('2024-02-01'),
      updatedAt: new Date('2024-02-01'),
    },
    {
      id: 'PAY-003',
      caseId: 'CASE-2024-002',
      debtorId: 'DBT-67890',
      amount: 3200.5,
      currency: 'PLN',
      status: PaymentStatus.PROCESSING,
      method: 'DIRECT_DEBIT' as any,
      reference: 'REF-2024-002-A',
      description: 'Jednorazowa splata',
      createdAt: new Date('2024-02-10'),
      updatedAt: new Date('2024-02-10'),
    },
  ];

  samplePayments.forEach((p) => payments.set(p.id, p));
}

initializeSampleData();

export class PaymentService {
  async getAllPayments(filter?: PaymentFilter): Promise<Payment[]> {
    let result = Array.from(payments.values());

    if (filter) {
      if (filter.caseId) {
        result = result.filter((p) => p.caseId === filter.caseId);
      }
      if (filter.debtorId) {
        result = result.filter((p) => p.debtorId === filter.debtorId);
      }
      if (filter.status) {
        result = result.filter((p) => p.status === filter.status);
      }
      if (filter.fromDate) {
        result = result.filter((p) => p.createdAt >= filter.fromDate!);
      }
      if (filter.toDate) {
        result = result.filter((p) => p.createdAt <= filter.toDate!);
      }
    }

    return result.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async getPaymentById(id: string): Promise<Payment | null> {
    return payments.get(id) || null;
  }

  async createPayment(dto: CreatePaymentDto): Promise<Payment> {
    const id = `PAY-${uuidv4().substring(0, 8).toUpperCase()}`;
    const now = new Date();

    const payment: Payment = {
      id,
      caseId: dto.caseId,
      debtorId: dto.debtorId,
      amount: dto.amount,
      currency: dto.currency || 'PLN',
      status: PaymentStatus.PENDING,
      method: dto.method,
      reference: `REF-${Date.now()}`,
      description: dto.description,
      createdAt: now,
      updatedAt: now,
    };

    payments.set(id, payment);

    // Publish event to RabbitMQ
    try {
      await paymentEventPublisher.publishPaymentCreated(payment, id);
    } catch (error) {
      console.warn('Failed to publish payment event:', error);
      // Don't fail the request if event publishing fails
    }

    return payment;
  }

  async updatePaymentStatus(id: string, status: PaymentStatus): Promise<Payment | null> {
    const payment = payments.get(id);
    if (!payment) {
      return null;
    }

    payment.status = status;
    payment.updatedAt = new Date();

    if (status === PaymentStatus.COMPLETED) {
      payment.processedAt = new Date();
    }

    payments.set(id, payment);

    // Publish status change event
    try {
      const eventType =
        status === PaymentStatus.COMPLETED
          ? PaymentEventType.PAYMENT_COMPLETED
          : status === PaymentStatus.FAILED
            ? PaymentEventType.PAYMENT_FAILED
            : PaymentEventType.PAYMENT_PROCESSED;

      await paymentEventPublisher.publish(eventType, payment, id);
    } catch (error) {
      console.warn('Failed to publish payment status event:', error);
    }

    return payment;
  }

  async getPaymentsByCase(caseId: string): Promise<Payment[]> {
    return this.getAllPayments({ caseId });
  }

  async getPaymentsByDebtor(debtorId: string): Promise<Payment[]> {
    return this.getAllPayments({ debtorId });
  }
}

export const paymentService = new PaymentService();
