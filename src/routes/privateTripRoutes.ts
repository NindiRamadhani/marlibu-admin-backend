import { Router } from 'express';

import {
  getAllCities,
  getCityById,
  createCity,
  updateCity,
  deleteCity,
  getPrivateBookings,
} from '../controllers/privateTripController';

import { authMiddleware } from '../middlewares/authMiddleware';
import { adminMiddleware } from '../middlewares/adminMiddleware';

const router = Router();

router.use(authMiddleware);
router.use(adminMiddleware);

router.get('/cities', getAllCities);
router.get('/cities/:id', getCityById);
router.post('/cities', createCity);
router.put('/cities/:id', updateCity);
router.delete('/cities/:id', deleteCity);

router.get('/bookings', getPrivateBookings);

export default router;