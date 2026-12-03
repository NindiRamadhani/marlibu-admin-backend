
import { Request, Response } from 'express';
import pool from '../config/db';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { randomBytes, randomInt } from 'crypto';
import { sendOtpEmail } from '../config/mailer';

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ======================================================
// JWT TOKEN
// ======================================================

const signToken = (
  user: { id: number | string; email: string; role: string },
  expiresIn: '30d' | '7d'
): string | null => {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    console.error('JWT_SECRET belum dikonfigurasi.');
    return null;
  }

  return jwt.sign(
    {
      id: Number(user.id),
      email: user.email,
      role: user.role,
    },
    secret,
    { expiresIn }
  );
};

// ======================================================
// LOGIN ADMIN (ADMIN FRONTEND)
// ======================================================

export const login = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const email = String(req.body.email ?? '')
      .trim()
      .toLowerCase();

    const password = String(req.body.password ?? '');

    if (!email || !password) {
      res.status(400).json({
        success: false,
        message: 'Email dan password wajib diisi.',
      });
      return;
    }

    if (!process.env.JWT_SECRET) {
      res.status(500).json({
        success: false,
        message: 'JWT_SECRET belum dikonfigurasi.',
      });
      return;
    }

    const [rows]: any = await pool.query(
      `SELECT id, name, email, password_hash, role, is_active
       FROM users
       WHERE LOWER(email) = ?
       LIMIT 1`,
      [email]
    );

    if (!rows.length) {
      res.status(401).json({
        success: false,
        message: 'Email atau password salah.',
      });
      return;
    }

    const user = rows[0];

    if (user.role !== 'admin') {
      res.status(403).json({
        success: false,
        message: 'Akses ditolak. Akun ini bukan administrator.',
      });
      return;
    }

    if (Number(user.is_active) !== 1) {
      res.status(403).json({
        success: false,
        message: 'Akun administrator tidak aktif.',
      });
      return;
    }

    if (
      !user.password_hash ||
      !(await bcrypt.compare(password, user.password_hash))
    ) {
      res.status(401).json({
        success: false,
        message: 'Email atau password salah.',
      });
      return;
    }

    // Token admin berlaku 30 hari.
    const token = signToken(user, '30d');

    if (!token) {
      res.status(500).json({
        success: false,
        message: 'Gagal membuat token autentikasi.',
      });
      return;
    }

    await pool.query(
      `UPDATE users
       SET last_login_at = NOW()
       WHERE id = ?`,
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
    console.error('Admin login error:', error);

    res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan server saat login.',
    });
  }
};

// ======================================================
// GOOGLE LOGIN ADMIN
// ======================================================

