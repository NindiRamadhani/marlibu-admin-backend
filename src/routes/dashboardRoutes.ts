import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { adminMiddleware } from '../middlewares/adminMiddleware';
import { getDashboardStats } from '../controllers/dashboardController';

const router = Router();
router.use(authMiddleware, adminMiddleware);

router.get('/', getDashboardStats);
router.get('/stats', getDashboardStats);

export default router;