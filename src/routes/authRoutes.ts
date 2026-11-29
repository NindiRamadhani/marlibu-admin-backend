import { Router } from 'express';
import {
  login,
  googleLogin,
  changePassword,
  register,
  mobileLogin,
} from '../controllers/authController';
import { authMiddleware } from '../middlewares/authMiddleware';

const router = Router();

// Login admin (admin frontend)
router.post('/login', login);

// Auth khusus aplikasi mobile (role user)
router.post('/register', register);
router.post('/mobile/login', mobileLogin);

router.post('/google', googleLogin);
router.post('/google-login', googleLogin); // Menjaga kompatibilitas jika frontend memanggil '/google-login'

// Route Ganti Password (Dilindungi authMiddleware agar req.user terbaca)
router.put('/change-password', authMiddleware, changePassword);

export default router;