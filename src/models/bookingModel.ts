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
}

// Query dasar untuk booking reguler dan private trip.
const BOOKING_SELECT = `
  SELECT
    b.id,
    b.booking_code,
    b.booking_type,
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

    ptb.pickup_address,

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
    p.status AS payment_status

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