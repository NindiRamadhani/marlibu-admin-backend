import 'dotenv/config';

import express from 'express';
import path from 'path';
import cors from 'cors';
import multer from 'multer';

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

// AI Assistant (Mobile)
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

// Batas request 10 MB.
// Diperlukan karena bukti pembayaran reguler dikirim dalam bentuk base64.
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
// ASISTEN AI MOBILE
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
    error: any,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    // Detail asli selalu tampil di terminal backend.
    console.error('Server Error:', error);

    // Body JSON/base64 melebihi batas 10 MB
    if (error?.type === 'entity.too.large') {
      res.status(413).json({
        success: false,
        message: 'Ukuran file terlalu besar. Maksimal 5 MB.',
      });
      return;
    }

    // JSON rusak / tidak bisa diparse
    if (error?.type === 'entity.parse.failed') {
      res.status(400).json({
        success: false,
        message: 'Format data yang dikirim tidak valid.',
      });
      return;
    }

    // Error dari multer (ukuran file, nama field salah, dll.)
    if (error instanceof multer.MulterError) {
      res.status(400).json({
        success: false,
        message:
          error.code === 'LIMIT_FILE_SIZE'
            ? 'Ukuran file terlalu besar. Maksimal 5 MB.'
            : `Upload file gagal (${error.code}).`,
      });
      return;
    }

    // Tipe file ditolak oleh fileFilter di uploadMiddleware
    if (
      typeof error?.message === 'string' &&
      error.message.startsWith('Only JPG')
    ) {
      res.status(400).json({
        success: false,
        message: 'Format file harus JPG, PNG, WEBP, atau PDF.',
      });
      return;
    }

    // CORS ditolak
    if (error?.message === 'Origin tidak diizinkan oleh CORS') {
      res.status(403).json({
        success: false,
        message: error.message,
      });
      return;
    }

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
      console.log(`API Mobile AI: http://localhost:${PORT}/api/mobile/ai/chat`);
      console.log('====================================');
    });
  } catch (error) {
    console.error('Gagal menjalankan server:', error);
    process.exit(1);
  }
};

startServer();