/**
 * Layanan REST API RuangHub untuk berkomunikasi dengan Google Apps Script Web App.
 * - Pada produksi (Vercel), seluruh request berjalan lewat same-origin proxy `/api/proxy`
 *   sehingga 100% bebas masalah CORS, preflight OPTIONS, maupun redirect multi-akun Google di HP.
 * - Secara otomatis memiliki fallback langsung ke URL Apps Script (tanpa header/opsi yang memicu
 *   preflight CORS) saat dijalankan secara lokal (npm run dev / vite preview).
 */

const DEFAULT_API_URL =
  'https://script.google.com/macros/s/AKfycbwuFl8YQNve2agpZ3AcLkonui2OI3Ca4VWgsmF81fSben1qdlnVWe3ibvt5hs2_6zvbzg/exec';

const RAW_ENV_URL = String(import.meta.env.VITE_API_URL || '')
  .trim()
  .replace(/^["']|["']$/g, '');

const DIRECT_API_URL =
  RAW_ENV_URL &&
  RAW_ENV_URL.startsWith('http') &&
  !RAW_ENV_URL.includes('GANTI_DENGAN_DEPLOYMENT_ID')
    ? RAW_ENV_URL
    : DEFAULT_API_URL;

const TOKEN_KEY = 'ruanghub_session_token';

// Gunakan same-origin proxy Vercel pada build produksi
let useSameOriginProxy = Boolean(import.meta.env.PROD);

export function isApiConfigured() {
  return Boolean(
    DIRECT_API_URL &&
      DIRECT_API_URL.startsWith('http') &&
      !DIRECT_API_URL.includes('GANTI_DENGAN_DEPLOYMENT_ID')
  );
}

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Abaikan jika storage diblokir
  }
}

let unauthorizedHandler = null;
export function onUnauthorized(cb) {
  unauthorizedHandler = cb;
}

class ApiError extends Error {
  constructor(message, data = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = data.code || '';
    this.suggestions = data.suggestions || [];
    this.raw = data;
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 18000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // PENTING: Jangan tambahkan cache:'no-store' karena browser mengirim header Cache-Control
    // yang memicu CORS preflight OPTIONS pada fallback langsung ke script.google.com.
    const res = await fetch(url, {
      ...options,
      redirect: 'follow',
      signal: controller.signal,
    });
    return res;
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new ApiError('Koneksi ke server melebihi batas waktu. Mencoba menyambung kembali...', {
        code: 'TIMEOUT',
      });
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function parseJsonSafe(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError('Respons server tidak valid. Mencoba menyambung kembali...', {
      code: 'INVALID_JSON',
    });
  }
}

function buildGetUrl(baseStr, action, params) {
  const isRelative = baseStr.startsWith('/');
  const url = isRelative ? new URL(baseStr, window.location.origin) : new URL(baseStr);
  url.searchParams.set('action', action);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      url.searchParams.set(k, String(v));
    }
  });
  // Cache-buster aman (query param, tidak memicu CORS preflight)
  url.searchParams.set('_t', String(Date.now()));
  return url.toString();
}

async function requestGet(action, params = {}, timeoutMs = 16000) {
  if (!isApiConfigured()) {
    throw new ApiError(
      'VITE_API_URL belum dikonfigurasi. Atur URL Web App Google Apps Script di file .env terlebih dahulu.',
      { code: 'API_NOT_CONFIGURED' }
    );
  }

  let res;
  if (useSameOriginProxy) {
    try {
      const proxyUrl = buildGetUrl('/api/proxy', action, params);
      res = await fetchWithTimeout(proxyUrl, { method: 'GET' }, timeoutMs);
      if (res.status === 404) {
        // Environment tidak memiliki Vercel Function (mis. vite preview), beralih ke direct URL
        useSameOriginProxy = false;
        res = null;
      }
    } catch (proxyErr) {
      // Coba direct URL sebagai cadangan jika proxy tidak dapat dijangkau
      res = null;
      if (proxyErr?.code === 'TIMEOUT') {
        throw proxyErr;
      }
    }
  }

  if (!res) {
    const directUrl = buildGetUrl(DIRECT_API_URL, action, params);
    res = await fetchWithTimeout(directUrl, { method: 'GET' }, timeoutMs);
  }

  if (!res.ok) {
    throw new ApiError(`Server merespons dengan status HTTP ${res.status}`);
  }

  const data = await parseJsonSafe(res);
  if (!data.ok) {
    if (data.code === 'UNAUTHORIZED' || String(data.error || '').startsWith('UNAUTHORIZED')) {
      if (unauthorizedHandler) unauthorizedHandler();
    }
    throw new ApiError(data.error || 'Permintaan gagal diproses.', data);
  }
  return data;
}

