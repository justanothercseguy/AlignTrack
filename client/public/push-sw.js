// Loaded by the generated service worker. Shows reminders even when the app is closed.
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }
  const data = payload.data || {};

  event.waitUntil(
    self.registration.showNotification(payload.title || 'AlignTrack', {
      body: payload.body || 'You have a new reminder.',
      icon: '/icons/icon-192.png',
      tag: data.notificationId || undefined,
      data: { url: data.url || '/notifications' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin);
  // Only ever open pages of this app
  const url = target.origin === self.location.origin ? target.href : self.location.origin;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window' });
      if (windows.length > 0) {
        try {
          const client = await windows[0].focus();
          await client.navigate(url);
          return;
        } catch {
          // This window can't be moved to the page, so open a new one below
        }
      }
      await self.clients.openWindow(url);
    })()
  );
});
