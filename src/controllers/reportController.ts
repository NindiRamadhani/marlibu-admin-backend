import { Request, Response } from 'express';
import { ReportModel } from '../models/reportModel';

function normalizeDateParam(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }

  const dmy = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmy) {
    const [, day, month, year] = dmy;
    return `${year}-${month}-${day}`;
  }

  return undefined;
}

export const getReports = async (req: Request, res: Response) => {
  try {
    const startDate = normalizeDateParam(req.query.startDate ?? req.query.from);
    const endDate = normalizeDateParam(req.query.endDate ?? req.query.to);

    // Panggil data dari model laporan
    const reports = await ReportModel.getTransactionReport({
      startDate,
      endDate,
    });

    res.json({
      success: true,
      message: 'Laporan berhasil diambil',
      data: reports,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error server', error });
  }
};