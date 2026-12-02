import { Router } from 'express';

import {
  getAllSchedules,
  getScheduleById,
  getBookedSeatsBySchedule,
  createSchedule,
  updateSchedule,
  deleteSchedule,
} from '../controllers/scheduleController';

const router = Router();

// GET semua jadwal
router.get('/', getAllSchedules);

// GET kursi terisi pada jadwal tertentu (harus di atas /:id)
router.get('/:id/seats', getBookedSeatsBySchedule);

// GET detail jadwal
router.get('/:id', getScheduleById);

// POST tambah jadwal
router.post('/', createSchedule);

// PUT edit jadwal
router.put('/:id', updateSchedule);

// DELETE hapus jadwal
router.delete('/:id', deleteSchedule);

export default router;