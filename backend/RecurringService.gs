/**
 * ============================================================================
 * RUANGHUB — RecurringService.gs
 * Layanan Jadwal Tetap / Rutin Mingguan (khusus Super Admin).
 * Contoh: Setiap hari Selasa pukul 09:00–11:00 di ruangan tertentu.
 * Otomatis memblokir slot booking publik & manual pada hari dan jam tersebut.
 * ============================================================================
 */

var RECURRING_PLAIN_TEXT_COLS = [1, 2, 3, 4, 5, 6, 10, 12];

/**
 * Mengambil sheet RecurringSchedules, otomatis membuatnya jika belum ada
 * (sehingga Spreadsheet yang sudah berjalan tidak perlu setup ulang dari nol).
 */
function getOrCreateRecurringSheet() {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAMES.RECURRING);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAMES.RECURRING);
    var cols = HEADERS.RecurringSchedules;
    sheet.getRange(1, 1, 1, cols.length).setValues([cols]);
    styleSheetHeader(sheet, cols.length);
    applyRecurringSheetFormats(sheet);
  }
  return sheet;
}

function applyRecurringSheetFormats(sheet) {
  var maxRows = Math.max(sheet.getMaxRows(), 300);
  RECURRING_PLAIN_TEXT_COLS.forEach(function (colIdx) {
    sheet.getRange(2, colIdx, maxRows - 1, 1).setNumberFormat('@');
  });
  var statusRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['aktif', 'nonaktif'], true)
    .setAllowInvalid(false)
    .build();
  sheet.getRange(2, 10, maxRows - 1, 1).setDataValidation(statusRule);
}

function getAllRecurringSchedules() {
  var ver = getDataVersion();
  var cacheKey = 'recurring_all_v_' + ver;
  var cached = getCachedJson(cacheKey);
  if (cached) return cached;

  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAMES.RECURRING);
  if (!sheet) return [];

  var rows = readSheetObjects(sheet, HEADERS.RecurringSchedules).map(function (r) {
    r.hari = Number(r.hari);
    r.nama_hari = DAYS_ID_BACKEND[r.hari] || '-';
    return r;
  });

  putCachedJson(cacheKey, rows, 180);
  return rows;
}

function getActiveRecurringSchedules() {
  return getAllRecurringSchedules().filter(function (r) {
    return String(r.status).toLowerCase() === 'aktif';
  });
}

function getWibDayOfWeek(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return -1;
  var parts = dateStr.split('-').map(Number);
  var dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  return dt.getUTCDay();
}

function handleGetRecurringSchedules(body) {
  requireAuth(body.token, ['admin', 'superadmin']);
  var rooms = getAllRooms();
  var roomsMap = indexRoomsById(rooms);
  var list = getAllRecurringSchedules().map(function (r) {
    var copy = Object.assign({}, r);
    copy.room_name = roomsMap[r.room_id] ? roomsMap[r.room_id].nama : r.room_id;
    return copy;
  });

  list.sort(function (a, b) {
    return a.hari - b.hari || String(a.jam_mulai).localeCompare(String(b.jam_mulai));
  });

  return {
    ok: true,
    data_version: getDataVersion(),
    schedules: list,
    rooms: rooms,
    settings: getSettingsMap(),
  };
}

