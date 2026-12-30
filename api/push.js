/**
 * Vercel Serverless API `/api/push`
 * Mengelola pendaftaran Web Push Notification (VAPID) agar notifikasi aplikasi PWA
 * tetap masuk ke HP / Desktop walaupun aplikasi sedang ditutup.
 */
import {
  dispatchWebPush,
  getServerPushSecret,
  getVapidConfig,
  postToGas,
} from './_pushHelper.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const vapid = getVapidConfig();

  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      configured: vapid.configured,
      publicKey: vapid.configured ? vapid.publicKey : '',
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  let body = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  } catch {
    return res.status(400).json({ ok: false, error: 'Body JSON tidak valid.' });
  }

  const action = String(body.action || '').trim();

  if (action === 'subscribe') {
    if (!vapid.configured) {
      return res.status(503).json({
        ok: false,
        code: 'VAPID_NOT_CONFIGURED',
        error:
          'Kunci VAPID Web Push belum diatur di Environment Variables Vercel (VAPID_PUBLIC_KEY & VAPID_PRIVATE_KEY).',
      });
    }
    const gasRes = await postToGas(
      {
        action: 'savePushSubscription',
        token: body.token || '',
        subscription: body.subscription || {},
        user_agent: body.user_agent || req.headers['user-agent'] || '',
        push_secret: getServerPushSecret(),
      },
      12000
    );
    return res.status(gasRes.ok ? 200 : 400).json(gasRes);
  }

  if (action === 'unsubscribe') {
    const gasRes = await postToGas(
      {
        action: 'deletePushSubscription',
        token: body.token || '',
        endpoint: body.endpoint || '',
      },
      10000
    );
    return res.status(gasRes.ok ? 200 : 400).json(gasRes);
  }

  if (action === 'test') {
    if (!vapid.configured) {
      return res.status(503).json({
        ok: false,
        code: 'VAPID_NOT_CONFIGURED',
        error: 'Kunci VAPID Web Push belum diatur di Vercel.',
      });
    }
    if (!body.token) {
      return res.status(401).json({ ok: false, error: 'Sesi login diperlukan.' });
    }
    const result = await dispatchWebPush({
      token: body.token,
      onlyOwn: true,
      payload: {
        title: 'Tes Notifikasi Aplikasi — Booking Room',
        body: 'Mantap! Notifikasi latar belakang aktif. Notifikasi akan tetap masuk walau aplikasi ditutup.',
        url: body.url || '/admin',
        tag: `booking-room-test-${Date.now()}`,
      },
    });
    return res.status(200).json(result);
  }

  return res.status(400).json({ ok: false, error: 'Aksi push tidak dikenali.' });
}
