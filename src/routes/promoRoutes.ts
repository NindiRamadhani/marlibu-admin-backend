import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { adminMiddleware } from '../middlewares/adminMiddleware';
import {
  getAllPromos,
  getActivePromos,
  getPromoById,
  createPromo,
  updatePromo,
  deletePromo,
  validatePromoCode,
} from '../controllers/promoController';

const router = Router();

router.post('/validate', authMiddleware, validatePromoCode);
router.get('/active', getActivePromos);
router.get('/', getAllPromos);
router.get('/:id', getPromoById);
router.post('/', authMiddleware, adminMiddleware, createPromo);
router.put('/:id', authMiddleware, adminMiddleware, updatePromo);
router.delete('/:id', authMiddleware, adminMiddleware, deletePromo);

export default router;