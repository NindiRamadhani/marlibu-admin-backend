import { Router } from 'express';
import {
  getCities,
  getLimits,
  getUnits,
  createBooking,
  getMyBookings,
} from '../controllers/mobilePrivateTripController';
import {
  getPrivateTripPaymentStatus,
  uploadPrivateTripPaymentProof,
} from '../controllers/mobilePrivateTripPaymentController';
import { authMiddleware } from '../middlewares/authMiddleware';
import { uploadMiddleware } from '../middlewares/uploadMiddleware';

const router = Router();

// Katalog Private Trip
router.get('/cities', getCities);
router.get('/limits', getLimits);
router.get('/units', getUnits);

// Booking Private Trip
router.post('/bookings', authMiddleware, createBooking);
router.get('/bookings', authMiddleware, getMyBookings);

// Upload bukti pembayaran Private Trip
router.post(
  '/bookings/:bookingCode/payment-proof',
  authMiddleware,
  uploadMiddleware.single('proof'),
  uploadPrivateTripPaymentProof
);

// Ambil status pembayaran Private Trip
router.get(
  '/bookings/:bookingCode/payment-status',
  authMiddleware,
  getPrivateTripPaymentStatus
);

export default router;