import { Request, Response } from 'express';
import { PromoModel, CreatePromo } from '../models/promoModel';
import { NotificationModel } from '../models/notificationModel'; // BARU

// Validasi data promo
const validatePromo = (data: any): string | null => {
  const {
    promo_code,
    promo_name,
    discount_type,
    discount_value,
    starts_at,
    ends_at,
    status,
    min_purchase,
  } = data;

  if (
    !promo_code ||
    typeof promo_code !== 'string' ||
    !promo_name ||
    typeof promo_name !== 'string'
  ) {
    return 'Kode promo dan nama promo wajib diisi';
  }

  if (!['percentage', 'fixed'].includes(discount_type)) {
    return 'Tipe diskon harus percentage atau fixed';
  }

  if (
    discount_value === undefined ||
    !Number.isFinite(Number(discount_value)) ||
    Number(discount_value) <= 0
  ) {
    return 'Nilai diskon harus lebih dari 0';
  }

  if (
    discount_type === 'percentage' &&
    Number(discount_value) > 100
  ) {
    return 'Diskon persentase maksimal 100';
  }

  if (!starts_at || !ends_at) {
    return 'Tanggal mulai dan tanggal berakhir wajib diisi';
  }

  if (new Date(ends_at) <= new Date(starts_at)) {
    return 'Tanggal berakhir harus setelah tanggal mulai';
  }

  if (
    !['active', 'inactive', 'expired'].includes(status)
  ) {
    return 'Status promo tidak valid';
  }

  if (
    min_purchase !== undefined &&
    (!Number.isFinite(Number(min_purchase)) ||
      Number(min_purchase) < 0)
  ) {
    return 'Minimum pembelian tidak valid';
  }

  return null;
};

// BARU: format angka rupiah, contoh 20000 -> "Rp 20.000"
const formatRupiahText = (n: number): string => {
  const s = String(Math.round(n));
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 === 0) out += '.';
    out += s[i];
  }
  return `Rp ${out}`;
};

// BARU: kirim notifikasi promo baru ke semua pelanggan.
// Dibungkus try/catch supaya kegagalan notifikasi tidak menggagalkan promo.
const notifyNewPromo = async (
  promoId: number,
  data: CreatePromo
): Promise<void> => {
  try {
    // Hanya promo aktif dan belum berakhir yang diumumkan
    if (data.status !== 'active') return;
    if (new Date(data.ends_at).getTime() <= Date.now()) return;

    const diskonText =
      data.discount_type === 'percentage'
        ? `${data.discount_value}%`
        : formatRupiahText(data.discount_value);

    const berlakuSampai = new Date(data.ends_at).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    await NotificationModel.broadcastToUsers({
      category: 'Promo',
      title: `Promo Baru: ${data.promo_name}`,
      message: `Dapatkan diskon ${diskonText} dengan kode ${data.promo_code}. Berlaku sampai ${berlakuSampai}.`,
      ref_type: 'promo',
      ref_id: promoId,
    });
  } catch (notifError) {
    console.error('Gagal mengirim notifikasi promo baru:', notifError);
  }
};

// Balasan penolakan promo dengan kode alasan (reason)
// supaya aplikasi bisa menampilkan pesan sendiri.
const rejectPromo = (
  res: Response,
  status: number,
  reason: string,
  message: string,
  extra: Record<string, unknown> = {}
): void => {
  res.status(status).json({
    success: false,
    reason,
    message,
    ...extra,
  });
};

