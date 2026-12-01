import { Request, Response } from 'express';
import { PrivateTripModel } from '../models/privateTripModel';

// GET /api/mobile/private-trips/cities
export const getCities = async (_req: Request, res: Response): Promise<void> => {
  try {
    const data = await PrivateTripModel.getCities(true);
    res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('Mobile get cities error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil daftar kota.' });
  }
};

// GET /api/mobile/private-trips/units?passengers=5
export const getUnits = async (req: Request, res: Response): Promise<void> => {
  try {
    const passengers = Number(req.query.passengers);

    if (!Number.isInteger(passengers) || passengers < 1) {
      res.status(400).json({
        success: false,
        message: 'Jumlah penumpang harus berupa angka minimal 1.',
      });
      return;
    }

    const data = await PrivateTripModel.getAvailableUnits(passengers);
    res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('Mobile get units error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil daftar unit.' });
  }
};

// POST /api/mobile/private-trips/bookings
export const createBooking = async (req: Request, res: Response): Promise<void> => {
  try {
    const b = req.body;

    const cityId = Number(b.city_id);
    const transportId = Number(b.transport_id);
    const passengerCount = Number(b.passenger_count);
    const pickupAddress = String(b.pickup_address ?? '').trim();
    const pickupDate = String(b.pickup_date ?? '').trim();
    const pickupTime = String(b.pickup_time ?? '').trim();
    const contactName = String(b.contact_name ?? '').trim();
    const contactPhone = String(b.contact_phone ?? '').replace(/[\s-]/g, '');
    const mapsLink = String(b.pickup_maps_link ?? '').trim();
    const notes = String(b.notes ?? '').trim();

    if (!Number.isInteger(cityId) || cityId <= 0) {
      res.status(400).json({ success: false, message: 'Kota wajib dipilih.' });
      return;
    }

    if (!Number.isInteger(transportId) || transportId <= 0) {
      res.status(400).json({ success: false, message: 'Unit transportasi wajib dipilih.' });
      return;
    }

    if (!Number.isInteger(passengerCount) || passengerCount < 1) {
      res.status(400).json({ success: false, message: 'Jumlah penumpang minimal 1.' });
      return;
    }

    if (!contactName || !contactPhone) {
      res.status(400).json({ success: false, message: 'Nama dan nomor HP wajib diisi.' });
      return;
    }

    if (!pickupAddress) {
      res.status(400).json({ success: false, message: 'Alamat penjemputan wajib diisi.' });
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(pickupDate)) {
      res.status(400).json({ success: false, message: 'Format tanggal harus YYYY-MM-DD.' });
      return;
    }

    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(pickupTime)) {
      res.status(400).json({ success: false, message: 'Format jam harus HH:mm.' });
      return;
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const picked = new Date(`${pickupDate}T00:00:00`);

    if (Number.isNaN(picked.getTime()) || picked < startOfToday) {
      res.status(400).json({
        success: false,
        message: 'Tanggal penjemputan tidak boleh sebelum hari ini.',
      });
      return;
    }

    const booking = await PrivateTripModel.createBooking({
      user_id: req.user!.id,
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
    });

    res.status(201).json({
      success: true,
      message: 'Booking privat trip berhasil dibuat.',
      data: booking,
    });
  } catch (error) {
    const err = error as { status?: number; message?: string };

    if (err.status === 400) {
      res.status(400).json({ success: false, message: err.message });
      return;
    }

    console.error('Mobile create private booking error:', error);
    res.status(500).json({ success: false, message: 'Gagal membuat booking privat trip.' });
  }
};

// GET /api/mobile/private-trips/bookings  (riwayat privat trip milik user)
export const getMyBookings = async (req: Request, res: Response): Promise<void> => {
  try {
    const data = await PrivateTripModel.getBookingsByUser(req.user!.id);
    res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('Mobile get my private bookings error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil riwayat privat trip.' });
  }
};