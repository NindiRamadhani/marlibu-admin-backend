import { randomBytes } from 'crypto';
import type { PoolConnection } from 'mysql2/promise';
import pool from '../config/db';

// ============================================================
// INTERFACE
// ============================================================

export interface DestinationInput {
  destination_name: string;
  description: string | null;
}

export interface CityInput {
  city_name: string;
  description: string | null;
  image_url: string | null;
  price: number;
  duration_days: number;
  facilities: string | null;
  status: 'active' | 'inactive';
  destinations: DestinationInput[];
}

export interface CreatePrivateBookingInput {
  user_id: number;
  city_id: number;
  transport_id: number;
  passenger_count: number;
  pickup_address: string;
  pickup_maps_link: string | null;
  // BARU: AREA - area layanan penjemputan (malang / surabaya)
  pickup_area: string;
  pickup_date: string;
  pickup_time: string;
  contact_name: string;
  contact_phone: string;
  notes: string | null;
  // BARU: kode promo opsional (divalidasi ulang di server)
  promo_code?: string | null;
}

// ============================================================
// HELPER
// ============================================================

const badRequest = (message: string) => {
  const err: any = new Error(message);
  err.status = 400;
  return err;
};

// ============================================================
// QUERY DATA BOOKING PRIVATE TRIP
// ============================================================

const BOOKING_SELECT = `
  SELECT
    b.id,
    b.booking_code,
    b.booking_status,
    b.booking_datetime,
    b.passenger_count,
    b.total_amount,
    -- BARU: rincian diskon promo
    b.subtotal,
    b.discount_amount,
    (
      SELECT pr.promo_code
      FROM booking_promos bp
      INNER JOIN promos pr ON pr.id = bp.promo_id
      WHERE bp.booking_id = b.id
      ORDER BY bp.id DESC
      LIMIT 1
    ) AS promo_code,
    b.notes,

    c.user_id,
    c.customer_code,
    c.name AS customer_name,
    c.phone AS customer_phone,

    ptb.contact_name,
    ptb.contact_phone,
    ptb.pickup_address,
    ptb.pickup_maps_link,
    -- BARU: AREA
    ptb.pickup_area,

    DATE_FORMAT(ptb.pickup_date, '%Y-%m-%d') AS pickup_date,
    TIME_FORMAT(ptb.pickup_time, '%H:%i') AS pickup_time,

    pc.id AS city_id,
    pc.city_name,

    (
      SELECT GROUP_CONCAT(
        d.destination_name
        ORDER BY d.sort_order ASC, d.id ASC
        SEPARATOR ', '
      )
      FROM private_trip_destinations d
      WHERE d.city_id = ptb.city_id
    ) AS destinations,

    t.id AS transport_id,
    t.vehicle_name,
    t.vehicle_type,
    t.plate_number,
    t.capacity,

    -- BARU: ID pembayaran terakhir, dibutuhkan layar pembayaran
    (
      SELECT p.id
      FROM payments p
      WHERE p.booking_id = b.id
      ORDER BY p.id DESC
      LIMIT 1
    ) AS payment_id,

    (
      SELECT p.status
      FROM payments p
      WHERE p.booking_id = b.id
      ORDER BY p.id DESC
      LIMIT 1
    ) AS payment_status

  FROM private_trip_bookings ptb
  JOIN bookings b ON b.id = ptb.booking_id
  JOIN customers c ON c.id = b.customer_id
  JOIN private_trip_cities pc ON pc.id = ptb.city_id
  JOIN transports t ON t.id = ptb.transport_id
`;

// ============================================================
// PRIVATE TRIP MODEL
// ============================================================

export class PrivateTripModel {

  // ==========================================================
  // DESTINASI KOTA
  // ==========================================================

  // Menempelkan daftar destinasi ke setiap kota
  private static async attachDestinations(cities: any[]) {
    if (!cities.length) return [];

    const ids = cities.map((city) => city.id);

    const [rows]: any = await pool.query(
      `SELECT
         id,
         city_id,
         destination_name,
         description,
         sort_order
       FROM private_trip_destinations
       WHERE city_id IN (?)
       ORDER BY sort_order ASC, id ASC`,
      [ids]
    );

    return cities.map((city) => ({
      ...city,
      price: Number(city.price),
      duration_days: Number(city.duration_days ?? 1),
      destinations: rows.filter(
        (destination: any) =>
          Number(destination.city_id) === Number(city.id)
      ),
    }));
  }

