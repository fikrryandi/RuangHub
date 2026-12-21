/**
 * Vercel Serverless API Proxy untuk Google Apps Script Web App RuangHub.
 * Menghilangkan seluruh masalah CORS, preflight OPTIONS, dan redirect multi-akun Google
 * di browser HP (Android Chrome / iOS Safari) maupun Desktop.
 */

const DEFAULT_API_URL =
  'https://script.google.com/macros/s/AKfycbwuFl8YQNve2agpZ3AcLkonui2OI3Ca4VWgsmF81fSben1qdlnVWe3ibvt5hs2_6zvbzg/exec';

function getTargetUrl() {
  const raw = String(process.env.VITE_API_URL || process.env.APPS_SCRIPT_URL || '')
    .trim()
    .replace(/^["']|["']$/g, '');
  if (raw && raw.startsWith('http') && !raw.includes('GANTI_DENGAN_DEPLOYMENT_ID')) {
    return raw;
  }
  return DEFAULT_API_URL;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const baseUrl = getTargetUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  try {
    let upstreamRes;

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