export const googleLogin = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { idToken } = req.body;
    const clientId = process.env.GOOGLE_CLIENT_ID;

    if (!idToken) {
      res.status(400).json({
        success: false,
        message: 'Google ID token wajib dikirim.',
      });
      return;
    }

    if (!clientId || !process.env.JWT_SECRET) {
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

    if (!payload?.email || payload.email_verified !== true) {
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

    // Token Google Admin berlaku 30 hari.
    const token = signToken(user, '30d');

    if (!token) {
      res.status(500).json({
        success: false,
        message: 'Gagal membuat token autentikasi.',
      });
      return;
    }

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

// ======================================================
// GANTI PASSWORD
// ======================================================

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

    if (String(newPassword).length < 8) {
      res.status(400).json({
        success: false,
        message: 'Password baru minimal 8 karakter.',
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

    if (!(await bcrypt.compare(oldPassword, user.password_hash))) {
      res.status(401).json({
        success: false,
        message: 'Password lama salah.',
      });
      return;
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);

    await pool.query(
      'UPDATE users SET password_hash = ? WHERE id = ?',
      [passwordHash, user.id]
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
// REGISTER USER MOBILE
// ======================================================

export const register = async (
  req: Request,
  res: Response
): Promise<void> => {
  let conn: any;

  try {
    if (!process.env.JWT_SECRET) {
      res.status(500).json({
        success: false,
        message: 'JWT_SECRET belum dikonfigurasi.',
      });
      return;
    }

    conn = await pool.getConnection();

    const name = String(req.body.name ?? '').trim();
    const username = String(req.body.username ?? '').trim().toLowerCase();
    const email = String(req.body.email ?? '').trim().toLowerCase();
    const password = String(req.body.password ?? '');
    const phone = String(req.body.phone ?? '').trim();

    if (!name || !email || !password) {
      res.status(400).json({
        success: false,
        message: 'Nama, email, dan password wajib diisi.',
      });
      return;
    }

    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({
        success: false,
        message: 'Format email tidak valid.',
      });
      return;
    }

    if (username && !/^[a-z0-9._]{3,30}$/.test(username)) {
      res.status(400).json({
        success: false,
        message: 'Username 3-30 karakter: huruf, angka, titik, underscore.',
      });
      return;
    }

    if (password.length < 8) {
      res.status(400).json({
        success: false,
        message: 'Password minimal 8 karakter.',
      });
      return;
    }

    await conn.beginTransaction();

    const [existing]: any = await conn.query(
      `SELECT email, username
       FROM users
       WHERE email = ? OR (? <> "" AND username = ?)
       LIMIT 1 FOR UPDATE`,
      [email, username, username]
    );

    if (existing.length) {
      await conn.rollback();

      res.status(409).json({
        success: false,
        message:
          existing[0].email === email
            ? 'Email sudah terdaftar.'
            : 'Username sudah dipakai.',
      });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const [userResult]: any = await conn.query(
      `INSERT INTO users
       (name, username, email, password_hash, phone, role, is_active)
       VALUES (?, ?, ?, ?, ?, 'user', 1)`,
      [name, username || null, email, passwordHash, phone || null]
    );

    const userId = Number(userResult.insertId);

    const [custRows]: any = await conn.query(
      `SELECT id
       FROM customers
       WHERE LOWER(email) = ? AND user_id IS NULL
       LIMIT 1 FOR UPDATE`,
      [email]
    );

    if (custRows.length) {
      await conn.query(
        `UPDATE customers
         SET user_id = ?, name = ?,
             phone = COALESCE(NULLIF(?, ''), phone)
         WHERE id = ?`,
        [userId, name, phone, custRows[0].id]
      );
    } else {
      const customerCode =
        `CUST-${Date.now()}-${randomBytes(3).toString('hex')}`;

      await conn.query(
        `INSERT INTO customers
         (user_id, customer_code, name, email, phone)
         VALUES (?, ?, ?, ?, ?)`,
        [userId, customerCode, name, email, phone]
      );
    }

    // Buat token sebelum commit.
    const token = signToken(
      { id: userId, email, role: 'user' },
      '7d'
    );

    if (!token) {
      await conn.rollback();

      res.status(500).json({
        success: false,
        message: 'Gagal membuat token autentikasi.',
      });
      return;
    }

    await conn.commit();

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
    if (conn) {
      await conn.rollback().catch(() => undefined);
    }

    if (error?.code === 'ER_DUP_ENTRY') {
      res.status(409).json({
        success: false,
        message: 'Email atau username sudah terdaftar.',
      });
      return;
    }

    console.error('Register error:', error);

    res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan server.',
    });

  } finally {
    if (conn) {
      conn.release();
    }
  }
};

// ======================================================
// LOGIN USER MOBILE
// ======================================================

export const mobileLogin = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const identifier = String(
      req.body.identifier ?? req.body.email ?? ''
    ).trim().toLowerCase();

    const password = String(req.body.password ?? '');

    if (!identifier || !password) {
      res.status(400).json({
        success: false,
        message: 'Email/username dan password wajib diisi.',
      });
      return;
    }

    const [rows]: any = await pool.query(
      `SELECT *
       FROM users
       WHERE email = ? OR username = ?
       LIMIT 1`,
      [identifier, identifier]
    );

    const user = rows[0];

    if (!user || !user.password_hash || user.role !== 'user') {
      res.status(401).json({
        success: false,
        message: 'Email/username atau password salah.',
      });
      return;
    }

    if (Number(user.is_active) !== 1) {
      res.status(403).json({
        success: false,
        message: 'Akun tidak aktif.',
      });
      return;
    }

    if (!(await bcrypt.compare(password, user.password_hash))) {
      res.status(401).json({
        success: false,
        message: 'Email/username atau password salah.',
      });
      return;
    }

    const token = signToken(user, '7d');

    if (!token) {
      res.status(500).json({
        success: false,
        message: 'Gagal membuat token autentikasi.',
      });
      return;
    }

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
        username: user.username,
        email: user.email,
        phone: user.phone,
        avatar_url: user.avatar_url,
        role: user.role,
      },
    });

  } catch (error) {
    console.error('Mobile login error:', error);

    res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan server.',
    });
  }
};

// ======================================================
// GOOGLE LOGIN USER MOBILE
// ======================================================

