import { randomBytes } from 'crypto';
import type { PoolConnection } from 'mysql2/promise';
import pool from '../config/db';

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
  pickup_date: string; // YYYY-MM-DD
  pickup_time: string; // HH:mm
  contact_name: string;
  contact_phone: string;
  notes: string | null;
}

const badRequest = (message: string) => {
  const err: any = new Error(message);
  err.status = 400;
  return err;
};

const BOOKING_SELECT = `
  SELECT
    b.id,
    b.booking_code,
    b.booking_status,
    b.booking_datetime,
    b.passenger_count,
    b.total_amount,
    b.notes,
    c.name AS customer_name,
    c.phone AS customer_phone,
    ptb.contact_name,
    ptb.contact_phone,
    ptb.pickup_address,
    ptb.pickup_maps_link,
    DATE_FORMAT(ptb.pickup_date, '%Y-%m-%d') AS pickup_date,
    TIME_FORMAT(ptb.pickup_time, '%H:%i') AS pickup_time,
    pc.city_name,
    t.vehicle_name,
    t.vehicle_type,
    t.plate_number,
    (SELECT p.status FROM payments p
      WHERE p.booking_id = b.id ORDER BY p.id DESC LIMIT 1) AS payment_status
  FROM private_trip_bookings ptb
  JOIN bookings b ON b.id = ptb.booking_id
  JOIN customers c ON c.id = b.customer_id
  JOIN private_trip_cities pc ON pc.id = ptb.city_id
  JOIN transports t ON t.id = ptb.transport_id
`;