// Memvalidasi kode promo dari aplikasi pelanggan
export const validatePromoCode = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const code = String(req.body.code ?? req.body.promo_code ?? '').trim();
    const subtotal = Number(req.body.subtotal ?? req.body.total_amount ?? 0);

    if (!code) {
      rejectPromo(res, 400, 'EMPTY_CODE', 'Kode promo wajib diisi');
      return;
    }

    if (!Number.isFinite(subtotal) || subtotal <= 0) {
      rejectPromo(res, 400, 'INVALID_AMOUNT', 'Total belanja tidak valid');
      return;
    }

    const promo = await PromoModel.getByCode(code);

    if (!promo) {
      rejectPromo(res, 404, 'NOT_FOUND', 'Kode promo tidak ditemukan');
      return;
    }

    if (promo.status === 'expired') {
      rejectPromo(res, 400, 'EXPIRED', 'Promo sudah kedaluwarsa');
      return;
    }

    if (promo.status !== 'active') {
      rejectPromo(res, 400, 'INACTIVE', 'Promo sedang tidak aktif');
      return;
    }

    if (!Number(promo.is_started)) {
      rejectPromo(res, 400, 'NOT_STARTED', 'Promo belum mulai berlaku');
      return;
    }

    if (!Number(promo.is_not_ended)) {
      rejectPromo(res, 400, 'EXPIRED', 'Promo sudah kedaluwarsa');
      return;
    }

    const minPurchase = Number(promo.min_purchase ?? 0);
    if (subtotal < minPurchase) {
      rejectPromo(res, 400, 'MIN_PURCHASE', 'Belum memenuhi minimum belanja', {
        min_purchase: minPurchase,
      });
      return;
    }

    // Kuota total promo. Dibaca dari booking_promos; kalau tabel promos
    // juga punya kolom used_count, nilai yang lebih besar yang dipakai.
    const usageLimit =
      promo.usage_limit == null ? null : Number(promo.usage_limit);
    if (usageLimit !== null && usageLimit > 0) {
      const usedFromBookings = await PromoModel.countUsage(promo.id);
      const usedFromColumn = Number((promo as any).used_count ?? 0);
      const used = Math.max(usedFromBookings, usedFromColumn);

      if (used >= usageLimit) {
        rejectPromo(res, 400, 'QUOTA_FULL', 'Kuota promo sudah penuh');
        return;
      }
    }

    // Batas pemakaian per pelanggan
    const perCustomerLimit =
      promo.per_customer_limit == null
        ? null
        : Number(promo.per_customer_limit);
    const userId = Number((req as any).user?.id ?? 0);

    if (perCustomerLimit !== null && perCustomerLimit > 0 && userId > 0) {
      const usedByUser = await PromoModel.countUsageByUser(promo.id, userId);

      if (usedByUser >= perCustomerLimit) {
        rejectPromo(
          res,
          400,
          'CUSTOMER_LIMIT',
          'Batas pemakaian promo untuk akun ini sudah tercapai'
        );
        return;
      }
    }

    // Hitung besar diskon
    let discount =
      promo.discount_type === 'percentage'
        ? Math.round((subtotal * Number(promo.discount_value)) / 100)
        : Math.round(Number(promo.discount_value));

    const maxDiscount =
      promo.max_discount == null ? null : Number(promo.max_discount);
    if (maxDiscount !== null && maxDiscount > 0 && discount > maxDiscount) {
      discount = Math.round(maxDiscount);
    }

    discount = Math.min(Math.max(discount, 0), subtotal);

    res.status(200).json({
      success: true,
      message: 'Kode promo bisa dipakai',
      data: {
        promo_id: promo.id,
        code: promo.promo_code,
        promo_code: promo.promo_code,
        promo_name: promo.promo_name,
        discount_type: promo.discount_type,
        discount_value: Number(promo.discount_value),
        max_discount: maxDiscount,
        discount_amount: discount,
        total_after_discount: subtotal - discount,
      },
    });
  } catch (error) {
    console.error('Validate promo error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal memeriksa kode promo',
    });
  }
};

// BARU: daftar promo aktif untuk halaman Home aplikasi (tanpa login).
// Hanya data yang aman ditampilkan; hitungan pemakaian tidak dikirim.
export const getActivePromos = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const promos = await PromoModel.getActive();
    const result: Array<Record<string, unknown>> = [];

    for (const promo of promos) {
      // Lewati promo yang kuotanya sudah penuh (aturan sama dengan validasi)
      const usageLimit =
        promo.usage_limit == null ? null : Number(promo.usage_limit);

      if (usageLimit !== null && usageLimit > 0) {
        const usedFromBookings = await PromoModel.countUsage(promo.id);
        const usedFromColumn = Number((promo as any).used_count ?? 0);

        if (Math.max(usedFromBookings, usedFromColumn) >= usageLimit) {
          continue;
        }
      }

      result.push({
        id: promo.id,
        promo_code: promo.promo_code,
        promo_name: promo.promo_name,
        description: promo.description,
        discount_type: promo.discount_type,
        discount_value: Number(promo.discount_value),
        max_discount:
          promo.max_discount == null ? null : Number(promo.max_discount),
        min_purchase: Number(promo.min_purchase ?? 0),
        ends_at: promo.ends_at,
      });
    }

    res.status(200).json({
      success: true,
      message: 'Daftar promo aktif berhasil diambil',
      data: result,
    });
  } catch (error) {
    console.error('Get active promos error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil daftar promo aktif',
    });
  }
};

// Mengambil semua promo
export const getAllPromos = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const promos = await PromoModel.getAll();

    res.status(200).json({
      success: true,
      message: 'Daftar promo berhasil diambil',
      data: promos,
    });
  } catch (error) {
    console.error('Get all promos error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil daftar promo',
    });
  }
};

