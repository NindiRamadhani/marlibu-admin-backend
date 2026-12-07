import { Request, Response } from 'express';
import { PrivateTripModel } from '../models/privateTripModel';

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
// HELPER BATAS PENUMPANG
// Mengembalikan true jika jumlah penumpang diizinkan.
// Jika tidak, respons 400 sudah dikirim.
// ============================================================

const checkPassengerLimit = async (
  passengers: number,
  res: Response
): Promise<boolean> => {
  const maxPassengers =
    await PrivateTripModel.getMaxPassengers();

  if (maxPassengers < 1) {
    res.status(400).json({
      success: false,
      message: 'Belum ada kendaraan privat trip yang tersedia.',
    });
    return false;
  }

  if (passengers > maxPassengers) {
    res.status(400).json({
      success: false,
      message:
        `Jumlah penumpang privat trip maksimal ` +
        `${maxPassengers} orang.`,
    });
    return false;
  }

  return true;
};

// ============================================================
// GET DAFTAR KOTA PRIVATE TRIP
// GET /api/mobile/private-trips/cities
// ============================================================

export const getCities = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const data = await PrivateTripModel.getCities(true);

    res.status(200).json({
      success: true,
      message: 'Berhasil mengambil daftar kota.',
      data,
    });

  } catch (error) {
    console.error('Mobile get cities error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil daftar kota.',
    });
  }
};

// ============================================================
// GET BATAS PENUMPANG PRIVATE TRIP
// GET /api/mobile/private-trips/limits
// ============================================================

export const getLimits = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const maxPassengers =
      await PrivateTripModel.getMaxPassengers();

    res.status(200).json({
      success: true,
      message: 'Berhasil mengambil batas penumpang.',
      data: { max_passengers: maxPassengers },
    });

  } catch (error) {
    console.error('Mobile get limits error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil batas penumpang.',
    });
  }
};

// ============================================================
// GET DAFTAR UNIT KENDARAAN
// GET /api/mobile/private-trips/units?passengers=5
// ============================================================

export const getUnits = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const passengers = Number(req.query.passengers);

    if (
      !Number.isInteger(passengers) ||
      passengers < 1
    ) {
      res.status(400).json({
        success: false,
        message: 'Jumlah penumpang harus berupa angka minimal 1.',
      });
      return;
    }

    if (!(await checkPassengerLimit(passengers, res))) {
      return;
    }

    const data =
      await PrivateTripModel.getAvailableUnits(passengers);

    res.status(200).json({
      success: true,
      message: 'Berhasil mengambil daftar kendaraan.',
      data,
    });

  } catch (error) {
    console.error('Mobile get units error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil daftar unit.',
    });
  }
};

// ============================================================
// POST MEMBUAT BOOKING PRIVATE TRIP
// POST /api/mobile/private-trips/bookings
// ============================================================