async function requestPost(action, payload = {}, withAuth = false, timeoutMs = 22000) {
  if (!isApiConfigured()) {
    throw new ApiError(
      'VITE_API_URL belum dikonfigurasi. Atur URL Web App Google Apps Script di file .env terlebih dahulu.',
      { code: 'API_NOT_CONFIGURED' }
    );
  }

  const body = { action, ...payload };
  if (withAuth) {
    body.token = getStoredToken();
  }
  const serialized = JSON.stringify(body);
  // Vercel Function memiliki batas payload 4.5 MB; untuk upload foto > 3 MB gunakan direct Apps Script
  const shouldUseProxy = useSameOriginProxy && serialized.length < 3 * 1024 * 1024;

  let res;
  if (shouldUseProxy) {
    try {
      res = await fetchWithTimeout(
        '/api/proxy',
        {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: serialized,
        },
        timeoutMs
      );
      if (res.status === 404) {
        useSameOriginProxy = false;
        res = null;
      }
    } catch (proxyErr) {
      res = null;
      if (proxyErr?.code === 'TIMEOUT') {
        throw proxyErr;
      }
    }
  }

  if (!res) {
    res = await fetchWithTimeout(
      DIRECT_API_URL,
      {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: serialized,
      },
      timeoutMs
    );
  }

  if (!res.ok) {
    throw new ApiError(`Server merespons dengan status HTTP ${res.status}`);
  }

  const data = await parseJsonSafe(res);
  if (!data.ok) {
    if (data.code === 'UNAUTHORIZED' || String(data.error || '').startsWith('UNAUTHORIZED')) {
      if (unauthorizedHandler) unauthorizedHandler();
    }
    throw new ApiError(data.error || 'Permintaan gagal diproses.', data);
  }
  return data;
}

