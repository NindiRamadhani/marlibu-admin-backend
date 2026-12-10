import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { adminMiddleware } from '../middlewares/adminMiddleware';
import {
  getAllTransports,
  getTransportById,
  createTransport,
  updateTransport,
  deleteTransport,
} from '../controllers/transportController';

const router = Router();

router.get('/', getAllTransports);
router.get('/:id', getTransportById);
router.post('/', authMiddleware, adminMiddleware, createTransport);
router.put('/:id', authMiddleware, adminMiddleware, updateTransport);
router.delete('/:id', authMiddleware, adminMiddleware, deleteTransport);

export default router;