export const createBooking = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    // 1. Periksa user yang sedang login
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      res.status(401).json({
        success: false,
        message: 'Token autentikasi diperlukan.',
      });
      return;
    }

    // 2. Ambil data dari request body
    const b = req.body ?? {};

    const cityId = Number(b.city_id);
    const transportId = Number(b.transport_id);
    const passengerCount = Number(b.passenger_count);

    const pickupAddress = String(
      b.pickup_address ?? ''
    ).trim();

    const pickupDate = String(
      b.pickup_date ?? ''
    ).trim();

    const pickupTime = String(
      b.pickup_time ?? ''
    ).trim();

    const contactName = String(
      b.contact_name ?? ''
    ).trim();

    const contactPhone = String(
      b.contact_phone ?? ''
    ).replace(/[\s-]/g, '');

    const mapsLink = String(
      b.pickup_maps_link ?? ''
    ).trim();

    const notes = String(
      b.notes ?? ''
    ).trim();

    // Kode promo opsional
    const promoCode = String(
      b.promo_code ?? ''
    ).trim();

    // ========================================================
    // 3. VALIDASI DATA BOOKING
    // ========================================================

    if (
      !Number.isInteger(cityId) ||
      cityId <= 0
    ) {
      res.status(400).json({
        success: false,
        message: 'Kota wajib dipilih.',
      });
      return;
    }

    if (
      !Number.isInteger(transportId) ||
      transportId <= 0
    ) {
      res.status(400).json({
        success: false,
        message: 'Unit transportasi wajib dipilih.',
      });
      return;
    }

    if (
      !Number.isInteger(passengerCount) ||
      passengerCount < 1
    ) {
      res.status(400).json({
        success: false,
        message: 'Jumlah penumpang minimal 1.',
      });
      return;
    }

    if (!(await checkPassengerLimit(passengerCount, res))) {
      return;
    }

    if (!contactName || !contactPhone) {
      res.status(400).json({
        success: false,
        message: 'Nama dan nomor HP wajib diisi.',
      });
      return;
    }

    if (!/^[0-9]{9,15}$/.test(contactPhone)) {
      res.status(400).json({
        success: false,
        message: 'Nomor HP harus terdiri dari 9 sampai 15 digit.',
      });
      return;
    }

    if (!pickupAddress) {
      res.status(400).json({
        success: false,
        message: 'Alamat penjemputan wajib diisi.',
      });
      return;
    }

    // Validasi format tanggal YYYY-MM-DD
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(pickupDate)
    ) {
      res.status(400).json({
        success: false,
        message: 'Format tanggal harus YYYY-MM-DD.',
      });
      return;
    }

    // Pastikan tanggal benar-benar valid
    const picked = new Date(
      `${pickupDate}T00:00:00`
    );

    if (
      Number.isNaN(picked.getTime()) ||
      picked.getFullYear() !== Number(pickupDate.slice(0, 4)) ||
      picked.getMonth() + 1 !== Number(pickupDate.slice(5, 7)) ||
      picked.getDate() !== Number(pickupDate.slice(8, 10))
    ) {
      res.status(400).json({
        success: false,
        message: 'Tanggal penjemputan tidak valid.',
      });
      return;
    }

    // Pastikan tanggal tidak sebelum hari ini
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    if (picked < startOfToday) {
      res.status(400).json({
        success: false,
        message: 'Tanggal penjemputan tidak boleh sebelum hari ini.',
      });
      return;
    }

    // Validasi format jam HH:mm
    if (
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(pickupTime)
    ) {
      res.status(400).json({
        success: false,
        message: 'Format jam harus HH:mm.',
      });
      return;
    }

    // ========================================================
    // 4. BUAT BOOKING KE DATABASE
    // ========================================================

    const booking = await PrivateTripModel.createBooking({
      user_id: userId,
      city_id: cityId,
      transport_id: transportId,
      passenger_count: passengerCount,
      pickup_address: pickupAddress,
      pickup_maps_link: mapsLink || null,
      pickup_date: pickupDate,
      pickup_time: pickupTime,
      contact_name: contactName,
      contact_phone: contactPhone,
      notes: notes || null,
      promo_code: promoCode || null,
    });

    // ========================================================
    // 5. RESPONS BERHASIL
    // ========================================================

    res.status(201).json({
      success: true,
      message: 'Booking privat trip berhasil dibuat.',
      data: booking,
    });

  } catch (error) {
    const err = error as {
      status?: number;
      message?: string;
    };

    if (err.status === 400) {
      res.status(400).json({
        success: false,
        message: err.message,
      });
      return;
    }

    console.error(
      'Mobile create private booking error:',
      error
    );

    res.status(500).json({
      success: false,
      message: 'Gagal membuat booking privat trip.',
    });
  }
};

// ============================================================
// GET RIWAYAT BOOKING PRIVATE TRIP MILIK USER
// GET /api/mobile/private-trips/bookings
// ============================================================

export const getMyBookings = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    // 1. Periksa autentikasi user
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      res.status(401).json({
        success: false,
        message: 'Token autentikasi diperlukan.',
      });
      return;
    }

    // 2. Ambil booking berdasarkan user login
    const data =
      await PrivateTripModel.getBookingsByUser(userId);

    // 3. Kirim data riwayat booking
    res.status(200).json({
      success: true,
      message: 'Berhasil mengambil riwayat privat trip.',
      data,
    });

  } catch (error) {
    console.error(
      'Mobile get my private bookings error:',
      error
    );

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil riwayat privat trip.',
    });
  }
};