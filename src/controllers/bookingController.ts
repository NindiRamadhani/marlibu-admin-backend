
import { Request, Response } from 'express';
import pool from '../config/db';
import { BookingModel } from '../models/bookingModel';

const allowedStatuses = [
  'pending',
  'confirmed',
  'cancelled',
  'completed',
  'refunded',
];

async function resolveCustomerId(
  req: Request,
  authUser: any
): Promise<number | null> {
  const explicitId = Number(req.body.customer_id ?? req.body.customerId ?? 0);
  if (explicitId > 0) return explicitId;

  const authUserId = Number(authUser.id ?? 0) || null;
  const userEmail = String(authUser.email ?? '').trim();
  const accountName = String(
    authUser.name ??
      (userEmail ? userEmail.split('@')[0] : 'Pelanggan')
  ).trim();
  const accountPhone = String(authUser.phone ?? '').trim();

  const [existingRows]: any = await pool.query(
    `SELECT id FROM customers
     WHERE (? IS NOT NULL AND user_id = ?)
        OR (? != '' AND email = ?)
        OR (? != '' AND phone = ?)
     LIMIT 1`,
    [authUserId, authUserId, userEmail, userEmail, accountPhone, accountPhone]
  );

  if (Array.isArray(existingRows) && existingRows.length > 0) {
    const existingId = Number(existingRows[0].id);

    // Hubungkan customer lama ke akun yang login.
    if (authUserId) {
      await pool.query(
        `UPDATE customers SET user_id = ? WHERE id = ? AND user_id IS NULL`,
        [authUserId, existingId]
      );
    }

    return existingId;
  }

  const [insertResult]: any = await pool.query(
    `INSERT INTO customers (user_id, name, email, phone) VALUES (?, ?, ?, ?)`,
    [
      authUserId,
      accountName || 'Pelanggan',
      userEmail || null,
      accountPhone || null,
    ]
  );

  return insertResult?.insertId ? Number(insertResult.insertId) : null;
}

// Mengambil semua data booking
export const getAllBookings = async (req: Request, res: Response) => {
  try {
    const bookings = await BookingModel.getAll();

    res.status(200).json({
      success: true,
      message: 'Daftar booking berhasil diambil',
      data: bookings,
    });
  } catch (error) {
    console.error('Gagal mengambil booking:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil daftar booking',
    });
  }
};

// Mengambil detail booking berdasarkan kode booking
export const getBookingById = async (req: Request, res: Response) => {
  try {
    const bookingCode = String(req.params.bookingCode ?? '').trim();

    if (!bookingCode) {
      res.status(400).json({
        success: false,
        message: 'Kode booking harus diisi',
      });
      return;
    }

    const booking = await BookingModel.getByBookingCode(bookingCode);

    if (!booking) {
      res.status(404).json({
        success: false,
        message: 'Booking tidak ditemukan',
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: 'Detail booking berhasil diambil',
      data: booking,
    });
  } catch (error) {
    console.error('Gagal mengambil detail booking:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil detail booking',
    });
  }
};

