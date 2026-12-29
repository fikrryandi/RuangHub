/**
 * ============================================================================
 * RUANGHUB — Utils.gs
 * Utilitas akses Spreadsheet, versioning & CacheService, hashing SHA-256+salt,
 * rate limiting, sanitasi anti formula injection, dan format waktu WIB.
 * ============================================================================
 */

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * Mengambil objek Spreadsheet aktif (container-bound) atau via SPREADSHEET_ID (standalone).
 */
function getSpreadsheet() {
  var ss = null;
  if (typeof SPREADSHEET_ID !== 'undefined' && String(SPREADSHEET_ID).trim()) {
    ss = SpreadsheetApp.openById(String(SPREADSHEET_ID).trim());
  } else {
    ss = SpreadsheetApp.getActiveSpreadsheet();
  }
  if (!ss) {
    throw new Error(
      'Spreadsheet tidak ditemukan. Pastikan Apps Script dibuat lewat Extensions > Apps Script di Spreadsheet Anda, atau isi SPREADSHEET_ID di file Config.gs.'
    );
  }
  return ss;
}

function getSheet(name) {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    throw new Error(
      'Sheet "' + name + '" belum ada. Jalankan fungsi setupRuangHub() pada file Setup.gs terlebih dahulu.'
    );
  }
  return sheet;
}

/**
 * Menulis satu baris baru secara aman dengan mempertahankan format Plain Text
 * untuk tanggal, jam, kode booking, hash PIN, dan nomor HP.
 */
function appendSafeRow(sheet, rowValues, plainTextColIndices) {
  var nextRow = sheet.getLastRow() + 1;
  var range = sheet.getRange(nextRow, 1, 1, rowValues.length);
  if (plainTextColIndices && plainTextColIndices.length) {
    plainTextColIndices.forEach(function (colIdx) {
      sheet.getRange(nextRow, colIdx).setNumberFormat('@');
    });
  }
  range.setValues([rowValues]);
  return nextRow;
}

/**
 * Menulis banyak baris sekaligus (batch) secara cepat & aman dengan format Plain Text
 * (digunakan oleh fitur booking berturut-turut multi-hari).
 */
function appendSafeRows(sheet, rowsMatrix, plainTextColIndices) {
  if (!rowsMatrix || !rowsMatrix.length) return -1;
  var startRow = sheet.getLastRow() + 1;
  var numRows = rowsMatrix.length;
  var numCols = rowsMatrix[0].length;
  if (plainTextColIndices && plainTextColIndices.length) {
    plainTextColIndices.forEach(function (colIdx) {
      if (colIdx <= numCols) {
        sheet.getRange(startRow, colIdx, numRows, 1).setNumberFormat('@');
      }
    });
  }
  sheet.getRange(startRow, 1, numRows, numCols).setValues(rowsMatrix);
  return startRow;
}

/**
 * Membaca seluruh baris data dari sheet menjadi array of objects sesuai HEADERS.
 */
function readSheetObjects(sheet, headers) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  var result = [];

  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    if (row[0] === '' && row[1] === '') continue;
    var obj = {};
    for (var j = 0; j < headers.length; j++) {
      var val = row[j];
      if (val instanceof Date) {
        if (headers[j] === 'tanggal') {
          val = formatWibDate(val);
        } else if (
          headers[j] === 'jam_mulai' ||
          headers[j] === 'jam_selesai' ||
          headers[j] === 'jam_blokir_sampai'
        ) {
          val = Utilities.formatDate(val, 'Asia/Jakarta', 'HH:mm');
        } else {
          val = val.toISOString();
        }
      } else {
        val = val === null || val === undefined ? '' : String(val);
      }
      obj[headers[j]] = val;
    }
    result.push(obj);
  }
  return result;
}

// ============================================================================
// REALTIME DATA VERSIONING & CACHESERVICE
// ============================================================================

function getDataVersion() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('ruanghub_data_version');
  if (cached) {
    return Number(cached);
  }
  var props = PropertiesService.getScriptProperties();
  var ver = Number(props.getProperty('data_version') || '1');
  cache.put('ruanghub_data_version', String(ver), 300);
  return ver;
}

function bumpDataVersion() {
  var props = PropertiesService.getScriptProperties();
  var current = Number(props.getProperty('data_version') || '1');
  var next = current + 1;
  props.setProperty('data_version', String(next));
  var cache = CacheService.getScriptCache();
  cache.put('ruanghub_data_version', String(next), 300);
  return next;
}

