import { Router } from 'express';

import {
  getCities,
  getUnits,
  createBooking,
  getMyBookings,
} from '../controllers/mobilePrivateTripController';

const router = Router();

// Dipasang di server.ts dengan authMiddleware + authorizeRoles('user')
router.get('/cities', getCities);
router.get('/units', getUnits);
router.post('/bookings', createBooking);
router.get('/bookings', getMyBookings);

export default router;