  // Mengganti daftar destinasi suatu kota
  private static async replaceDestinations(
    conn: PoolConnection,
    cityId: number,
    list: DestinationInput[]
  ) {
    await conn.query(
      'DELETE FROM private_trip_destinations WHERE city_id = ?',
      [cityId]
    );

    let order = 1;

    for (const item of list) {
      await conn.query(
        `INSERT INTO private_trip_destinations
           (
             city_id,
             destination_name,
             description,
             sort_order
           )
         VALUES (?, ?, ?, ?)`,
        [
          cityId,
          item.destination_name,
          item.description,
          order,
        ]
      );

      order++;
    }
  }

  // ==========================================================
  // KOTA (ADMIN + MOBILE)
  // ==========================================================

  // Mengambil seluruh kota
  // onlyActive = true berarti hanya kota aktif
  static async getCities(onlyActive = false) {
    const [rows]: any = await pool.query(
      `SELECT *
       FROM private_trip_cities
       ${onlyActive ? "WHERE status = 'active'" : ''}
       ORDER BY city_name ASC`
    );

    return this.attachDestinations(rows);
  }

  // Mengambil detail kota berdasarkan ID
  static async getCityById(id: number) {
    const [rows]: any = await pool.query(
      `SELECT *
       FROM private_trip_cities
       WHERE id = ?
       LIMIT 1`,
      [id]
    );

    if (!rows.length) return null;

    const [city] = await this.attachDestinations(rows);

    return city;
  }

