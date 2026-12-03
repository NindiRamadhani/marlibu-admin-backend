
import { Request, Response } from 'express';
import pool from '../config/db';

const getUserId = (req: Request): number | null => {
  const id = Number(req.user?.id);

  return Number.isInteger(id) && id > 0 ? id : null;
};

const methodMap: Record<string, string> = {
  qris: 'qris',
  dana: 'e_wallet',
  e_wallet: 'e_wallet',
  'transfer bank': 'bank_transfer',
  bank_transfer: 'bank_transfer',
  cash: 'cash',
  credit_card: 'credit_card',
  other: 'other',
};

/**
 * POST /api/mobile/private-trips/bookings/:bookingCode/payment-proof
 * Upload bukti pembayaran Private Trip dari Flutter.
 */
export const uploadPrivateTripPaymentProof = async (
  req: Request,
  res: Response
): Promise<void> => {
  let conn;

  try {
    const userId = getUserId(req);

    if (!userId) {
      res.status(401).json({
        success: false,
        message: 'Token pengguna tidak valid.',
      });
      return;
    }

    const bookingCode = String(
      req.params.bookingCode ?? ''
    ).trim();

    if (!bookingCode) {
      res.status(400).json({
        success: false,
        message: 'Kode booking wajib diisi.',
      });
      return;
    }

    if (!req.file) {
      res.status(400).json({
        success: false,
        message: 'File bukti pembayaran wajib diunggah.',
      });
      return;
    }

    const rawMethod = String(
      req.body.payment_method ?? ''
    ).trim().toLowerCase();

    const paymentMethod = methodMap[rawMethod];

    if (!paymentMethod) {
      res.status(400).json({
        success: false,
        message: 'Metode pembayaran tidak valid.',
      });
      return;
    }

    const proofUrl = `/uploads/${req.file.filename}`;

    const reference =
      String(
        req.body.transaction_reference ?? ''
      ).trim() || null;

    conn = await pool.getConnection();

    await conn.beginTransaction();

    // 1. Cari booking dan pastikan milik pengguna login.
    const [bookingRows]: any = await conn.query(
      `SELECT
         b.id AS booking_id,
         b.booking_code,
         b.booking_type,
         b.booking_status,
         b.total_amount,
         c.user_id
       FROM bookings b
       INNER JOIN customers c
         ON c.id = b.customer_id
       WHERE b.booking_code = ?
         AND b.booking_type = 'private'
         AND (
           b.created_by = ?
           OR c.user_id = ?
         )
       LIMIT 1
       FOR UPDATE`,
      [bookingCode, userId, userId]
    );

    if (
      !Array.isArray(bookingRows) ||
      bookingRows.length === 0
    ) {
      await conn.rollback();

      res.status(404).json({
        success: false,
        message:
          'Booking Private Trip tidak ditemukan atau bukan milik akun ini.',
      });
      return;
    }

    const booking = bookingRows[0];

    // 2. Periksa status booking.
    if (
      booking.booking_status === 'cancelled' ||
      booking.booking_status === 'refunded'
    ) {
      await conn.rollback();

      res.status(409).json({
        success: false,
        message: 'Booking sudah dibatalkan atau direfund.',
      });
      return;
    }

    // 3. Validasi total pembayaran.
    const amount = Number(booking.total_amount);

    if (!Number.isFinite(amount) || amount <= 0) {
      await conn.rollback();

      res.status(400).json({
        success: false,
        message: 'Total pembayaran booking tidak valid.',
      });
      return;
    }

    // 4. Cari pembayaran terbaru.
    const [paymentRows]: any = await conn.query(
      `SELECT
         id,
         payment_code,
         status
       FROM payments
       WHERE booking_id = ?
       ORDER BY id DESC
       LIMIT 1
       FOR UPDATE`,
      [Number(booking.booking_id)]
    );

    let paymentId: number;
    let paymentCode: string;

    // 5. Update pembayaran jika sudah tersedia.
    if (
      Array.isArray(paymentRows) &&
      paymentRows.length > 0
    ) {
      const existingPayment = paymentRows[0];

      if (existingPayment.status === 'verified') {
        await conn.rollback();

        res.status(409).json({
          success: false,
          message:
            'Pembayaran sudah diverifikasi oleh admin.',
        });
        return;
      }

      paymentId = Number(existingPayment.id);
      paymentCode = existingPayment.payment_code;

      await conn.query(
        `UPDATE payments
         SET
           payment_method = ?,
           amount = ?,
           payment_date = NOW(),
           proof_url = ?,
           transaction_reference = ?,
           status = 'pending',
           verified_by = NULL,
           verified_at = NULL,
           admin_note = NULL
         WHERE id = ?
           AND status <> 'verified'`,
        [
          paymentMethod,
          amount,
          proofUrl,
          reference,
          paymentId,
        ]
      );

    } else {
      // 6. Buat pembayaran jika belum tersedia.
      paymentCode =
        `PAY-${booking.booking_code}-${Date.now()}`;

      const [insertResult]: any = await conn.query(
        `INSERT INTO payments (
           payment_code,
           booking_id,
           payment_method,
           amount,
           payment_date,
           proof_url,
           transaction_reference,
           status
         )
         VALUES (?, ?, ?, ?, NOW(), ?, ?, 'pending')`,
        [
          paymentCode,
          Number(booking.booking_id),
          paymentMethod,
          amount,
          proofUrl,
          reference,
        ]
      );

      paymentId = Number(insertResult.insertId);
    }

    // 7. Simpan transaksi.
    await conn.commit();

    // 8. Kirim respons ke Flutter.
    res.status(200).json({
      success: true,
      message:
        'Bukti pembayaran Private Trip berhasil dikirim dan menunggu verifikasi admin.',
      data: {
        booking_code: booking.booking_code,
        payment_id: paymentId,
        payment_code: paymentCode,
        payment_method: paymentMethod,
        amount: amount,
        payment_status: 'pending',
        proof_url: proofUrl,
      },
    });

  } catch (error) {
    if (conn) {
      try {
        await conn.rollback();
      } catch (rollbackError) {
        console.error('Rollback error:', rollbackError);
      }
    }

    console.error(
      'Upload Private Trip payment proof error:',
      error
    );

    res.status(500).json({
      success: false,
      message: 'Gagal mengirim bukti pembayaran.',
    });

  } finally {
    if (conn) {
      conn.release();
    }
  }
};

