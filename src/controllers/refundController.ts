import { Request, Response } from 'express';
import pool from '../config/db';
import { RefundModel } from '../models/refundModel';

// Mengambil semua data refund (GET - Web Admin)
export const getAllRefunds = async (req: Request, res: Response) => {
  try {
    const refunds = await RefundModel.getAll();
    res.json({ success: true, message: 'Daftar refund berhasil diambil', data: refunds });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error server', error });
  }
};

// Membuat/Mengajukan refund baru (POST - Web Admin)
export const createRefund = async (req: Request, res: Response) => {
  try {
    const result = await RefundModel.create(req.body);
    res.status(201).json({
      success: true,
      message: 'Refund berhasil diajukan',
      data: result,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error server', error });
  }
};

// Pengajuan refund dari aplikasi mobile (POST /api/refunds/mobile)
export const createMobileRefund = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const kodeBooking = String(req.body.kode_booking ?? req.body.booking_code ?? '').trim().toUpperCase();
    const nomorTelepon = String(req.body.nomor_telepon ?? '').trim();
    const alasan = String(req.body.alasan ?? '').trim();
    const penjelasan = String(req.body.penjelasan ?? '').trim();
    const metode = String(req.body.metode ?? '').trim();
    const nomorRekening = String(req.body.nomor_rekening ?? '').trim();

    if (!kodeBooking || !nomorTelepon || !alasan || !metode || !nomorRekening) {
      res.status(400).json({
        success: false,
        message: 'Kode booking, nomor telepon, alasan, metode, dan nomor rekening wajib diisi.',
      });
      return;
    }

    // 1. Cari data booking berdasarkan booking_code
    const [bookingRows]: any = await pool.query(
      'SELECT * FROM bookings WHERE UPPER(booking_code) = ? LIMIT 1',
      [kodeBooking]
    );

    if (!bookingRows.length) {
      res.status(404).json({
        success: false,
        message: `Kode booking "${kodeBooking}" tidak ditemukan.`,
      });
      return;
    }

    const booking = bookingRows[0];
    const bookingId = Number(booking.id);

    // 2. Pastikan booking ini belum pernah diajukan refund (yang masih aktif/disetujui)
    const [existingRefund]: any = await pool.query(
      "SELECT id, status FROM refunds WHERE booking_id = ? AND status IN ('pending', 'approved', 'processed') LIMIT 1",
      [bookingId]
    );

    if (existingRefund.length) {
      res.status(409).json({
        success: false,
        message: 'Pengajuan refund untuk kode booking ini sudah ada dan sedang diproses.',
      });
      return;
    }

    // 3. Ambil payment_id jika sudah ada pembayaran untuk booking ini
    const [paymentRows]: any = await pool.query(
      'SELECT id, amount FROM payments WHERE booking_id = ? ORDER BY id DESC LIMIT 1',
      [bookingId]
    );
    const paymentId = paymentRows.length ? Number(paymentRows[0].id) : null;

    // 4. Hitung nominal pengembalian (75% dari harga tiket, potongan admin 25%)
    const requestedAmount = Number(
      booking.total_price ?? booking.total_amount ?? paymentRows[0]?.amount ?? 0
    );
    const deductionAmount = Math.round(requestedAmount * 0.25);
    const refundAmount = requestedAmount - deductionAmount;

    // Gabungkan alasan & penjelasan tambahan
    const combinedReason = penjelasan ? `${alasan} - ${penjelasan}` : alasan;

    // Ambil nama pemilik akun dari tabel users jika login memakai token
    let accountHolderName = booking.customer_name || null;
    if (userId) {
      const [userRows]: any = await pool.query(
        'SELECT name FROM users WHERE id = ? LIMIT 1',
        [userId]
      );
      if (userRows.length && userRows[0].name) {
        accountHolderName = userRows[0].name;
      }
    }

    const refundCode = `REF-${Date.now()}`;

    const result: any = await RefundModel.create({
      refund_code: refundCode,
      booking_id: bookingId,
      payment_id: paymentId,
      requested_amount: requestedAmount,
      deduction_amount: deductionAmount,
      refund_amount: refundAmount,
      reason: `${combinedReason} (Telp: ${nomorTelepon})`,
      bank_name: metode,
      bank_account_number: nomorRekening,
      bank_account_name: accountHolderName,
      status: 'pending',
    });

    res.status(201).json({
      success: true,
      message: 'Pengajuan refund berhasil dikirim.',
      data: {
        id: result.insertId,
        refund_code: refundCode,
        booking_code: kodeBooking,
        requested_amount: requestedAmount,
        deduction_amount: deductionAmount,
        refund_amount: refundAmount,
        bank_name: metode,
        bank_account_number: nomorRekening,
        status: 'pending',
      },
    });
  } catch (error) {
    console.error('Create mobile refund error:', error);
    res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan server saat mengajukan refund.',
    });
  }
};

// Memperbarui status refund (PUT /:id - Web Admin)
export const updateRefundStatus = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status, admin_note } = req.body;

    const result = await RefundModel.updateStatus(Number(id), status, admin_note);

    res.json({
      success: true,
      message: 'Status refund berhasil diperbarui',
      data: result,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error server saat update status', error });
  }
};