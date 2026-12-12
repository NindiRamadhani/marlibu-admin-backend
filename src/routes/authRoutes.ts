import { Router } from 'express';
import {
  login,
  googleLogin,
  changePassword,
  register,
  mobileLogin,
  mobileGoogleLogin,
  mobileForgotPassword,
  mobileVerifyOtp,
  mobileResetPassword,
} from '../controllers/authController';
import { authMiddleware } from '../middlewares/authMiddleware';

const router = Router();

// Login admin (admin frontend)
router.post('/login', login);

// Auth khusus aplikasi mobile (role user)
router.post('/register', register);
router.post('/mobile/login', mobileLogin);
router.post('/mobile/google', mobileGoogleLogin);
router.post('/mobile/forgot-password', mobileForgotPassword);
router.post('/mobile/verify-otp', mobileVerifyOtp);
router.post('/mobile/reset-password', mobileResetPassword);

router.post('/google', googleLogin);
router.post('/google-login', googleLogin); // Menjaga kompatibilitas jika frontend memanggil '/google-login'

// Route Ganti Password (Dilindungi authMiddleware agar req.user terbaca)
router.put('/change-password', authMiddleware, changePassword);

export default router;