export const mobileGoogleLogin = async (
  req: Request,
  res: Response
): Promise<void> => {
  let conn: any;

  try {
    const { idToken } = req.body;
    const clientId = process.env.GOOGLE_CLIENT_ID;

    if (!idToken) {
      res.status(400).json({
        success: false,
        message: 'Google ID token wajib dikirim.',
      });
      return;
    }

    if (!clientId || !process.env.JWT_SECRET) {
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

    if (!payload?.email || payload.email_verified !== true) {
      res.status(401).json({
        success: false,
        message: 'Identitas Google tidak valid atau belum terverifikasi.',
      });
      return;
    }

    const email = payload.email.trim().toLowerCase();
    const emailLocalPart = email.split('@')[0] ?? 'user';
    const googleName = payload.name?.trim() || emailLocalPart;
    const avatarUrl: string | null = payload.picture ?? null;

    conn = await pool.getConnection();

    await conn.beginTransaction();

    const [rows]: any = await conn.query(
      `SELECT *
       FROM users
       WHERE LOWER(email) = ?
       LIMIT 1 FOR UPDATE`,
      [email]
    );

    let user: any;

    if (rows.length) {
      user = rows[0];

      if (Number(user.is_active) !== 1) {
        await conn.rollback();

        res.status(403).json({
          success: false,
          message: 'Akun tidak aktif.',
        });
        return;
      }

      if (user.role !== 'user') {
        await conn.rollback();

        res.status(403).json({
          success: false,
          message: 'Email ini terdaftar sebagai admin. Gunakan halaman Web Admin.',
        });
        return;
      }

      await conn.query(
        `UPDATE users
         SET last_login_at = NOW(),
             email_verified_at = COALESCE(email_verified_at, NOW()),
             avatar_url = COALESCE(avatar_url, ?)
         WHERE id = ?`,
        [avatarUrl, user.id]
      );

      user.avatar_url = user.avatar_url ?? avatarUrl;

    } else {
      const baseUsername =
        emailLocalPart.replace(/[^a-z0-9._]/g, '').slice(0, 20) || 'user';

      const candidateUsername =
        `${baseUsername}_${randomBytes(2).toString('hex')}`;

      const [userResult]: any = await conn.query(
        `INSERT INTO users
         (name, username, email, avatar_url, role, is_active,
          email_verified_at, last_login_at)
         VALUES (?, ?, ?, ?, 'user', 1, NOW(), NOW())`,
        [googleName, candidateUsername, email, avatarUrl]
      );

      const newUserId = Number(userResult.insertId);

      const [custRows]: any = await conn.query(
        `SELECT id
         FROM customers
         WHERE LOWER(email) = ? AND user_id IS NULL
         LIMIT 1 FOR UPDATE`,
        [email]
      );

      if (custRows.length) {
        await conn.query(
          'UPDATE customers SET user_id = ?, name = ? WHERE id = ?',
          [newUserId, googleName, custRows[0].id]
        );
      } else {
        const customerCode =
          `CUST-${Date.now()}-${randomBytes(3).toString('hex')}`;

        await conn.query(
          `INSERT INTO customers
           (user_id, customer_code, name, email, phone)
           VALUES (?, ?, ?, ?, '')`,
          [newUserId, customerCode, googleName, email]
        );
      }

      user = {
        id: newUserId,
        name: googleName,
        username: candidateUsername,
        email,
        phone: null,
        avatar_url: avatarUrl,
        role: 'user',
      };
    }

    const token = signToken(user, '7d');

    if (!token) {
      await conn.rollback();

      res.status(500).json({
        success: false,
        message: 'Gagal membuat token autentikasi.',
      });
      return;
    }

    await conn.commit();

    res.status(200).json({
      success: true,
      message: 'Login Google berhasil.',
      token,
      user: {
        id: user.id,
        name: user.name,
        username: user.username ?? null,
        email: user.email,
        phone: user.phone ?? null,
        avatar_url: user.avatar_url ?? avatarUrl,
        role: user.role,
      },
    });

  } catch (error) {
    if (conn) {
      await conn.rollback().catch(() => undefined);
    }

    console.error('Mobile Google Login error:', error);

    res.status(401).json({
      success: false,
      message: 'Verifikasi Google gagal.',
    });

  } finally {
    if (conn) {
      conn.release();
    }
  }
};

// ======================================================
// LUPA PASSWORD MOBILE - KIRIM OTP
// ======================================================

export const mobileForgotPassword = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const email = String(req.body.email ?? '').trim().toLowerCase();

    if (!email || !EMAIL_REGEX.test(email)) {
      res.status(400).json({
        success: false,
        message: 'Alamat email tidak valid.',
      });
      return;
    }

    const [rows]: any = await pool.query(
      `SELECT id, name, email, role, is_active
       FROM users
       WHERE LOWER(email) = ?
       LIMIT 1`,
      [email]
    );

    if (!rows.length) {
      res.status(404).json({
        success: false,
        message: 'Email tidak terdaftar pada aplikasi.',
      });
      return;
    }

    const user = rows[0];

    if (user.role !== 'user') {
      res.status(403).json({
        success: false,
        message: 'Reset password mobile hanya untuk akun pengguna.',
      });
      return;
    }

    if (Number(user.is_active) !== 1) {
      res.status(403).json({
        success: false,
        message: 'Akun tidak aktif.',
      });
      return;
    }

    const otpCode = String(randomInt(1000, 10000));

    await pool.query(
      'DELETE FROM password_resets WHERE email = ?',
      [email]
    );

    await pool.query(
      `INSERT INTO password_resets
       (email, otp_code, expires_at)
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 5 MINUTE))`,
      [email, otpCode]
    );

    try {
      await sendOtpEmail(email, otpCode);
    } catch (mailError) {
      console.error('Gagal kirim email OTP:', mailError);

      await pool.query(
        'DELETE FROM password_resets WHERE email = ?',
        [email]
      ).catch(() => undefined);

      res.status(500).json({
        success: false,
        message: 'Gagal mengirim email OTP. Coba lagi beberapa saat.',
      });
      return;
    }

    if (process.env.NODE_ENV !== 'production') {
      console.log(
        `[OTP RESET PASSWORD] Email: ${email} | Kode OTP: ${otpCode}`
      );
    }

    res.status(200).json({
      success: true,
      message: 'Kode OTP telah dikirim ke email Anda.',
    });

  } catch (error) {
    console.error('Forgot password error:', error);

    res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan server saat mengirim OTP.',
    });
  }
};

