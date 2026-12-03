
import { Request, Response } from 'express';
import { BookingModel } from '../models/bookingModel';

// ============================================================
// HELPER AUTENTIKASI
// ============================================================

const getAuthenticatedUserId = (
  req: Request
): number | null => {
  const userId = Number(
    (
      req as Request & {
        user?: { id?: number | string };
      }
    ).user?.id
  );

  return Number.isInteger(userId) && userId > 0
    ? userId
    : null;
};

// ============================================================
// GET RIWAYAT BOOKING REGULER DAN PRIVATE TRIP MILIK USER
// GET /api/mobile/bookings
// ============================================================

export const getMyBookings = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    // 1. Periksa user yang sedang login.
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      res.status(401).json({
        success: false,
        message: 'Token autentikasi diperlukan.',
      });
      return;
    }

    // 2. Ambil riwayat booking berdasarkan user yang login.
    // Data mencakup booking reguler dan private trip.
    const data = await BookingModel.getHistoryByUser(userId);

    // 3. Kirim respons berhasil.
    res.status(200).json({
      success: true,
      message: 'Berhasil mengambil riwayat booking.',
      data,
    });

  } catch (error) {
    console.error(
      'Mobile get booking history error:',
      error
    );

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil riwayat booking.',
    });
  }
};
