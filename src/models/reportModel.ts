import { RowDataPacket } from 'mysql2';
import pool from '../config/db';

export interface ReportFilter {
  startDate?: string | undefined; // format: YYYY-MM-DD
  endDate?: string | undefined;   // format: YYYY-MM-DD
}

interface BookingRow extends RowDataPacket {
  id: number;
  booking_code: string;
  total_amount: number | string;
  booking_status: string;
  created_at: string | Date;
}

interface DailyRow extends RowDataPacket {
  date: string;
  gross_revenue: number | string;
  booking_count: number | string;
}

interface StatusRow extends RowDataPacket {
  booking_status: string;
  count: number | string;
}

interface RefundRow extends RowDataPacket {
  total_refund: number | string;
  refund_count: number | string;
}

export class ReportModel {
  static async getTransactionReport(filter: ReportFilter = {}) {
    const conditions: string[] = [];
    const params: (string | number)[] = [];

    if (filter.startDate) {
      conditions.push('DATE(b.created_at) >= ?');
      params.push(filter.startDate);
    }
    if (filter.endDate) {
      conditions.push('DATE(b.created_at) <= ?');
      params.push(filter.endDate);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Mengambil data laporan transaksi dengan kolom yang valid dari tabel bookings
    const query = `
      SELECT id, booking_code, total_amount, booking_status, created_at
      FROM bookings b
      ${whereClause}
      ORDER BY b.created_at DESC
    `;
    const [rows] = await pool.query<BookingRow[]>(query, params);

    const [summaryRows] = await pool.query<RowDataPacket[]>(
      `
        SELECT
          COUNT(*) AS total_bookings,
          COALESCE(SUM(b.total_amount), 0) AS gross_revenue,
          COALESCE(SUM(CASE
            WHEN LOWER(b.booking_status) IN ('confirmed', 'paid', 'completed', 'selesai', 'dikonfirmasi')
            THEN b.total_amount ELSE 0
          END), 0) AS confirmed_revenue,
          COALESCE(SUM(CASE
            WHEN LOWER(b.booking_status) IN ('confirmed', 'paid', 'completed', 'selesai', 'dikonfirmasi')
            THEN 1 ELSE 0
          END), 0) AS confirmed_count
        FROM bookings b
        ${whereClause}
      `,
      params
    );
    const summaryRow: Record<string, unknown> = summaryRows[0] ?? {};

    let totalRefund = 0;
    let refundCount = 0;
    try {
      const refundConditions: string[] = [];
      const refundParams: (string | number)[] = [];

      if (filter.startDate) {
        refundConditions.push('DATE(created_at) >= ?');
        refundParams.push(filter.startDate);
      }
      if (filter.endDate) {
        refundConditions.push('DATE(created_at) <= ?');
        refundParams.push(filter.endDate);
      }

      const refundWhere =
        refundConditions.length > 0
          ? `WHERE ${refundConditions.join(' AND ')}`
          : '';

      const [refundRows] = await pool.query<RefundRow[]>(
        `
          SELECT
            COALESCE(SUM(amount), 0) AS total_refund,
            COUNT(*) AS refund_count
          FROM refunds
          ${refundWhere}
        `,
        refundParams
      );
      const firstRefund = refundRows[0];
      totalRefund = Number(firstRefund?.total_refund ?? 0);
      refundCount = Number(firstRefund?.refund_count ?? 0);
    } catch (_) {
      totalRefund = 0;
      refundCount = 0;
    }

    const [dailyRows] = await pool.query<DailyRow[]>(
      `
        SELECT
          DATE_FORMAT(b.created_at, '%Y-%m-%d') AS date,
          COALESCE(SUM(b.total_amount), 0) AS gross_revenue,
          COUNT(*) AS booking_count
        FROM bookings b
        ${whereClause}
        GROUP BY DATE_FORMAT(b.created_at, '%Y-%m-%d')
        ORDER BY date ASC
      `,
      params
    );

    const [statusRows] = await pool.query<StatusRow[]>(
      `
        SELECT
          b.booking_status,
          COUNT(*) AS count
        FROM bookings b
        ${whereClause}
        GROUP BY b.booking_status
      `,
      params
    );

    const grossRevenue = Number(summaryRow['gross_revenue'] ?? 0);
    const netRevenue = Math.max(0, grossRevenue - totalRefund);

    return {
      summary: {
        totalBookings: Number(summaryRow['total_bookings'] ?? 0),
        confirmedCount: Number(summaryRow['confirmed_count'] ?? 0),
        confirmedRevenue: Number(summaryRow['confirmed_revenue'] ?? 0),
        grossRevenue,
        totalRefund,
        refundCount,
        netRevenue,
      },
      dailyRevenue: dailyRows.map((r) => ({
        date: r.date,
        grossRevenue: Number(r.gross_revenue ?? 0),
        bookingCount: Number(r.booking_count ?? 0),
      })),
      statusBreakdown: statusRows.map((r) => ({
        status: r.booking_status,
        count: Number(r.count ?? 0),
      })),
      transactions: rows,
    };
  }
}