import { Router } from 'express';

import {
  getAllCities,
  getCityById,
  createCity,
  updateCity,
  deleteCity,
  getPrivateBookings,
  getPrivateBookingByCode,
  approvePrivateBooking,
} from '../controllers/privateTripController';

import { uploadPrivateTripImage } from '../middlewares/upload.middleware';

const router = Router();

// ============================================================
// KOTA PRIVATE TRIP
// ============================================================

router.get('/cities', getAllCities);
router.get('/cities/:id', getCityById);

router.post(
  '/cities',
  // authenticate,
  // authorizeAdmin,
  uploadPrivateTripImage.single('image'),
  createCity
);

router.put(
  '/cities/:id',
  // authenticate,
  // authorizeAdmin,
  uploadPrivateTripImage.single('image'),
  updateCity
);

router.delete(
  '/cities/:id',
  // authenticate,
  // authorizeAdmin,
  deleteCity
);

// ============================================================
// BOOKING PRIVATE TRIP
// ============================================================

// Mengambil seluruh pesanan Private Trip
router.get('/bookings', getPrivateBookings);

// Mengambil detail pesanan berdasarkan kode booking
router.get('/bookings/:bookingCode', getPrivateBookingByCode);

// Menyetujui (ACC) pesanan Private Trip & mengirim notifikasi ke user
router.patch(
  '/bookings/:bookingCode/approve',
  // authenticate,
  // authorizeAdmin,
  approvePrivateBooking
);

export default router;