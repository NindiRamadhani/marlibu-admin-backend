import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';

import {
  PrivateTripModel,
  CityInput,
} from '../models/privateTripModel';
import { NotificationModel } from '../models/notificationModel';

// ============================================================
// HELPER IMAGE
// ============================================================

const buildImageUrl = (
  req: Request,
  filename: string
): string => {
  const baseUrl =
    process.env.APP_URL ||
    `${req.protocol}://${req.get('host')}`;

  return `${baseUrl.replace(/\/+$/, '')}/uploads/private-trip/${filename}`;
};

const removeLocalImageByUrl = (
  imageUrl: string | null | undefined
): void => {
  if (!imageUrl) return;

  try {
    const marker = '/uploads/private-trip/';
    const idx = imageUrl.indexOf(marker);

    if (idx === -1) return;

    const filename = imageUrl.slice(idx + marker.length);

    const filePath = path.join(
      process.cwd(),
      'uploads',
      'private-trip',
      filename
    );

    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (err) {
    console.error('Gagal menghapus file gambar lama:', err);
  }
};

// ============================================================
// HELPER DESTINASI
// ============================================================

const parseDestinations = (raw: unknown): unknown => {
  if (raw === undefined || raw === null || raw === '') {
    return [];
  }

  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }

  return raw;
};

// ============================================================
// VALIDASI KOTA
// ============================================================

const validateCity = (body: any): string | null => {
  if (
    typeof body.city_name !== 'string' ||
    !body.city_name.trim()
  ) {
    return 'Nama kota wajib diisi';
  }

  if (
    body.price === undefined ||
    body.price === null ||
    body.price === '' ||
    !Number.isFinite(Number(body.price)) ||
    Number(body.price) < 0
  ) {
    return 'Harga paket harus berupa angka 0 atau lebih';
  }

  if (
    body.duration_days !== undefined &&
    body.duration_days !== null &&
    body.duration_days !== '' &&
    (
      !Number.isInteger(Number(body.duration_days)) ||
      Number(body.duration_days) < 1 ||
      Number(body.duration_days) > 30
    )
  ) {
    return 'Durasi harus berupa angka bulat 1 sampai 30 hari';
  }

  if (
    !['active', 'inactive'].includes(body.status ?? 'active')
  ) {
    return 'Status harus active atau inactive';
  }

  const destinations = parseDestinations(body.destinations);

  if (!Array.isArray(destinations)) {
    return 'Destinasi harus berupa daftar';
  }

  for (const d of destinations) {
    if (
      typeof d?.destination_name !== 'string' ||
      !d.destination_name.trim()
    ) {
      return 'Nama destinasi tidak boleh kosong';
    }
  }

  for (const field of [
    'description',
    'image_url',
    'facilities',
  ]) {
    if (
      body[field] !== undefined &&
      body[field] !== null &&
      typeof body[field] !== 'string'
    ) {
      return `${field} harus berupa teks atau null`;
    }
  }

  return null;
};

// ============================================================
// HELPER PREPARE CITY
// ============================================================

const prepareCity = (
  body: any,
  finalImageUrl: string | null
): CityInput => {
  const parsedDestinations = parseDestinations(
    body.destinations
  );

  const destinationsArray = Array.isArray(parsedDestinations)
    ? parsedDestinations
    : [];

  return {
    city_name: body.city_name.trim(),
    description: body.description?.trim() || null,
    image_url: finalImageUrl,
    price: Number(body.price),

    duration_days:
      body.duration_days === undefined ||
      body.duration_days === null ||
      body.duration_days === ''
        ? 1
        : Number(body.duration_days),

    facilities: body.facilities?.trim() || null,
    status: body.status ?? 'active',

    destinations: destinationsArray.map((d: any) => ({
      destination_name: d.destination_name.trim(),
      description: d.description?.trim() || null,
    })),
  };
};

// ============================================================
// HELPER PARSE ID
// ============================================================

const parseId = (value: string): number | null => {
  const id = Number(value);

  return Number.isInteger(id) && id > 0
    ? id
    : null;
};

