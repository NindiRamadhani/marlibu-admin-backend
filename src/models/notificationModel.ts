import pool from '../config/db';

export interface NotificationInput {
  user_id: number;
  category?: 'Promo' | 'Informasi' | 'Sistem';
  title: string;
  message: string;
  action?: string | null;
  ref_type?: string | null;
  ref_id?: number | null;
}

export const NotificationModel = {
  async create(input: NotificationInput) {
    const [result]: any = await pool.query(
      `INSERT INTO notifications
         (user_id, category, title, message, action, ref_type, ref_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        input.user_id,
        input.category ?? 'Informasi',
        input.title,
        input.message,
        input.action ?? null,
        input.ref_type ?? null,
        input.ref_id ?? null,
      ]
    );
    return result;
  },

  // BARU: kirim satu notifikasi yang sama ke semua pelanggan (role 'user')
  async broadcastToUsers(input: Omit<NotificationInput, 'user_id'>) {
    const [result]: any = await pool.query(
      `INSERT INTO notifications
         (user_id, category, title, message, action, ref_type, ref_id)
       SELECT id, ?, ?, ?, ?, ?, ?
       FROM users
       WHERE role = 'user'`,
      [
        input.category ?? 'Informasi',
        input.title,
        input.message,
        input.action ?? null,
        input.ref_type ?? null,
        input.ref_id ?? null,
      ]
    );
    return result;
  },

  async getByUser(userId: number, limit = 50) {
    const [rows]: any = await pool.query(
      `SELECT id, category, title, message, action, ref_type, ref_id, is_read, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT ?`,
      [userId, limit]
    );
    return rows;
  },

  async countUnread(userId: number): Promise<number> {
    const [rows]: any = await pool.query(
      'SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND is_read = 0',
      [userId]
    );
    return Number(rows[0]?.total ?? 0);
  },

  async markRead(id: number, userId: number) {
    await pool.query(
      'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
      [id, userId]
    );
  },

  async markAllRead(userId: number) {
    await pool.query(
      'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0',
      [userId]
    );
  },
};