// Menambahkan data booking baru
export const createBooking = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user ?? {};
    const resolvedCustomerId = await resolveCustomerId(req, authUser);

    const scheduleId = req.body.schedule_id ?? req.body.scheduleId;

    const passengerName = String(
      req.body.passenger_name ?? req.body.customer_name ?? ''
    ).trim();

    const passengerPhone = String(
      req.body.passenger_phone ?? req.body.customer_phone ?? ''
    ).trim();

    // DIPERBAIKI: menerima berbagai nama properti dari aplikasi mobile.
    const pickupAddress = String(
      req.body.pickup_address ??
      req.body.pickupAddress ??
      req.body.alamat_penjemputan ??
      req.body.alamatPenjemputan ??
      ''
    ).trim();

    const passengerCount =
      req.body.passenger_count !== undefined
        ? Number(req.body.passenger_count)
        : Array.isArray(req.body.seats) && req.body.seats.length > 0
          ? req.body.seats.length
          : 1;

    const totalAmountRaw =
      req.body.total_amount !== undefined
        ? Number(req.body.total_amount)
        : req.body.total_price !== undefined
          ? Number(req.body.total_price)
          : undefined;

    const discountRaw =
      req.body.discount_amount !== undefined
        ? Number(req.body.discount_amount)
        : req.body.discount !== undefined
          ? Number(req.body.discount)
          : 0;

    const subtotalRaw =
      req.body.subtotal !== undefined
        ? Number(req.body.subtotal)
        : totalAmountRaw !== undefined && !Number.isNaN(totalAmountRaw)
          ? totalAmountRaw + (Number.isNaN(discountRaw) ? 0 : discountRaw)
          : undefined;

    const ticketPriceRaw =
      req.body.ticket_price !== undefined
        ? Number(req.body.ticket_price)
        : subtotalRaw !== undefined &&
            !Number.isNaN(subtotalRaw) &&
            passengerCount > 0
          ? Math.round(subtotalRaw / passengerCount)
          : undefined;

    if (
      !resolvedCustomerId ||
      !scheduleId ||
      ticketPriceRaw === undefined ||
      Number.isNaN(ticketPriceRaw) ||
      subtotalRaw === undefined ||
      Number.isNaN(subtotalRaw) ||
      totalAmountRaw === undefined ||
      Number.isNaN(totalAmountRaw)
    ) {
      res.status(400).json({
        success: false,
        message: 'Data booking wajib belum lengkap',
      });
      return;
    }

    const bookingCodeToUse =
      typeof req.body.booking_code === 'string' &&
      req.body.booking_code.trim() !== ''
        ? req.body.booking_code.trim()
        : `BK-${Date.now()}`;

    const rawStatus =
      typeof req.body.booking_status === 'string' &&
      req.body.booking_status.trim() !== ''
        ? req.body.booking_status.trim().toLowerCase()
        : typeof req.body.status === 'string' && req.body.status.trim() !== ''
          ? req.body.status.trim().toLowerCase()
          : 'pending';

    const statusToUse = rawStatus === 'menunggu' ? 'pending' : rawStatus;

    if (!allowedStatuses.includes(statusToUse)) {
      res.status(400).json({
        success: false,
        message: 'Status booking tidak valid',
      });
      return;
    }

    const detailCatatan = [
      passengerName ? `Penumpang: ${passengerName}` : null,
      passengerPhone ? `HP: ${passengerPhone}` : null,
      pickupAddress ? `Alamat Jemput: ${pickupAddress}` : null,
      (req.body.pickup_location ?? req.body.pickupLocation)
        ? `Jemput: ${req.body.pickup_location ?? req.body.pickupLocation}`
        : null,
      (req.body.dropoff_location ?? req.body.dropoffLocation)
        ? `Antar: ${req.body.dropoff_location ?? req.body.dropoffLocation}`
        : null,
      req.body.seat_number ? `Kursi: ${req.body.seat_number}` : null,
      req.body.promo_code ? `Promo: ${req.body.promo_code}` : null,
    ]
      .filter(Boolean)
      .join(' | ');

    let notesToUse =
      req.body.notes !== undefined && req.body.notes !== null
        ? String(req.body.notes)
        : detailCatatan || null;

    // Pastikan alamat penjemputan tersimpan di notes.
    if (
      pickupAddress &&
      notesToUse &&
      !notesToUse.includes('Alamat Jemput:')
    ) {
      notesToUse = `${notesToUse} | Alamat Jemput: ${pickupAddress}`;
    }

    // BARU: ambil nomor kursi dari request Flutter (seats / seat_numbers / seat_number)
    const rawSeats =
      req.body.seats ?? req.body.seat_numbers ?? req.body.seat_number ?? [];

    const seatList: string[] = Array.from(
      new Set(
        (Array.isArray(rawSeats) ? rawSeats : String(rawSeats).split(','))
          .map((s: any) => String(s).trim())
          .filter((s: string) => /^\d+$/.test(s))
          .map((s: string) => String(Number(s)))
      )
    );

    const created = await BookingModel.create({
      booking_code: bookingCodeToUse,
      customer_id: Number(resolvedCustomerId),
      schedule_id: Number(scheduleId),
      created_by:
        req.body.created_by !== undefined && req.body.created_by !== null
          ? Number(req.body.created_by)
          : authUser.id
            ? Number(authUser.id)
            : null,
      passenger_count: passengerCount,
      ticket_price: ticketPriceRaw,
      subtotal: subtotalRaw,
      discount_amount: Number.isNaN(discountRaw) ? 0 : discountRaw,
      total_amount: totalAmountRaw,
      booking_status: statusToUse,
      notes: notesToUse,
      seats: seatList, // BARU
    });

    const resolvedPickup =
      created?.pickup_address ??
      created?.alamat_penjemputan ??
      (pickupAddress || null);

    const responseData =
      created && typeof created === 'object'
        ? {
            ...created,
            pickup_address: resolvedPickup,
            alamat_penjemputan: resolvedPickup,
            seats: seatList,
            seat_numbers: created.seat_numbers ?? seatList.join(', '),
            passenger_name: passengerName || null,
            passenger_phone: passengerPhone || null,
          }
        : {
            id: created,
            booking_code: bookingCodeToUse,
            pickup_address: resolvedPickup,
            alamat_penjemputan: resolvedPickup,
            seats: seatList,
            seat_numbers: seatList.join(', '),
            passenger_name: passengerName || null,
            passenger_phone: passengerPhone || null,
          };

    res.status(201).json({
      success: true,
      message: 'Booking berhasil ditambahkan',
      data: responseData,
    });
  } catch (error: any) {
    console.error('Gagal menambahkan booking:', error);

    // BARU: kursi sudah dipesan orang lain
    if (error?.code === 'SEAT_TAKEN') {
      res.status(409).json({
        success: false,
        message: `Kursi ${(error.seats ?? []).join(', ')} sudah dipesan orang lain. Silakan pilih kursi lain.`,
      });
      return;
    }

    if (error?.code === 'ER_DUP_ENTRY') {
      res.status(409).json({
        success: false,
        message: 'Kode booking sudah digunakan',
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: 'Gagal menambahkan booking',
    });
  }
};

// Mengubah status booking berdasarkan kode booking
export const updateBookingStatus = async (
  req: Request,
  res: Response
) => {
  try {
    const bookingCode = String(req.params.bookingCode ?? '').trim();
    const { status } = req.body;

    if (!bookingCode) {
      res.status(400).json({
        success: false,
        message: 'Kode booking harus diisi',
      });
      return;
    }

    if (
      typeof status !== 'string' ||
      !allowedStatuses.includes(status)
    ) {
      res.status(400).json({
        success: false,
        message: 'Status booking tidak valid',
      });
      return;
    }

    const updated = await BookingModel.updateStatus(
      bookingCode,
      status
    );

    if (!updated) {
      res.status(404).json({
        success: false,
        message: 'Booking tidak ditemukan',
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: 'Status booking berhasil diperbarui',
    });
  } catch (error) {
    console.error('Gagal memperbarui status booking:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal memperbarui status booking',
    });
  }
};
