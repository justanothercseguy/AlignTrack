import webpush from 'web-push';
import env from '../config/env';
import PushSubscriptionModel from '../models/PushSubscription';
import NotificationModel from '../models/Notification';

let isWebPushConfigured = false;

export const initializeWebPush = (): void => {
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
    try {
      webpush.setVapidDetails(
        env.VAPID_EMAIL,
        env.VAPID_PUBLIC_KEY,
        env.VAPID_PRIVATE_KEY
      );
      isWebPushConfigured = true;
    } catch (err) {
      console.warn('Failed to configure web-push VAPID details:', err);
    }
  }
};

initializeWebPush();

/** Sends to all of a user's devices and returns how many accepted it. */
export const sendPushNotification = async (
  userId: string,
  payload: { title: string; message: string; actionUrl?: string; notificationId?: string }
): Promise<number> => {
  if (!isWebPushConfigured) {
    return 0;
  }

  const subscriptions = await PushSubscriptionModel.find({ userId, isActive: true });
  if (!subscriptions || subscriptions.length === 0) {
    return 0;
  }

  const stringified = JSON.stringify({
    title: payload.title,
    body: payload.message,
    data: {
      url: payload.actionUrl || '/',
      notificationId: payload.notificationId,
    },
  });

  let delivered = 0;
  for (const sub of subscriptions) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.subscription.endpoint,
          keys: {
            p256dh: sub.subscription.keys.p256dh,
            auth: sub.subscription.keys.auth,
          },
        },
        stringified,
        // Keep trying for a day if the phone is off, and wake it from battery saving
        { TTL: 24 * 60 * 60, urgency: 'high', timeout: 10000 }
      );
      delivered++;
    } catch (error: any) {
      if (error.statusCode === 404 || error.statusCode === 410) {
        // Subscription is no longer valid, deactivate it
        sub.isActive = false;
        await sub.save();
      } else {
        console.error('Push delivery failed:', error.statusCode || '', error.body || error.message);
      }
    }
  }
  return delivered;
};

export const isPushSupported = (): boolean => isWebPushConfigured;

// Browsers only ever hand out addresses on these services. Accepting anything else would let a
// user make this server send requests to any address they like.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^([\w-]+\.)*push\.services\.mozilla\.com$/,
  /^([\w-]+\.)*push\.apple\.com$/,
  /^([\w-]+\.)*notify\.windows\.com$/,
];

export const isValidPushEndpoint = (endpoint: unknown): endpoint is string => {
  if (typeof endpoint !== 'string') return false;
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.port && PUSH_HOSTS.some((host) => host.test(url.hostname));
  } catch {
    return false;
  }
};
