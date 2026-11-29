import { Request, Response } from 'express';
import pool from '../config/db';
import { randomBytes } from 'crypto';

// Mengambil profil user yang sedang login (users + customers)
const fetchProfile = async (userId: number) => {
  const [rows]: any = await pool.query(
    `SELECT
       u.id,
       u.name,
       u.username,
       u.email,
       u.avatar_url,
       u.phone AS user_phone,
       c.phone AS customer_phone,
       c.address,
       c.gender,
       c.birth_date
     FROM users u
     LEFT JOIN customers c ON c.user_id = u.id
     WHERE u.id = ?
     LIMIT 1`,
    [userId]
  );

  if (!rows.length) return null;

  const r = rows[0];

  return {
    id: Number(r.id),
    name: r.name,
    username: r.username,
    email: r.email,
    phone: r.customer_phone || r.user_phone || '',
    address: r.address,
    gender: r.gender,
    birth_date: r.birth_date,
    avatar_url: r.avatar_url,
  };
};

// GET /api/mobile/profile
export const getMyProfile = async (req: Request, res: Response): Promise<void> => {
  try {
    const profile = await fetchProfile(req.user!.id);

    if (!profile) {
      res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan.' });
      return;
    }

    res.status(200).json({ success: true, data: profile });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil profil.' });
  }
};

// PUT /api/mobile/profile  (email tidak bisa diubah dari sini)
export const updateMyProfile = async (req: Request, res: Response): Promise<void> => {
  const conn = await pool.getConnection();

  try {
    const userId = req.user!.id;

    const name = String(req.body.name ?? '').trim();
    const phone = String(req.body.phone ?? '').replace(/[\s-]/g, '');
    // Alamat hanya diubah jika dikirim; kalau tidak dikirim, nilai lama dipertahankan
    const addressProvided = req.body.address !== undefined;
    const address =
      req.body.address === undefined || req.body.address === null
        ? null
        : String(req.body.address).trim();

    if (!name) {
      res.status(400).json({ success: false, message: 'Nama wajib diisi.' });
      return;
    }

    if (name.length > 150) {
      res.status(400).json({ success: false, message: 'Nama maksimal 150 karakter.' });
      return;
    }

    if (phone && !/^\+?[0-9]{9,15}$/.test(phone)) {
      res.status(400).json({ success: false, message: 'Nomor HP tidak valid (9-15 angka).' });
      return;
    }

    await conn.beginTransaction();

    await conn.query(
      'UPDATE users SET name = ?, phone = ? WHERE id = ?',
      [name, phone || null, userId]
    );

    const [custRows]: any = await conn.query(
      'SELECT id FROM customers WHERE user_id = ? LIMIT 1 FOR UPDATE',
      [userId]
    );

    if (custRows.length) {
      await conn.query(
        `UPDATE customers
         SET name = ?, phone = ?,
             address = CASE WHEN ? = 1 THEN ? ELSE address END
         WHERE user_id = ?`,
        [name, phone, addressProvided ? 1 : 0, address, userId]
      );
    } else {
      // Jaga-jaga: user lama yang belum punya baris customers
      const [userRows]: any = await conn.query(
        'SELECT email FROM users WHERE id = ? LIMIT 1',
        [userId]
      );

      await conn.query(
        `INSERT INTO customers (user_id, customer_code, name, email, phone, address)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          userId,
          `CUST-${Date.now()}-${randomBytes(3).toString('hex')}`,
          name,
          userRows[0]?.email ?? null,
          phone,
          address,
        ]
      );
    }

    await conn.commit();

    const profile = await fetchProfile(userId);

    res.status(200).json({
      success: true,
      message: 'Profil berhasil diperbarui.',
      data: profile,
    });
  } catch (error) {
    await conn.rollback().catch(() => undefined);
    console.error('Update profile error:', error);
    res.status(500).json({ success: false, message: 'Gagal memperbarui profil.' });
  } finally {
    conn.release();
  }
};

// GET /api/mobile/profile/summary
// Statistik perjalanan + riwayat booking milik user yang sedang login
export const getMySummary = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;

    // Jumlah perjalanan yang sudah selesai
    const [tripRows]: any = await pool.query(
      `SELECT COUNT(*) AS total
       FROM bookings b
       JOIN customers c ON c.id = b.customer_id
       WHERE c.user_id = ? AND b.booking_status = 'completed'`,
      [userId]
    );

    // Jumlah privat trip yang selesai.
    // Memakai kolom bookings.booking_type (opsional). Jika kolom belum ada di database,
    // hasilnya 0 dan fitur lain tetap berjalan.
    let privateTrips = 0;
    try {
      const [privateRows]: any = await pool.query(
        `SELECT COUNT(*) AS total
         FROM bookings b
         JOIN customers c ON c.id = b.customer_id
         WHERE c.user_id = ?
           AND b.booking_status = 'completed'
           AND b.booking_type = 'private'`,
        [userId]
      );
      privateTrips = Number(privateRows[0].total);
    } catch (error: any) {
      if (error?.code !== 'ER_BAD_FIELD_ERROR') throw error;
    }

    // 10 booking terbaru milik user
    const [historyRows]: any = await pool.query(
      `SELECT
         b.id,
         b.booking_code,
         b.booking_status,
         b.total_amount,
         COALESCE(r.origin_city, '-') AS origin_city,
         COALESCE(r.destination_city, '-') AS destination_city,
         DATE_FORMAT(s.departure_datetime, '%Y-%m-%d %H:%i:%s') AS departure_datetime
       FROM bookings b
       JOIN customers c ON c.id = b.customer_id
       LEFT JOIN schedules s ON s.id = b.schedule_id
       LEFT JOIN routes r ON r.id = s.route_id
       WHERE c.user_id = ?
       ORDER BY b.booking_datetime DESC, b.id DESC
       LIMIT 10`,
      [userId]
    );

    res.status(200).json({
      success: true,
      data: {
        total_trips: Number(tripRows[0].total),
        private_trips: privateTrips,
        history: historyRows.map((h: any) => ({
          id: Number(h.id),
          booking_code: h.booking_code,
          status: h.booking_status,
          total_amount: Number(h.total_amount),
          origin_city: h.origin_city,
          destination_city: h.destination_city,
          departure_datetime: h.departure_datetime,
        })),
      },
    });
  } catch (error) {
    console.error('Get profile summary error:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil riwayat perjalanan.' });
  }
};