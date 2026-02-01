/**
 * Refund Controller
 *
 * REST API endpoints for payment refunds.
 *
 * IMPORTANT: These endpoints are implemented but NOT YET DOCUMENTED!
 * See JIRA-4560 for documentation update task.
 *
 * Endpoints:
 * - POST /api/payments/:id/refund - Create refund request
 * - GET /api/payments/:id/refunds - List refunds for payment
 * - GET /api/refunds/:refundId - Get refund details
 * - POST /api/refunds/:refundId/approve - Approve refund
 * - POST /api/refunds/:refundId/reject - Reject refund
 */

import { Request, Response } from 'express';
import { refundService, CreateRefundDto } from '../services/RefundService';

export class RefundController {
  /**
   * POST /api/payments/:id/refund
   *
   * Create a refund request for a payment.
   * Partial refunds are supported.
   *
   * Request body:
   * {
   *   "amount": 500.00,
   *   "reason": "Customer request - overpayment",
   *   "requestedBy": "agent@kruk.pl"
   * }
   *
   * Response:
   * {
   *   "success": true,
   *   "data": { refund object },
   *   "warnings": ["message1", "message2"]
   * }
   */
  async createRefund(req: Request, res: Response): Promise<void> {
    try {
      const paymentId = req.params.id;
      const { amount, reason, requestedBy } = req.body;

      // Basic validation
      if (!amount || amount <= 0) {
        res.status(400).json({
          success: false,
          error: 'Invalid amount. Must be greater than 0.',
        });
        return;
      }

      if (!reason || reason.trim().length < 5) {
        res.status(400).json({
          success: false,
          error: 'Reason is required (minimum 5 characters).',
        });
        return;
      }

      const dto: CreateRefundDto = {
        paymentId,
        amount: parseFloat(amount),
        reason: reason.trim(),
        requestedBy: requestedBy || 'system',
      };

      const result = await refundService.createRefund(dto);

      if (!result.success) {
        const statusCode = result.error?.code === 'PAYMENT_NOT_FOUND' ? 404 : 400;
        res.status(statusCode).json({
          success: false,
          error: result.error?.message,
          details: result.error?.details,
        });
        return;
      }

      res.status(201).json({
        success: true,
        data: result.refund,
        warnings: result.warnings,
      });
    } catch (error) {
      console.error('[RefundController] Error creating refund:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
      });
    }
  }

  /**
   * GET /api/payments/:id/refunds
   *
   * List all refunds for a specific payment.
   */
  async getRefundsByPayment(req: Request, res: Response): Promise<void> {
    try {
      const paymentId = req.params.id;
      const refunds = await refundService.getRefundsByPayment(paymentId);

      res.json({
        success: true,
        data: refunds,
        meta: {
          total: refunds.length,
          paymentId,
        },
      });
    } catch (error) {
      console.error('[RefundController] Error fetching refunds:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
      });
    }
  }

  /**
   * GET /api/refunds/:refundId
   *
   * Get refund details by ID.
   */
  async getRefundById(req: Request, res: Response): Promise<void> {
    try {
      const { refundId } = req.params;
      const refund = await refundService.getRefundById(refundId);

      if (!refund) {
        res.status(404).json({
          success: false,
          error: 'Refund not found',
        });
        return;
      }

      res.json({
        success: true,
        data: refund,
      });
    } catch (error) {
      console.error('[RefundController] Error fetching refund:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
      });
    }
  }

  /**
   * POST /api/refunds/:refundId/approve
   *
   * Approve a pending refund.
   * Usually called from Webcon webhook or admin interface.
   */
  async approveRefund(req: Request, res: Response): Promise<void> {
    try {
      const { refundId } = req.params;
      const { approvedBy } = req.body;

      if (!approvedBy) {
        res.status(400).json({
          success: false,
          error: 'approvedBy is required',
        });
        return;
      }

      const result = await refundService.approveRefund(refundId, approvedBy);

      if (!result.success) {
        const statusCode = result.error?.code === 'REFUND_NOT_FOUND' ? 404 : 400;
        res.status(statusCode).json({
          success: false,
          error: result.error?.message,
        });
        return;
      }

      res.json({
        success: true,
        data: result.refund,
      });
    } catch (error) {
      console.error('[RefundController] Error approving refund:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
      });
    }
  }

  /**
   * POST /api/refunds/:refundId/reject
   *
   * Reject a pending refund.
   */
  async rejectRefund(req: Request, res: Response): Promise<void> {
    try {
      const { refundId } = req.params;
      const { rejectedBy, reason } = req.body;

      if (!rejectedBy || !reason) {
        res.status(400).json({
          success: false,
          error: 'rejectedBy and reason are required',
        });
        return;
      }

      const result = await refundService.rejectRefund(refundId, rejectedBy, reason);

      if (!result.success) {
        const statusCode = result.error?.code === 'REFUND_NOT_FOUND' ? 404 : 400;
        res.status(statusCode).json({
          success: false,
          error: result.error?.message,
        });
        return;
      }

      res.json({
        success: true,
        data: result.refund,
      });
    } catch (error) {
      console.error('[RefundController] Error rejecting refund:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
      });
    }
  }

  /**
   * POST /api/refunds/:refundId/process
   *
   * Manually trigger refund processing (after approval).
   */
  async processRefund(req: Request, res: Response): Promise<void> {
    try {
      const { refundId } = req.params;

      const result = await refundService.processRefund(refundId);

      if (!result.success) {
        const statusCode = result.error?.code === 'REFUND_NOT_FOUND' ? 404 : 400;
        res.status(statusCode).json({
          success: false,
          error: result.error?.message,
        });
        return;
      }

      res.json({
        success: true,
        data: result.refund,
      });
    } catch (error) {
      console.error('[RefundController] Error processing refund:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error',
      });
    }
  }
}

export const refundController = new RefundController();