export const api = {
  // --- Live Versioning & Publik ---
  getVersion: () => requestGet('getVersion', {}, 15000),
  getChanges: (since) => requestGet('getChanges', { since }, 18000),
  getPublicData: () => requestGet('getPublicData', {}, 20000),
  getRooms: (includeInactive = false) =>
    requestGet('getRooms', includeInactive ? { token: getStoredToken() } : {}),
  getAvailability: (roomId, tanggal) =>
    requestGet('getAvailability', { room_id: roomId, tanggal }),
  checkStatus: (params) => requestGet('checkStatus', params),
  getSettings: () => requestGet('getSettings', { token: getStoredToken() }),

  // --- Aksi Publik (Booking, Check-in, Checkout) ---
  createBooking: (payload) => requestPost('createBooking', payload, false),
  publicCheckin: (kode_booking, pin) =>
    requestPost('publicCheckin', { kode_booking, pin }, false),
  publicCheckout: (kode_booking, pin) =>
    requestPost('publicCheckout', { kode_booking, pin }, false),

  // --- Autentikasi ---
  login: (username, password) => requestPost('login', { username, password }, false),
  logout: () => requestPost('logout', {}, true),
  me: () => requestPost('me', {}, true),
  updateOwnProfile: (payload) => requestPost('updateOwnProfile', payload, true),

  // --- TKC (Tim Persiapan Ruangan) ---
  getObTasks: () => requestPost('getObTasks', {}, true),
  updateObStatus: (booking_id, status_ob, catatan_ob = '', foto_ob = undefined) => {
    const payload = { booking_id, status_ob, catatan_ob };
    if (foto_ob !== undefined) {
      payload.foto_ob = foto_ob;
    }
    return requestPost('updateObStatus', payload, true);
  },
  uploadTkcImage: (base64, file_name, mime_type, label = 'TKC') =>
    requestPost(
      'uploadRoomImage',
      { base64, file_name, mime_type, room_name: label, category: 'tkc' },
      true,
      45000
    ),

  // --- Barang Pinjaman Resepsionis ---
  getItems: () => requestPost('getItems', {}, true),
  saveItem: (payload) => requestPost('saveItem', payload, true),
  toggleItemStatus: (item_id) => requestPost('toggleItemStatus', { item_id }, true),
  deleteItem: (item_id) => requestPost('deleteItem', { item_id }, true),

  // --- Admin & Superadmin ---
  getAdminDashboard: () => requestPost('getAdminDashboard', {}, true),
  getAdminBookings: () => requestPost('getAdminBookings', {}, true),
  updateBookingStatus: (booking_id, status, catatan_admin = '') =>
    requestPost('updateBookingStatus', { booking_id, status, catatan_admin }, true),
  adminCheckin: (booking_id) => requestPost('adminCheckin', { booking_id }, true),
  adminCheckout: (booking_id, alasan) =>
    requestPost('adminCheckout', { booking_id, alasan }, true),
  markNoShow: (booking_id, catatan = '') =>
    requestPost('markNoShow', { booking_id, catatan }, true),
  extendBooking: (
    booking_id,
    jam_selesai,
    catatan_admin = '',
    override = false,
    auto_shift = true
  ) =>
    requestPost(
      'extendBooking',
      { booking_id, jam_selesai, catatan_admin, override, auto_shift },
      true
    ),
  createManualBooking: (payload) => requestPost('createManualBooking', payload, true),
  saveRoom: (payload) => requestPost('saveRoom', payload, true),
  toggleRoomStatus: (room_id) => requestPost('toggleRoomStatus', { room_id }, true),
  uploadRoomImage: (base64, file_name, mime_type, room_name = '', category = 'room') =>
    requestPost(
      'uploadRoomImage',
      { base64, file_name, mime_type, room_name, category },
      true,
      45000
    ),
  checkDriveAccess: () => requestPost('checkDriveAccess', {}, true),

  // --- Khusus Superadmin ---
  deleteRoom: (room_id) => requestPost('deleteRoom', { room_id }, true),
  deleteBooking: (booking_id) => requestPost('deleteBooking', { booking_id }, true),
  getUsers: () => requestPost('getUsers', {}, true),
  saveUser: (payload) => requestPost('saveUser', payload, true),
  resetUserPassword: (user_id, new_password) =>
    requestPost('resetUserPassword', { user_id, new_password }, true),
  toggleUserStatus: (user_id) => requestPost('toggleUserStatus', { user_id }, true),
  deleteUser: (user_id) => requestPost('deleteUser', { user_id }, true),
  getLogs: () => requestPost('getLogs', {}, true),
  getReports: (start_date = '', end_date = '') =>
    requestPost('getReports', { start_date, end_date }, true),
  updateSettings: (settings) => requestPost('updateSettings', { settings }, true),
  getRecurringSchedules: () => requestPost('getRecurringSchedules', {}, true),
  saveRecurringSchedule: (payload) => requestPost('saveRecurringSchedule', payload, true),
  toggleRecurringSchedule: (id) => requestPost('toggleRecurringSchedule', { id }, true),
  deleteRecurringSchedule: (id) => requestPost('deleteRecurringSchedule', { id }, true),
  testAdminNotification: () => requestPost('testAdminNotification', {}, true),

  // --- Live Chat Realtime (Pegawai & Admin Resepsionis) ---
  createChatSession: ({ nama, departemen, booking_id = '' }) =>
    requestPost('createChatSession', { nama, departemen, booking_id }, false),
  sendChatMessage: (payload, asAdmin = false) =>
    requestPost('sendChatMessage', payload, asAdmin),
  getChatMessages: (payload, asAdmin = false) =>
    requestPost('getChatMessages', payload, asAdmin, 16000),
  getChatSessions: (params = {}) => requestPost('getChatSessions', params, true, 18000),
  markMessageAsRead: (payload, asAdmin = false) =>
    requestPost('markMessageAsRead', payload, asAdmin, 15000),
  updateChatStatus: (payload) => requestPost('updateChatStatus', payload, true),
  updateAdminPresence: (payload) => requestPost('updateAdminPresence', payload, true, 12000),
  getAdminPresence: (chatId = '') =>
    requestGet('getAdminPresence', chatId ? { chat_id: chatId } : {}, 12000),
  closeChatSession: (payload, asAdmin = false) =>
    requestPost('closeChatSession', payload, asAdmin),
  deleteChatSession: (chat_id) => requestPost('deleteChatSession', { chat_id }, true),
};