// ============================================================
// GET ALL CITIES
// GET /api/private-trips/cities
// ============================================================

export const getAllCities = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const data = await PrivateTripModel.getCities(false);

    res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    console.error('Get private trip cities error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil data kota privat trip',
    });
  }
};

// ============================================================
// GET CITY BY ID
// GET /api/private-trips/cities/:id
// ============================================================

export const getCityById = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = parseId(String(req.params.id));

    if (!id) {
      res.status(400).json({
        success: false,
        message: 'ID kota tidak valid',
      });
      return;
    }

    const city = await PrivateTripModel.getCityById(id);

    if (!city) {
      res.status(404).json({
        success: false,
        message: 'Kota tidak ditemukan',
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: city,
    });
  } catch (error) {
    console.error('Get private trip city error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil detail kota',
    });
  }
};

// ============================================================
// CREATE CITY
// POST /api/private-trips/cities
// ============================================================

export const createCity = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const validationError = validateCity(req.body);

    if (validationError) {
      if (req.file) {
        removeLocalImageByUrl(
          `/uploads/private-trip/${req.file.filename}`
        );
      }

      res.status(400).json({
        success: false,
        message: validationError,
      });
      return;
    }

    const finalImageUrl = req.file
      ? buildImageUrl(req, req.file.filename)
      : req.body.image_url?.trim() || null;

    const id = await PrivateTripModel.createCity(
      prepareCity(req.body, finalImageUrl)
    );

    const city = await PrivateTripModel.getCityById(id);

    res.status(201).json({
      success: true,
      message: 'Kota privat trip berhasil ditambahkan',
      data: city,
    });
  } catch (error) {
    if (req.file) {
      removeLocalImageByUrl(
        `/uploads/private-trip/${req.file.filename}`
      );
    }

    console.error('Create private trip city error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal menambahkan kota privat trip',
    });
  }
};

// ============================================================
// UPDATE CITY
// PUT /api/private-trips/cities/:id
// ============================================================

export const updateCity = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = parseId(String(req.params.id));

    if (!id) {
      if (req.file) {
        removeLocalImageByUrl(
          `/uploads/private-trip/${req.file.filename}`
        );
      }

      res.status(400).json({
        success: false,
        message: 'ID kota tidak valid',
      });
      return;
    }

    const validationError = validateCity(req.body);

    if (validationError) {
      if (req.file) {
        removeLocalImageByUrl(
          `/uploads/private-trip/${req.file.filename}`
        );
      }

      res.status(400).json({
        success: false,
        message: validationError,
      });
      return;
    }

    const existing = await PrivateTripModel.getCityById(id);

    if (!existing) {
      if (req.file) {
        removeLocalImageByUrl(
          `/uploads/private-trip/${req.file.filename}`
        );
      }

      res.status(404).json({
        success: false,
        message: 'Kota tidak ditemukan',
      });
      return;
    }

    let finalImageUrl: string | null = null;

    if (req.file) {
      finalImageUrl = buildImageUrl(req, req.file.filename);
    } else if (req.body.existing_image_url !== undefined) {
      finalImageUrl =
        req.body.existing_image_url?.trim() || null;
    } else {
      finalImageUrl = req.body.image_url?.trim() || null;
    }

    await PrivateTripModel.updateCity(
      id,
      prepareCity(req.body, finalImageUrl)
    );

    const city = await PrivateTripModel.getCityById(id);

    if (
      existing.image_url &&
      existing.image_url !== finalImageUrl
    ) {
      removeLocalImageByUrl(existing.image_url);
    }

    res.status(200).json({
      success: true,
      message: 'Kota privat trip berhasil diperbarui',
      data: city,
    });
  } catch (error) {
    if (req.file) {
      removeLocalImageByUrl(
        `/uploads/private-trip/${req.file.filename}`
      );
    }

    console.error('Update private trip city error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal memperbarui kota privat trip',
    });
  }
};

// ============================================================
// DELETE CITY
// DELETE /api/private-trips/cities/:id
// ============================================================

