/* ============================================================================
 * Booking Room (RuangHub) — Service Worker PWA & Background Web Push
 * - Mengaktifkan instalasi aplikasi (Android, iOS Safari, Windows, macOS)
 * - Menerima Web Push Notification secara realtime walau aplikasi/browser ditutup
 * - Tidak pernah meng-cache endpoint API agar data LIVE selalu akurat
 * ============================================================================ */

const CACHE_NAME = 'booking-room-pwa-v2';
const APP_SHELL = [
  '/',
  '/manifest.webmanifest',
  '/favicon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('booking-room-pwa-') && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Jangan cache request lintas origin (Apps Script, Google Drive, Fonts) atau /api/
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname === '/sw.js') return;

  // Navigasi halaman: Network-First dengan fallback cache agar selalu terbaru
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('/') || caches.match(req))
    );
    return;
  }

  // Aset statis lokal (JS/CSS/ikon): Stale-While-Revalidate
  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/favicon.png' ||
    url.pathname === '/manifest.webmanifest'
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkPromise = fetch(req)
          .then((res) => {
            if (res && res.status === 200) {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
  }
});

// ============================================================================
// BACKGROUND WEB PUSH — TETAP MASUK WALAU APLIKASI / BROWSER DITUTUP
// ============================================================================
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Booking Room — Notifikasi Baru',
    body: 'Ada pembaruan penting pada sistem Booking Room.',
    url: '/admin',
    tag: 'booking-room-push',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      try {
        const text = event.data.text();
        if (text) payload.body = text;
      } catch {
        // Gunakan default payload
      }
    }
  }

  const options = {
    body: payload.body || '',
    icon: payload.icon || '/icons/icon-192.png',
    badge: payload.badge || '/icons/icon-192.png',
    tag: payload.tag || 'booking-room-push',
    renotify: true,
    requireInteraction: payload.requireInteraction !== false,
    silent: false,
    vibrate: Array.isArray(payload.vibrate) ? payload.vibrate : [240, 110, 240, 110, 320],
    timestamp: payload.timestamp || Date.now(),
    data: {
      url: payload.url || '/admin',
      type: payload.type || 'general',
    },
  };

  event.waitUntil(
    self.registration.showNotification(payload.title || 'Booking Room', options)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/admin';
  const absoluteTarget = new URL(targetUrl, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        try {
          if (client.url && client.url.startsWith(self.location.origin)) {
            if ('navigate' in client) {
              client.navigate(absoluteTarget).catch(() => {});
            }
            return client.focus();
          }
        } catch {
          // Lanjut ke jendela berikutnya
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(absoluteTarget);
      }
      return undefined;
    })
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
