import 'dotenv/config';

import express from 'express';
import path from 'path';
import cors from 'cors';

import { testDbConnection } from './config/db';

// Routes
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

// Mobile
import mobileProfileRoutes from './routes/mobileProfileRoutes';
import mobileBookingRoutes from './routes/mobileBookingRoutes';
import { authMiddleware } from './middlewares/authMiddleware';
import { authorizeRoles } from './middlewares/roleMiddleware';

// Private Trip
import privateTripRoutes from './routes/privateTripRoutes';
import mobilePrivateTripRoutes from './routes/mobilePrivateTripRoutes';

// Notification
import notificationRoutes from './routes/notificationRoutes';

// BARU (AI): asisten AI untuk aplikasi mobile
import aiRoutes from './routes/aiRoutes';

const app = express();

// ======================================================
// CORS CONFIGURATION
// ======================================================

const allowedOrigins = (
  process.env.FRONTEND_URL || 'http://localhost:3000'
)
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Aplikasi mobile native tidak mengirim Origin.
      if (!origin) {
        return callback(null, true);
      }

      const normalizedOrigin = origin.replace(/\/$/, '');

      if (allowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
      }

      // Izinkan localhost saat development.
      if (
        process.env.NODE_ENV !== 'production' &&
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalizedOrigin)
      ) {
        return callback(null, true);
      }

      console.error('CORS blocked origin:', origin);

      return callback(
        new Error('Origin tidak diizinkan oleh CORS')
      );
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// ======================================================
// REQUEST BODY PARSER
// ======================================================

// DIPERBAIKI: batas request dinaikkan menjadi 10 MB.
// Diperlukan karena bukti pembayaran dikirim dalam bentuk base64.
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ======================================================
// STATIC FILE UPLOAD
// ======================================================

app.use(
  '/uploads',
  express.static(path.join(process.cwd(), 'uploads'))
);

// ======================================================
// API ROUTES
// ======================================================

app.use('/api/auth', authRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/dashboard', dashboardRoutes);

// PAYMENT
app.use('/api/payments', paymentRoutes);

app.use('/api/promos', promoRoutes);
app.use('/api/refunds', refundRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/routes', routeRoutes);
app.use('/api/settings', settingRoutes);
app.use('/api/transports', transportRoutes);
app.use('/api/schedules', scheduleRoutes);

// ======================================================
// PRIVATE TRIP ADMIN
// ======================================================

app.use('/api/private-trips', privateTripRoutes);

// ======================================================
// MOBILE PROFILE
// ======================================================

app.use(
  '/api/mobile/profile',
  authMiddleware,
  authorizeRoles('user'),
  mobileProfileRoutes
);

// ======================================================
// MOBILE BOOKING HISTORY (reguler + private trip)
// ======================================================

app.use(
  '/api/mobile/bookings',
  authMiddleware,
  authorizeRoles('user'),
  mobileBookingRoutes
);

// ======================================================
// PRIVATE TRIP MOBILE
// ======================================================

app.use(
  '/api/mobile/private-trips',
  authMiddleware,
  authorizeRoles('user'),
  mobilePrivateTripRoutes
);

// ======================================================
// BARU (AI): ASISTEN AI MOBILE
// Hanya pengguna mobile yang sudah login (role 'user').
// ======================================================

app.use(
  '/api/mobile/ai',
  authMiddleware,
  authorizeRoles('user'),
  aiRoutes
);

// ======================================================
// NOTIFICATION
// ======================================================

app.use('/api/notifications', notificationRoutes);

// ======================================================
// HEALTH CHECK
// ======================================================

app.get('/api/health', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'Marlibu Travel API berjalan.',
  });
});

// ======================================================
// 404 HANDLER
// ======================================================

app.use((req, res) => {
  console.warn(`404 Not Found: ${req.method} ${req.originalUrl}`);

  res.status(404).json({
    success: false,
    message: 'Endpoint API tidak ditemukan.',
  });
});

// ======================================================
// GLOBAL ERROR HANDLER
// ======================================================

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

// ======================================================
// PORT
// ======================================================

const PORT = Number(process.env.PORT || 5001);

// ======================================================
// START SERVER
// ======================================================

const startServer = async () => {
  try {
    await testDbConnection();

    app.listen(PORT, '0.0.0.0', () => {
      console.log('====================================');
      console.log('MARLIBU TRAVEL BACKEND');
      console.log('====================================');
      console.log(`Server berjalan di http://localhost:${PORT}`);
      console.log(`API Health: http://localhost:${PORT}/api/health`);
      console.log(`API Transport: http://localhost:${PORT}/api/transports`);
      console.log(`API Payment: http://localhost:${PORT}/api/payments`);
      console.log(`API Mobile Bookings: http://localhost:${PORT}/api/mobile/bookings`);
      console.log(`API Mobile AI: http://localhost:${PORT}/api/mobile/ai/chat`); // BARU (AI)
      console.log('====================================');
    });
  } catch (error) {
    console.error('Gagal menjalankan server:', error);
    process.exit(1);
  }
};

startServer();