export const deleteCity = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = parseId(String(req.params.id));

    if (!id) {
      res.status(400).json({
        success: false,
        message: 'ID kota tidak valid',
      });
      return;
    }

    const existing = await PrivateTripModel.getCityById(id);

    if (!existing) {
      res.status(404).json({
        success: false,
        message: 'Kota tidak ditemukan',
      });
      return;
    }

    await PrivateTripModel.deleteCity(id);

    removeLocalImageByUrl(existing.image_url);

    res.status(200).json({
      success: true,
      message: 'Kota privat trip berhasil dihapus',
    });
  } catch (error) {
    const dbError = error as { code?: string };

    if (dbError.code === 'ER_ROW_IS_REFERENCED_2') {
      res.status(409).json({
        success: false,
        message:
          'Kota tidak dapat dihapus karena sudah dipakai booking. Nonaktifkan saja.',
      });
      return;
    }

    console.error('Delete private trip city error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal menghapus kota privat trip',
    });
  }
};

// ============================================================
// GET ALL PRIVATE BOOKINGS
// GET /api/private-trips/bookings
// ============================================================

export const getPrivateBookings = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const data = await PrivateTripModel.getAllBookings();

    res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    console.error('Get private bookings error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil pesanan privat trip',
    });
  }
};

// ============================================================
// GET PRIVATE BOOKING DETAIL BY BOOKING CODE
// GET /api/private-trips/bookings/:bookingCode
// ============================================================

export const getPrivateBookingByCode = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const bookingCode = String(
      req.params.bookingCode ?? ''
    ).trim();

    if (!bookingCode) {
      res.status(400).json({
        success: false,
        message: 'Kode booking wajib diisi',
      });
      return;
    }

    const booking =
      await PrivateTripModel.getBookingByCode(bookingCode);

    if (!booking) {
      res.status(404).json({
        success: false,
        message: 'Pesanan Private Trip tidak ditemukan',
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: booking,
    });
  } catch (error) {
    console.error('Get private booking detail error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil detail pesanan Private Trip',
    });
  }
};

// ============================================================
// APPROVE (ACC) PRIVATE BOOKING & KIRIM NOTIFIKASI KE USER
// PATCH /api/private-trips/bookings/:bookingCode/approve
// ============================================================

export const approvePrivateBooking = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const bookingCode = String(
      req.params.bookingCode ?? ''
    ).trim();

    if (!bookingCode) {
      res.status(400).json({
        success: false,
        message: 'Kode booking wajib diisi',
      });
      return;
    }

    const booking =
      await PrivateTripModel.getBookingByCode(bookingCode);

    if (!booking) {
      res.status(404).json({
        success: false,
        message: 'Pesanan Private Trip tidak ditemukan',
      });
      return;
    }

    // Update status pesanan menjadi disetujui (ACC)
    await PrivateTripModel.approveBooking(bookingCode);

    // Kirim notifikasi ke akun mobile user pemilik pesanan
    const bookingData = booking as Record<string, any>;
    const userId = Number(bookingData.user_id);

    if (Number.isInteger(userId) && userId > 0) {
      const code = bookingData.booking_code || bookingCode;
      const refId = bookingData.id ? Number(bookingData.id) : null;

      try {
        await NotificationModel.create({
          user_id: userId,
          category: 'Informasi',
          title: 'Private Trip Disetujui!',
          message: `Pesanan Private Trip (${code}) telah di-ACC oleh admin. Silakan lanjutkan ke pembayaran.`,
          action: `/private-trip/bookings/${code}`,
          ref_type: 'private_trip',
          ref_id: refId,
        });
      } catch (notifError) {
        console.error('Gagal menyimpan notifikasi ACC private trip:', notifError);
      }
    }

    const updatedBooking =
      await PrivateTripModel.getBookingByCode(bookingCode);

    res.status(200).json({
      success: true,
      message: 'Pesanan Private Trip berhasil di-ACC',
      data: updatedBooking,
    });
  } catch (error) {
    console.error('Approve private booking error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal menyetujui pesanan Private Trip',
    });
  }
};