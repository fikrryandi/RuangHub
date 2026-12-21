/**
 * Layanan REST API RuangHub untuk berkomunikasi dengan Google Apps Script Web App.
 * Menggunakan POST dengan Content-Type: text/plain;charset=utf-8 agar tidak memicu
 * CORS preflight OPTIONS yang tidak didukung Google Apps Script.
 */

const DEFAULT_API_URL =
  'https://script.google.com/macros/s/AKfycbwuFl8YQNve2agpZ3AcLkonui2OI3Ca4VWgsmF81fSben1qdlnVWe3ibvt5hs2_6zvbzg/exec';

const RAW_ENV_URL = String(import.meta.env.VITE_API_URL || '')
  .trim()
  .replace(/^["']|["']$/g, '');

const API_URL =
  RAW_ENV_URL && RAW_ENV_URL.startsWith('http') && !RAW_ENV_URL.includes('GANTI_DENGAN_DEPLOYMENT_ID')
    ? RAW_ENV_URL
    : DEFAULT_API_URL;

const TOKEN_KEY = 'ruanghub_session_token';

export function isApiConfigured() {
  return Boolean(API_URL && API_URL.startsWith('http') && !API_URL.includes('GANTI_DENGAN_DEPLOYMENT_ID'));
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

async function requestGet(action, params = {}) {
  if (!isApiConfigured()) {
    throw new ApiError(
      'VITE_API_URL belum dikonfigurasi. Atur URL Web App Google Apps Script di file .env terlebih dahulu.',
      { code: 'API_NOT_CONFIGURED' }
    );
  }

  const url = new URL(API_URL);
  url.searchParams.set('action', action);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      url.searchParams.set(k, String(v));
    }
  });
  // Cache-buster ringan agar browser tidak menyajikan cache lokal usang
  url.searchParams.set('_t', String(Date.now()));

  const res = await fetch(url.toString(), {
    method: 'GET',
    redirect: 'follow',
  });

  if (!res.ok) {
    throw new ApiError(`Server merespons dengan status HTTP ${res.status}`);
  }

  const data = await res.json();
  if (!data.ok) {
    if (data.code === 'UNAUTHORIZED' || String(data.error || '').startsWith('UNAUTHORIZED')) {
      if (unauthorizedHandler) unauthorizedHandler();
    }
    throw new ApiError(data.error || 'Permintaan gagal diproses.', data);
  }
  return data;
}

async function requestPost(action, payload = {}, withAuth = false) {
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

  const res = await fetch(API_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new ApiError(`Server merespons dengan status HTTP ${res.status}`);
  }

  const data = await res.json();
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
  getVersion: () => requestGet('getVersion'),
  getChanges: (since) => requestGet('getChanges', { since }),
  getPublicData: () => requestGet('getPublicData'),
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
  extendBooking: (booking_id, jam_selesai, catatan_admin = '', override = false) =>
    requestPost('extendBooking', { booking_id, jam_selesai, catatan_admin, override }, true),
  createManualBooking: (payload) => requestPost('createManualBooking', payload, true),
  saveRoom: (payload) => requestPost('saveRoom', payload, true),
  toggleRoomStatus: (room_id) => requestPost('toggleRoomStatus', { room_id }, true),
  uploadRoomImage: (base64, file_name, mime_type, room_name = '') =>
    requestPost('uploadRoomImage', { base64, file_name, mime_type, room_name }, true),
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
};