function handleSaveRecurringSchedule(body) {
  var user = requireAuth(body.token, ['superadmin']);
  var id = String(body.id || '').trim();
  var roomId = String(body.room_id || '').trim();
  var hari = Number(body.hari);
  var jamMulai = normalizeTimeStr(body.jam_mulai);
  var jamSelesai = normalizeTimeStr(body.jam_selesai);
  var judul = sanitizeText(body.judul_kegiatan, 150);
  var pic = sanitizeText(body.penanggung_jawab || user.nama, 120);
  var instansi = sanitizeText(body.asal_instansi || 'Internal', 150);
  var status = String(body.status || 'aktif').toLowerCase() === 'nonaktif' ? 'nonaktif' : 'aktif';

  if (!roomId || isNaN(hari) || hari < 0 || hari > 6 || !jamMulai || !jamSelesai || !judul) {
    return {
      ok: false,
      error: 'Ruangan, hari, jam mulai, jam selesai, dan judul kegiatan wajib diisi.',
    };
  }

  var rooms = getAllRooms();
  var room = findById(rooms, roomId);
  if (!room) {
    return { ok: false, error: 'Ruangan tidak ditemukan.' };
  }

  var settings = getSettingsMap();
  var startMin = timeToMinutes(jamMulai);
  var endMin = timeToMinutes(jamSelesai);
  var closeMin = timeToMinutes(settings.jam_tutup || '21:00');
  var toleransiMin = clampNumber(Number(settings.durasi_toleransi_menit || 30), 20, 30);

  if (endMin <= startMin) {
    return { ok: false, error: 'Jam selesai harus lebih besar dari jam mulai.' };
  }
  if (endMin - startMin < 15) {
    return { ok: false, error: 'Durasi jadwal tetap minimal 15 menit.' };
  }

  var blockUntilMin = Math.min(endMin + toleransiMin, closeMin);
  var jamBlokirSampai = minutesToTime(blockUntilMin);

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Server sibuk.' };

  try {
    var sheet = getOrCreateRecurringSheet();
    var existing = getAllRecurringSchedules();

    // Cek bentrok antar jadwal tetap aktif pada ruangan & hari yang sama
    if (status === 'aktif') {
      for (var k = 0; k < existing.length; k++) {
        var ex = existing[k];
        if (ex.id === id) continue;
        if (String(ex.status).toLowerCase() !== 'aktif') continue;
        if (ex.room_id !== roomId || Number(ex.hari) !== hari) continue;
        var exStart = timeToMinutes(ex.jam_mulai);
        var exBlock = Math.min(timeToMinutes(ex.jam_blokir_sampai || ex.jam_selesai), closeMin);
        if (startMin < exBlock && blockUntilMin > exStart) {
          return {
            ok: false,
            error:
              'Bentrok dengan Jadwal Tetap lain pada hari ' +
              DAYS_ID_BACKEND[hari] +
              ' pukul ' +
              ex.jam_mulai +
              '–' +
              ex.jam_selesai +
              ' WIB (' +
              ex.judul_kegiatan +
              ').',
          };
        }
      }
    }

    var nowIso = new Date().toISOString();
    var data = sheet.getDataRange().getValues();

    if (id) {
      for (var i = 1; i < data.length; i++) {
        if (String(data[i][0]) === id) {
          var rowUpd = [
            id,
            roomId,
            String(hari),
            jamMulai,
            jamSelesai,
            jamBlokirSampai,
            escapeFormula(judul),
            escapeFormula(pic),
            escapeFormula(instansi),
            status,
            data[i][10] || user.username,
            data[i][11] || nowIso,
          ];
          var range = sheet.getRange(i + 1, 1, 1, HEADERS.RecurringSchedules.length);
          RECURRING_PLAIN_TEXT_COLS.forEach(function (colIdx) {
            sheet.getRange(i + 1, colIdx).setNumberFormat('@');
          });
          range.setValues([rowUpd]);
          writeLog(
            user.username,
            'UPDATE_RECURRING_SCHEDULE',
            id + ' | ' + room.nama + ' | Setiap ' + DAYS_ID_BACKEND[hari] + ' ' + jamMulai + '-' + jamSelesai
          );
          return { ok: true, id: id, data_version: bumpDataVersion() };
        }
      }
      return { ok: false, error: 'Jadwal tetap tidak ditemukan.' };
    }

    var newId = 'REC-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    var newRow = [
      newId,
      roomId,
      String(hari),
      jamMulai,
      jamSelesai,
      jamBlokirSampai,
      escapeFormula(judul),
      escapeFormula(pic),
      escapeFormula(instansi),
      status,
      user.username,
      nowIso,
    ];
    appendSafeRow(sheet, newRow, RECURRING_PLAIN_TEXT_COLS);
    writeLog(
      user.username,
      'CREATE_RECURRING_SCHEDULE',
      newId + ' | ' + room.nama + ' | Setiap ' + DAYS_ID_BACKEND[hari] + ' ' + jamMulai + '-' + jamSelesai + ' (' + judul + ')'
    );
    return { ok: true, id: newId, data_version: bumpDataVersion() };
  } finally {
    lock.releaseLock();
  }
}

function handleToggleRecurringSchedule(body) {
  var user = requireAuth(body.token, ['superadmin']);
  var id = String(body.id || '').trim();
  if (!id) return { ok: false, error: 'ID jadwal tetap wajib diisi.' };

  var sheet = getOrCreateRecurringSheet();
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === id) {
      var nextStatus = String(data[i][9]).toLowerCase() === 'aktif' ? 'nonaktif' : 'aktif';
      sheet.getRange(i + 1, 10).setValue(nextStatus);
      writeLog(user.username, 'TOGGLE_RECURRING_SCHEDULE', id + ' -> ' + nextStatus);
      return { ok: true, status: nextStatus, data_version: bumpDataVersion() };
    }
  }
  return { ok: false, error: 'Jadwal tetap tidak ditemukan.' };
}

function handleDeleteRecurringSchedule(body) {
  var user = requireAuth(body.token, ['superadmin']);
  var id = String(body.id || '').trim();
  if (!id) return { ok: false, error: 'ID jadwal tetap wajib diisi.' };

  var sheet = getOrCreateRecurringSheet();
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === id) {
      var title = data[i][6];
      sheet.deleteRow(i + 1);
      writeLog(user.username, 'DELETE_RECURRING_SCHEDULE', id + ' (' + title + ') dihapus.');
      return { ok: true, data_version: bumpDataVersion() };
    }
  }
  return { ok: false, error: 'Jadwal tetap tidak ditemukan.' };
}
