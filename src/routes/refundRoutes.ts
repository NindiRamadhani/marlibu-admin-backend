import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { adminMiddleware } from '../middlewares/adminMiddleware';
import {
  getAllRefunds,
  createRefund,
  createMobileRefund,
  updateRefundStatus,
} from '../controllers/refundController';

const router = Router();

router.get('/', authMiddleware, adminMiddleware, getAllRefunds);
router.post('/', authMiddleware, adminMiddleware, createRefund);
router.post('/mobile', authMiddleware, createMobileRefund);
router.put('/:id', authMiddleware, adminMiddleware, updateRefundStatus);

export default router;