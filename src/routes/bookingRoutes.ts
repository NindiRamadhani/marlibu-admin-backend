import { Router } from 'express';

import {
  getAllBookings,
  getBookingById,
  createBooking,
  updateBookingStatus,
} from '../controllers/bookingController';

import { authMiddleware } from '../middlewares/authMiddleware';
import { adminMiddleware } from '../middlewares/adminMiddleware';

const router = Router();

router.use(authMiddleware);

// Bisa diakses user/customer (dan admin)
router.post('/', createBooking);
router.get('/:bookingCode', getBookingById);

// Khusus admin
router.get('/', adminMiddleware, getAllBookings);
router.patch('/:bookingCode/status', adminMiddleware, updateBookingStatus);

export default router;