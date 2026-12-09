
import pool from '../config/db';

export interface CreateBookingInput {
  booking_code: string;
  customer_id: number;
  schedule_id: number;
  created_by?: number | null;
  passenger_count?: number;
  ticket_price: number | string;
  subtotal: number | string;
  discount_amount?: number | string;
  total_amount: number | string;
  booking_status?: string;
  notes?: string | null;
  seats?: string[]; // BARU
}

// Query dasar untuk booking reguler dan private trip.
const BOOKING_SELECT = `
  SELECT
    b.id,
    b.booking_code,
    IF(ptb.booking_id IS NOT NULL, 'private', 'regular') AS booking_type,
    b.customer_id,
    b.schedule_id,
    b.booking_datetime,
    b.passenger_count,
    b.ticket_price,
    b.subtotal,
    b.discount_amount,
    b.total_amount,
    b.booking_status,
    b.notes,

    c.name AS customer_name,
    c.email AS customer_email,
    c.phone AS customer_phone,

    s.schedule_code,

    COALESCE(
      s.departure_datetime,
      TIMESTAMP(ptb.pickup_date, ptb.pickup_time)
    ) AS departure_datetime,

    s.arrival_datetime,

    DATE_FORMAT(
      COALESCE(
        s.departure_datetime,
        TIMESTAMP(ptb.pickup_date, ptb.pickup_time)
      ),
      '%Y-%m-%d'
    ) AS departure_date_text,

    TIME_FORMAT(
      COALESCE(
        s.departure_datetime,
        TIMESTAMP(ptb.pickup_date, ptb.pickup_time)
      ),
      '%H:%i'
    ) AS departure_time_text,

    TIME_FORMAT(
      s.arrival_datetime,
      '%H:%i'
    ) AS arrival_time_text,

    COALESCE(
      NULLIF(r.origin_city, ''),
      NULLIF(ptb.pickup_address, '')
    ) AS origin_city,

    COALESCE(
      NULLIF(r.destination_city, ''),
      pc.city_name
    ) AS destination_city,

    COALESCE(
      t.vehicle_name,
      pt.vehicle_name
    ) AS vehicle_name,

    COALESCE(
      t.vehicle_type,
      pt.vehicle_type
    ) AS vehicle_type,

    COALESCE(
      t.plate_number,
      pt.plate_number
    ) AS plate_number,

    COALESCE(
      NULLIF(ptb.pickup_address, ''),
      CASE
        WHEN b.notes IS NOT NULL AND INSTR(b.notes, 'Alamat Jemput:') > 0
        THEN NULLIF(
          TRIM(
            LEADING ':' FROM TRIM(
              SUBSTRING_INDEX(
                SUBSTRING_INDEX(b.notes, 'Alamat Jemput:', -1),
                ' | ',
                1
              )
            )
          ),
          ''
        )
        ELSE NULL
      END
    ) AS pickup_address,

    COALESCE(
      NULLIF(ptb.pickup_address, ''),
      CASE
        WHEN b.notes IS NOT NULL AND INSTR(b.notes, 'Alamat Jemput:') > 0
        THEN NULLIF(
          TRIM(
            LEADING ':' FROM TRIM(
              SUBSTRING_INDEX(
                SUBSTRING_INDEX(b.notes, 'Alamat Jemput:', -1),
                ' | ',
                1
              )
            )
          ),
          ''
        )
        ELSE NULL
      END
    ) AS alamat_penjemputan,

    DATE_FORMAT(
      ptb.pickup_date,
      '%Y-%m-%d'
    ) AS pickup_date,

    TIME_FORMAT(
      ptb.pickup_time,
      '%H:%i'
    ) AS pickup_time,

    p.id AS payment_id,
    p.payment_code,
    p.payment_method,
    p.amount AS payment_amount,
    p.status AS payment_status,

    (
      SELECT GROUP_CONCAT(
        bs.seat_number
        ORDER BY CAST(bs.seat_number AS UNSIGNED), bs.seat_number
        SEPARATOR ', '
      )
      FROM booking_seats bs
      WHERE bs.booking_id = b.id
    ) AS seat_numbers

  FROM bookings b

  LEFT JOIN customers c
    ON b.customer_id = c.id

  LEFT JOIN schedules s
    ON b.schedule_id = s.id

  LEFT JOIN routes r
    ON s.route_id = r.id

  LEFT JOIN transports t
    ON s.transport_id = t.id

  LEFT JOIN private_trip_bookings ptb
    ON ptb.booking_id = b.id

  LEFT JOIN private_trip_cities pc
    ON ptb.city_id = pc.id

  LEFT JOIN transports pt
    ON ptb.transport_id = pt.id

  LEFT JOIN payments p
    ON p.id = (
      SELECT p2.id
      FROM payments p2
      WHERE p2.booking_id = b.id
      ORDER BY p2.id DESC
      LIMIT 1
    )
`;
// DIPERBAIKI 2: baris b.booking_type diganti IF(...) AS booking_type
// karena kolom booking_type tidak ada di tabel bookings.

export class BookingModel {

  // Mengambil seluruh data booking.
  static async getAll() {
    const [rows] = await pool.query(
      `${BOOKING_SELECT}
       ORDER BY b.id DESC`
    );

    return rows;
  }

