/**
 * Utilitas PWA Service Worker & Background Web Push (VAPID) untuk Booking Room.
 * - Mendaftarkan Service Worker `/sw.js` agar aplikasi bisa diinstal (Android/iOS/Desktop)
 * - Mendaftarkan perangkat ke PushManager agar notifikasi tetap masuk walaupun aplikasi ditutup
 */
import { getStoredToken } from '../services/api';

let swRegistrationPromise = null;

export function isWebPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve(null);
  }
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        // Cek pembaruan SW di latar belakang
        reg.update().catch(() => {});
        return reg;
      })
      .catch(() => null);
  }
  return swRegistrationPromise;
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function fetchPushServerConfig() {
  try {
    const res = await fetch('/api/push', { method: 'GET' });
    if (!res.ok) return { configured: false, publicKey: '' };
    const data = await res.json();
    return {
      configured: Boolean(data.ok && data.configured && data.publicKey),
      publicKey: data.publicKey || '',
    };
  } catch {
    return { configured: false, publicKey: '' };
  }
}

export async function getCurrentPushSubscription() {
  if (!isWebPushSupported()) return null;
  try {
    const reg = (await registerServiceWorker()) || (await navigator.serviceWorker.ready);
    if (!reg || !reg.pushManager) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

/**
 * Mengaktifkan Background Web Push untuk akun Admin / Super Admin / Tim TKC yang sedang login.
 */
export async function subscribeBackgroundPush(tokenOverride = '') {
  if (!isWebPushSupported()) {
    throw new Error(
      'Browser ini belum mendukung Push Notification latar belakang. Di iPhone/iPad, silakan install aplikasi ke Layar Utama (Add to Home Screen) terlebih dahulu.'
    );
  }

  const token = tokenOverride || getStoredToken();
  if (!token) {
    throw new Error('Silakan login terlebih dahulu untuk mengaktifkan notifikasi latar belakang.');
  }

  const permission =
    window.Notification.permission === 'granted'
      ? 'granted'
      : await window.Notification.requestPermission();

  if (permission !== 'granted') {
    throw new Error(
      'Izin notifikasi belum diberikan. Aktifkan izin notifikasi di pengaturan browser/HP Anda.'
    );
  }

  const config = await fetchPushServerConfig();
  if (!config.configured || !config.publicKey) {
    throw new Error(
      'Kunci VAPID Web Push belum diatur di Vercel (VAPID_PUBLIC_KEY & VAPID_PRIVATE_KEY).'
    );
  }

  const reg = (await registerServiceWorker()) || (await navigator.serviceWorker.ready);
  if (!reg || !reg.pushManager) {
    throw new Error('Service Worker belum siap. Muat ulang halaman lalu coba kembali.');
  }

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(config.publicKey),
    });
  }

  const res = await fetch('/api/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'subscribe',
      token,
      subscription: sub.toJSON(),
      user_agent: navigator.userAgent || '',
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Gagal menyimpan perangkat notifikasi ke server.');
  }
  return { subscription: sub, server: data };
}

/**
 * Sinkronisasi diam-diam saat Admin/TKC membuka aplikasi dan izin sudah granted.
 */
export async function syncExistingPushSubscriptionSilently(tokenOverride = '') {
  if (!isWebPushSupported()) return { active: false, configured: false };
  const token = tokenOverride || getStoredToken();
  if (!token) return { active: false, configured: false };

  const config = await fetchPushServerConfig();
  if (!config.configured || !config.publicKey) {
    return { active: false, configured: false };
  }

  if (window.Notification.permission !== 'granted') {
    return { active: false, configured: true };
  }

  try {
    const reg = (await registerServiceWorker()) || (await navigator.serviceWorker.ready);
    if (!reg || !reg.pushManager) return { active: false, configured: true };

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(config.publicKey),
      });
    }

    const res = await fetch('/api/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'subscribe',
        token,
        subscription: sub.toJSON(),
        user_agent: navigator.userAgent || '',
      }),
    });
    const data = await res.json().catch(() => ({}));
    return { active: Boolean(res.ok && data.ok), configured: true };
  } catch {
    return { active: false, configured: true };
  }
}

export async function unsubscribeBackgroundPush(tokenOverride = '') {
  const token = tokenOverride || getStoredToken();
  const sub = await getCurrentPushSubscription();
  if (!sub) return { ok: true };

  const endpoint = sub.endpoint;
  try {
    await sub.unsubscribe();
  } catch {
    // Tetap hapus di server
  }

  if (token && endpoint) {
    try {
      await fetch('/api/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'unsubscribe',
          token,
          endpoint,
        }),
      });
    } catch {
      // Abaikan
    }
  }
  return { ok: true };
}

export async function sendTestBackgroundPush(url = '/admin', tokenOverride = '') {
  const token = tokenOverride || getStoredToken();
  const res = await fetch('/api/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'test',
      token,
      url,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Gagal mengirim tes notifikasi latar belakang.');
  }
  return data;
}
