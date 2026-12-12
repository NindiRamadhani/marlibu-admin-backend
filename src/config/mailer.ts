import nodemailer from 'nodemailer';

export async function sendOtpEmail(to: string, otp: string) {
  // Transporter dibuat di dalam fungsi supaya .env pasti sudah terbaca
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
}