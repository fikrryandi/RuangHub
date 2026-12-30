/**
 * Utilitas Browser / OS / PWA Notification API untuk Panel Admin & TKC Booking Room.
 * Mendukung Service Worker Registration (wajib di HP Android & iOS PWA)
 * serta fallback Notification API di browser desktop.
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

export function showBrowserNotification({
  title,
  body,
  tag = 'ruanghub-booking',
  url = '/admin',
  onClick,
}) {
  if (!isBrowserNotificationSupported()) return false;
  if (window.Notification.permission !== 'granted') return false;

  // Prioritaskan ServiceWorkerRegistration.showNotification (wajib di Android Chrome & PWA)
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistration('/')
      .then((reg) => {
        if (reg && typeof reg.showNotification === 'function') {
          return reg.showNotification(title, {
            body,
            icon: '/icons/icon-192.png',
            badge: '/icons/icon-192.png',
            tag,
            renotify: true,
            silent: false,
            vibrate: [220, 100, 220],
            data: { url },
          });
        }
        throw new Error('NO_SW_REG');
      })
      .catch(() => {
        try {
          const notif = new window.Notification(title, {
            body,
            icon: '/icons/icon-192.png',
            badge: '/icons/icon-192.png',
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
        } catch {
          // Abaikan
        }
      });
    return true;
  }

  try {
    const notif = new window.Notification(title, {
      body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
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
