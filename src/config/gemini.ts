import { GoogleGenAI } from '@google/genai';

let client: GoogleGenAI | null = null;

// Dibuat saat dibutuhkan (bukan saat file dimuat), supaya .env sudah terbaca.
export const getGeminiClient = (): GoogleGenAI => {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi di .env');
  }

  if (!client) {
    client = new GoogleGenAI({ apiKey });
  }

  return client;
};

export const getGeminiModel = (): string => {
  const model = process.env.GEMINI_MODEL;

  if (!model) {
    throw new Error('GEMINI_MODEL belum dikonfigurasi di .env');
  }

  return model;
};