// Mengambil promo berdasarkan ID
export const getPromoById = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({
        success: false,
        message: 'ID promo tidak valid',
      });
      return;
    }

    const promo = await PromoModel.getById(id);

    if (!promo) {
      res.status(404).json({
        success: false,
        message: 'Promo tidak ditemukan',
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: 'Detail promo berhasil diambil',
      data: promo,
    });
  } catch (error) {
    console.error('Get promo by ID error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal mengambil detail promo',
    });
  }
};

// Menambahkan promo
export const createPromo = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const validationError = validatePromo(req.body);

    if (validationError) {
      res.status(400).json({
        success: false,
        message: validationError,
      });
      return;
    }

    const data: CreatePromo = {
      promo_code: req.body.promo_code.trim(),
      promo_name: req.body.promo_name.trim(),
      description: req.body.description?.trim() || null,
      discount_type: req.body.discount_type,
      discount_value: Number(req.body.discount_value),
      max_discount:
        req.body.max_discount == null
          ? null
          : Number(req.body.max_discount),
      min_purchase: Number(req.body.min_purchase ?? 0),
      usage_limit:
        req.body.usage_limit == null
          ? null
          : Number(req.body.usage_limit),
      per_customer_limit:
        req.body.per_customer_limit == null
          ? null
          : Number(req.body.per_customer_limit),
      starts_at: req.body.starts_at,
      ends_at: req.body.ends_at,
      status: req.body.status,
    };

    if (
      data.max_discount !== null &&
      (!Number.isFinite(data.max_discount) || data.max_discount < 0)
    ) {
      res.status(400).json({
        success: false,
        message: 'Maksimal diskon tidak valid',
      });
      return;
    }

    const promoId = await PromoModel.create(data);

    // BARU: umumkan promo baru ke notifikasi semua pelanggan
    await notifyNewPromo(Number(promoId), data);

    res.status(201).json({
      success: true,
      message: 'Promo berhasil ditambahkan',
      data: { id: promoId },
    });
  } catch (error: any) {
    console.error('Create promo error:', error);

    if (error.code === 'ER_DUP_ENTRY') {
      res.status(409).json({
        success: false,
        message: 'Kode promo sudah digunakan',
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: 'Gagal menambahkan promo',
    });
  }
};

// Mengubah promo
export const updatePromo = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({
        success: false,
        message: 'ID promo tidak valid',
      });
      return;
    }

    const existingPromo = await PromoModel.getById(id);

    if (!existingPromo) {
      res.status(404).json({
        success: false,
        message: 'Promo tidak ditemukan',
      });
      return;
    }

    const validationError = validatePromo(req.body);

    if (validationError) {
      res.status(400).json({
        success: false,
        message: validationError,
      });
      return;
    }

    const data: CreatePromo = {
      promo_code: req.body.promo_code.trim(),
      promo_name: req.body.promo_name.trim(),
      description: req.body.description?.trim() || null,
      discount_type: req.body.discount_type,
      discount_value: Number(req.body.discount_value),
      max_discount:
        req.body.max_discount == null
          ? null
          : Number(req.body.max_discount),
      min_purchase: Number(req.body.min_purchase ?? 0),
      usage_limit:
        req.body.usage_limit == null
          ? null
          : Number(req.body.usage_limit),
      per_customer_limit:
        req.body.per_customer_limit == null
          ? null
          : Number(req.body.per_customer_limit),
      starts_at: req.body.starts_at,
      ends_at: req.body.ends_at,
      status: req.body.status,
    };

    const updated = await PromoModel.update(id, data);

    if (!updated) {
      res.status(400).json({
        success: false,
        message: 'Promo gagal diperbarui',
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: 'Promo berhasil diperbarui',
    });
  } catch (error: any) {
    console.error('Update promo error:', error);

    if (error.code === 'ER_DUP_ENTRY') {
      res.status(409).json({
        success: false,
        message: 'Kode promo sudah digunakan',
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: 'Gagal memperbarui promo',
    });
  }
};

// Menghapus promo
export const deletePromo = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({
        success: false,
        message: 'ID promo tidak valid',
      });
      return;
    }

    const existingPromo = await PromoModel.getById(id);

    if (!existingPromo) {
      res.status(404).json({
        success: false,
        message: 'Promo tidak ditemukan',
      });
      return;
    }

    const deleted = await PromoModel.delete(id);

    if (!deleted) {
      res.status(400).json({
        success: false,
        message: 'Promo gagal dihapus',
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: 'Promo berhasil dihapus',
    });
  } catch (error) {
    console.error('Delete promo error:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal menghapus promo',
    });
  }
};