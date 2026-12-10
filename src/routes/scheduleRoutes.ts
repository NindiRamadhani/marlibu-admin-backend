import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { adminMiddleware } from '../middlewares/adminMiddleware';
import {
  getAllSchedules,
  getScheduleById,
  getBookedSeatsBySchedule,
  createSchedule,
  updateSchedule,
  deleteSchedule,
} from '../controllers/scheduleController';

const router = Router();

router.get('/', getAllSchedules);
router.get('/:id/seats', getBookedSeatsBySchedule);
router.get('/:id', getScheduleById);
router.post('/', authMiddleware, adminMiddleware, createSchedule);
router.put('/:id', authMiddleware, adminMiddleware, updateSchedule);
router.delete('/:id', authMiddleware, adminMiddleware, deleteSchedule);

export default router;