import { Router } from 'express';
import {
  getMyProfile,
  updateMyProfile,
  getMySummary,
} from '../controllers/mobileProfileController';

const router = Router();

// Dipasang di server.ts dengan authMiddleware + authorizeRoles('user')
router.get('/', getMyProfile);
router.put('/', updateMyProfile);
router.get('/summary', getMySummary);

export default router;