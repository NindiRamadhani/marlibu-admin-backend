import { Router } from 'express';
// Salin baris import authMiddleware persis seperti di authRoutes.ts
import { authMiddleware } from '../middlewares/authMiddleware';
import {
  getMyNotifications,
  markAsRead,
  markAllAsRead,
} from '../controllers/notificationController';

const router = Router();

router.get('/', authMiddleware, getMyNotifications);
router.put('/read-all', authMiddleware, markAllAsRead);
router.put('/:id/read', authMiddleware, markAsRead);

export default router;