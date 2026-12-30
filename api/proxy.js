/**
 * Vercel Serverless API Proxy untuk Google Apps Script Web App RuangHub.
 * - Menghilangkan seluruh masalah CORS, preflight OPTIONS, dan redirect multi-akun Google
 *   di browser HP (Android Chrome / iOS Safari) maupun Desktop.
 * - Otomatis memicu Web Push Notification latar belakang (even when app is closed)
 *   untuk event penting: Booking Baru, ACC Admin (-> Tim TKC), dan Live Chat Pegawai.
 */
import { dispatchWebPush, getGasTargetUrl, getVapidConfig } from './_pushHelper.js';

async function triggerAutoWebPush(reqBody, gasJson) {
  if (!gasJson?.ok || !getVapidConfig().configured) return;
  const action = String(reqBody?.action || '').trim();

  try {
    // 1. Pegawai kirim booking baru -> Push ke seluruh perangkat Admin & Super Admin
    if (action === 'createBooking' && gasJson.booking) {
      const b = gasJson.booking;
      const isMulti = Number(gasJson.total_days || 1) > 1;
      const roomLabel = b.room_name || b.room_id || 'Ruangan';
      const dateInfo = isMulti
        ? `${gasJson.total_days} hari (${b.tanggal} s/d ${
            gasJson.bookings?.[gasJson.bookings.length - 1]?.tanggal || b.tanggal
          })`
        : b.tanggal;

      await dispatchWebPush({
        roles: ['admin', 'superadmin'],
        payload: {
          title: isMulti
            ? `Booking ${gasJson.total_days} Hari: ${roomLabel}`
            : `Booking Baru: ${roomLabel}`,
          body: `${b.nama_pemesan} (${b.asal_instansi}) • ${dateInfo} ${b.jam_mulai}–${b.jam_selesai} WIB`,
          url: '/admin/bookings?status=pending',
          tag: `new-booking-${b.id || Date.now()}`,
        },
      });
      return;
    }

    // 2. Admin menyetujui (ACC) booking -> Push ke seluruh perangkat Tim TKC
    if (action === 'updateBookingStatus' && String(reqBody.status).toLowerCase() === 'approved') {
      await dispatchWebPush({
        roles: ['tkc'],
        payload: {
          title: 'Tugas Persiapan TKC Baru!',
          body: 'Admin baru saja menyetujui (ACC) permintaan booking ruangan. Ketuk untuk melihat detail persiapan & pesan pemesan.',
          url: '/admin/tkc',
          tag: `tkc-acc-${reqBody.booking_id || Date.now()}`,
        },
      });
      return;
    }

    // 3. Admin buat booking manual langsung ACC -> Push ke seluruh perangkat Tim TKC
    if (
      action === 'createManualBooking' &&
      gasJson.booking &&
      String(gasJson.booking.status).toLowerCase() === 'approved'
    ) {
      const b = gasJson.booking;
      const roomLabel = b.room_name || b.room_id || 'Ruangan';
      const pesan = b.pesan_ob ? ` • TKC: ${String(b.pesan_ob).slice(0, 70)}` : '';
      await dispatchWebPush({
        roles: ['tkc'],
        payload: {
          title: `Siapkan Ruangan: ${roomLabel}`,
          body: `${b.nama_pemesan} (${b.asal_instansi}) • ${b.tanggal} ${b.jam_mulai}–${b.jam_selesai} WIB${pesan}`,
          url: '/admin/tkc',
          tag: `tkc-manual-${b.id || Date.now()}`,
        },
      });
      return;
    }

    // 4. Pegawai memulai Live Chat baru -> Push ke seluruh perangkat Admin & Super Admin
    if (action === 'createChatSession' && gasJson.session) {
      const s = gasJson.session;
      await dispatchWebPush({
        roles: ['admin', 'superadmin'],
        payload: {
          title: `Live Chat Baru — ${s.nama || 'Pegawai'}`,
          body: `${s.nama || 'Pegawai'} (${s.departemen || 'Internal'}) memulai percakapan Live Chat Resepsionis.`,
          url: `/admin/live-chat?chat=${encodeURIComponent(s.chat_id || '')}`,
          tag: `livechat-new-${s.chat_id || Date.now()}`,
        },
      });
      return;
    }

    // 5. Pegawai mengirim pesan Live Chat (bukan admin) -> Push ke Admin & Super Admin
    if (action === 'sendChatMessage' && reqBody.session_token && !reqBody.token) {
      const msgText = String(reqBody.message || '').trim().slice(0, 120);
      const chatId = reqBody.chat_id || gasJson.message?.chat_id || '';
      await dispatchWebPush({
        roles: ['admin', 'superadmin'],
        payload: {
          title: 'Pesan Live Chat Baru!',
          body: msgText ? `"${msgText}"` : 'Ada pesan baru dari pegawai di Live Chat Resepsionis.',
          url: chatId ? `/admin/live-chat?chat=${encodeURIComponent(chatId)}` : '/admin/live-chat',
          tag: `livechat-msg-${chatId || Date.now()}`,
        },
      });
    }
  } catch {
    // Jangan pernah gagalkan respons utama jika pengiriman web push error
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const baseUrl = getGasTargetUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  try {
    let upstreamRes;
    let parsedReqBody = null;

    if (req.method === 'GET') {
      const url = new URL(baseUrl);
      const query = req.query || {};
      for (const [key, val] of Object.entries(query)) {
        if (val !== undefined && val !== null && val !== '') {
          url.searchParams.set(key, Array.isArray(val) ? val[0] : String(val));
        }
      }
      upstreamRes = await fetch(url.toString(), {
        method: 'GET',
        redirect: 'follow',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
    } else if (req.method === 'POST') {
      const rawBody =
        typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
      try {
        parsedReqBody = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      } catch {
        parsedReqBody = null;
      }
      upstreamRes = await fetch(baseUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
          Accept: 'application/json',
        },
        body: rawBody,
        signal: controller.signal,
      });
    } else {
      return res.status(405).json({ ok: false, error: 'Method not allowed' });
    }

    const text = await upstreamRes.text();
    try {
      const json = JSON.parse(text);
      // Picu Web Push background untuk aksi penting sebelum mengakhiri serverless invocation
      if (req.method === 'POST' && parsedReqBody && json.ok) {
        await Promise.race([
          triggerAutoWebPush(parsedReqBody, json),
          new Promise((resolve) => setTimeout(resolve, 3500)),
        ]);
      }
      return res.status(200).json(json);
    } catch {
      return res.status(502).json({
        ok: false,
        error: 'Respons server Apps Script bukan JSON valid.',
        upstream_status: upstreamRes.status,
      });
    }
  } catch (err) {
    const isTimeout = err?.name === 'AbortError';
    return res.status(isTimeout ? 504 : 502).json({
      ok: false,
      error: isTimeout
        ? 'Server Google Apps Script melebihi batas waktu.'
        : err?.message || 'Gagal menghubungi server Google Apps Script.',
    });
  } finally {
    clearTimeout(timer);
  }
}