function getCachedJson(key) {
  try {
    var raw = CacheService.getScriptCache().get(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function putCachedJson(key, data, ttlSeconds) {
  try {
    var str = JSON.stringify(data);
    if (str.length < 95000) {
      CacheService.getScriptCache().put(key, str, ttlSeconds || 120);
    }
  } catch (e) {
    // Abaikan jika payload melampaui batas CacheService (100KB)
  }
}

function clearAllRuangHubCache() {
  var ver = getDataVersion();
  var chatVer = typeof getChatVersion === 'function' ? getChatVersion() : 1;
  CacheService.getScriptCache().removeAll([
    'ruanghub_data_version',
    'ruanghub_chat_version',
    'public_data_v_' + ver,
    'rooms_all_v_' + ver,
    'settings_v_' + ver,
    'recurring_all_v_' + ver,
    'items_all_v_' + ver,
    'chat_sessions_v_' + chatVer,
    'chat_messages_v_' + chatVer,
    'chat_admin_presence_map',
  ]);
}

// ============================================================================
// DATA REPOSITORY HELPERS (ROOMS, BOOKINGS, USERS, SETTINGS, LOGS)
// ============================================================================

function isRoomAdminOnly(room) {
  if (!room) return false;
  var akses = String(room.akses_booking || '').trim().toLowerCase();
  if (akses === 'admin_only') return true;
  if (akses === 'publik') return false;
  return /\bbali\b/i.test(String(room.nama || ''));
}

function getAllRooms() {
  var ver = getDataVersion();
  var key = 'rooms_all_v_' + ver;
  var cached = getCachedJson(key);
  if (cached) return cached;

  var rows = readSheetObjects(getSheet(SHEET_NAMES.ROOMS), HEADERS.Rooms).map(function (r) {
    r.kapasitas = Number(r.kapasitas || 0);
    r.akses_booking = isRoomAdminOnly(r) ? 'admin_only' : 'publik';
    r.fasilitas_list = r.fasilitas
      ? r.fasilitas
          .split(',')
          .map(function (s) {
            return s.trim();
          })
          .filter(Boolean)
      : [];
    r.gambar_list = r.gambar
      ? r.gambar
          .split(',')
          .map(function (s) {
            return s.trim();
          })
          .filter(Boolean)
      : [];
    return r;
  });

  putCachedJson(key, rows, 180);
  return rows;
}

function getAllBookings() {
  return readSheetObjects(getSheet(SHEET_NAMES.BOOKINGS), HEADERS.Bookings);
}

function getAllUsers() {
  return readSheetObjects(getSheet(SHEET_NAMES.USERS), HEADERS.Users);
}

function getSettingsMap() {
  var ver = getDataVersion();
  var key = 'settings_v_' + ver;
  var cached = getCachedJson(key);
  if (cached) return cached;

  var map = Object.assign({}, DEFAULT_SETTINGS);
  var rows = readSheetObjects(getSheet(SHEET_NAMES.SETTINGS), HEADERS.Settings);
  rows.forEach(function (r) {
    if (r.key) map[r.key] = r.value;
  });
  putCachedJson(key, map, 180);
  return map;
}

function getPublicSettingsMap() {
  var s = getSettingsMap();
  return {
    nama_web: s.nama_web || 'RuangHub',
    nama_instansi: s.nama_instansi,
    jam_buka: s.jam_buka,
    jam_tutup: s.jam_tutup,
    max_durasi_jam: Number(s.max_durasi_jam || 8),
    durasi_toleransi_menit: clampNumber(Number(s.durasi_toleransi_menit || 30), 20, 30),
    batas_tidak_hadir_menit: Number(s.batas_tidak_hadir_menit || 30),
    interval_refresh_detik: Math.max(3, Number(s.interval_refresh_detik || 5)),
    logo_url: s.logo_url || '',
    zona_waktu: s.zona_waktu || 'Asia/Jakarta',
  };
}

function findBookingRowByCode(kode) {
  var sheet = getSheet(SHEET_NAMES.BOOKINGS);
  var all = readSheetObjects(sheet, HEADERS.Bookings);
  for (var i = 0; i < all.length; i++) {
    if (String(all[i].kode_booking).toUpperCase() === kode) {
      return { rowIndex: i + 2, booking: all[i] };
    }
  }
  return null;
}

function findBookingRowById(id) {
  var sheet = getSheet(SHEET_NAMES.BOOKINGS);
  var all = readSheetObjects(sheet, HEADERS.Bookings);
  for (var i = 0; i < all.length; i++) {
    if (String(all[i].id) === id) {
      return { rowIndex: i + 2, booking: all[i] };
    }
  }
  return null;
}

function updateBookingFieldsByRow(rowIndex, patch) {
  var sheet = getSheet(SHEET_NAMES.BOOKINGS);
  var cols = HEADERS.Bookings;
  var currentRow = sheet.getRange(rowIndex, 1, 1, cols.length).getValues()[0];
  Object.keys(patch).forEach(function (k) {
    var idx = cols.indexOf(k);
    if (idx !== -1) {
      currentRow[idx] = patch[k];
    }
  });
  sheet.getRange(rowIndex, 1, 1, cols.length).setValues([currentRow]);
}

function writeLog(user, aksi, detail) {
  try {
    var sheet = getSheet(SHEET_NAMES.LOGS);
    sheet.appendRow([
      new Date().toISOString(),
      escapeFormula(String(user || 'system')),
      escapeFormula(String(aksi || '')),
      escapeFormula(String(detail || '')),
    ]);
  } catch (e) {
    Logger.log('Gagal mencatat log: ' + e.message);
  }
}

function indexRoomsById(rooms) {
  var map = {};
  for (var i = 0; i < rooms.length; i++) {
    map[rooms[i].id] = rooms[i];
  }
  return map;
}

function findById(list, id) {
  for (var i = 0; i < list.length; i++) {
    if (String(list[i].id) === String(id)) return list[i];
  }
  return null;
}

// ============================================================================
// KRIPTOGRAFI (SHA-256 + SALT), KODE BOOKING & RATE LIMITING
// ============================================================================

function hashSecret(plainText) {
  var salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  var hex = computeSha256Hex(salt + ':' + String(plainText));
  return salt + '$' + hex;
}

function verifySecret(plainText, storedHash) {
  if (!storedHash || String(storedHash).indexOf('$') === -1) return false;
  var parts = String(storedHash).split('$');
  var salt = parts[0];
  var expected = parts[1];
  var actual = computeSha256Hex(salt + ':' + String(plainText));
  return timingSafeEqual(actual, expected);
}

function computeSha256Hex(input) {
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    input,
    Utilities.Charset.UTF_8
  );
  return bytes
    .map(function (b) {
      var v = b < 0 ? b + 256 : b;
      return ('0' + v.toString(16)).slice(-2);
    })
    .join('');
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function generateUniqueBookingCode(allBookings) {
  var existing = {};
  for (var i = 0; i < allBookings.length; i++) {
    existing[allBookings[i].kode_booking] = true;
  }
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var prefix = 'RH-' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyMM') + '-';
  for (var attempt = 0; attempt < 20; attempt++) {
    var suffix = '';
    for (var k = 0; k < 5; k++) {
      suffix += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    var code = prefix + suffix;
    if (!existing[code]) return code;
  }
  return prefix + Utilities.getUuid().slice(0, 6).toUpperCase();
}

function generateRandomPin(length) {
  var pin = '';
  for (var i = 0; i < length; i++) {
    pin += String(Math.floor(Math.random() * 10));
  }
  return pin;
}

function checkRateLimit(key, maxHits, ttlSec, errorMessage) {
  var count = Number(CacheService.getScriptCache().get(key) || '0');
  if (count >= maxHits) {
    throw new Error(errorMessage);
  }
}

function recordRateLimitHit(key, ttlSec) {
  var cache = CacheService.getScriptCache();
  var count = Number(cache.get(key) || '0') + 1;
  cache.put(key, String(count), ttlSec || 900);
}

function clearRateLimit(key) {
  CacheService.getScriptCache().remove(key);
}

// ============================================================================
// SANITASI INPUT & ANTI FORMULA INJECTION
// ============================================================================

function sanitizeText(val, maxLen) {
  var s = String(val || '').replace(/[\r\n\t]+/g, ' ').trim();
  if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
  return s;
}

function sanitizePhone(val) {
  return String(val || '').replace(/[^0-9+\-\s()]/g, '').trim().slice(0, 25);
}

function escapeFormula(val) {
  var s = String(val === null || val === undefined ? '' : val);
  if (/^[=+\-@\t\r]/.test(s)) {
    return "'" + s;
  }
  return s;
}

function cleanKey(val) {
  return String(val || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 32);
}

// ============================================================================
// UTILITAS WAKTU ZONA ASIA/JAKARTA (WIB)
// ============================================================================

function formatWibDate(dateObj) {
  return Utilities.formatDate(dateObj, 'Asia/Jakarta', 'yyyy-MM-dd');
}

function addDaysToDateStr(dateStr, deltaDays) {
  var parts = String(dateStr || '').split('-');
  if (parts.length !== 3) return '';
  var dt = new Date(
    Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + Number(deltaDays || 0), 12, 0, 0)
  );
  var pad = function (n) {
    return ('0' + n).slice(-2);
  };
  return dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate());
}

function getWibMinutesNow(dateObj) {
  var hhmm = Utilities.formatDate(dateObj, 'Asia/Jakarta', 'HH:mm');
  return timeToMinutes(hhmm);
}

function normalizeTimeStr(t) {
  var s = String(t || '').trim();
  var m = s.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return '';
  var hh = ('0' + Number(m[1])).slice(-2);
  var mm = ('0' + Number(m[2])).slice(-2);
  return hh + ':' + mm;
}

function timeToMinutes(hhmm) {
  var parts = String(hhmm || '00:00').split(':');
  return Number(parts[0] || 0) * 60 + Number(parts[1] || 0);
}

function minutesToTime(totalMin) {
  var clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMin)));
  var h = Math.floor(clamped / 60);
  var m = clamped % 60;
  return ('0' + h).slice(-2) + ':' + ('0' + m).slice(-2);
}

function clampNumber(val, min, max) {
  if (isNaN(val)) return min;
  return Math.max(min, Math.min(max, val));
}
