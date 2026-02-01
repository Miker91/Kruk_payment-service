import { Router } from 'express';
import { paymentController } from '../controllers/PaymentController';
import { refundController } from '../controllers/RefundController';

const router = Router();

// ==========================================
// Payment endpoints (documented in payment-api.md)
// ==========================================

// GET /api/payments - List all payments with optional filters
router.get('/payments', (req, res) => paymentController.getPayments(req, res));

// GET /api/payments/:id - Get payment by ID
router.get('/payments/:id', (req, res) => paymentController.getPaymentById(req, res));

// POST /api/payments - Create new payment
router.post('/payments', (req, res) => paymentController.createPayment(req, res));

// PATCH /api/payments/:id/status - Update payment status
router.patch('/payments/:id/status', (req, res) => paymentController.updatePaymentStatus(req, res));

// ==========================================
// Refund endpoints (NOT YET DOCUMENTED!)
// TODO: Add to payment-api.md (JIRA-4560)
// ==========================================

// POST /api/payments/:id/refund - Create refund request
router.post('/payments/:id/refund', (req, res) => refundController.createRefund(req, res));

// GET /api/payments/:id/refunds - List refunds for payment
router.get('/payments/:id/refunds', (req, res) => refundController.getRefundsByPayment(req, res));

// GET /api/refunds/:refundId - Get refund by ID
router.get('/refunds/:refundId', (req, res) => refundController.getRefundById(req, res));

// POST /api/refunds/:refundId/approve - Approve refund
router.post('/refunds/:refundId/approve', (req, res) => refundController.approveRefund(req, res));

// POST /api/refunds/:refundId/reject - Reject refund
router.post('/refunds/:refundId/reject', (req, res) => refundController.rejectRefund(req, res));

// POST /api/refunds/:refundId/process - Process approved refund
router.post('/refunds/:refundId/process', (req, res) => refundController.processRefund(req, res));

export default router;
