import { ResultSetHeader, RowDataPacket } from 'mysql2';
import pool from '../config/db';

export interface PaymentRow extends RowDataPacket {
  id: number;
  payment_code: string;
  booking_id: number;
  payment_method: string;
  amount: number;
  payment_date: string | null;
  proof_url: string | null;
  transaction_reference: string | null;
  status: string;
  verified_by: number | null;
  verified_at: string | null;
  admin_note: string | null;

  booking_code?: string | null;
  booking_type?: 'regular' | 'private';
  booking_status?: string;
  booking_datetime?: string;

  customer_name?: string | null;
  customer_email?: string | null;
  customer_phone?: string | null;

  schedule_code?: string | null;
  departure_datetime?: string | null;
  arrival_datetime?: string | null;
  origin_city?: string | null;
  destination_city?: string | null;

  pickup_date?: string | null;
  pickup_time?: string | null;
  pickup_address?: string | null;
  city_name?: string | null;
  vehicle_name?: string | null;
  plate_number?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
}

export interface CreatePaymentData {
  payment_code: string;
  booking_id: number;
  payment_method:
    | 'bank_transfer'
    | 'cash'
    | 'qris'
    | 'e_wallet'
    | 'credit_card'
    | 'other';
  amount: number;
  payment_date?: string | null;
  proof_url?: string | null;
  transaction_reference?: string | null;
}

// DIPERBAIKI: b.booking_type diganti IF(...) AS booking_type karena kolom
// booking_type tidak ada di tabel bookings.
const paymentSelect = `
  SELECT
    p.id,
    p.payment_code,
    p.booking_id,
    p.payment_method,
    p.amount,
    p.payment_date,
    p.proof_url,
    p.transaction_reference,
    p.status,
    p.verified_by,
    p.verified_at,
    p.admin_note,

    b.booking_code,
    IF(ptb.booking_id IS NOT NULL, 'private', 'regular') AS booking_type,
    b.booking_datetime,
    b.customer_id,
    b.schedule_id,
    b.booking_status,

    c.name AS customer_name,
    c.email AS customer_email,
    c.phone AS customer_phone,

    s.schedule_code,
    s.departure_datetime,
    s.arrival_datetime,

    r.origin_city,
    r.destination_city,

    ptb.pickup_date,
    ptb.pickup_time,
    ptb.pickup_address,
    ptb.contact_name,
    ptb.contact_phone,

    ptc.city_name,

    t.vehicle_name,
    t.plate_number

  FROM payments p

  LEFT JOIN bookings b
    ON b.id = p.booking_id

  LEFT JOIN customers c
    ON c.id = b.customer_id

  LEFT JOIN schedules s
    ON s.id = b.schedule_id

  LEFT JOIN routes r
    ON r.id = s.route_id

  LEFT JOIN private_trip_bookings ptb
    ON ptb.booking_id = b.id

  LEFT JOIN private_trip_cities ptc
    ON ptc.id = ptb.city_id

  LEFT JOIN transports t
    ON t.id = ptb.transport_id
`;

export class PaymentModel {
  // Mengambil seluruh pembayaran reguler dan Private Trip untuk dashboard admin.
  static async getAll(): Promise<PaymentRow[]> {
    const [rows] = await pool.query<PaymentRow[]>(
      `${paymentSelect}
       ORDER BY p.id DESC`
    );

    return rows;
  }

  // Mengambil detail pembayaran berdasarkan ID.
  static async getById(id: number): Promise<PaymentRow | null> {
    const [rows] = await pool.query<PaymentRow[]>(
      `${paymentSelect}
       WHERE p.id = ?
       LIMIT 1`,
      [id]
    );

    return rows.length > 0 ? rows[0] ?? null : null;
  }

  // Tetap dipertahankan untuk API pembayaran reguler.
  static async create(data: CreatePaymentData): Promise<number> {
    const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      const [bookingRows] = await connection.query<RowDataPacket[]>(
        `SELECT id, total_amount
         FROM bookings
         WHERE id = ?
         LIMIT 1`,
        [data.booking_id]
      );

      if (bookingRows.length === 0) {
        throw new Error('BOOKING_NOT_FOUND');
      }

      const booking = bookingRows[0];

      if (!booking) {
        throw new Error('BOOKING_NOT_FOUND');
      }

      const [existingPayments] = await connection.query<RowDataPacket[]>(
        `SELECT id
         FROM payments
         WHERE booking_id = ?
           AND status IN ('pending', 'verified')
         LIMIT 1`,
        [data.booking_id]
      );

      if (existingPayments.length > 0) {
        throw new Error('PAYMENT_ALREADY_EXISTS');
      }

      if (Number(data.amount) !== Number(booking.total_amount)) {
        throw new Error('PAYMENT_AMOUNT_MISMATCH');
      }

      const [result] = await connection.query<ResultSetHeader>(
        `INSERT INTO payments (
          payment_code,
          booking_id,
          payment_method,
          amount,
          payment_date,
          proof_url,
          transaction_reference,
          status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
        [
          data.payment_code,
          data.booking_id,
          data.payment_method,
          data.amount,
          data.payment_date ?? null,
          data.proof_url ?? null,
          data.transaction_reference ?? null,
        ]
      );

      await connection.commit();

      return result.insertId;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  // Memperbarui status pembayaran oleh admin.
  static async updateStatus(
    id: number,
    status: 'pending' | 'verified' | 'rejected',
    adminId?: number,
    adminNote: string | null = null
  ): Promise<boolean> {
    const [result] = await pool.query<ResultSetHeader>(
      `UPDATE payments
       SET status = ?,
           verified_by = ?,
           verified_at = CASE
             WHEN ? = 'pending' THEN NULL
             ELSE NOW()
           END,
           admin_note = ?
       WHERE id = ?
         AND status = 'pending'`,
      [
        status,
        status === 'pending' ? null : adminId ?? null,
        status,
        adminNote,
        id,
      ]
    );

    return result.affectedRows > 0;
  }
}

export default PaymentModel;