import { Router } from 'express';

import {
  getCities,
  getUnits,
  createBooking,
  getMyBookings,
} from '../controllers/mobilePrivateTripController';

import { authMiddleware } from '../middlewares/authMiddleware';

const router = Router();

// Endpoint yang bisa diakses tanpa login
router.get('/cities', getCities);
router.get('/units', getUnits);

// Endpoint yang membutuhkan login
router.post('/bookings', authMiddleware, createBooking);
router.get('/bookings', authMiddleware, getMyBookings);

export default router;