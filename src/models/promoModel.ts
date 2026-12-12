import pool from '../config/db';
import { ResultSetHeader, RowDataPacket } from 'mysql2';

export interface Promo {
  id: number;
  promo_code: string;
  promo_name: string;
  description: string | null;
  discount_type: 'percentage' | 'fixed';
  discount_value: number;
  max_discount: number | null;
  min_purchase: number;
  usage_limit: number | null;
  per_customer_limit: number | null;
  starts_at: string;
  ends_at: string;
  status: 'active' | 'inactive' | 'expired';
  created_at?: string;
  updated_at?: string;
}

// Promo + penanda periode (dihitung oleh MySQL supaya tidak
// bentrok zona waktu antara Node.js dan database)
export interface PromoWithValidity extends Promo {
  is_started: number;
  is_not_ended: number;
}

export type CreatePromo = Omit<
  Promo,
  'id' | 'created_at' | 'updated_at'
>;

export class PromoModel {

  // Mengambil semua promo
  static async getAll(): Promise<Promo[]> {
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT * FROM promos ORDER BY id DESC'
    );

    return rows as Promo[];
  }

  // Mengambil promo berdasarkan ID
  static async getById(id: number): Promise<Promo | null> {
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT * FROM promos WHERE id = ?',
      [id]
    );

    if (rows.length === 0) {
      return null;
    }

    return rows[0] as Promo;
  }

  // Mengambil promo berdasarkan kode (tidak peka huruf besar/kecil)
  static async getByCode(code: string): Promise<PromoWithValidity | null> {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT *,
              (starts_at <= NOW()) AS is_started,
              (ends_at >= NOW()) AS is_not_ended
       FROM promos
       WHERE UPPER(TRIM(promo_code)) = UPPER(TRIM(?))
       LIMIT 1`,
      [code]
    );

    if (rows.length === 0) {
      return null;
    }

    return rows[0] as PromoWithValidity;
  }

  // BARU: promo yang berstatus aktif dan sedang dalam periode berlaku.
  // Perbandingan tanggal dilakukan MySQL (NOW()) supaya tidak bentrok
  // zona waktu dengan Node.js atau jam HP.
  static async getActive(): Promise<Promo[]> {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT *
       FROM promos
       WHERE status = 'active'
         AND starts_at <= NOW()
         AND ends_at >= NOW()
       ORDER BY ends_at ASC, id DESC`
    );

    return rows as Promo[];
  }

  // Jumlah pemakaian promo (booking batal/refund tidak dihitung)
  static async countUsage(promoId: number): Promise<number> {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total
       FROM booking_promos bp
       INNER JOIN bookings b ON b.id = bp.booking_id
       WHERE bp.promo_id = ?
         AND (
           b.booking_status IS NULL
           OR LOWER(TRIM(b.booking_status)) NOT IN ('cancelled', 'canceled', 'refunded')
         )`,
      [promoId]
    );

    return Number(rows[0]?.total ?? 0);
  }

  // Jumlah pemakaian promo oleh satu akun pelanggan
  // (pencocokan customer sama seperti riwayat booking: user_id atau email)
  static async countUsageByUser(
    promoId: number,
    userId: number
  ): Promise<number> {
    const [rows] = await pool.query<RowDataPacket[]>(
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
           OR LOWER(TRIM(b.booking_status)) NOT IN ('cancelled', 'canceled', 'refunded')
         )`,
      [promoId, userId, userId]
    );

    return Number(rows[0]?.total ?? 0);
  }

  // Menambahkan promo
  static async create(data: CreatePromo): Promise<number> {
    const [result] = await pool.query<ResultSetHeader>(
      `INSERT INTO promos (
        promo_code,
        promo_name,
        description,
        discount_type,
        discount_value,
        max_discount,
        min_purchase,
        usage_limit,
        per_customer_limit,
        starts_at,
        ends_at,
        status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.promo_code,
        data.promo_name,
        data.description,
        data.discount_type,
        data.discount_value,
        data.max_discount,
        data.min_purchase,
        data.usage_limit,
        data.per_customer_limit,
        data.starts_at,
        data.ends_at,
        data.status
      ]
    );

    return result.insertId;
  }

  // Memperbarui promo
  static async update(
    id: number,
    data: CreatePromo
  ): Promise<boolean> {
    const [result] = await pool.query<ResultSetHeader>(
      `UPDATE promos SET
        promo_code = ?,
        promo_name = ?,
        description = ?,
        discount_type = ?,
        discount_value = ?,
        max_discount = ?,
        min_purchase = ?,
        usage_limit = ?,
        per_customer_limit = ?,
        starts_at = ?,
        ends_at = ?,
        status = ?
      WHERE id = ?`,
      [
        data.promo_code,
        data.promo_name,
        data.description,
        data.discount_type,
        data.discount_value,
        data.max_discount,
        data.min_purchase,
        data.usage_limit,
        data.per_customer_limit,
        data.starts_at,
        data.ends_at,
        data.status,
        id
      ]
    );

    return result.affectedRows > 0;
  }

  // Menghapus promo
  static async delete(id: number): Promise<boolean> {
    const [result] = await pool.query<ResultSetHeader>(
      'DELETE FROM promos WHERE id = ?',
      [id]
    );

    return result.affectedRows > 0;
  }
}