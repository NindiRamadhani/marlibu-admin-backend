
import { Router } from 'express';

import { getMyBookings } from '../controllers/mobileBookingController';
import { authMiddleware } from '../middlewares/authMiddleware';

const router = Router();

// Mengambil riwayat booking reguler dan private trip
// berdasarkan user yang sedang login.
router.get('/', authMiddleware, getMyBookings);

export default router;
