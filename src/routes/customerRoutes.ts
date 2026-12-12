import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { adminMiddleware } from '../middlewares/adminMiddleware';
import {
  getAllCustomers,
  getCustomerById,
  createCustomer,
  deleteCustomer,
} from '../controllers/customerController';

const router = Router();
router.use(authMiddleware, adminMiddleware);

router.get('/', getAllCustomers);
router.post('/', createCustomer);
router.get('/:id', getCustomerById);
router.delete('/:id', deleteCustomer);

export default router;