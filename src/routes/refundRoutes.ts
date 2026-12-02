import { Router } from 'express';
import {
  getAllRefunds,
  createRefund,
  createMobileRefund,
  updateRefundStatus,
} from '../controllers/refundController';
import { authMiddleware } from '../middlewares/authMiddleware';

const router = Router();

router.get('/', getAllRefunds);
router.post('/', createRefund);
router.post('/mobile', authMiddleware, createMobileRefund);
router.put('/:id', updateRefundStatus);

export default router;