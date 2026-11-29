import { Request, Response } from 'express';
import pool from '../config/db';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { randomBytes } from 'crypto';

const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID
);

// LOGIN EMAIL DAN PASSWORD
export const login = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      res.status(400).json({
        success: false,
        message: 'Email dan password wajib diisi.',
      });
      return;
    }

    const [rows]: any = await pool.query(
      'SELECT * FROM users WHERE email = ? LIMIT 1',
      [String(email).trim().toLowerCase()]
    );

    if (!rows.length) {
      res.status(401).json({
        success: false,
        message: 'Email atau password salah.',
      });
      return;
    }

    const user = rows[0];

    if (Number(user.is_active) !== 1) {
      res.status(403).json({
        success: false,
        message: 'Akun tidak aktif.',
      });
      return;
    }

    if (!user.password_hash) {
      res.status(401).json({
        success: false,
        message: 'Gunakan Google Login untuk akun ini.',
      });
      return;
    }

    const passwordMatch = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!passwordMatch) {
      res.status(401).json({
        success: false,
        message: 'Email atau password salah.',
      });
      return;
    }

    if (user.role !== 'admin') {
      res.status(403).json({
        success: false,
        message: 'Akses ditolak. Akun ini bukan administrator.',
      });
      return;
    }

    const secret = process.env.JWT_SECRET;

    if (!secret) {
      res.status(500).json({
        success: false,
        message: 'JWT_SECRET belum dikonfigurasi.',
      });
      return;
    }

    const token = jwt.sign(
      {
        id: Number(user.id),
        email: user.email,
        role: user.role,
      },
      secret,
      { expiresIn: '1d' }
    );

    await pool.query(
      'UPDATE users SET last_login_at = NOW() WHERE id = ?',
      [user.id]
    );

    res.status(200).json({
      success: true,
      message: 'Login berhasil.',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan server.',
    });
  }
};


// GOOGLE LOGIN
export const googleLogin = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { idToken } = req.body;

    if (!idToken) {
      res.status(400).json({
        success: false,
        message: 'Google ID token wajib dikirim.',
      });
      return;
    }

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const secret = process.env.JWT_SECRET;

    if (!clientId || !secret) {
      res.status(500).json({
        success: false,
        message: 'Konfigurasi Google atau JWT belum tersedia.',
      });
      return;
    }

    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: clientId,
    });

    const payload = ticket.getPayload();

    if (
      !payload ||
      !payload.email ||
      payload.email_verified !== true
    ) {
      res.status(401).json({
        success: false,
        message: 'Identitas Google tidak valid atau belum terverifikasi.',
      });
      return;
    }

    const email = payload.email.trim().toLowerCase();

    const [rows]: any = await pool.query(
      `SELECT id, name, email, role, is_active
       FROM users
       WHERE LOWER(email) = ?
       LIMIT 1`,
      [email]
    );

    if (!rows.length) {
      res.status(403).json({
        success: false,
        message: 'Email Google tidak terdaftar sebagai administrator.',
      });
      return;
    }

    const user = rows[0];

    if (Number(user.is_active) !== 1) {
      res.status(403).json({
        success: false,
        message: 'Akun administrator tidak aktif.',
      });
      return;
    }

    if (user.role !== 'admin') {
      res.status(403).json({
        success: false,
        message: 'Akses ditolak. Akun ini bukan administrator.',
      });
      return;
    }

    const token = jwt.sign(
      {
        id: Number(user.id),
        email: user.email,
        role: user.role,
      },
      secret,
      { expiresIn: '1d' }
    );

    await pool.query(
      `UPDATE users
       SET last_login_at = NOW(),
           email_verified_at = COALESCE(email_verified_at, NOW())
       WHERE id = ?`,
      [user.id]
    );

    res.status(200).json({
      success: true,
      message: 'Google Login berhasil.',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error('Google Login error:', error);
    res.status(401).json({
      success: false,
      message: 'Verifikasi Google gagal.',
    });
  }
};


// GANTI PASSWORD
export const changePassword = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const userId = req.user?.id;
    const { oldPassword, newPassword } = req.body;

    if (!userId) {
      res.status(401).json({
        success: false,
        message: 'Unauthorized. Token tidak valid atau sesi habis.',
      });
      return;
    }

    if (!oldPassword || !newPassword) {
      res.status(400).json({
        success: false,
        message: 'Password lama dan password baru wajib diisi.',
      });
      return;
    }

    const [rows]: any = await pool.query(
      'SELECT id, password_hash FROM users WHERE id = ? LIMIT 1',
      [userId]
    );

    if (!rows.length) {
      res.status(404).json({
        success: false,
        message: 'User tidak ditemukan di database.',
      });
      return;
    }

    const user = rows[0];

    if (!user.password_hash) {
      res.status(400).json({
        success: false,
        message: 'Akun ini menggunakan Google Login dan tidak memiliki password.',
      });
      return;
    }

    const passwordMatch = await bcrypt.compare(oldPassword, user.password_hash);

    if (!passwordMatch) {
      res.status(401).json({
        success: false,
        message: 'Password lama salah.',
      });
      return;
    }

    const saltRounds = 10;
    const newPasswordHash = await bcrypt.hash(newPassword, saltRounds);

    await pool.query(
      'UPDATE users SET password_hash = ? WHERE id = ?',
      [newPasswordHash, user.id]
    );

    res.status(200).json({
      success: true,
      message: 'Password berhasil diubah di database.',
    });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan server saat mengubah password.',
    });
  }
};


