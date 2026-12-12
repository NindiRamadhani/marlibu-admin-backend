import { Request, Response } from 'express';
import pool from '../config/db';
import { PaymentModel } from '../models/paymentModel';
import { NotificationModel } from '../models/notificationModel'; // BARU

const allowedStatuses = ['pending', 'verified', 'rejected'];

const allowedMethods = [
  'bank_transfer',
  'cash',
  'qris',
  'e_wallet',
  'credit_card',
  'other',
];

// DIPERBAIKI: batas ukuran bukti pembayaran 5 MB
const MAX_PROOF_BYTES = 5 * 1024 * 1024;

// Memperkirakan ukuran file asli dari string base64 / data URL.
function estimateProofBytes(value: string): number {
  const commaIdx = value.indexOf(',');
  const base64 =
    value.startsWith('data:') && commaIdx >= 0
      ? value.slice(commaIdx + 1)
      : value;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

// BARU: mencari user (akun login) pemilik booking.
// Cocokkan lewat customers.user_id, lalu cadangan lewat email customer.
async function findBookingOwnerUserId(
  bookingId: number
): Promise<number | null> {
  const [rows]: any = await pool.query(
    `SELECT c.user_id, c.email
     FROM bookings b
     LEFT JOIN customers c ON c.id = b.customer_id
     WHERE b.id = ?
     LIMIT 1`,
    [bookingId]
  );

  if (!Array.isArray(rows) || rows.length === 0) return null;

  const userId = Number(rows[0].user_id ?? 0);
  if (userId > 0) return userId;

  const email = String(rows[0].email ?? '').trim();
  if (!email) return null;

  const [userRows]: any = await pool.query(
    `SELECT id FROM users WHERE email = ? LIMIT 1`,
    [email]
  );

  if (Array.isArray(userRows) && userRows.length > 0) {
    const id = Number(userRows[0].id);
    return id > 0 ? id : null;
  }

  return null;
}

// BARU: mengirim notifikasi hasil verifikasi pembayaran ke penumpang.
// Dibungkus try/catch supaya kegagalan notifikasi tidak menggagalkan
// proses acc/tolak yang sudah berhasil.
async function notifyPaymentResult(
  bookingId: number,
  bookingCode: string | null | undefined,
  status: 'verified' | 'rejected',
  adminNote: string | null
): Promise<void> {
  try {
    const userId = await findBookingOwnerUserId(bookingId);

    if (!userId) {
      console.warn(
        `Notifikasi pembayaran dilewati: user pemilik booking ${bookingId} tidak ditemukan`
      );
      return;
    }

    const kode = bookingCode ? ` ${bookingCode}` : '';

    if (status === 'verified') {
      await NotificationModel.create({
        user_id: userId,
        category: 'Informasi',
        title: 'Pembayaran Dikonfirmasi',
        message: `Pembayaran untuk booking${kode} sudah dikonfirmasi admin. Pesananmu berhasil, selamat menikmati perjalanan!`,
        ref_type: 'booking',
        ref_id: bookingId,
      });
      return;
    }

    await NotificationModel.create({
      user_id: userId,
      category: 'Informasi',
      title: 'Pembayaran Ditolak',
      message: adminNote
        ? `Pembayaran untuk booking${kode} ditolak admin. Alasan: ${adminNote}`
        : `Pembayaran untuk booking${kode} ditolak admin. Silakan unggah ulang bukti pembayaran yang valid.`,
      ref_type: 'booking',
      ref_id: bookingId,
    });
  } catch (error) {
    console.error('Gagal membuat notifikasi pembayaran:', error);
  }
}

export const getAllPayments = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const payments = await PaymentModel.getAll();

    res.status(200).json({
      success: true,
      message: 'Daftar pembayaran berhasil diambil',
      data: payments,
    });
  } catch (error) {
    console.error('Get payments error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil daftar pembayaran',
    });
  }
};

export const getPaymentById = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({
        success: false,
        message: 'ID pembayaran tidak valid',
      });
      return;
    }

    const payment = await PaymentModel.getById(id);

    if (!payment) {
      res.status(404).json({
        success: false,
        message: 'Pembayaran tidak ditemukan',
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: 'Detail pembayaran berhasil diambil',
      data: payment,
    });
  } catch (error) {
    console.error('Get payment detail error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil detail pembayaran',
    });
  }
};

