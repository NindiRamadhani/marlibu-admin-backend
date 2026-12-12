import { randomBytes } from 'crypto';
import nodemailer from 'nodemailer';
import { OAuth2Client } from 'google-auth-library';

interface OtpEmailContent {
  subject: string;
  text: string;
  html: string;
}

const buildOtpEmail = (otp: string): OtpEmailContent => ({
  subject: 'Kode OTP Reset Kata Sandi - Marlibu Travel',
  text: `Kode OTP Anda: ${otp}. Jangan bagikan kode ini kepada siapa pun.`,
  html: `
    <div style="font-family: Arial, sans-serif; max-width: 420px;">
      <h2 style="color:#0874B9;">Reset Kata Sandi</h2>
      <p>Gunakan kode berikut untuk mengatur ulang kata sandi Anda:</p>
      <p style="font-size: 32px; font-weight: bold; letter-spacing: 8px;">${otp}</p>
      <p style="color:#71829F; font-size: 12px;">
        Jangan bagikan kode ini kepada siapa pun. Abaikan email ini jika Anda tidak memintanya.
      </p>
    </div>
  `,
});

// ============================================================
// JALUR 1: SMTP (untuk development di laptop)
// ============================================================

const sendViaSmtp = async (
  to: string,
  content: OtpEmailContent
): Promise<void> => {
  const port = Number(process.env.SMTP_PORT) || 465;

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  await transporter.sendMail({
    from: process.env.MAIL_FROM,
    to,
    subject: content.subject,
    text: content.text,
    html: content.html,
  });
};

// ============================================================
// JALUR 2: GMAIL API lewat HTTPS (untuk hosting yang memblokir SMTP)
// ============================================================

const GMAIL_SEND_URL =
  'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

let oauthClient: OAuth2Client | null = null;

const getOAuthClient = (): OAuth2Client => {
  const clientId = process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET;
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      'GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, dan GMAIL_REFRESH_TOKEN belum dikonfigurasi'
    );
  }

  if (!oauthClient) {
    oauthClient = new OAuth2Client(clientId, clientSecret);
    oauthClient.setCredentials({ refresh_token: refreshToken });
  }

  return oauthClient;
};

// Access token berlaku sekitar 1 jam; library memperbaruinya otomatis
// memakai refresh token.
const ambilAccessToken = async (): Promise<string> => {
  try {
    const { token } = await getOAuthClient().getAccessToken();

    if (!token) {
      throw new Error('token kosong');
    }

    return token;
  } catch (error: any) {
    throw new Error(
      'Gagal memperbarui token Gmail. Kemungkinan refresh token kedaluwarsa atau ' +
        'dicabut (invalid_grant), atau Client ID/Secret salah. Detail: ' +
        (error?.message ?? error)
    );
  }
};

// Mencegah penyisipan baris header lewat karakter enter
const bersihkanHeader = (value: string): string =>
  value.replace(/[\r\n]+/g, ' ').trim();

// Base64 dibungkus per 76 karakter sesuai standar email
const base64Terbungkus = (value: string): string =>
  Buffer.from(value, 'utf-8')
    .toString('base64')
    .replace(/(.{76})/g, '$1\r\n');

const encodeSubject = (subject: string): string =>
  `=?UTF-8?B?${Buffer.from(subject, 'utf-8').toString('base64')}?=`;

const susunPesanMime = (
  from: string,
  to: string,
  content: OtpEmailContent
): string => {
  const boundary = `marlibu_${randomBytes(12).toString('hex')}`;

  return [
    `From: ${bersihkanHeader(from)}`,
    `To: ${bersihkanHeader(to)}`,
    `Subject: ${encodeSubject(content.subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    base64Terbungkus(content.text),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    base64Terbungkus(content.html),
    `--${boundary}--`,
    '',
  ].join('\r\n');
};

const sendViaGmailApi = async (
  to: string,
  content: OtpEmailContent
): Promise<void> => {
  const sender = (process.env.GMAIL_SENDER ?? '').trim();

  if (!sender) {
    throw new Error('GMAIL_SENDER belum dikonfigurasi');
  }

  const from =
    (process.env.MAIL_FROM ?? '').trim() || `Marlibu Travel <${sender}>`;

  const accessToken = await ambilAccessToken();

  const raw = Buffer.from(
    susunPesanMime(from, to, content),
    'utf-8'
  ).toString('base64url');

  const response = await fetch(GMAIL_SEND_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `Gmail API membalas ${response.status}: ${detail.slice(0, 500)}`
    );
  }
};

// ============================================================
// FUNGSI YANG DIPAKAI authController.ts
// ============================================================

export async function sendOtpEmail(to: string, otp: string): Promise<void> {
  const content = buildOtpEmail(otp);

  // Kalau refresh token Gmail API tersedia, pakai HTTPS (aman dari blokir SMTP)
  if (process.env.GMAIL_REFRESH_TOKEN) {
    await sendViaGmailApi(to, content);
    return;
  }

  await sendViaSmtp(to, content);
}