/**
 * ============================================================================
 * RUANGHUB — RecurringService.gs
 * Layanan Jadwal Tetap / Rutin Mingguan (khusus Super Admin).
 * Contoh: Setiap hari Selasa pukul 09:00–11:00 di ruangan tertentu.
 * Otomatis memblokir slot booking publik & manual pada hari dan jam tersebut.
 * ============================================================================
 */

var RECURRING_PLAIN_TEXT_COLS = [1, 2, 3, 4, 5, 6, 10, 12, 13];

function ensureRecurringPesanObColumn(sheet) {
  var totalCols = HEADERS.RecurringSchedules.length;
  if (sheet.getLastColumn() < totalCols) {
    for (var c = sheet.getLastColumn() + 1; c <= totalCols; c++) {
      sheet
        .getRange(1, c)
        .setValue(HEADERS.RecurringSchedules[c - 1])
        .setBackground('#0b172a')
        .setFontColor('#ffffff')
        .setFontWeight('bold');
    }
  }
}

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
  var pesanOb = sanitizeText(body.pesan_ob || '', 500);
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
    ensureRecurringPesanObColumn(sheet);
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
            escapeFormula(pesanOb),
          ];
          var range = sheet.getRange(i + 1, 1, 1, HEADERS.RecurringSchedules.length);
          RECURRING_PLAIN_TEXT_COLS.forEach(function (colIdx) {
            sheet.getRange(i + 1, colIdx).setNumberFormat('@');
          });
          range.setValues([rowUpd]);

          // Jika jadwal tetap ini sudah tercatat untuk hari ini di Bookings, ikut perbarui pesan TKC-nya
          try {
            var todayBkId = buildRecurringBookingId(id, formatWibDate(new Date()));
            var foundToday = findBookingRowById(todayBkId);
            if (foundToday && ['approved', 'berlangsung'].indexOf(foundToday.booking.status) !== -1) {
              updateBookingFieldsByRow(foundToday.rowIndex, {
                nama_pemesan: escapeFormula(pic),
                asal_instansi: escapeFormula(instansi),
                keperluan: escapeFormula(judul),
                pesan_ob: escapeFormula(pesanOb || 'Persiapan rutin Jadwal Tetap: ' + judul),
                updated_at: nowIso,
              });
            }
          } catch (syncEditErr) {}

          writeLog(
            user.username,
            'UPDATE_RECURRING_SCHEDULE',
            id + ' | ' + room.nama + ' | Setiap ' + DAYS_ID_BACKEND[hari] + ' ' + jamMulai + '-' + jamSelesai
          );
          CacheService.getScriptCache().remove('rec_sync_last_' + formatWibDate(new Date()));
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
      escapeFormula(pesanOb),
    ];
    appendSafeRow(sheet, newRow, RECURRING_PLAIN_TEXT_COLS);
    writeLog(
      user.username,
      'CREATE_RECURRING_SCHEDULE',
      newId + ' | ' + room.nama + ' | Setiap ' + DAYS_ID_BACKEND[hari] + ' ' + jamMulai + '-' + jamSelesai + ' (' + judul + ')'
    );
    CacheService.getScriptCache().remove('rec_sync_last_' + formatWibDate(new Date()));
    return { ok: true, id: newId, data_version: bumpDataVersion() };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Membangun ID & Kode Booking deterministik untuk satu jadwal tetap pada tanggal tertentu
 * agar sinkronisasi 100% idempoten (tidak pernah membuat duplikat pada tanggal yang sama).
 */