/**
 * GET /api/mobile/private-trips/bookings/:bookingCode/payment-status
 * Mengambil status pembayaran Private Trip.
 */
export const getPrivateTripPaymentStatus = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const userId = getUserId(req);

    if (!userId) {
      res.status(401).json({
        success: false,
        message: 'Token pengguna tidak valid.',
      });
      return;
    }

    const bookingCode = String(
      req.params.bookingCode ?? ''
    ).trim();

    if (!bookingCode) {
      res.status(400).json({
        success: false,
        message: 'Kode booking wajib diisi.',
      });
      return;
    }

    // 1. Ambil booking dan pembayaran terbaru.
    const [rows]: any = await pool.query(
      `SELECT
         b.id AS booking_id,
         b.booking_code,
         b.booking_status,
         b.total_amount,

         p.id AS payment_id,
         p.payment_code,
         p.payment_method,
         p.amount,
         p.payment_date,
         p.status AS payment_status,
         p.proof_url,
         p.transaction_reference,
         p.admin_note

       FROM bookings b

       INNER JOIN customers c
         ON c.id = b.customer_id

       LEFT JOIN payments p
         ON p.id = (
           SELECT p2.id
           FROM payments p2
           WHERE p2.booking_id = b.id
           ORDER BY p2.id DESC
           LIMIT 1
         )

       WHERE b.booking_code = ?
         AND b.booking_type = 'private'
         AND (
           b.created_by = ?
           OR c.user_id = ?
         )

       LIMIT 1`,
      [bookingCode, userId, userId]
    );

    if (!Array.isArray(rows) || rows.length === 0) {
      res.status(404).json({
        success: false,
        message:
          'Booking Private Trip tidak ditemukan.',
      });
      return;
    }

    const booking = rows[0];

    // 2. Periksa apakah pembayaran tersedia.
    if (!booking.payment_id) {
      res.status(404).json({
        success: false,
        message: 'Data pembayaran belum tersedia.',
      });
      return;
    }

    // 3. Kirim status pembayaran.
    res.status(200).json({
      success: true,
      message:
        'Status pembayaran berhasil diambil.',
      data: booking,
    });

  } catch (error) {
    console.error(
      'Get Private Trip payment status error:',
      error
    );

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil status pembayaran.',
    });
  }
};
