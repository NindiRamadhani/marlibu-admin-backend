import { Request, Response } from 'express';
import { PrivateTripModel, CityInput } from '../models/privateTripModel';

const validateCity = (body: any): string | null => {
  if (typeof body.city_name !== 'string' || !body.city_name.trim()) {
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
    (!Number.isInteger(Number(body.duration_days)) ||
      Number(body.duration_days) < 1 ||
      Number(body.duration_days) > 30)
  ) {
    return 'Durasi harus berupa angka bulat 1 sampai 30 hari';
  }

  if (!['active', 'inactive'].includes(body.status ?? 'active')) {
    return 'Status harus active atau inactive';
  }

  const destinations = body.destinations ?? [];

  if (!Array.isArray(destinations)) {
    return 'Destinasi harus berupa daftar';
  }

  for (const d of destinations) {
    if (typeof d?.destination_name !== 'string' || !d.destination_name.trim()) {
      return 'Nama destinasi tidak boleh kosong';
    }
  }

  for (const field of ['description', 'image_url', 'facilities']) {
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

const prepareCity = (body: any): CityInput => ({
  city_name: body.city_name.trim(),
  description: body.description?.trim() || null,
  image_url: body.image_url?.trim() || null,
  price: Number(body.price),
  duration_days:
    body.duration_days === undefined ||
    body.duration_days === null ||
    body.duration_days === ''
      ? 1
      : Number(body.duration_days),
  facilities: body.facilities?.trim() || null,
  status: body.status ?? 'active',
  destinations: (body.destinations ?? []).map((d: any) => ({
    destination_name: d.destination_name.trim(),
    description: d.description?.trim() || null,
  })),
});

const parseId = (value: string): number | null => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

// GET /api/private-trips/cities
export const getAllCities = async (_req: Request, res: Response): Promise<void> => {
  try {
    const data = await PrivateTripModel.getCities(false);
    res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('Get private trip cities error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data kota privat trip' });
  }
};

// GET /api/private-trips/cities/:id
export const getCityById = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseId(String(req.params.id));
    if (!id) {
      res.status(400).json({ success: false, message: 'ID kota tidak valid' });
      return;
    }

    const city = await PrivateTripModel.getCityById(id);
    if (!city) {
      res.status(404).json({ success: false, message: 'Kota tidak ditemukan' });
      return;
    }

    res.status(200).json({ success: true, data: city });
  } catch (error) {
    console.error('Get private trip city error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil detail kota' });
  }
};

// POST /api/private-trips/cities
export const createCity = async (req: Request, res: Response): Promise<void> => {
  try {
    const validationError = validateCity(req.body);
    if (validationError) {
      res.status(400).json({ success: false, message: validationError });
      return;
    }

    const id = await PrivateTripModel.createCity(prepareCity(req.body));
    const city = await PrivateTripModel.getCityById(id);

    res.status(201).json({
      success: true,
      message: 'Kota privat trip berhasil ditambahkan',
      data: city,
    });
  } catch (error) {
    console.error('Create private trip city error:', error);
    res.status(500).json({ success: false, message: 'Gagal menambahkan kota privat trip' });
  }
};

// PUT /api/private-trips/cities/:id
export const updateCity = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseId(String(req.params.id));
    if (!id) {
      res.status(400).json({ success: false, message: 'ID kota tidak valid' });
      return;
    }

    const validationError = validateCity(req.body);
    if (validationError) {
      res.status(400).json({ success: false, message: validationError });
      return;
    }

    const existing = await PrivateTripModel.getCityById(id);
    if (!existing) {
      res.status(404).json({ success: false, message: 'Kota tidak ditemukan' });
      return;
    }

    await PrivateTripModel.updateCity(id, prepareCity(req.body));
    const city = await PrivateTripModel.getCityById(id);

    res.status(200).json({
      success: true,
      message: 'Kota privat trip berhasil diperbarui',
      data: city,
    });
  } catch (error) {
    console.error('Update private trip city error:', error);
    res.status(500).json({ success: false, message: 'Gagal memperbarui kota privat trip' });
  }
};

// DELETE /api/private-trips/cities/:id
export const deleteCity = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseId(String(req.params.id));
    if (!id) {
      res.status(400).json({ success: false, message: 'ID kota tidak valid' });
      return;
    }

    const existing = await PrivateTripModel.getCityById(id);
    if (!existing) {
      res.status(404).json({ success: false, message: 'Kota tidak ditemukan' });
      return;
    }

    await PrivateTripModel.deleteCity(id);

    res.status(200).json({ success: true, message: 'Kota privat trip berhasil dihapus' });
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
    res.status(500).json({ success: false, message: 'Gagal menghapus kota privat trip' });
  }
};

// GET /api/private-trips/bookings
export const getPrivateBookings = async (_req: Request, res: Response): Promise<void> => {
  try {
    const data = await PrivateTripModel.getAllBookings();
    res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('Get private bookings error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil pesanan privat trip' });
  }
};