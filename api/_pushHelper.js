/**
 * Helper internal Vercel Serverless Function untuk mengirim Web Push Notification
 * (RFC 8291 + VAPID) ke perangkat Admin GA, Super Admin, & Tim TKC
 * sehingga notifikasi tetap masuk walaupun aplikasi / browser ditutup.
 */
import crypto from 'node:crypto';
import * as webpushNs from 'web-push';

const webpush = webpushNs.default || webpushNs;

const DEFAULT_API_URL =
  'https://script.google.com/macros/s/AKfycbwuFl8YQNve2agpZ3AcLkonui2OI3Ca4VWgsmF81fSben1qdlnVWe3ibvt5hs2_6zvbzg/exec';

export function getGasTargetUrl() {
  const raw = String(process.env.VITE_API_URL || process.env.APPS_SCRIPT_URL || '')
    .trim()
    .replace(/^["']|["']$/g, '');
  if (raw && raw.startsWith('http') && !raw.includes('GANTI_DENGAN_DEPLOYMENT_ID')) {
    return raw;
  }
  return DEFAULT_API_URL;
}

export function getVapidConfig() {
  const publicKey = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(
    process.env.VAPID_SUBJECT || 'mailto:ga-ehs@handalmotor.co.id'
  ).trim();
  return {
    publicKey,
    privateKey,
    subject,
    configured: Boolean(publicKey && privateKey),
  };
}

/**
 * Secret deterministik milik server Vercel (diturunkan dari VAPID_PRIVATE_KEY)
 * untuk mengautentikasi request server-to-server ke Google Apps Script PushService.gs.
 */
export function getServerPushSecret() {
  const { privateKey } = getVapidConfig();
  if (!privateKey) return '';
  return crypto
    .createHash('sha256')
    .update(`ruanghub-push-auth:${privateKey}`)
    .digest('hex');
}

export async function postToGas(payload, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(getGasTargetUrl(), {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      return { ok: false, error: 'Respons Apps Script bukan JSON valid.' };
    }
  } catch (err) {
    return { ok: false, error: err?.message || 'Gagal menghubungi Apps Script.' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Mengirim Web Push sungguhan ke seluruh perangkat terdaftar pada role tertentu
 * (atau hanya milik akun sendiri saat tes push).
 */
export async function dispatchWebPush({ roles = [], payload, token = '', onlyOwn = false }) {
  const vapid = getVapidConfig();
  if (!vapid.configured) {
    return { ok: false, configured: false, sent: 0, failed: 0 };
  }

  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  const pushSecret = getServerPushSecret();

  const subsRes = await postToGas(
    {
      action: 'getPushSubscriptions',
      roles,
      only_own: onlyOwn,
      token: token || undefined,
      push_secret: pushSecret,
    },
    8000
  );

  if (!subsRes?.ok || !Array.isArray(subsRes.subscriptions) || subsRes.subscriptions.length === 0) {
    return { ok: true, configured: true, sent: 0, failed: 0, total: 0 };
  }

  const notificationBody = JSON.stringify({
    title: payload.title || 'Booking Room',
    body: payload.body || 'Ada pembaruan baru.',
    url: payload.url || '/admin',
    tag: payload.tag || 'booking-room-push',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    requireInteraction: payload.requireInteraction !== false,
    timestamp: Date.now(),
  });

  const expiredEndpoints = [];
  let sent = 0;
  let failed = 0;

  await Promise.allSettled(
    subsRes.subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.keys?.p256dh,
              auth: sub.keys?.auth,
            },
          },
          notificationBody,
          { TTL: 3600, urgency: 'high' }
        );
        sent += 1;
      } catch (err) {
        failed += 1;
        const code = err?.statusCode;
        if (code === 404 || code === 410) {
          expiredEndpoints.push(sub.endpoint);
        }
      }
    })
  );

  // Bersihkan endpoint yang sudah expired / dicabut izinnya agar sheet tetap bersih
  if (expiredEndpoints.length > 0) {
    try {
      await postToGas(
        {
          action: 'deletePushSubscription',
          endpoints: expiredEndpoints,
          push_secret: pushSecret,
        },
        6000
      );
    } catch {
      // Abaikan error cleanup background
    }
  }

  return {
    ok: true,
    configured: true,
    total: subsRes.subscriptions.length,
    sent,
    failed,
    cleaned: expiredEndpoints.length,
  };
}