// ======================================================
// VERIFIKASI OTP MOBILE
// ======================================================

export const mobileVerifyOtp = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const email = String(req.body.email ?? '').trim().toLowerCase();
    const otp = String(req.body.otp ?? '').trim();

    if (!email || !otp) {
      res.status(400).json({
        success: false,
        message: 'Email dan kode OTP wajib diisi.',
      });
      return;
    }

    const [rows]: any = await pool.query(
      `SELECT id, otp_code, expires_at
       FROM password_resets
       WHERE email = ?
       ORDER BY id DESC
       LIMIT 1`,
      [email]
    );

    if (!rows.length) {
      res.status(400).json({
        success: false,
        message: 'Permintaan OTP tidak ditemukan. Silakan kirim ulang kode.',
      });
      return;
    }

    const record = rows[0];

    if (new Date(record.expires_at).getTime() < Date.now()) {
      res.status(400).json({
        success: false,
        message: 'Kode OTP sudah kedaluwarsa. Silakan kirim ulang.',
      });
      return;
    }

    if (String(record.otp_code) !== otp) {
      res.status(400).json({
        success: false,
        message: 'Kode OTP tidak sesuai.',
      });
      return;
    }

    const resetToken = randomBytes(24).toString('hex');

    await pool.query(
      `UPDATE password_resets
       SET reset_token = ?, verified_at = NOW()
       WHERE id = ?`,
      [resetToken, record.id]
    );

    res.status(200).json({
      success: true,
      message: 'OTP terverifikasi.',
      resetToken,
    });

  } catch (error) {
    console.error('Verify OTP error:', error);

    res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan server saat memverifikasi OTP.',
    });
  }
};

// ======================================================
// RESET PASSWORD MOBILE
// ======================================================

export const mobileResetPassword = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const email = String(req.body.email ?? '').trim().toLowerCase();
    const resetToken = String(req.body.resetToken ?? '').trim();
    const newPassword = String(req.body.newPassword ?? '');

    if (!email || !resetToken || !newPassword) {
      res.status(400).json({
        success: false,
        message: 'Data reset password tidak lengkap.',
      });
      return;
    }

    if (newPassword.length < 8) {
      res.status(400).json({
        success: false,
        message: 'Kata sandi minimal 8 karakter.',
      });
      return;
    }

    const [rows]: any = await pool.query(
      `SELECT id, expires_at, verified_at
       FROM password_resets
       WHERE email = ? AND reset_token = ?
       LIMIT 1`,
      [email, resetToken]
    );

    if (!rows.length || !rows[0].verified_at) {
      res.status(400).json({
        success: false,
        message: 'Sesi reset kata sandi tidak valid. Ulangi dari awal.',
      });
      return;
    }

    if (new Date(rows[0].expires_at).getTime() < Date.now()) {
      res.status(400).json({
        success: false,
        message: 'Sesi reset kata sandi telah habis. Ulangi dari awal.',
      });
      return;
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);

    const [updateResult]: any = await pool.query(
      `UPDATE users
       SET password_hash = ?
       WHERE LOWER(email) = ? AND role = 'user'`,
      [passwordHash, email]
    );

    if (updateResult.affectedRows === 0) {
      res.status(404).json({
        success: false,
        message: 'Akun pengguna tidak ditemukan.',
      });
      return;
    }

    await pool.query(
      'DELETE FROM password_resets WHERE email = ?',
      [email]
    );

    res.status(200).json({
      success: true,
      message: 'Kata sandi berhasil diperbarui.',
    });

  } catch (error) {
    console.error('Reset password error:', error);

    res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan server saat mengubah kata sandi.',
    });
  }
};
