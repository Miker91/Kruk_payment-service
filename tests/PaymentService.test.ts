import { PaymentService } from '../src/services/PaymentService';
import { PaymentStatus, PaymentMethod, CreatePaymentDto } from '../src/models/Payment';

describe('PaymentService', () => {
  let service: PaymentService;

  beforeEach(() => {
    service = new PaymentService();
  });

  describe('getAllPayments', () => {
    it('should return all payments', async () => {
      const payments = await service.getAllPayments();
      expect(payments).toBeDefined();
      expect(Array.isArray(payments)).toBe(true);
      expect(payments.length).toBeGreaterThan(0);
    });

    it('should filter payments by caseId', async () => {
      const payments = await service.getAllPayments({ caseId: 'CASE-2024-001' });
      expect(payments.every((p) => p.caseId === 'CASE-2024-001')).toBe(true);
    });

    it('should filter payments by status', async () => {
      const payments = await service.getAllPayments({ status: PaymentStatus.COMPLETED });
      expect(payments.every((p) => p.status === PaymentStatus.COMPLETED)).toBe(true);
    });
  });

  describe('getPaymentById', () => {
    it('should return payment by id', async () => {
      const payment = await service.getPaymentById('PAY-001');
      expect(payment).toBeDefined();
      expect(payment?.id).toBe('PAY-001');
    });

    it('should return null for non-existent id', async () => {
      const payment = await service.getPaymentById('NON-EXISTENT');
      expect(payment).toBeNull();
    });
  });

  describe('createPayment', () => {
    it('should create a new payment', async () => {
      const dto: CreatePaymentDto = {
        caseId: 'CASE-TEST-001',
        debtorId: 'DBT-TEST-001',
        amount: 500.0,
        method: PaymentMethod.BANK_TRANSFER,
        description: 'Test payment',
      };

      const payment = await service.createPayment(dto);

      expect(payment).toBeDefined();
      expect(payment.id).toMatch(/^PAY-/);
      expect(payment.caseId).toBe(dto.caseId);
      expect(payment.debtorId).toBe(dto.debtorId);
      expect(payment.amount).toBe(dto.amount);
      expect(payment.status).toBe(PaymentStatus.PENDING);
      expect(payment.currency).toBe('PLN');
    });

    it('should use provided currency', async () => {
      const dto: CreatePaymentDto = {
        caseId: 'CASE-TEST-002',
        debtorId: 'DBT-TEST-002',
        amount: 100.0,
        currency: 'EUR',
        method: PaymentMethod.CREDIT_CARD,
      };

      const payment = await service.createPayment(dto);
      expect(payment.currency).toBe('EUR');
    });
  });

  describe('updatePaymentStatus', () => {
    it('should update payment status', async () => {
      const payment = await service.updatePaymentStatus('PAY-002', PaymentStatus.PROCESSING);
      expect(payment).toBeDefined();
      expect(payment?.status).toBe(PaymentStatus.PROCESSING);
    });

    it('should set processedAt when status is COMPLETED', async () => {
      const payment = await service.updatePaymentStatus('PAY-003', PaymentStatus.COMPLETED);
      expect(payment?.processedAt).toBeDefined();
    });

    it('should return null for non-existent payment', async () => {
      const payment = await service.updatePaymentStatus('NON-EXISTENT', PaymentStatus.COMPLETED);
      expect(payment).toBeNull();
    });
  });
});
