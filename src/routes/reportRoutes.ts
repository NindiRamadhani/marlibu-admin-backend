import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { adminMiddleware } from '../middlewares/adminMiddleware';
import { getReports } from '../controllers/reportController';

const router = Router();
router.use(authMiddleware, adminMiddleware);

router.get('/', getReports);

export default router;