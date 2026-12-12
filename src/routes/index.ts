
import { Router } from 'express';

import customerRoutes from './customerRoutes';
import authRoutes from './authRoutes';
import bookingRoutes from './bookingRoutes';
import dashboardRoutes from './dashboardRoutes';
import paymentRoutes from './paymentRoutes';
import privateTripRoutes from './privateTripRoutes';
import mobilePrivateTripRoutes from './mobilePrivateTripRoutes';
import mobileBookingRoutes from './mobileBookingRoutes';

import { authMiddleware } from '../middlewares/authMiddleware';
import { authorizeRoles } from '../middlewares/roleMiddleware';

const router = Router();

// Login / auth tidak membutuhkan token.
router.use('/auth', authRoutes);

// Middleware khusus admin.
const adminOnly = [
  authMiddleware,
  authorizeRoles('admin'),
];

// Route booking khusus admin.
router.use('/bookings', ...adminOnly, bookingRoutes);

// Route dashboard khusus admin.
router.use('/dashboard', ...adminOnly, dashboardRoutes);

// Route pembayaran khusus admin.
router.use('/payments', ...adminOnly, paymentRoutes);

// Route private trip khusus admin.
router.use('/private-trip', ...adminOnly, privateTripRoutes);

// Route private trip untuk pelanggan/user mobile.
router.use('/mobile/private-trips', mobilePrivateTripRoutes);

// Route riwayat booking untuk pelanggan/user mobile.
router.use('/mobile/bookings', mobileBookingRoutes);

// Route customer yang sudah tersedia tetap dipakai.
router.use('/customers', customerRoutes);

export default router;
