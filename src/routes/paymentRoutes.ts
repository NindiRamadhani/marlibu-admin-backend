import { Router } from 'express';

import {
  getAllPayments,
  getPaymentById,
  createPayment,
  updatePaymentStatus,
} from '../controllers/paymentController';

import { authMiddleware } from '../middlewares/authMiddleware';
import { adminMiddleware } from '../middlewares/adminMiddleware';

const router = Router();

router.use(authMiddleware);

// Bisa diakses user/customer yang sudah login (dan admin)
router.post('/', createPayment);

// Khusus admin
router.get('/', adminMiddleware, getAllPayments);
router.get('/:id', adminMiddleware, getPaymentById);
router.patch('/:id/status', adminMiddleware, updatePaymentStatus);

export default router;