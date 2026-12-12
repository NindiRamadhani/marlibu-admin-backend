import { Request, Response } from 'express';
import { generateChatReply, ChatTurn } from '../services/aiService';

const MAX_MESSAGE_LENGTH = 500;
const MAX_HISTORY_ITEMS = 10;
const MAX_HISTORY_TEXT = 2000;

// POST /api/mobile/ai/chat
export const chat = async (req: Request, res: Response): Promise<void> => {
  try {
    const message = String(req.body.message ?? '').trim();

    if (!message) {
      res.status(400).json({ success: false, message: 'Pesan tidak boleh kosong.' });
      return;
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      res.status(400).json({
        success: false,
        message: `Pesan terlalu panjang (maksimal ${MAX_MESSAGE_LENGTH} karakter).`,
      });
      return;
    }

    // Riwayat percakapan: validasi bentuknya, ambil yang terakhir saja
    const rawHistory: unknown[] = Array.isArray(req.body.history) ? req.body.history : [];

    let history: ChatTurn[] = rawHistory
      .filter(
        (item: any) =>
          item &&
          (item.role === 'user' || item.role === 'model') &&
          typeof item.text === 'string' &&
          item.text.trim().length > 0
      )
      .map((item: any) => ({
        role: item.role as 'user' | 'model',
        text: String(item.text).trim().slice(0, MAX_HISTORY_TEXT),
      }))
      .slice(-MAX_HISTORY_ITEMS);

    // Percakapan ke Gemini harus diawali pesan pengguna:
    // buang pesan 'model' di awal sampai ketemu pesan 'user' pertama.
    const firstUserIndex = history.findIndex((turn) => turn.role === 'user');
    history = firstUserIndex === -1 ? [] : history.slice(firstUserIndex);

    const reply = await generateChatReply(message, history);

    res.status(200).json({
      success: true,
      data: { reply },
    });
  } catch (error: any) {
    // Detail error hanya untuk terminal, tidak dikirim ke pengguna
    console.error('AI chat error:', error);

    if (error?.status === 429) {
      res.status(429).json({
        success: false,
        message: 'Asisten sedang sibuk. Coba lagi beberapa saat lagi.',
      });
      return;
    }

    // Server Google sedang penuh atau terganggu (sudah dicoba ulang otomatis)
    if (error?.status === 503 || error?.status === 504) {
      res.status(503).json({
        success: false,
        message: 'Asisten AI sedang ramai digunakan. Coba lagi beberapa saat lagi.',
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: 'Asisten AI sedang tidak dapat menjawab. Coba lagi nanti.',
    });
  }
};