function buildRecurringBookingId(recId, tanggalStr) {
  var shortRec = String(recId || '').replace(/^REC-/i, '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  var cleanDate = String(tanggalStr || '').replace(/-/g, '');
  return 'BKR-' + shortRec + '-' + cleanDate;
}

function buildRecurringBookingCode(recId, tanggalStr) {
  var shortRec = String(recId || '').replace(/^REC-/i, '').replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase();
  var shortDate = String(tanggalStr || '').replace(/-/g, '').slice(2);
  return 'JT-' + shortDate + '-' + shortRec;
}

/**
 * Mengonversi tanggal WIB (YYYY-MM-DD) & jam (HH:mm) menjadi ISO timestamp UTC yang akurat.
 */
function wibDateTimeToIso(tanggalStr, hhmm) {
  var dParts = String(tanggalStr).split('-').map(Number);
  var tParts = String(hhmm || '00:00').split(':').map(Number);
  var utcMs = Date.UTC(dParts[0], dParts[1] - 1, dParts[2], (tParts[0] || 0) - 7, tParts[1] || 0, 0);
  return new Date(utcMs).toISOString();
}

/**
 * Sinkronisasi otomatis Jadwal Tetap hari ini ke sheet Bookings:
 * 1. Membuat baris riwayat booking nyata di sheet `Bookings` (`dibuat_oleh = 'jadwal_tetap'`)
 *    untuk setiap Jadwal Tetap aktif yang jatuh pada hari ini — sehingga tercatat permanen
 *    di Manajemen Booking, Persiapan TKC, Laporan/Statistik, dan Spreadsheet.
 * 2. Otomatis memindahkan status ke `berlangsung` saat jam mulai tiba agar langsung muncul
 *    di halaman "Ruangan Sedang Dipakai (Live)" dan bisa di-checkout Admin GA setelah selesai.
 * 3. Menggunakan throttle ringan (CacheService 25 dtk) + LockService agar hemat kuota & anti-duplikat.
 */
function syncTodayRecurringBookings(nowInput, forceRun) {
  var now = nowInput || new Date();
  var todayStr = formatWibDate(now);
  var nowMin = getWibMinutesNow(now);
  var todayDay = getWibDayOfWeek(todayStr);

  var activeRecs = getActiveRecurringSchedules().filter(function (r) {
    return Number(r.hari) === todayDay;
  });
  if (!activeRecs.length) {
    return { changed: false, count: 0 };
  }

  // Throttle 25 detik agar polling ringan tidak membaca sheet berulang-ulang bila tidak ada transisi
  var cache = CacheService.getScriptCache();
  var throttleKey = 'rec_sync_last_' + todayStr;
  if (!forceRun) {
    var lastSyncedMin = cache.get(throttleKey);
    if (lastSyncedMin !== null && Number(lastSyncedMin) === nowMin) {
      return { changed: false, count: activeRecs.length };
    }
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(6000)) {
    return { changed: false, count: activeRecs.length };
  }

  try {
    var sheet = getSheet(SHEET_NAMES.BOOKINGS);
    ensureBookingsObColumns(sheet);
    var allBookings = readSheetObjects(sheet, HEADERS.Bookings);
    var roomsMap = indexRoomsById(getAllRooms());

    // Indeks booking yang sudah ada per ID & cek sesi berlangsung per ruangan
    var bookingById = {};
    var ongoingByRoom = {};
    for (var i = 0; i < allBookings.length; i++) {
      var b = allBookings[i];
      bookingById[b.id] = { booking: b, rowIndex: i + 2 };
      if (b.status === 'berlangsung') {
        ongoingByRoom[b.room_id] = b;
      }
    }

    var changed = false;
    var nowIso = now.toISOString();

    for (var j = 0; j < activeRecs.length; j++) {
      var rec = activeRecs[j];
      var room = roomsMap[rec.room_id];
      if (!room || String(room.status).toLowerCase() !== 'aktif') continue;

      var bkId = buildRecurringBookingId(rec.id, todayStr);
      var bkCode = buildRecurringBookingCode(rec.id, todayStr);
      var startMin = timeToMinutes(rec.jam_mulai);
      var endMin = timeToMinutes(rec.jam_selesai);
      var existing = bookingById[bkId];

      if (!existing) {
        // Tentukan status awal berdasarkan waktu WIB saat ini
        var initialStatus = 'approved';
        var checkinAt = '';
        var checkoutAt = '';
        var checkoutOleh = '';

        if (nowMin >= startMin && nowMin < endMin) {
          if (!ongoingByRoom[rec.room_id]) {
            initialStatus = 'berlangsung';
            checkinAt = nowIso;
          }
        } else if (nowMin >= endMin) {
          // Waktu jadwal tetap hari ini sudah lewat sebelum sempat tersinkron -> tetap catat riwayat selesai
          initialStatus = 'selesai';
          checkinAt = wibDateTimeToIso(todayStr, rec.jam_mulai);
          checkoutAt = wibDateTimeToIso(todayStr, rec.jam_selesai);
          checkoutOleh = 'otomatis_jadwal_tetap';
        }

        var pinHash = hashSecret(generateRandomPin(6));
        var noteText =
          '[JADWAL TETAP ' +
          rec.id +
          '] Otomatis tercatat setiap hari ' +
          (DAYS_ID_BACKEND[rec.hari] || '');

        var rowData = [
          bkId,
          bkCode,
          pinHash,
          rec.room_id,
          escapeFormula(rec.penanggung_jawab || 'PIC Jadwal Tetap'),
          escapeFormula(rec.asal_instansi || 'Internal'),
          escapeFormula(rec.judul_kegiatan || 'Jadwal Tetap Rutin'),
          escapeFormula('Jadwal Tetap Mingguan (' + (DAYS_ID_BACKEND[rec.hari] || '') + ')'),
          '',
          todayStr,
          rec.jam_mulai,
          rec.jam_selesai,
          rec.jam_blokir_sampai || rec.jam_selesai,
          Math.min(10, Number(room.kapasitas || 10)),
          initialStatus,
          checkinAt,
          checkoutAt,
          checkoutOleh,
          escapeFormula(noteText),
          'jadwal_tetap',
          nowIso,
          nowIso,
          escapeFormula(
            rec.pesan_ob
              ? rec.pesan_ob
              : 'Persiapan rutin Jadwal Tetap: ' + (rec.judul_kegiatan || '-')
          ),
          'belum',
          '',
          '',
          '',
          '',
          '[]',
          0,
        ];

        appendSafeRow(sheet, rowData, BOOKING_PLAIN_TEXT_COLS);
        if (initialStatus === 'berlangsung') {
          ongoingByRoom[rec.room_id] = { id: bkId, room_id: rec.room_id, status: 'berlangsung' };
        }
        writeLog(
          'system',
          'AUTO_CREATE_RECURRING_BOOKING',
          bkCode +
            ' | ' +
            room.nama +
            ' | ' +
            todayStr +
            ' ' +
            rec.jam_mulai +
            '-' +
            rec.jam_selesai +
            ' (' +
            rec.judul_kegiatan +
            ') -> ' +
            initialStatus
        );
        changed = true;
      } else if (existing.booking.status === 'approved' && nowMin >= startMin) {
        // Jadwal Tetap hari ini sudah masuk jam mulai -> otomatis jalankan agar muncul di Ruangan Sedang Dipakai!
        if (nowMin < endMin) {
          if (!ongoingByRoom[rec.room_id]) {
            updateBookingFieldsByRow(existing.rowIndex, {
              status: 'berlangsung',
              checkin_at: nowIso,
              updated_at: nowIso,
            });
            ongoingByRoom[rec.room_id] = existing.booking;
            writeLog(
              'system',
              'AUTO_START_RECURRING_BOOKING',
              existing.booking.kode_booking +
                ' | ' +
                room.nama +
                ' (' +
                rec.judul_kegiatan +
                ') otomatis mulai berlangsung.'
            );
            changed = true;
          }
        } else {
          // Melewati jam selesai tanpa pernah mulai berlangsung -> catat riwayat selesai
          updateBookingFieldsByRow(existing.rowIndex, {
            status: 'selesai',
            checkin_at: existing.booking.checkin_at || wibDateTimeToIso(todayStr, rec.jam_mulai),
            checkout_at: wibDateTimeToIso(todayStr, rec.jam_selesai),
            checkout_oleh: 'otomatis_jadwal_tetap',
            updated_at: nowIso,
          });
          writeLog(
            'system',
            'AUTO_FINISH_RECURRING_BOOKING',
            existing.booking.kode_booking + ' | ' + room.nama + ' tercatat selesai di riwayat.'
          );
          changed = true;
        }
      }
    }

    cache.put(throttleKey, String(nowMin), 55);
    if (changed) {
      bumpDataVersion();
    }
    return { changed: changed, count: activeRecs.length };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Daftar ringkas Jadwal Tetap hari ini beserta status booking riwayatnya
 * untuk notifikasi pengingat Admin GA (akan mulai / sedang berlangsung).
 */
function getTodayRecurringReminders(roomsMap, bookings, now) {
  var todayStr = formatWibDate(now);
  var nowMin = getWibMinutesNow(now);
  var todayDay = getWibDayOfWeek(todayStr);

  var bookingMap = {};
  for (var i = 0; i < bookings.length; i++) {
    bookingMap[bookings[i].id] = bookings[i];
  }

  return getActiveRecurringSchedules()
    .filter(function (rec) {
      return Number(rec.hari) === todayDay;
    })
    .map(function (rec) {
      var bkId = buildRecurringBookingId(rec.id, todayStr);
      var linked = bookingMap[bkId] || null;
      var startMin = timeToMinutes(rec.jam_mulai);
      var endMin = timeToMinutes(rec.jam_selesai);
      var room = roomsMap[rec.room_id];
      return {
        recurring_id: rec.id,
        booking_id: bkId,
        kode_booking: linked ? linked.kode_booking : buildRecurringBookingCode(rec.id, todayStr),
        room_id: rec.room_id,
        room_name: room ? room.nama : rec.room_id,
        judul_kegiatan: rec.judul_kegiatan,
        penanggung_jawab: rec.penanggung_jawab || 'PIC Jadwal Tetap',
        asal_instansi: rec.asal_instansi || 'Internal',
        tanggal: todayStr,
        jam_mulai: rec.jam_mulai,
        jam_selesai: rec.jam_selesai,
        status: linked ? linked.status : 'approved',
        minutes_until_start: startMin - nowMin,
        is_ongoing_window: nowMin >= startMin && nowMin < endMin,
      };
    })
    .sort(function (a, b) {
      return String(a.jam_mulai).localeCompare(String(b.jam_mulai));
    });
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
      CacheService.getScriptCache().remove('rec_sync_last_' + formatWibDate(new Date()));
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