  // Menambahkan kota baru
  static async createCity(data: CityInput): Promise<number> {
    const conn = await pool.getConnection();

    try {
      await conn.beginTransaction();

      const [result]: any = await conn.query(
        `INSERT INTO private_trip_cities
           (
             city_name,
             description,
             image_url,
             price,
             duration_days,
             facilities,
             status
           )
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          data.city_name,
          data.description,
          data.image_url,
          data.price,
          data.duration_days,
          data.facilities,
          data.status,
        ]
      );

      await this.replaceDestinations(
        conn,
        result.insertId,
        data.destinations ?? []
      );

      await conn.commit();

      return result.insertId;
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }

  // Mengubah data kota
  static async updateCity(
    id: number,
    data: CityInput
  ): Promise<void> {
    const conn = await pool.getConnection();

    try {
      await conn.beginTransaction();

      await conn.query(
        `UPDATE private_trip_cities
         SET
           city_name = ?,
           description = ?,
           image_url = ?,
           price = ?,
           duration_days = ?,
           facilities = ?,
           status = ?
         WHERE id = ?`,
        [
          data.city_name,
          data.description,
          data.image_url,
          data.price,
          data.duration_days,
          data.facilities,
          data.status,
          id,
        ]
      );

      await this.replaceDestinations(
        conn,
        id,
        data.destinations ?? []
      );

      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }

  // Menghapus kota
  static async deleteCity(id: number): Promise<void> {
    await pool.query(
      'DELETE FROM private_trip_cities WHERE id = ?',
      [id]
    );
  }

  // ==========================================================
  // UNIT KENDARAAN (MOBILE)
  // ==========================================================

  // Batas maksimal penumpang = kapasitas terbesar
  // dari unit yang berstatus available (0 jika belum ada unit)
  static async getMaxPassengers(): Promise<number> {
    const [rows]: any = await pool.query(
      `SELECT MAX(capacity) AS max_capacity
       FROM transports
       WHERE status = 'available'`
    );

    return Number(rows[0]?.max_capacity ?? 0);
  }

  // Hanya unit dengan kapasitas paling pas.
  // Contoh: 1-6 penumpang -> unit kapasitas 6,
  // 7-11 penumpang -> unit kapasitas 11.
  static async getAvailableUnits(passengers: number) {
    const [rows]: any = await pool.query(
      `SELECT
         id,
         transport_code,
         vehicle_name,
         vehicle_type,
         plate_number,
         capacity,
         facilities,
         description,
         image_url,
         private_trip_surcharge
       FROM transports
       WHERE status = 'available'
         AND capacity = (
           SELECT MIN(t2.capacity)
           FROM transports t2
           WHERE t2.status = 'available'
             AND t2.capacity >= ?
         )
       ORDER BY vehicle_name ASC`,
      [passengers]
    );

    return rows.map((unit: any) => ({
      ...unit,
      capacity: Number(unit.capacity),
      private_trip_surcharge: Number(
        unit.private_trip_surcharge
      ),
    }));
  }

  // ==========================================================
  // BOOKING PRIVATE TRIP
  // ==========================================================

  // Query data booking
  private static async queryBookings(
    where: string,
    params: any[]
  ) {
    const [rows]: any = await pool.query(
      `${BOOKING_SELECT}
       ${where}
       ORDER BY b.id DESC`,
      params
    );

    return rows.map((booking: any) => ({
      ...booking,
      id: Number(booking.id),
      user_id:
        booking.user_id != null ? Number(booking.user_id) : null,
      city_id: Number(booking.city_id),
      transport_id: Number(booking.transport_id),
      total_amount: Number(booking.total_amount),
      // BARU: DECIMAL dari MySQL berupa string, ubah ke angka
      subtotal: Number(booking.subtotal ?? booking.total_amount),
      discount_amount: Number(booking.discount_amount ?? 0),
      promo_code: booking.promo_code ?? null,
      passenger_count: Number(booking.passenger_count),
      capacity: Number(booking.capacity),
      destinations: booking.destinations ?? '',
      // BARU: payment_id sebagai angka (null kalau belum ada)
      payment_id:
        booking.payment_id != null
          ? Number(booking.payment_id)
          : null,
    }));
  }

  // Mengambil seluruh pesanan Private Trip untuk Admin
  static async getAllBookings() {
    return this.queryBookings('', []);
  }

  // ==========================================================
  // DETAIL BOOKING BERDASARKAN KODE BOOKING
  // ==========================================================

  static async getBookingByCode(bookingCode: string) {
    const rows = await this.queryBookings(
      'WHERE b.booking_code = ? AND b.booking_type = ?',
      [bookingCode, 'private']
    );

    return rows.length > 0 ? rows[0] : null;
  }

  // Mengambil pesanan Private Trip berdasarkan user login
  static async getBookingsByUser(userId: number) {
    return this.queryBookings(
      'WHERE c.user_id = ?',
      [userId]
    );
  }

  // ==========================================================
  // APPROVE (ACC) BOOKING PRIVATE TRIP (ADMIN)
  // ==========================================================

  static async approveBooking(
    bookingCode: string,
    status = 'confirmed'
  ) {
    const [result]: any = await pool.query(
      `UPDATE bookings
       SET booking_status = ?
       WHERE booking_code = ?
         AND booking_type = 'private'`,
      [status, bookingCode]
    );

    return result;
  }

  // ==========================================================
  // MEMBUAT BOOKING PRIVATE TRIP
  // ==========================================================

  static async createBooking(
    input: CreatePrivateBookingInput
  ) {
    const conn = await pool.getConnection();

    try {
      await conn.beginTransaction();

      // ------------------------------------------------------
      // 1. Pastikan kota tersedia dan aktif
      // ------------------------------------------------------

      const [cityRows]: any = await conn.query(
        `SELECT id, price
         FROM private_trip_cities
         WHERE id = ?
           AND status = 'active'
         LIMIT 1`,
        [input.city_id]
      );

      if (!cityRows.length) {
        throw badRequest(
          'Kota privat trip tidak ditemukan atau tidak aktif.'
        );
      }

      // ------------------------------------------------------
      // 2. Pastikan unit tersedia
      // ------------------------------------------------------

      const [unitRows]: any = await conn.query(
        `SELECT
           id,
           capacity,
           private_trip_surcharge
         FROM transports
         WHERE id = ?
           AND status = 'available'
         LIMIT 1`,
        [input.transport_id]
      );

      if (!unitRows.length) {
        throw badRequest(
          'Unit transportasi tidak tersedia.'
        );
      }

      // ------------------------------------------------------
      // 3. Pastikan kapasitas mencukupi
      // ------------------------------------------------------

      if (
        Number(unitRows[0].capacity) <
        input.passenger_count
      ) {
        throw badRequest(
          'Kapasitas unit tidak cukup untuk jumlah penumpang.'
        );
      }

      // Unit harus sesuai tingkatan kapasitas
      // (cegah pilih Hiace untuk 3 orang lewat request manual)
      const [tierRows]: any = await conn.query(
        `SELECT MIN(capacity) AS tier
         FROM transports
         WHERE status = 'available'
           AND capacity >= ?`,
        [input.passenger_count]
      );

      if (
        Number(unitRows[0].capacity) !==
        Number(tierRows[0]?.tier)
      ) {
        throw badRequest(
          'Unit tidak sesuai dengan jumlah penumpang.'
        );
      }

      // ------------------------------------------------------
      // 4. Hitung total harga
      // ------------------------------------------------------

      const total =
        Number(cityRows[0].price) +
        Number(unitRows[0].private_trip_surcharge);

      // ------------------------------------------------------
      // 4b. BARU: validasi & hitung promo (di dalam transaksi
      //     yang sama supaya kuota tidak bisa terlewati)
      // ------------------------------------------------------

      let discountAmount = 0;
      let promoId: number | null = null;

      const promoCode = String(input.promo_code ?? '').trim();

      if (promoCode) {
        // Kunci baris promo sampai transaksi selesai
        const [promoRows]: any = await conn.query(
          `SELECT *,
                  (starts_at <= NOW()) AS is_started,
                  (ends_at >= NOW()) AS is_not_ended
           FROM promos
           WHERE UPPER(TRIM(promo_code)) = UPPER(TRIM(?))
           LIMIT 1
           FOR UPDATE`,
          [promoCode]
        );

        if (!promoRows.length) {
          throw badRequest('Kode promo tidak ditemukan.');
        }

        const promo = promoRows[0];

        if (
          promo.status === 'expired' ||
          !Number(promo.is_not_ended)
        ) {
          throw badRequest('Promo sudah kedaluwarsa.');
        }

        if (promo.status !== 'active') {
          throw badRequest('Promo sedang tidak aktif.');
        }

        if (!Number(promo.is_started)) {
          throw badRequest('Promo belum mulai berlaku.');
        }

        if (total < Number(promo.min_purchase ?? 0)) {
          throw badRequest(
            'Belum memenuhi minimum belanja promo.'
          );
        }

        // Kuota total promo
        if (
          promo.usage_limit != null &&
          Number(promo.usage_limit) > 0
        ) {
          const [usedRows]: any = await conn.query(
            `SELECT COUNT(*) AS total
             FROM booking_promos bp
             INNER JOIN bookings b ON b.id = bp.booking_id
             WHERE bp.promo_id = ?
               AND (
                 b.booking_status IS NULL
                 OR LOWER(TRIM(b.booking_status))
                    NOT IN ('cancelled', 'canceled', 'refunded')
               )`,
            [promo.id]
          );

          if (
            Number(usedRows[0]?.total ?? 0) >=
            Number(promo.usage_limit)
          ) {
            throw badRequest('Kuota promo sudah penuh.');
          }
        }

        // Batas pemakaian per akun
        if (
          promo.per_customer_limit != null &&
          Number(promo.per_customer_limit) > 0
        ) {
          const [userUsedRows]: any = await conn.query(
            `SELECT COUNT(*) AS total
             FROM booking_promos bp
             INNER JOIN bookings b ON b.id = bp.booking_id
             INNER JOIN customers c ON c.id = b.customer_id
             WHERE bp.promo_id = ?
               AND (
                 c.user_id = ?
                 OR c.email = (
                   SELECT u.email FROM users u WHERE u.id = ? LIMIT 1
                 )
               )
               AND (
                 b.booking_status IS NULL
                 OR LOWER(TRIM(b.booking_status))
                    NOT IN ('cancelled', 'canceled', 'refunded')
               )`,
            [promo.id, input.user_id, input.user_id]
          );

          if (
            Number(userUsedRows[0]?.total ?? 0) >=
            Number(promo.per_customer_limit)
          ) {
            throw badRequest(
              'Batas pemakaian promo untuk akun ini sudah tercapai.'
            );
          }
        }

        // Hitung diskon (rumus sama dengan POST /api/promos/validate)
        let discount =
          promo.discount_type === 'percentage'
            ? Math.round(
                (total * Number(promo.discount_value)) / 100
              )
            : Math.round(Number(promo.discount_value));

        const maxDiscount =
          promo.max_discount == null
            ? null
            : Number(promo.max_discount);

        if (
          maxDiscount !== null &&
          maxDiscount > 0 &&
          discount > maxDiscount
        ) {
          discount = Math.round(maxDiscount);
        }

        // Total akhir minimal Rp1 supaya alur pembayaran valid
        discountAmount = Math.min(
          Math.max(discount, 0),
          Math.max(total - 1, 0)
        );
        promoId = Number(promo.id);
      }

      const finalTotal = total - discountAmount;

      // ------------------------------------------------------
      // 5. Cari customer berdasarkan user login
      // ------------------------------------------------------

      let customerId: number;

      const [custRows]: any = await conn.query(
        `SELECT id
         FROM customers
         WHERE user_id = ?
         LIMIT 1`,
        [input.user_id]
      );

      if (custRows.length) {
        customerId = Number(custRows[0].id);

        await conn.query(
          `UPDATE customers
           SET phone = ?
           WHERE id = ?`,
          [input.contact_phone, customerId]
        );
      } else {
        const [userRows]: any = await conn.query(
          `SELECT name, email
           FROM users
           WHERE id = ?
           LIMIT 1`,
          [input.user_id]
        );

        if (!userRows.length) {
          throw badRequest('Pengguna tidak ditemukan.');
        }

        const [custResult]: any = await conn.query(
          `INSERT INTO customers
             (
               user_id,
               customer_code,
               name,
               email,
               phone
             )
           VALUES (?, ?, ?, ?, ?)`,
          [
            input.user_id,
            `CUST-${Date.now()}-${randomBytes(3).toString('hex')}`,
            userRows[0].name,
            userRows[0].email,
            input.contact_phone,
          ]
        );

        customerId = Number(custResult.insertId);
      }

      // ------------------------------------------------------
      // 6. Buat kode booking
      // ------------------------------------------------------

      const today = new Date()
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, '');

      const bookingCode = `PRV-${today}-${randomBytes(3)
        .toString('hex')
        .toUpperCase()}`;

      // ------------------------------------------------------
      // 7. Simpan booking utama
      // ------------------------------------------------------

      const [bookingResult]: any = await conn.query(
        `INSERT INTO bookings
           (
             booking_code,
             customer_id,
             schedule_id,
             booking_type,
             created_by,
             passenger_count,
             ticket_price,
             subtotal,
             discount_amount,
             total_amount,
             booking_status,
             notes
           )
         VALUES (?, ?, NULL, 'private', ?, ?, ?, ?, ?, ?, 'pending', ?)`,
        [
          bookingCode,
          customerId,
          input.user_id,
          input.passenger_count,
          total,
          total,
          discountAmount,
          finalTotal,
          input.notes,
        ]
      );

      const bookingId = Number(bookingResult.insertId);

      // BARU: catat pemakaian promo
      if (promoId !== null && discountAmount > 0) {
        await conn.query(
          `INSERT INTO booking_promos
             (booking_id, promo_id, discount_amount)
           VALUES (?, ?, ?)`,
          [bookingId, promoId, discountAmount]
        );
      }

      // ------------------------------------------------------
      // 8. Simpan detail Private Trip
      // ------------------------------------------------------

      await conn.query(
        `INSERT INTO private_trip_bookings
           (
             booking_id,
             city_id,
             transport_id,
             contact_name,
             contact_phone,
             pickup_address,
             pickup_maps_link,
             pickup_area,
             pickup_date,
             pickup_time
           )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          bookingId,
          input.city_id,
          input.transport_id,
          input.contact_name,
          input.contact_phone,
          input.pickup_address,
          input.pickup_maps_link,
          input.pickup_area,
          input.pickup_date,
          input.pickup_time,
        ]
      );

      // ------------------------------------------------------
      // 9. Buat data pembayaran awal
      // ------------------------------------------------------

      await conn.query(
        `INSERT INTO payments
           (
             payment_code,
             booking_id,
             payment_method,
             amount,
             status
           )
         VALUES (?, ?, 'bank_transfer', ?, 'pending')`,
        [
          `PAY-${bookingCode}-${bookingId}`,
          bookingId,
          finalTotal,
        ]
      );

      // ------------------------------------------------------
      // 10. Simpan transaksi
      // ------------------------------------------------------

      await conn.commit();

      // ------------------------------------------------------
      // 11. Ambil kembali data booking
      // ------------------------------------------------------

      const rows = await this.queryBookings(
        'WHERE b.id = ?',
        [bookingId]
      );

      return rows[0];
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }
}