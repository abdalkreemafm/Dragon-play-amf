/* DRAGON x AMF Local Notification Service Worker */
const scheduledTimers = new Map();

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

async function displayLocalNotification(payload) {
  if (!payload || !payload.title) return;
  const title = String(payload.title).slice(0, 80);
  const body = String(payload.body || '').slice(0, 220);
  const tag = payload.tag ? String(payload.tag).slice(0, 120) : `dragon_${Date.now()}`;
  const targetTab = payload.targetTab ? String(payload.targetTab) : 'AUCTIONS';
  const auctionId = payload.auctionId ? String(payload.auctionId) : '';

  try {
    await self.registration.showNotification(title, {
      body,
      tag,
      renotify: Boolean(payload.renotify),
      requireInteraction: false,
      dir: 'rtl',
      lang: 'ar',
      data: {
        targetTab,
        auctionId,
      },
    });
  } catch {
    // Ignore unsupported notification environments
  }
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SHOW_NOTIFICATION') {
    event.waitUntil(displayLocalNotification(data.payload));
    return;
  }

  if (data.type === 'SCHEDULE_NOTIFICATION') {
    const payload = data.payload || {};
    const id = String(payload.id || payload.tag || '');
    if (!id) return;
    if (scheduledTimers.has(id)) {
      clearTimeout(scheduledTimers.get(id));
      scheduledTimers.delete(id);
    }
    const triggerAt = Number(payload.triggerAt || 0);
    const delayMs = Math.max(0, Math.min(24 * 60 * 60 * 1000, triggerAt - Date.now()));
    const timer = setTimeout(() => {
      scheduledTimers.delete(id);
      displayLocalNotification(payload);
    }, delayMs);
    scheduledTimers.set(id, timer);
    return;
  }

  if (data.type === 'CANCEL_NOTIFICATION') {
    const id = String(data.id || '');
    if (id && scheduledTimers.has(id)) {
      clearTimeout(scheduledTimers.get(id));
      scheduledTimers.delete(id);
    }
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notifData = event.notification.data || {};
  const targetTab = String(notifData.targetTab || 'AUCTIONS');
  const auctionId = String(notifData.auctionId || '');

  const startParamMap = {
    AUCTIONS: 'dragon_auctions',
    DUCKS: 'ducks',
    TASKS: 'tasks',
    ARENA: 'arena',
    SWARM: 'swarm',
  };
  const startParam = startParamMap[targetTab] || 'dragon_auctions';

  event.waitUntil(
    (async () => {
      const allClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      for (const client of allClients) {
        if ('focus' in client) {
          try {
            await client.focus();
          } catch {
            // Continue notifying client
          }
        }
        client.postMessage({
          type: 'NOTIFICATION_NAVIGATE',
          targetTab,
          auctionId,
        });
        return;
      }

      if (self.clients.openWindow) {
        const targetUrl = `/?tgWebAppStartParam=${encodeURIComponent(startParam)}`;
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});
