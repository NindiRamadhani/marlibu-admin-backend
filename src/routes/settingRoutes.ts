import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { adminMiddleware } from '../middlewares/adminMiddleware';
import { SettingController } from '../controllers/settingController';

const router = Router();

router.get('/', SettingController.getSettings);
router.put('/:id', authMiddleware, adminMiddleware, SettingController.updateSettings);

export default router;