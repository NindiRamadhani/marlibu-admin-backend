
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

// Semua endpoint pembayaran wajib memiliki token login.
router.use(authMiddleware);

// USER MOBILE: membuat pembayaran dan mengunggah data pembayaran.
router.post('/', createPayment);

// ADMIN: melihat seluruh pembayaran.
router.get('/', adminMiddleware, getAllPayments);

// ADMIN: melihat detail pembayaran.
router.get('/:id', adminMiddleware, getPaymentById);

// ADMIN: menyetujui atau menolak pembayaran.
router.patch('/:id/status', adminMiddleware, updatePaymentStatus);

export default router;
