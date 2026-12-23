/**
 * Utilitas Browser / OS Desktop Notification API untuk Panel Admin RuangHub.
 * Menampilkan popup notifikasi sistem (Windows / macOS / Android) saat booking baru masuk
 * walaupun admin sedang membuka tab lain atau aplikasi lain.
 */

export function isBrowserNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getBrowserNotificationPermission() {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  return window.Notification.permission; // 'default' | 'granted' | 'denied'
}

export async function requestBrowserNotificationPermission() {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  if (window.Notification.permission === 'granted') return 'granted';
  try {
    return await window.Notification.requestPermission();
  } catch {
    return window.Notification.permission;
  }
}

export function showBrowserNotification({ title, body, tag = 'ruanghub-booking', onClick }) {
  if (!isBrowserNotificationSupported()) return false;
  if (window.Notification.permission !== 'granted') return false;

  try {
    const notif = new window.Notification(title, {
      body,
      icon: '/favicon.png',
      badge: '/favicon.png',
      tag,
      renotify: true,
      silent: false,
      vibrate: [200, 100, 200],
    });

    notif.onclick = () => {
      try {
        window.focus();
        notif.close();
        if (typeof onClick === 'function') onClick();
      } catch {
        // Abaikan
      }
    };
    return true;
  } catch {
    return false;
  }
}
