import {
  Request,
  Response,
  NextFunction,
  RequestHandler,
} from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';

export interface AuthenticatedUser {
  id: number;
  email: string;
  role: 'admin' | 'staff' | 'user';
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export const authMiddleware: RequestHandler = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      message: 'Token autentikasi diperlukan.',
    });
    return;
  }

  const token = authHeader.slice(7).trim();

  if (!token) {
    res.status(401).json({
      success: false,
      message: 'Token tidak ditemukan.',
    });
    return;
  }

  const jwtSecret = process.env.JWT_SECRET;

  if (!jwtSecret) {
    console.error('AUTH ERROR: JWT_SECRET belum dikonfigurasi.');

    res.status(500).json({
      success: false,
      message: 'JWT_SECRET belum dikonfigurasi.',
    });
    return;
  }

  try {
    const decoded = jwt.verify(token, jwtSecret);

    if (typeof decoded === 'string') {
      res.status(401).json({
        success: false,
        message: 'Payload token tidak valid.',
      });
      return;
    }

    const payload = decoded as JwtPayload;

    const id = Number(payload.id);
    const email = payload.email;
    const role = payload.role;

    if (
      !Number.isInteger(id) ||
      id <= 0 ||
      typeof email !== 'string' ||
      !email ||
      !['admin', 'staff', 'user'].includes(role)
    ) {
      res.status(401).json({
        success: false,
        message: 'Payload token tidak valid.',
      });
      return;
    }

    req.user = {
      id,
      email,
      role: role as AuthenticatedUser['role'],
    };

    next();
  } catch (error) {
    const jwtError = error as Error;

    // Detail error hanya ditampilkan di terminal Backend.
    console.error('JWT VERIFICATION ERROR:', {
      name: jwtError.name,
      message: jwtError.message,
    });

    if (jwtError.name === 'TokenExpiredError') {
      res.status(401).json({
        success: false,
        message: 'Token sudah kedaluwarsa. Silakan login kembali.',
      });
      return;
    }

    if (jwtError.name === 'JsonWebTokenError') {
      res.status(401).json({
        success: false,
        message: 'Token tidak valid. Periksa JWT_SECRET dan sumber token.',
      });
      return;
    }

    res.status(401).json({
      success: false,
      message: 'Gagal memverifikasi token.',
    });
  }
};