// ======================================================
// AUTH UNTUK APLIKASI MOBILE (role = 'user')
// ======================================================

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const signUserToken = (user: { id: number | string; email: string; role: string }): string | null => {
  const secret = process.env.JWT_SECRET;
  if (!secret) return null;
  return jwt.sign(
    { id: Number(user.id), email: user.email, role: user.role },
    secret,
    { expiresIn: '7d' }
  );
};

// REGISTER USER MOBILE
// Membuat baris di `users` (role user) sekaligus `customers` (user_id terhubung).
export const register = async (
  req: Request,
  res: Response
): Promise<void> => {
  const conn = await pool.getConnection();

  try {
    const name = String(req.body.name ?? '').trim();
    const username = String(req.body.username ?? '').trim().toLowerCase();
    const email = String(req.body.email ?? '').trim().toLowerCase();
    const password = String(req.body.password ?? '');
    const phone = String(req.body.phone ?? '').trim();

    if (!name || !email || !password) {
      res.status(400).json({ success: false, message: 'Nama, email, dan password wajib diisi.' });
      return;
    }

    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({ success: false, message: 'Format email tidak valid.' });
      return;
    }

    if (username && !/^[a-z0-9._]{3,30}$/.test(username)) {
      res.status(400).json({ success: false, message: 'Username 3-30 karakter: huruf, angka, titik, underscore.' });
      return;
    }

    if (password.length < 8) {
      res.status(400).json({ success: false, message: 'Password minimal 8 karakter.' });
      return;
    }

    await conn.beginTransaction();

    const [existing]: any = await conn.query(
      'SELECT email, username FROM users WHERE email = ? OR (? <> "" AND username = ?) LIMIT 1 FOR UPDATE',
      [email, username, username]
    );

    if (existing.length) {
      await conn.rollback();
      const emailTaken = existing[0].email === email;
      res.status(409).json({
        success: false,
        message: emailTaken ? 'Email sudah terdaftar.' : 'Username sudah dipakai.',
      });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const [userResult]: any = await conn.query(
      `INSERT INTO users (name, username, email, password_hash, phone, role, is_active)
       VALUES (?, ?, ?, ?, ?, 'user', 1)`,
      [name, username || null, email, passwordHash, phone || null]
    );
    const userId = Number(userResult.insertId);

    // Sambungkan ke pelanggan yang sudah dibuat admin dengan email sama (user_id masih NULL)
    const [custRows]: any = await conn.query(
      'SELECT id FROM customers WHERE LOWER(email) = ? AND user_id IS NULL LIMIT 1 FOR UPDATE',
      [email]
    );

    if (custRows.length) {
      await conn.query(
        `UPDATE customers
         SET user_id = ?, name = ?, phone = COALESCE(NULLIF(?, ''), phone)
         WHERE id = ?`,
        [userId, name, phone, custRows[0].id]
      );
    } else {
      const customerCode = `CUST-${Date.now()}-${randomBytes(3).toString('hex')}`;
      await conn.query(
        `INSERT INTO customers (user_id, customer_code, name, email, phone)
         VALUES (?, ?, ?, ?, ?)`,
        [userId, customerCode, name, email, phone]
      );
    }

    await conn.commit();

    const token = signUserToken({ id: userId, email, role: 'user' });

    if (!token) {
      res.status(500).json({ success: false, message: 'JWT_SECRET belum dikonfigurasi.' });
      return;
    }

    res.status(201).json({
      success: true,
      message: 'Registrasi berhasil.',
      token,
      user: {
        id: userId,
        name,
        username: username || null,
        email,
        phone: phone || null,
        avatar_url: null,
        role: 'user',
      },
    });
  } catch (error: any) {
    await conn.rollback().catch(() => undefined);

    if (error?.code === 'ER_DUP_ENTRY') {
      res.status(409).json({ success: false, message: 'Email atau username sudah terdaftar.' });
      return;
    }

    console.error('Register error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan server.' });
  } finally {
    conn.release();
  }
};

// LOGIN USER MOBILE (identifier = email ATAU username; admin tetap lewat /auth/login)
export const mobileLogin = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const identifier = String(req.body.identifier ?? req.body.email ?? '')
      .trim()
      .toLowerCase();
    const password = String(req.body.password ?? '');

    if (!identifier || !password) {
      res.status(400).json({ success: false, message: 'Email/username dan password wajib diisi.' });
      return;
    }

    const [rows]: any = await pool.query(
      'SELECT * FROM users WHERE email = ? OR username = ? LIMIT 1',
      [identifier, identifier]
    );

    const user = rows[0];

    if (!user || !user.password_hash || user.role !== 'user') {
      res.status(401).json({ success: false, message: 'Email/username atau password salah.' });
      return;
    }

    if (Number(user.is_active) !== 1) {
      res.status(403).json({ success: false, message: 'Akun tidak aktif.' });
      return;
    }

    if (!(await bcrypt.compare(password, user.password_hash))) {
      res.status(401).json({ success: false, message: 'Email/username atau password salah.' });
      return;
    }

    const token = signUserToken(user);

    if (!token) {
      res.status(500).json({ success: false, message: 'JWT_SECRET belum dikonfigurasi.' });
      return;
    }

    await pool.query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);

    res.status(200).json({
      success: true,
      message: 'Login berhasil.',
      token,
      user: {
        id: user.id,
        name: user.name,
        username: user.username,
        email: user.email,
        phone: user.phone,
        avatar_url: user.avatar_url,
        role: user.role,
      },
    });
  } catch (error) {
    console.error('Mobile login error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan server.' });
  }
};