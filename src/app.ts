import express from 'express';
import cors from 'cors';
import path from 'path';

import authRoutes from './routes/authRoutes';
import bookingRoutes from './routes/bookingRoutes';
import customerRoutes from './routes/customerRoutes';
import dashboardRoutes from './routes/dashboardRoutes';
import paymentRoutes from './routes/paymentRoutes';
import promoRoutes from './routes/promoRoutes';
import refundRoutes from './routes/refundRoutes';
import reportRoutes from './routes/reportRoutes';
import routeRoutes from './routes/routeRoutes';
import settingRoutes from './routes/settingRoutes';
import transportRoutes from './routes/transportRoutes';
import scheduleRoutes from './routes/scheduleRoutes';

import mobileProfileRoutes from './routes/mobileProfileRoutes';
import mobileBookingRoutes from './routes/mobileBookingRoutes';
import privateTripRoutes from './routes/privateTripRoutes';
import mobilePrivateTripRoutes from './routes/mobilePrivateTripRoutes';

// Notification
import notificationRoutes from './routes/notificationRoutes';

import { authMiddleware } from './middlewares/authMiddleware';
import { authorizeRoles } from './middlewares/roleMiddleware';
import { errorHandler } from './middlewares/errorHandler';

const app = express();

const allowedOrigins = (
  process.env.FRONTEND_URL || 'http://localhost:3000'
)
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);

// CORS
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        return callback(null, true);
      }

      const normalizedOrigin = origin.replace(/\/$/, '');

      if (allowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
      }

      if (
        process.env.NODE_ENV !== 'production' &&
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalizedOrigin)
      ) {
        return callback(null, true);
      }

      return callback(
        new Error('Origin tidak diizinkan oleh CORS')
      );
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Request Body Parser
// DIPERBAIKI: batas dinaikkan dari 100 KB (bawaan) menjadi 10 MB karena bukti
// pembayaran dikirim sebagai base64 (file 5 MB menjadi sekitar 6,7 MB).
// Batas 5 MB untuk file aslinya dicek di paymentController.
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Akses file upload
app.use(
  '/uploads',
  express.static(path.join(process.cwd(), 'uploads'))
);

// Health Check
app.get('/api/health', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'Marlibu API is running!',
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/promos', promoRoutes);
app.use('/api/refunds', refundRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/routes', routeRoutes);
app.use('/api/settings', settingRoutes);
app.use('/api/transports', transportRoutes);
app.use('/api/schedules', scheduleRoutes);

// Private Trip Admin
app.use('/api/private-trips', privateTripRoutes);

// Mobile Profile
app.use(
  '/api/mobile/profile',
  authMiddleware,
  authorizeRoles('user'),
  mobileProfileRoutes
);

// Mobile Booking History
app.use(
  '/api/mobile/bookings',
  authMiddleware,
  authorizeRoles('user'),
  mobileBookingRoutes
);

// Private Trip Mobile
app.use(
  '/api/mobile/private-trips',
  authMiddleware,
  authorizeRoles('user'),
  mobilePrivateTripRoutes
);

// Notification
app.use('/api/notifications', notificationRoutes);

// 404 Handler
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: 'API endpoint not found!',
  });
});

// DIPERBAIKI: request yang melebihi batas body dijawab 413 dengan pesan jelas
// (sebelumnya jatuh ke errorHandler dan menjadi 500 umum).
app.use(
  (
    err: any,
    _req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (err?.type === 'entity.too.large') {
      res.status(413).json({
        success: false,
        message: 'Ukuran file terlalu besar. Maksimal 5 MB.',
      });
      return;
    }
    next(err);
  }
);

// Global Error Handler
app.use(errorHandler);

export default app;