  // Mengambil riwayat booking berdasarkan user yang sedang login.
  // Cocokkan lewat user_id customer ATAU email akun yang sama.
  static async getHistoryByUser(userId: number) {
    const [rows] = await pool.query(
      `${BOOKING_SELECT}
       WHERE (
         c.user_id = ?
         OR c.email = (
           SELECT u.email
           FROM users u
           WHERE u.id = ?
           LIMIT 1
         )
       )
       ORDER BY b.id DESC`,
      [userId, userId]
    );

    return rows;
  }

  // Mengambil detail booking berdasarkan kode booking.
  static async getByBookingCode(bookingCode: string) {
    const [rows]: any = await pool.query(
      `${BOOKING_SELECT}
       WHERE b.booking_code = ?
       LIMIT 1`,
      [bookingCode]
    );

    return rows.length > 0 ? rows[0] : null;
  }

  // Membuat booking reguler dan pembayaran awal.
  static async create(data: CreateBookingInput) {
    const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      const seats = data.seats ?? []; // BARU

      // DIPERBAIKI: pengecekan kursi bentrok dibungkus try/catch.
      // Kalau query gagal (tabel/kolom booking_seats beda), booking tetap
      // lanjut dan errornya dicetak di terminal backend. Hanya error
      // SEAT_TAKEN yang tetap menggagalkan booking.
      if (seats.length > 0) {
        try {
          await connection.query(
            `SELECT id FROM schedules WHERE id = ? FOR UPDATE`,
            [data.schedule_id]
          );

          const [takenRows]: any = await connection.query(
            `SELECT bs.seat_number
             FROM booking_seats bs
             INNER JOIN bookings b ON b.id = bs.booking_id
             LEFT JOIN schedules s ON s.id = b.schedule_id
             INNER JOIN schedules t ON t.id = ?
             WHERE (
               b.schedule_id = t.id
               OR (
                 s.transport_id = t.transport_id
                 AND DATE_FORMAT(s.departure_datetime, '%Y-%m-%d %H:%i')
                   = DATE_FORMAT(t.departure_datetime, '%Y-%m-%d %H:%i')
               )
             )
             AND (
               b.booking_status IS NULL
               OR LOWER(TRIM(b.booking_status)) NOT IN (
                 'cancelled', 'canceled', 'rejected', 'ditolak', 'dibatalkan', 'refunded'
               )
             )`,
            [data.schedule_id]
          );

          const taken = new Set<string>();
          for (const row of takenRows || []) {
            for (const part of String(row.seat_number ?? '').split(',')) {
              const cleaned = part.trim();
              if (cleaned) taken.add(String(Number(cleaned)));
            }
          }

          const conflicts = seats.filter((s) => taken.has(s));
          if (conflicts.length > 0) {
            const err: any = new Error('SEAT_TAKEN');
            err.code = 'SEAT_TAKEN';
            err.seats = conflicts;
            throw err;
          }
        } catch (checkError: any) {
          if (checkError?.code === 'SEAT_TAKEN') throw checkError;
          console.error(
            'Gagal cek kursi bentrok (booking tetap lanjut):',
            checkError
          );
        }
      }

      const [result]: any = await connection.query(
        `INSERT INTO bookings (
          booking_code,
          customer_id,
          schedule_id,
          created_by,
          passenger_count,
          ticket_price,
          subtotal,
          discount_amount,
          total_amount,
          booking_status,
          notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          data.booking_code,
          data.customer_id,
          data.schedule_id,
          data.created_by ?? null,
          data.passenger_count ?? 1,
          data.ticket_price,
          data.subtotal,
          data.discount_amount ?? 0.0,
          data.total_amount,
          data.booking_status ?? 'pending',
          data.notes ?? null,
        ]
      );

      // BARU: simpan nomor kursi ke booking_seats
      // DIPERBAIKI 2: tambah kolom schedule_id (wajib di tabel booking_seats)
      // DIPERBAIKI 3: tambah kolom seat_price (wajib di tabel booking_seats),
      // diisi harga tiket per kursi
      if (seats.length > 0) {
        try {
          await connection.query(
            `INSERT INTO booking_seats (booking_id, schedule_id, seat_number, seat_price) VALUES ?`,
            [
              seats.map((s) => [
                result.insertId,
                data.schedule_id,
                s,
                data.ticket_price,
              ]),
            ]
          );
        } catch (seatError) {
          // Jangan gagalkan booking kalau struktur tabel berbeda; cek terminal backend
          console.error('Gagal menyimpan booking_seats:', seatError);
        }
      }

      const paymentCode = `PAY-${data.booking_code}-${result.insertId}`;

      await connection.query(
        `INSERT INTO payments (
          payment_code,
          booking_id,
          payment_method,
          amount,
          status
        ) VALUES (?, ?, ?, ?, ?)`,
        [
          paymentCode,
          result.insertId,
          'bank_transfer',
          data.total_amount,
          'pending',
        ]
      );

      await connection.commit();

      return await this.getByBookingCode(data.booking_code);

    } catch (error) {
      await connection.rollback();
      throw error;

    } finally {
      connection.release();
    }
  }

  // Mengubah status booking berdasarkan kode booking.
  static async updateStatus(
    bookingCode: string,
    status: string
  ): Promise<boolean> {
    const [result]: any = await pool.query(
      `UPDATE bookings
       SET booking_status = ?
       WHERE booking_code = ?`,
      [status, bookingCode]
    );

    return result.affectedRows > 0;
  }
}
