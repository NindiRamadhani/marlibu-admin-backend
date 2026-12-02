import { Request, Response } from 'express';
import pool from '../config/db';
import { RefundModel } from '../models/refundModel';
import { NotificationModel } from '../models/notificationModel';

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

// Membuat notifikasi untuk pemilik booking saat status refund berubah.
// Status yang tidak dikenal diabaikan (tidak ada notifikasi).
const notifyRefundStatus = async (
  refundId: number,
  status: string,
  adminNote?: string | null
): Promise<void> => {
  const [rows]: any = await pool.query(
    `SELECT r.refund_amount, b.booking_code, cu.user_id
     FROM refunds r
     JOIN bookings b ON b.id = r.booking_id
     JOIN customers cu ON cu.id = b.customer_id
     WHERE r.id = ?
     LIMIT 1`,
    [refundId]
  );

  // Tidak ada pemilik akun (misalnya pelanggan dibuat admin tanpa akun mobile)
  if (!rows.length || !rows[0].user_id) return;

  const { refund_amount, booking_code, user_id } = rows[0];
  const nominal = `Rp ${Number(refund_amount).toLocaleString('id-ID')}`;
  const catatan = adminNote ? ` Catatan admin: ${adminNote}` : '';

  let title = '';
  let message = '';

  switch (status) {
    case 'approved':
      title = 'Refund Disetujui';
      message = `Pengajuan refund untuk booking ${booking_code} telah disetujui. Dana sebesar ${nominal} akan dikembalikan ke rekening Anda.${catatan}`;
      break;
    case 'rejected':
      title = 'Refund Ditolak';
      message = `Pengajuan refund untuk booking ${booking_code} tidak dapat disetujui.${catatan}`;
      break;
    case 'processed':
      title = 'Dana Refund Telah Dikirim';
      message = `Dana refund sebesar ${nominal} untuk booking ${booking_code} sudah diproses ke rekening Anda.${catatan}`;
      break;
    default:
      return;
  }

  await NotificationModel.create({
    user_id: Number(user_id),
    category: 'Informasi',
    title,
    message,
    action: null, // tanpa tombol "Lihat detail"
    ref_type: 'refund',
    ref_id: refundId,
  });
};

// Memperbarui status refund (PUT /:id - Web Admin)
export const updateRefundStatus = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status, admin_note } = req.body;

    // Status sebelum diubah, supaya notifikasi tidak dobel kalau status yang sama disimpan ulang
    const [before]: any = await pool.query(
      'SELECT status FROM refunds WHERE id = ? LIMIT 1',
      [Number(id)]
    );
    const previousStatus = before.length ? String(before[0].status) : null;

    const result = await RefundModel.updateStatus(Number(id), status, admin_note);

    // Kegagalan notifikasi tidak boleh menggagalkan persetujuan refund
    if (previousStatus !== null && previousStatus !== String(status)) {
      try {
        await notifyRefundStatus(Number(id), String(status), admin_note);
      } catch (notifError) {
        console.error('Gagal membuat notifikasi refund:', notifError);
      }
    }

    res.json({
      success: true,
      message: 'Status refund berhasil diperbarui',
      data: result,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error server saat update status', error });
  }
};