export class PrivateTripModel {
  // Menempelkan daftar destinasi ke setiap kota
  private static async attachDestinations(cities: any[]) {
    if (!cities.length) return [];

    const ids = cities.map((c) => c.id);

    const [rows]: any = await pool.query(
      `SELECT id, city_id, destination_name, description, sort_order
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
        (d: any) => Number(d.city_id) === Number(city.id)
      ),
    }));
  }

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
           (city_id, destination_name, description, sort_order)
         VALUES (?, ?, ?, ?)`,
        [cityId, item.destination_name, item.description, order]
      );
      order++;
    }
  }

  // ===== KOTA (ADMIN + MOBILE) =====

  static async getCities(onlyActive = false) {
    const [rows]: any = await pool.query(
      `SELECT * FROM private_trip_cities
       ${onlyActive ? "WHERE status = 'active'" : ''}
       ORDER BY city_name ASC`
    );

    return this.attachDestinations(rows);
  }

  static async getCityById(id: number) {
    const [rows]: any = await pool.query(
      'SELECT * FROM private_trip_cities WHERE id = ? LIMIT 1',
      [id]
    );

    if (!rows.length) return null;

    const [city] = await this.attachDestinations(rows);
    return city;
  }

  static async createCity(data: CityInput): Promise<number> {
    const conn = await pool.getConnection();

    try {
      await conn.beginTransaction();

      const [result]: any = await conn.query(
        `INSERT INTO private_trip_cities
           (city_name, description, image_url, price, duration_days, facilities, status)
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

      await this.replaceDestinations(conn, result.insertId, data.destinations);

      await conn.commit();
      return result.insertId;
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }

  static async updateCity(id: number, data: CityInput): Promise<void> {
    const conn = await pool.getConnection();

    try {
      await conn.beginTransaction();

      await conn.query(
        `UPDATE private_trip_cities SET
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

      await this.replaceDestinations(conn, id, data.destinations);

      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }

  static async deleteCity(id: number): Promise<void> {
    await pool.query('DELETE FROM private_trip_cities WHERE id = ?', [id]);
  }

  // ===== UNIT (MOBILE) =====

  // Unit yang tersedia dan kapasitasnya cukup untuk jumlah penumpang
  static async getAvailableUnits(passengers: number) {
    const [rows]: any = await pool.query(
      `SELECT
         id, transport_code, vehicle_name, vehicle_type, plate_number,
         capacity, facilities, description, image_url, private_trip_surcharge
       FROM transports
       WHERE status = 'available' AND capacity >= ?
       ORDER BY capacity ASC, vehicle_name ASC`,
      [passengers]
    );

    return rows.map((r: any) => ({
      ...r,
      private_trip_surcharge: Number(r.private_trip_surcharge),
    }));
  }

  // ===== BOOKING =====

  private static async queryBookings(where: string, params: any[]) {
    const [rows]: any = await pool.query(
      `${BOOKING_SELECT} ${where} ORDER BY b.id DESC`,
      params
    );

    return rows.map((r: any) => ({
      ...r,
      total_amount: Number(r.total_amount),
    }));
  }

  static async getAllBookings() {
    return this.queryBookings('', []);
  }

  static async getBookingsByUser(userId: number) {
    return this.queryBookings('WHERE c.user_id = ?', [userId]);
  }

  static async createBooking(input: CreatePrivateBookingInput) {
    const conn = await pool.getConnection();

    try {
      await conn.beginTransaction();

      // 1) Kota harus aktif
      const [cityRows]: any = await conn.query(
        "SELECT id, price FROM private_trip_cities WHERE id = ? AND status = 'active' LIMIT 1",
        [input.city_id]
      );
      if (!cityRows.length) {
        throw badRequest('Kota privat trip tidak ditemukan atau tidak aktif.');
      }

      // 2) Unit harus tersedia dan muat untuk jumlah penumpang
      const [unitRows]: any = await conn.query(
        "SELECT id, capacity, private_trip_surcharge FROM transports WHERE id = ? AND status = 'available' LIMIT 1",
        [input.transport_id]
      );
      if (!unitRows.length) {
        throw badRequest('Unit transportasi tidak tersedia.');
      }
      if (Number(unitRows[0].capacity) < input.passenger_count) {
        throw badRequest('Kapasitas unit tidak cukup untuk jumlah penumpang.');
      }

      // 3) Harga = harga kota + tambahan harga unit
      const total =
        Number(cityRows[0].price) + Number(unitRows[0].private_trip_surcharge);

      // 4) Cari customer dari user login, buat kalau belum ada
      let customerId: number;

      const [custRows]: any = await conn.query(
        'SELECT id FROM customers WHERE user_id = ? LIMIT 1',
        [input.user_id]
      );

      if (custRows.length) {
        customerId = Number(custRows[0].id);
      } else {
        const [userRows]: any = await conn.query(
          'SELECT name, email FROM users WHERE id = ? LIMIT 1',
          [input.user_id]
        );
        if (!userRows.length) throw badRequest('Pengguna tidak ditemukan.');

        const [custResult]: any = await conn.query(
          `INSERT INTO customers (user_id, customer_code, name, email, phone)
           VALUES (?, ?, ?, ?, ?)`,
          [
            input.user_id,
            `CUST-${Date.now()}-${randomBytes(3).toString('hex')}`,
            userRows[0].name,
            userRows[0].email,
            input.contact_phone,
          ]
        );
        customerId = custResult.insertId;
      }

      // 5) Buat booking (type private, tanpa schedule)
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const bookingCode = `PRV-${today}-${randomBytes(3)
        .toString('hex')
        .toUpperCase()}`;

      const [bookingResult]: any = await conn.query(
        `INSERT INTO bookings (
           booking_code, customer_id, schedule_id, booking_type, created_by,
           passenger_count, ticket_price, subtotal, discount_amount,
           total_amount, booking_status, notes
         ) VALUES (?, ?, NULL, 'private', ?, ?, ?, ?, 0, ?, 'pending', ?)`,
        [
          bookingCode,
          customerId,
          input.user_id,
          input.passenger_count,
          total,
          total,
          total,
          input.notes,
        ]
      );

      const bookingId = bookingResult.insertId;

      // 6) Detail privat trip
      await conn.query(
        `INSERT INTO private_trip_bookings (
           booking_id, city_id, transport_id, contact_name, contact_phone,
           pickup_address, pickup_maps_link, pickup_date, pickup_time
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          bookingId,
          input.city_id,
          input.transport_id,
          input.contact_name,
          input.contact_phone,
          input.pickup_address,
          input.pickup_maps_link,
          input.pickup_date,
          input.pickup_time,
        ]
      );

      // 7) Pembayaran awal (pending)
      await conn.query(
        `INSERT INTO payments (payment_code, booking_id, payment_method, amount, status)
         VALUES (?, ?, 'bank_transfer', ?, 'pending')`,
        [`PAY-${bookingCode}-${bookingId}`, bookingId, total]
      );

      await conn.commit();

      const rows = await this.queryBookings('WHERE b.id = ?', [bookingId]);
      return rows[0];
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }
}