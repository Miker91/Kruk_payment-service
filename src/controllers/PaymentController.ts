import { Request, Response } from 'express';
import { paymentService } from '../services/PaymentService';
import { PaymentStatus, CreatePaymentDto, PaymentFilter } from '../models/Payment';

export class PaymentController {
  async getPayments(req: Request, res: Response): Promise<void> {
    try {
      const filter: PaymentFilter = {};

      if (req.query.caseId) {
        filter.caseId = req.query.caseId as string;
      }
      if (req.query.debtorId) {
        filter.debtorId = req.query.debtorId as string;
      }
      if (req.query.status) {
        filter.status = req.query.status as PaymentStatus;
      }
      if (req.query.fromDate) {
        filter.fromDate = new Date(req.query.fromDate as string);
      }
      if (req.query.toDate) {
        filter.toDate = new Date(req.query.toDate as string);
      }

      const payments = await paymentService.getAllPayments(filter);

      res.json({
        success: true,
        data: payments,
        meta: {
          total: payments.length,
          filters: filter,
        },
      });
    } catch (error) {
      console.error('Error fetching payments:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
      });
    }
  }

  async getPaymentById(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const payment = await paymentService.getPaymentById(id);

      if (!payment) {
        res.status(404).json({
          success: false,
          error: 'Payment not found',
        });
        return;
      }

      res.json({
        success: true,
        data: payment,
      });
    } catch (error) {
      console.error('Error fetching payment:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
      });
    }
  }

  async createPayment(req: Request, res: Response): Promise<void> {
    try {
      const dto: CreatePaymentDto = req.body;

      // Basic validation
      if (!dto.caseId || !dto.debtorId || !dto.amount || !dto.method) {
        res.status(400).json({
          success: false,
          error: 'Missing required fields: caseId, debtorId, amount, method',
        });
        return;
      }

      if (dto.amount <= 0) {
        res.status(400).json({
          success: false,
          error: 'Amount must be greater than 0',
        });
        return;
      }

      const payment = await paymentService.createPayment(dto);

      res.status(201).json({
        success: true,
        data: payment,
      });
    } catch (error) {
      console.error('Error creating payment:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
      });
    }
  }

  async updatePaymentStatus(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { status } = req.body;

      if (!status || !Object.values(PaymentStatus).includes(status)) {
        res.status(400).json({
          success: false,
          error: 'Invalid status',
        });
        return;
      }

      const payment = await paymentService.updatePaymentStatus(id, status);

      if (!payment) {
        res.status(404).json({
          success: false,
          error: 'Payment not found',
        });
        return;
      }

      res.json({
        success: true,
        data: payment,
      });
    } catch (error) {
      console.error('Error updating payment status:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
      });
    }
  }
}

export const paymentController = new PaymentController();
