import 'dotenv/config';

import express from 'express';
import cors from 'cors';

import { testDbConnection } from './config/db';

// Import Routes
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

// <-- BARU: route & middleware untuk user mobile
import mobileProfileRoutes from './routes/mobileProfileRoutes';
import { authMiddleware } from './middlewares/authMiddleware';
import { authorizeRoles } from './middlewares/roleMiddleware';

// Privat trip
import privateTripRoutes from './routes/privateTripRoutes';
import mobilePrivateTripRoutes from './routes/mobilePrivateTripRoutes';

// <-- BARU (notifikasi)
import notificationRoutes from './routes/notificationRoutes';

const app = express();

// <-- BARU: daftar origin yang diizinkan (admin frontend + Flutter web saat development)
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim());

// Middleware CORS
app.use(
  cors({
    origin: (origin, callback) => {
      // Aplikasi mobile native tidak mengirim header Origin
      if (!origin) return callback(null, true);

      if (allowedOrigins.includes(origin)) return callback(null, true);

      // Saat development, izinkan Flutter web (port localhost acak)
      if (
        process.env.NODE_ENV !== 'production' &&
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
      ) {
        return callback(null, true);
      }

      return callback(new Error('Origin tidak diizinkan oleh CORS'));
    },
    credentials: true,
  })
);

// Middleware Request
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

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

// Privat trip (admin)
app.use('/api/private-trips', privateTripRoutes);

// <-- BARU: route khusus user aplikasi mobile (hanya role 'user')
app.use(
  '/api/mobile/profile',
  authMiddleware,
  authorizeRoles('user'),
  mobileProfileRoutes
);

// Privat trip (mobile)
app.use(
  '/api/mobile/private-trips',
  authMiddleware,
  authorizeRoles('user'),
  mobilePrivateTripRoutes
);

// <-- BARU (notifikasi): pemeriksaan token sudah ada di dalam notificationRoutes
app.use('/api/notifications', notificationRoutes);

// Health Check
app.get('/api/health', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'Marlibu Travel API berjalan.',
  });
});

// Handle Route Not Found
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: 'Endpoint API tidak ditemukan.',
  });
});

// Global Error Handler
app.use(
  (
    error: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error('Server Error:', error);

    res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan pada server.',
    });
  }
);

// Port Server
const PORT = Number(process.env.PORT || 5001);

// Start Server
const startServer = async () => {
  try {
    await testDbConnection();

    app.listen(PORT, () => {
      console.log(`Server berjalan di http://localhost:${PORT}`);
      console.log('API Transport: http://localhost:' + PORT + '/api/transports');
    });
  } catch (error) {
    console.error('Gagal menjalankan server:', error);
    process.exit(1);
  }
};

startServer();