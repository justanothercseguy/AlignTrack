import { Response, NextFunction } from 'express';
import { AuthRequest } from '../types';
import Notification from '../models/Notification';
import PushSubscription from '../models/PushSubscription';
import env from '../config/env';
import { isPushSupported, isValidPushEndpoint, sendPushNotification } from '../services/pushNotification';
import { sendSuccess } from '../utils/response';
import { BadRequestError, NotFoundError } from '../utils/errors';

export const listNotifications = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.id;
    const { unreadOnly, type, limit = 50 } = req.query;

    const filter: any = { userId };
    if (unreadOnly === 'true') {
      filter.isRead = false;
    }
    if (type) {
      filter.type = type;
    }

    const notifications = await Notification.find(filter)
      .sort({ createdAt: -1 })
      .limit(Number(limit));

    const unreadCount = await Notification.countDocuments({ userId, isRead: false });

    sendSuccess(res, {
      notifications,
      unreadCount,
    });
  } catch (error) {
    next(error);
  }
};

export const markRead = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.id;
    const { id } = req.params;

    const notification = await Notification.findOneAndUpdate(
      { _id: id, userId },
      { $set: { isRead: true, readAt: new Date() } },
      { returnDocument: 'after' }
    );

    if (!notification) {
      throw new NotFoundError('Notification not found');
    }

    sendSuccess(res, notification, 'Notification marked read');
  } catch (error) {
    next(error);
  }
};

export const markAllRead = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.id;
    await Notification.updateMany({ userId, isRead: false }, { $set: { isRead: true, readAt: new Date() } });

    sendSuccess(res, null, 'All notifications marked as read');
  } catch (error) {
    next(error);
  }
};

export const deleteNotification = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.id;
    const { id } = req.params;

    const notification = await Notification.findOneAndDelete({ _id: id, userId });
    if (!notification) {
      throw new NotFoundError('Notification not found');
    }

    sendSuccess(res, null, 'Notification deleted');
  } catch (error) {
    next(error);
  }
};

export const registerPushSubscription = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.id;
    const { subscription, userAgent } = req.body;
    const { p256dh, auth } = subscription?.keys || {};
    if (!isValidPushEndpoint(subscription?.endpoint) || typeof p256dh !== 'string' || typeof auth !== 'string') {
      throw new BadRequestError('Invalid push subscription');
    }

    // A shared device belongs to whoever is logged in now, so stop sending it other users' reminders
    await PushSubscription.updateMany(
      { userId: { $ne: userId }, 'subscription.endpoint': subscription.endpoint },
      { $set: { isActive: false } }
    );

    const updated = await PushSubscription.findOneAndUpdate(
      { userId, 'subscription.endpoint': subscription.endpoint },
      {
        $set: {
          userId,
          subscription: { endpoint: subscription.endpoint, keys: { p256dh, auth } },
          userAgent: userAgent || '',
          isActive: true,
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    sendSuccess(res, updated, 'Push subscription registered');
  } catch (error) {
    next(error);
  }
};

export const removePushSubscription = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.id;
    const { endpoint } = req.body;
    if (typeof endpoint !== 'string') {
      throw new BadRequestError('Push endpoint is required');
    }

    await PushSubscription.findOneAndUpdate(
      { userId, 'subscription.endpoint': endpoint },
      { $set: { isActive: false } }
    );

    sendSuccess(res, null, 'Push subscription removed');
  } catch (error) {
    next(error);
  }
};

export const getPushStatus = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user?.id;
    const hasActiveSubscription = await PushSubscription.exists({ userId, isActive: true });
    const supported = isPushSupported();

    sendSuccess(res, {
      supported,
      hasSubscription: !!hasActiveSubscription,
    });
  } catch (error) {
    next(error);
  }
};

export const getPushPublicKey = (req: AuthRequest, res: Response): void => {
  sendSuccess(res, { publicKey: isPushSupported() ? env.VAPID_PUBLIC_KEY : null });
};

export const sendTestPush = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const delivered = await sendPushNotification(req.user!.id, {
      title: 'AlignTrack notifications are on',
      message: 'Your aligner and appointment reminders will arrive like this.',
      actionUrl: '/notifications',
    });
    if (delivered === 0) {
      throw new BadRequestError('No device could be reached. Turn notifications off and on again');
    }

    sendSuccess(res, { delivered }, 'Test notification sent');
  } catch (error) {
    next(error);
  }
};
