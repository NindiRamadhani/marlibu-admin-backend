import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { adminMiddleware } from '../middlewares/adminMiddleware';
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
router.use(authMiddleware, adminMiddleware);

router.get('/cities', getAllCities);
router.get('/cities/:id', getCityById);
router.post('/cities', uploadPrivateTripImage.single('image'), createCity);
router.put('/cities/:id', uploadPrivateTripImage.single('image'), updateCity);
router.delete('/cities/:id', deleteCity);

router.get('/bookings', getPrivateBookings);
router.get('/bookings/:bookingCode', getPrivateBookingByCode);
router.patch('/bookings/:bookingCode/approve', approvePrivateBooking);

export default router;