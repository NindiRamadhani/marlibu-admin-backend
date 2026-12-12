import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { adminMiddleware } from '../middlewares/adminMiddleware';
import {
  getAllRoutes,
  getRouteById,
  createRoute,
  updateRoute,
  deleteRoute,
} from '../controllers/routeController';

const router = Router();

router.get('/', getAllRoutes);
router.get('/:id', getRouteById);
router.post('/', authMiddleware, adminMiddleware, createRoute);
router.put('/:id', authMiddleware, adminMiddleware, updateRoute);
router.delete('/:id', authMiddleware, adminMiddleware, deleteRoute);

export default router;