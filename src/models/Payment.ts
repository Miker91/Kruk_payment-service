export enum PaymentStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export enum PaymentMethod {
  BANK_TRANSFER = 'BANK_TRANSFER',
  CREDIT_CARD = 'CREDIT_CARD',
  DIRECT_DEBIT = 'DIRECT_DEBIT',
}

export interface Payment {
  id: string;
  caseId: string;
  debtorId: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  method: PaymentMethod;
  reference: string;
  description?: string;
  createdAt: Date;
  updatedAt: Date;
  processedAt?: Date;
}

export interface CreatePaymentDto {
  caseId: string;
  debtorId: string;
  amount: number;
  currency?: string;
  method: PaymentMethod;
  description?: string;
}

export interface PaymentFilter {
  caseId?: string;
  debtorId?: string;
  status?: PaymentStatus;
  fromDate?: Date;
  toDate?: Date;
}
