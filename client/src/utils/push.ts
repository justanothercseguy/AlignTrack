import {
  getPushPublicKeyApi,
  registerPushSubscriptionApi,
  removePushSubscriptionApi,
} from '../api/notifications';

// Remembers that notifications were switched off on this device on purpose
const OPT_OUT_KEY = 'aligntrack_push_off';
const WORKER_TIMEOUT_MS = 10000;

export const isPushSupported = (): boolean =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const isIos = (): boolean =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  // iPads report themselves as Macs
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

const isInstalled = (): boolean =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;

/** iPhones only allow notifications for apps added to the Home Screen. */
export const needsIosInstall = (): boolean => isIos() && !isInstalled();

const getWorker = (): Promise<ServiceWorkerRegistration> =>
  Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('The app is still loading, please try again')), WORKER_TIMEOUT_MS)
    ),
  ]);

const toKeyBytes = (base64Url: string): Uint8Array => {
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
};

const usesKey = (subscription: PushSubscription, key: Uint8Array): boolean => {
  const current = subscription.options.applicationServerKey;
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((byte, i) => byte === key[i]);
};

const subscribe = async (): Promise<void> => {
  const publicKey = await getPushPublicKeyApi();
  if (!publicKey) throw new Error('Notifications are not set up on the server yet');

  const key = toKeyBytes(publicKey);
  const worker = await getWorker();
  let subscription = await worker.pushManager.getSubscription();
  if (subscription && !usesKey(subscription, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  if (!subscription) {
    subscription = await worker.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key as BufferSource,
    });
  }
  await registerPushSubscriptionApi({
    subscription: subscription.toJSON(),
    userAgent: navigator.userAgent,
  });
};

export const isPushEnabled = async (): Promise<boolean> => {
  if (!isPushSupported() || Notification.permission !== 'granted') return false;
  const worker = await navigator.serviceWorker.getRegistration();
  return !!(await worker?.pushManager.getSubscription());
};

/** Call straight from a tap: iPhones ignore permission requests made any later. */
export const enablePush = async (): Promise<void> => {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notifications are blocked. Allow them for AlignTrack in your phone or browser settings');
  }
  await subscribe();
  localStorage.removeItem(OPT_OUT_KEY);
};

/** Stops notifications on this device. The token is passed in because logout clears the stored one. */
const unsubscribe = async (token?: string | null): Promise<void> => {
  if (!isPushSupported()) return;
  const worker = await navigator.serviceWorker.getRegistration();
  const subscription = await worker?.pushManager.getSubscription();
  if (!subscription) return;
  // Unsubscribe first so the device goes quiet even if the server can't be reached
  await subscription.unsubscribe();
  await removePushSubscriptionApi(subscription.endpoint, token);
};

export const disablePush = async (): Promise<void> => {
  localStorage.setItem(OPT_OUT_KEY, '1');
  await unsubscribe();
};

export const removePushOnLogout = (token: string | null): void => {
  unsubscribe(token).catch((err) => console.warn('Could not remove push subscription:', err));
};

/** After login, link this device to the current user if notifications were already allowed here. */
export const syncPush = async (): Promise<void> => {
  if (!isPushSupported() || Notification.permission !== 'granted') return;
  if (localStorage.getItem(OPT_OUT_KEY)) return;
  await subscribe();
};