// Membuat pembayaran baru atau memperbarui pembayaran pending yang sudah ada
export const createPayment = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const {
      payment_code,
      booking_id,
      payment_method,
      amount,
      payment_date,
      proof_url,
      transaction_reference,
    } = req.body;

    if (
      typeof payment_code !== 'string' ||
      !payment_code.trim() ||
      !Number.isInteger(Number(booking_id)) ||
      Number(booking_id) <= 0 ||
      !allowedMethods.includes(payment_method) ||
      !Number.isFinite(Number(amount)) ||
      Number(amount) <= 0
    ) {
      res.status(400).json({
        success: false,
        message: 'Data pembayaran tidak valid',
      });
      return;
    }

    if (
      (proof_url !== undefined &&
        proof_url !== null &&
        typeof proof_url !== 'string') ||
      (transaction_reference !== undefined &&
        transaction_reference !== null &&
        typeof transaction_reference !== 'string')
    ) {
      res.status(400).json({
        success: false,
        message: 'Bukti atau referensi transaksi tidak valid',
      });
      return;
    }

    // DIPERBAIKI: tolak bukti pembayaran yang lebih dari 5 MB
    if (
      typeof proof_url === 'string' &&
      estimateProofBytes(proof_url) > MAX_PROOF_BYTES
    ) {
      res.status(413).json({
        success: false,
        message: 'Ukuran bukti pembayaran maksimal 5 MB',
      });
      return;
    }

    const paymentId = await PaymentModel.create({
      payment_code: payment_code.trim(),
      booking_id: Number(booking_id),
      payment_method,
      amount: Number(amount),
      payment_date: payment_date ?? null,
      proof_url: proof_url ?? null,
      transaction_reference: transaction_reference ?? null,
    });

    res.status(201).json({
      success: true,
      message: 'Pembayaran berhasil dibuat',
      data: {
        id: paymentId,
      },
    });
  } catch (error) {
    console.error('Create payment error:', error);

    if (error instanceof Error) {
      if (error.message === 'BOOKING_NOT_FOUND') {
        res.status(404).json({
          success: false,
          message: 'Booking tidak ditemukan',
        });
        return;
      }

      if (error.message === 'PAYMENT_ALREADY_EXISTS') {
        try {
          const bookingIdNum = Number(req.body.booking_id);
          const [rows]: any = await pool.query(
            `SELECT id, status FROM payments WHERE booking_id = ? ORDER BY id DESC LIMIT 1`,
            [bookingIdNum]
          );

          if (Array.isArray(rows) && rows.length > 0) {
            const existing = rows[0];
            if (existing.status !== 'verified') {
              await pool.query(
                `UPDATE payments
                 SET payment_code = ?,
                     payment_method = ?,
                     amount = ?,
                     payment_date = COALESCE(?, NOW()),
                     proof_url = ?,
                     transaction_reference = ?,
                     status = 'pending'
                 WHERE id = ?`,
                [
                  String(req.body.payment_code).trim(),
                  req.body.payment_method,
                  Number(req.body.amount),
                  req.body.payment_date ?? null,
                  req.body.proof_url ?? null,
                  req.body.transaction_reference ?? null,
                  existing.id,
                ]
              );

              res.status(200).json({
                success: true,
                message: 'Bukti pembayaran berhasil diperbarui',
                data: {
                  id: existing.id,
                },
              });
              return;
            }
          }
        } catch (dbErr) {
          console.error('Update existing payment fallback error:', dbErr);
        }

        res.status(409).json({
          success: false,
          message: 'Booking sudah memiliki pembayaran aktif',
        });
        return;
      }

      if (error.message === 'PAYMENT_AMOUNT_MISMATCH') {
        res.status(400).json({
          success: false,
          message: 'Jumlah pembayaran tidak sesuai total booking',
        });
        return;
      }
    }

    res.status(500).json({
      success: false,
      message: 'Gagal membuat pembayaran',
    });
  }
};

export const updatePaymentStatus = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const { status, adminNote } = req.body;

    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({
        success: false,
        message: 'ID pembayaran tidak valid',
      });
      return;
    }

    if (!allowedStatuses.includes(status)) {
      res.status(400).json({
        success: false,
        message: 'Status harus pending, verified, atau rejected',
      });
      return;
    }

    if (
      adminNote !== undefined &&
      (typeof adminNote !== 'string' || adminNote.length > 1000)
    ) {
      res.status(400).json({
        success: false,
        message: 'Catatan admin tidak valid',
      });
      return;
    }

    const payment = await PaymentModel.getById(id);

    if (!payment) {
      res.status(404).json({
        success: false,
        message: 'Pembayaran tidak ditemukan',
      });
      return;
    }

    if (payment.status !== 'pending') {
      res.status(409).json({
        success: false,
        message: 'Pembayaran ini sudah diproses',
      });
      return;
    }

    const updated = await PaymentModel.updateStatus(
      id,
      status as 'pending' | 'verified' | 'rejected',
      req.user?.id,
      adminNote?.trim() || null
    );

    if (!updated) {
      res.status(409).json({
        success: false,
        message: 'Pembayaran gagal diperbarui',
      });
      return;
    }

    if (status === 'verified' && payment.booking_id) {
      await pool.query(
        'UPDATE bookings SET booking_status = ? WHERE id = ?',
        ['confirmed', payment.booking_id]
      );
    }

    // BARU: kirim notifikasi ke penumpang saat pembayaran di-acc atau ditolak.
    // Tidak di-await agar respons ke admin tidak tertunda, dan kegagalannya
    // tidak mempengaruhi hasil acc.
    if (
      (status === 'verified' || status === 'rejected') &&
      payment.booking_id
    ) {
      void notifyPaymentResult(
        payment.booking_id,
        payment.booking_code,
        status,
        adminNote?.trim() || null
      );
    }

    res.status(200).json({
      success: true,
      message: 'Status pembayaran berhasil diperbarui',
    });
  } catch (error) {
    console.error('Update payment status error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal memperbarui status pembayaran',
    });
  }
};