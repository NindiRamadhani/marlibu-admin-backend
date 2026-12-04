import { Router } from 'express';

import {
  getAllPromos,
  getPromoById,
  createPromo,
  updatePromo,
  deletePromo,
  validatePromoCode,
} from '../controllers/promoController';

import { authMiddleware } from '../middlewares/authMiddleware';

const router = Router();

// BARU: validasi kode promo oleh pelanggan (wajib login)
router.post('/validate', authMiddleware, validatePromoCode);

// Mengambil semua promo
router.get('/', getAllPromos);

// Mengambil detail promo
router.get('/:id', getPromoById);

// Menambahkan promo
router.post('/', createPromo);

// Mengubah promo
router.put('/:id', updatePromo);

// Menghapus promo
router.delete('/:id', deletePromo);

export default router;