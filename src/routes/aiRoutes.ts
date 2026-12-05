import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { chat } from '../controllers/aiController';

const router = Router();

// Batas per pengguna (token sudah dicek sebelum sampai di sini)
const aiLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 menit
  limit: 20, // maksimal 20 pertanyaan per 10 menit
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => String((req as any).user?.id ?? 'anonim'),
  message: {
    success: false,
    message: 'Terlalu banyak pertanyaan. Coba lagi beberapa menit lagi.',
  },
});

router.post('/chat', aiLimiter, chat);

export default router;