import { Request, Response } from 'express';
import { NotificationModel } from '../models/notificationModel';

// GET /api/notifications
export const getMyNotifications = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized.' });
      return;
    }

    const data = await NotificationModel.getByUser(Number(userId));
    const unreadCount = await NotificationModel.countUnread(Number(userId));

    res.status(200).json({
      success: true,
      data,
      unread_count: unreadCount,
    });
  } catch (error) {
    console.error('Get notifications error:', error);
    res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan server saat mengambil notifikasi.',
    });
  }
};

// PUT /api/notifications/:id/read
export const markAsRead = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized.' });
      return;
    }

    await NotificationModel.markRead(Number(req.params.id), Number(userId));
    res.status(200).json({ success: true });
  } catch (error) {
    console.error('Mark notification read error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan server.' });
  }
};

// PUT /api/notifications/read-all
export const markAllAsRead = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized.' });
      return;
    }

    await NotificationModel.markAllRead(Number(userId));
    res.status(200).json({ success: true });
  } catch (error) {
    console.error('Mark all notifications read error:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan server.' });
  }
};