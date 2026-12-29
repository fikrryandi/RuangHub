/**
 * ============================================================================
 * RUANGHUB — BookingService.gs
 * Layanan booking publik & manual admin, validasi anti-bentrok & masa toleransi,
 * LockService anti race-condition, check-in, checkout, tidak hadir, dan perpanjang.
 * ============================================================================
 */

var BOOKING_PLAIN_TEXT_COLS = [1, 2, 3, 4, 9, 10, 11, 12, 13, 15, 16, 17, 21, 22, 24, 27, 28, 29];

/**
 * Memastikan kolom OB (pesan_ob, status_ob, catatan_ob, ob_updated_by, ob_updated_at)
 * tersedia di baris header sheet Bookings (otomatis ditambahkan bila Spreadsheet lama).
 */
function ensureBookingsObColumns(sheet) {
  var totalCols = HEADERS.Bookings.length;
  var currentLastCol = sheet.getLastColumn();
  if (currentLastCol < totalCols) {
    for (var col = currentLastCol + 1; col <= totalCols; col++) {
      var cell = sheet.getRange(1, col);
      cell
        .setValue(HEADERS.Bookings[col - 1])
        .setBackground('#0b172a')
        .setFontColor('#ffffff')
        .setFontWeight('bold');
    }
  }
}

function handleGetAvailability(params) {
  var roomId = String(params.room_id || '').trim();
  var tanggal = String(params.tanggal || '').trim() || formatWibDate(new Date());
  var settings = getSettingsMap();
  var rooms = getAllRooms();
  var room = findById(rooms, roomId);
  if (!room) {
    return { ok: false, error: 'Ruangan tidak ditemukan.' };
  }

  var allBookings = getAllBookings();
  var bookings = allBookings.filter(function (b) {
    return (
      b.room_id === roomId &&
      BLOCKING_STATUSES.indexOf(b.status) !== -1 &&
      (b.tanggal === tanggal || b.status === 'berlangsung')
    );
  });

  var activeOngoing = null;
  for (var i = 0; i < bookings.length; i++) {
    if (bookings[i].status === 'berlangsung') {
      activeOngoing = sanitizePublicBooking(bookings[i]);
      break;
    }
  }

  return {
    ok: true,
    data_version: getDataVersion(),
    server_time: new Date().toISOString(),
    tanggal: tanggal,
    room: room,
    settings: getPublicSettingsMap(),
    bookings: bookings.map(sanitizePublicBooking),
    active_ongoing: activeOngoing,
    open_slots: findAvailableSlotSuggestions(roomId, tanggal, 60, settings, allBookings),
  };
}

function handleCheckStatus(params) {
  var kode = String(params.kode_booking || '').trim().toUpperCase();
  var nama = String(params.nama || '').trim().toLowerCase();
  var tanggal = String(params.tanggal || '').trim();

  if (!kode && (!nama || !tanggal)) {
    return {
      ok: false,
      error: 'Masukkan Kode Booking, atau kombinasi Nama Pemesan dan Tanggal.',
    };
  }

  var allBookings = getAllBookings();
  var roomsMap = indexRoomsById(getAllRooms());
  var settings = getSettingsMap();
  var now = new Date();

  var matches = allBookings.filter(function (b) {
    if (kode) {
      return String(b.kode_booking).toUpperCase() === kode;
    }
    return (
      String(b.nama_pemesan).toLowerCase().indexOf(nama) !== -1 &&
      String(b.tanggal) === tanggal
    );
  });

  matches.sort(function (a, b) {
    return String(b.created_at).localeCompare(String(a.created_at));
  });

  var results = matches.slice(0, 15).map(function (b) {
    return enrichPublicStatusBooking(b, roomsMap, settings, now);
  });

  return {
    ok: true,
    data_version: getDataVersion(),
    server_time: now.toISOString(),
    server_timestamp_ms: now.getTime(),
    bookings: results,
  };
}

var MAX_CONSECUTIVE_BOOKING_DAYS = 31;

function resolveTargetBookingDates(body) {
  var dateRe = /^\d{4}-\d{2}-\d{2}$/;
  var rawList = Array.isArray(body.tanggal_list) ? body.tanggal_list : [];
  var skipWeekend = Boolean(body.skip_weekend);

  if (rawList.length > 0) {
    var seen = {};
    var normalized = [];
    for (var i = 0; i < rawList.length; i++) {
      var d = String(rawList[i] || '').trim();
      if (!dateRe.test(d)) {
        return { ok: false, error: 'Format tanggal tidak valid: ' + d + ' (gunakan YYYY-MM-DD).' };
      }
      if (!seen[d]) {
        seen[d] = true;
        normalized.push(d);
      }
    }
    normalized.sort();
    if (normalized.length > MAX_CONSECUTIVE_BOOKING_DAYS) {
      return {
        ok: false,
        error:
          'Maksimal booking berturut-turut adalah ' +
          MAX_CONSECUTIVE_BOOKING_DAYS +
          ' hari dalam satu pengajuan.',
      };
    }
    return { ok: true, dates: normalized };
  }

  var startDate = String(body.tanggal || '').trim();
  var endDate = String(body.tanggal_selesai || '').trim();

  if (!startDate || !dateRe.test(startDate)) {
    return { ok: false, error: 'Format tanggal tidak valid (gunakan YYYY-MM-DD).' };
  }
  if (!endDate || endDate === startDate) {
    return { ok: true, dates: [startDate] };
  }
  if (!dateRe.test(endDate)) {
    return { ok: false, error: 'Format tanggal selesai tidak valid (gunakan YYYY-MM-DD).' };
  }
  if (endDate < startDate) {
    return { ok: false, error: 'Tanggal selesai harus sama atau setelah tanggal mulai.' };
  }

  var dates = [];
  for (var offset = 0; offset < MAX_CONSECUTIVE_BOOKING_DAYS + 2; offset++) {
    var cur = addDaysToDateStr(startDate, offset);
    if (cur > endDate) break;
    if (offset >= MAX_CONSECUTIVE_BOOKING_DAYS) {
      return {
        ok: false,
        error:
          'Rentang booking berturut-turut maksimal ' +
          MAX_CONSECUTIVE_BOOKING_DAYS +
          ' hari kalender (1 bulan) per pengajuan.',
      };
    }
    if (skipWeekend) {
      var dow = getWibDayOfWeek(cur);
      if (dow === 0 || dow === 6) continue;
    }
    dates.push(cur);
  }

  if (dates.length === 0) {
    return {
      ok: false,
      error: 'Tidak ada tanggal aktif dalam rentang yang dipilih (semua tanggal adalah akhir pekan).',
    };
  }
  return { ok: true, dates: dates };
}

function handleCreateBooking(body, isAdminManual) {
  var actorUser = null;
  if (isAdminManual) {
    actorUser = requireAuth(body.token, ['admin', 'superadmin']);
  } else {
    var rlKey = 'rl_pub_book_' + cleanKey(body.nama_pemesan || 'anon');
    checkRateLimit(
      rlKey,
      10,
      600,
      'Terlalu banyak permintaan booking dalam waktu singkat. Coba lagi beberapa menit lagi.'
    );
  }

  var roomId = String(body.room_id || '').trim();
  var namaPemesan = sanitizeText(body.nama_pemesan, 120);
  var asalInstansi = sanitizeText(body.asal_instansi, 150);
  var keperluan = sanitizeText(body.keperluan, 150);
  var keterangan = sanitizeText(body.keterangan || '', 400);
  var pesanOb = sanitizeText(body.pesan_ob || '', 500);
  var rawBarangPinjam = Array.isArray(body.barang_pinjam)
    ? body.barang_pinjam
    : parseBorrowedItems(body.barang_pinjam);
  var noHp = sanitizePhone(body.no_hp || '');
  var tanggal = String(body.tanggal || '').trim();
  var jamMulai = normalizeTimeStr(body.jam_mulai);
  var jamSelesai = normalizeTimeStr(body.jam_selesai);
  var jumlahOrang = Number(body.jumlah_orang || 1);
  var rawTambahan =
    body.tambahan_orang === undefined || body.tambahan_orang === null || body.tambahan_orang === ''
      ? 0
      : Number(body.tambahan_orang);
  var tambahanOrang = isNaN(rawTambahan) ? -1 : Math.floor(rawTambahan);
  var overrideFlag = Boolean(body.override) && actorUser && actorUser.role === 'superadmin';
  var skipConflicts = Boolean(body.skip_conflicts);
  var catatanAdmin = isAdminManual ? sanitizeText(body.catatan_admin || '', 300) : '';

  if (
    !roomId ||
    !namaPemesan ||
    !asalInstansi ||
    !keperluan ||
    (!tanggal && !(Array.isArray(body.tanggal_list) && body.tanggal_list.length > 0)) ||
    !jamMulai ||
    !jamSelesai
  ) {
    return {
      ok: false,
      error:
        'Semua isian wajib (ruangan, nama, asal/instansi, keperluan, no. HP/WhatsApp, tanggal, jam mulai, dan estimasi selesai) harus diisi.',
    };
  }
  if (!isAdminManual) {
    var hpDigits = noHp.replace(/[^0-9]/g, '');
    if (!noHp || hpDigits.length < 8 || hpDigits.length > 15) {
      return {
        ok: false,
        error: 'No. HP / WhatsApp wajib diisi dengan nomor aktif (8–15 digit).',
      };
    }
    if (!pesanOb) {
      return {
        ok: false,
        error:
          'Pesan untuk TKC wajib diisi (khusus internal perusahaan; jika Anda dari APM cukup isi tanda "-").',
      };
    }
  }

  var resolvedDates = resolveTargetBookingDates(body);
  if (!resolvedDates.ok) {
    return resolvedDates;
  }
  var targetDates = resolvedDates.dates;

  if (overrideFlag && !catatanAdmin) {
    return { ok: false, error: 'Catatan alasan wajib diisi untuk booking paksa (override).' };
  }

  var createdResponse = null;
  var createdRoom = null;
  var createdSettings = null;
  var notifyBookingPayload = null;

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return {
      ok: false,
      error: 'Server sedang sibuk memproses booking lain. Silakan coba sesaat lagi.',
    };
  }

  try {
    var settings = getSettingsMap();
    createdSettings = settings;
    var rooms = getAllRooms();
    var room = findById(rooms, roomId);
    createdRoom = room;
    if (!room) {
      return { ok: false, error: 'Ruangan tidak ditemukan.' };
    }
    if (String(room.status).toLowerCase() !== 'aktif') {
      return { ok: false, error: 'Ruangan sedang nonaktif dan tidak dapat dibooking.' };
    }
    if (!isAdminManual && isRoomAdminOnly(room)) {
      return {
        ok: false,
        error:
          room.nama +
          ' merupakan ruangan khusus internal dan hanya dapat dipesan melalui Admin GA atau Super Admin.',
      };
    }
    if (isNaN(jumlahOrang) || jumlahOrang < 1) {
      return { ok: false, error: 'Jumlah orang minimal 1 orang.' };
    }
    if (tambahanOrang < 0 || tambahanOrang > 200) {
      return {
        ok: false,
        error: 'Tambahan orang harus berupa angka 0 hingga 200 (kosongkan atau isi 0 jika tidak ada penambahan).',
      };
    }
    if (jumlahOrang > Number(room.kapasitas) && !overrideFlag) {
      return {
        ok: false,
        error:
          'Jumlah orang standar (' +
          jumlahOrang +
          ') melebihi kapasitas standar ruangan (' +
          room.kapasitas +
          ' orang). Gunakan kolom "Tambahan Orang" untuk penambahan kapasitas.',
      };
    }

    var startMin = timeToMinutes(jamMulai);
    var endMin = timeToMinutes(jamSelesai);
    var openMin = timeToMinutes(settings.jam_buka || '07:00');
    var closeMin = timeToMinutes(settings.jam_tutup || '21:00');
    var maxDurasiMin = Number(settings.max_durasi_jam || 8) * 60;
    var toleransiMin = clampNumber(Number(settings.durasi_toleransi_menit || 30), 20, 30);

    if (endMin <= startMin) {
      return { ok: false, error: 'Estimasi jam selesai harus lebih besar dari jam mulai.' };
    }
    if (endMin - startMin < 15) {
      return { ok: false, error: 'Durasi booking minimal 15 menit.' };
    }
    if (endMin - startMin > maxDurasiMin && !overrideFlag) {
      return {
        ok: false,
        error: 'Durasi melebihi batas maksimal ' + maxDurasiMin / 60 + ' jam per booking.',
      };
    }
    if ((startMin < openMin || endMin > closeMin) && !overrideFlag) {
      return {
        ok: false,
        error:
          'Jam booking harus berada dalam jam operasional (' +
          settings.jam_buka +
          ' - ' +
          settings.jam_tutup +
          ' WIB).',
      };
    }

    var now = new Date();
    var todayStr = formatWibDate(now);
    var nowMin = getWibMinutesNow(now);
    if (!overrideFlag) {
      for (var dIdx = 0; dIdx < targetDates.length; dIdx++) {
        var checkTgl = targetDates[dIdx];
        if (checkTgl < todayStr) {
          return { ok: false, error: 'Tidak dapat membooking tanggal yang sudah berlalu (' + checkTgl + ').' };
        }
        if (checkTgl === todayStr && startMin < nowMin - 5) {
          return {
            ok: false,
            error: 'Jam mulai yang dipilih sudah terlewat berdasarkan waktu server saat ini.',
          };
        }
      }
    }

    var blockUntilMin = Math.min(endMin + toleransiMin, closeMin);
    var jamBlokirSampai = minutesToTime(blockUntilMin);

    var allBookings = getAllBookings();
    var allItemsOverrideMap = null;
    if (overrideFlag && rawBarangPinjam.length) {
      allItemsOverrideMap = {};
      getAllItems().forEach(function (it) {
        allItemsOverrideMap[it.id] = it;
      });
    }

    var validDatePlans = [];
    var dateConflicts = [];

    for (var ti = 0; ti < targetDates.length; ti++) {
      var curDate = targetDates[ti];

      if (!overrideFlag) {
        var conflictCheck = checkBookingConflict({
          roomId: roomId,
          tanggal: curDate,
          startMin: startMin,
          blockUntilMin: blockUntilMin,
          allBookings: allBookings,
          settings: settings,
          now: now,
          excludeBookingId: null,
        });

        if (conflictCheck.conflict) {
          dateConflicts.push({
            tanggal: curDate,
            code: 'SLOT_CONFLICT',
            reason: conflictCheck.reason,
          });
          continue;
        }
      }

      var itemCheck = checkItemsAvailabilityConflict({
        itemIds: rawBarangPinjam,
        tanggal: curDate,
        startMin: startMin,
        blockUntilMin: blockUntilMin,
        allBookings: allBookings,
        settings: settings,
        now: now,
        excludeBookingId: null,
      });

      if (itemCheck.conflict && !overrideFlag) {
        dateConflicts.push({
          tanggal: curDate,
          code: 'ITEM_CONFLICT',
          reason: itemCheck.reason,
        });
        continue;
      }

      var resolvedItemsForDate = itemCheck.resolvedItems || [];
      if (itemCheck.conflict && overrideFlag && allItemsOverrideMap) {
        resolvedItemsForDate = rawBarangPinjam
          .map(function (entry) {
            var idVal = typeof entry === 'object' && entry ? String(entry.id || '') : String(entry || '');
            return allItemsOverrideMap[idVal]
              ? { id: allItemsOverrideMap[idVal].id, nama: allItemsOverrideMap[idVal].nama }
              : null;
          })
          .filter(Boolean);
      }

      validDatePlans.push({
        tanggal: curDate,
        resolvedItems: resolvedItemsForDate,
      });
    }

    if (dateConflicts.length > 0 && !overrideFlag) {
      // Single-day: kembalikan respons & saran slot persis seperti sebelumnya
      if (targetDates.length === 1) {
        var firstConf = dateConflicts[0];
        if (firstConf.code === 'SLOT_CONFLICT') {
          var suggestions = findAvailableSlotSuggestions(
            roomId,
            targetDates[0],
            endMin - startMin,
            settings,
            allBookings
          );
          return {
            ok: false,
            code: 'SLOT_CONFLICT',
            error: firstConf.reason,
            suggestions: suggestions,
          };
        }
        return {
          ok: false,
          code: 'ITEM_CONFLICT',
          error: firstConf.reason,
        };
      }

      // Multi-day: jika tidak mengizinkan lewati bentrok atau semua tanggal bentrok
      if (!skipConflicts || validDatePlans.length === 0) {
        var previewConflicts = dateConflicts
          .slice(0, 3)
          .map(function (c) {
            return c.tanggal + ' (' + c.reason + ')';
          })
          .join('; ');
        var extraCount = dateConflicts.length > 3 ? ' (+' + (dateConflicts.length - 3) + ' tanggal lainnya)' : '';
        return {
          ok: false,
          code: 'MULTI_DAY_CONFLICT',
          error:
            validDatePlans.length === 0
              ? 'Seluruh tanggal dalam rentang yang dipilih bentrok atau tidak tersedia: ' +
                previewConflicts +
                extraCount
              : 'Terdapat ' +
                dateConflicts.length +
                ' tanggal yang bentrok: ' +
                previewConflicts +
                extraCount,
          conflicts: dateConflicts,
        };
      }
    }

    if (validDatePlans.length === 0) {
      return { ok: false, error: 'Tidak ada tanggal valid untuk diproses.' };
    }

    // 1 PIN Checkout bersama untuk seluruh rangkaian hari berturut-turut agar mudah diingat pemesan
    var plainPin = generateRandomPin(6);
    var pinHash = hashSecret(plainPin);
    var nowIso = now.toISOString();

    var initialStatus = 'pending';
    if (isAdminManual) {
      initialStatus = body.status === 'pending' ? 'pending' : 'approved';
    }

    var isMultiDay = validDatePlans.length > 1;
    var batchBookingsPool = allBookings.slice();
    var rowsToAppend = [];
    var createdBookings = [];

    for (var pi = 0; pi < validDatePlans.length; pi++) {
      var plan = validDatePlans[pi];
      var id = 'BK-' + Utilities.getUuid().slice(0, 8).toUpperCase();
      var kodeBooking = generateUniqueBookingCode(batchBookingsPool);
      batchBookingsPool.push({ kode_booking: kodeBooking });

      var dayKeterangan = keterangan;
      if (isMultiDay) {
        var dayTag = '[Hari ' + (pi + 1) + '/' + validDatePlans.length + ']';
        dayKeterangan = keterangan ? dayTag + ' ' + keterangan : dayTag;
      }

      var rowData = [
        id,
        kodeBooking,
        pinHash,
        roomId,
        escapeFormula(namaPemesan),
        escapeFormula(asalInstansi),
        escapeFormula(keperluan),
        escapeFormula(dayKeterangan),
        escapeFormula(noHp),
        plan.tanggal,
        jamMulai,
        jamSelesai,
        jamBlokirSampai,
        jumlahOrang,
        initialStatus,
        '',
        '',
        '',
        escapeFormula(overrideFlag ? '[OVERRIDE] ' + catatanAdmin : catatanAdmin),
        isAdminManual ? 'admin' : 'public',
        nowIso,
        nowIso,
        escapeFormula(pesanOb),
        'belum',
        '',
        '',
        '',
        '',
        JSON.stringify(plan.resolvedItems),
        tambahanOrang,
      ];

      rowsToAppend.push(rowData);
      createdBookings.push({
        id: id,
        kode_booking: kodeBooking,
        room_id: roomId,
        room_name: room.nama,
        nama_pemesan: namaPemesan,
        asal_instansi: asalInstansi,
        keperluan: keperluan,
        keterangan: dayKeterangan,
        pesan_ob: pesanOb,
        status_ob: 'belum',
        foto_ob: '',
        foto_ob_list: [],
        barang_pinjam: plan.resolvedItems,
        no_hp: noHp,
        tanggal: plan.tanggal,
        jam_mulai: jamMulai,
        jam_selesai: jamSelesai,
        jam_blokir_sampai: jamBlokirSampai,
        jumlah_orang: jumlahOrang,
        tambahan_orang: tambahanOrang,
        total_orang: jumlahOrang + tambahanOrang,
        status: initialStatus,
        toleransi_menit: toleransiMin,
        created_at: nowIso,
      });
    }

    var sheet = getSheet(SHEET_NAMES.BOOKINGS);
    ensureBookingsObColumns(sheet);
    appendSafeRows(sheet, rowsToAppend, BOOKING_PLAIN_TEXT_COLS);

    if (!isAdminManual) {
      recordRateLimitHit('rl_pub_book_' + cleanKey(body.nama_pemesan || 'anon'), 600);
    }

    var logAction = overrideFlag
      ? isMultiDay
        ? 'OVERRIDE_MULTI_BOOKING'
        : 'OVERRIDE_BOOKING'
      : isAdminManual
      ? isMultiDay
        ? 'CREATE_MANUAL_MULTI_BOOKING'
        : 'CREATE_MANUAL_BOOKING'
      : isMultiDay
      ? 'CREATE_MULTI_BOOKING'
      : 'CREATE_BOOKING';
    var actorLabel = actorUser ? actorUser.username : 'public:' + namaPemesan;
    var extraPeopleSummary =
      tambahanOrang > 0
        ? ' | Peserta: ' + jumlahOrang + ' + ' + tambahanOrang + ' tambahan (' + (jumlahOrang + tambahanOrang) + ' org)'
        : '';
    var firstItems = validDatePlans[0].resolvedItems || [];
    var itemsSummary = firstItems.length
      ? ' | Barang: ' +
        firstItems
          .map(function (it) {
            return it.nama;
          })
          .join(', ')
      : '';
    var dateSummaryLog = isMultiDay
      ? validDatePlans[0].tanggal +
        ' s/d ' +
        validDatePlans[validDatePlans.length - 1].tanggal +
        ' (' +
        validDatePlans.length +
        ' hari berturut-turut)'
      : validDatePlans[0].tanggal;
    var codeSummaryLog = isMultiDay
      ? createdBookings[0].kode_booking + ' .. ' + createdBookings[createdBookings.length - 1].kode_booking
      : createdBookings[0].kode_booking;

    writeLog(
      actorLabel,
      logAction,
      codeSummaryLog +
        ' | ' +
        room.nama +
        ' | ' +
        dateSummaryLog +
        ' ' +
        jamMulai +
        '-' +
        jamSelesai +
        ' (blokir s/d ' +
        jamBlokirSampai +
        ')' +
        extraPeopleSummary +
        itemsSummary +
        (dateConflicts.length > 0 ? ' | Dilewati bentrok: ' + dateConflicts.length + ' hari' : '') +
        (overrideFlag ? ' | OVERRIDE: ' + catatanAdmin : '')
    );

    var newVer = bumpDataVersion();

    notifyBookingPayload = Object.assign({}, createdBookings[0], {
      multi_day_count: createdBookings.length,
      multi_day_end_date: createdBookings[createdBookings.length - 1].tanggal,
      multi_day_codes: createdBookings.map(function (cb) {
        return cb.kode_booking + ' (' + cb.tanggal + ')';
      }),
    });

    createdResponse = {
      ok: true,
      data_version: newVer,
      is_multi_day: isMultiDay,
      total_days: createdBookings.length,
      kode_booking: createdBookings[0].kode_booking,
      pin_checkout: plainPin,
      booking: createdBookings[0],
      bookings: createdBookings,
      skipped_dates: dateConflicts,
    };
  } finally {
    lock.releaseLock();
  }

  // Kirim 1 ringkasan notifikasi email / Telegram ke admin SETELAH lock dilepas (untuk booking publik baru)
  if (createdResponse && createdResponse.ok && !isAdminManual) {
    try {
      sendNewBookingAdminNotifications(
        notifyBookingPayload || createdResponse.booking,
        createdRoom,
        createdSettings
      );
    } catch (notifyErr) {
      writeLog('system', 'NOTIFY_ERROR', notifyErr.message);
    }
    // Jangan bocorkan no_hp di respons publik
    delete createdResponse.booking.no_hp;
    if (Array.isArray(createdResponse.bookings)) {
      createdResponse.bookings.forEach(function (item) {
        delete item.no_hp;
      });
    }
  }

  return createdResponse;
}

function checkBookingConflict(opts) {
  var roomId = opts.roomId;
  var tanggal = opts.tanggal;
  var startMin = opts.startMin;
  var blockUntilMin = opts.blockUntilMin;
  var allBookings = opts.allBookings;
  var settings = opts.settings;
  var now = opts.now || new Date();
  var excludeId = opts.excludeBookingId;

  var todayStr = formatWibDate(now);
  var closeMin = timeToMinutes(settings.jam_tutup || '21:00');
  var dayOfWeek = getWibDayOfWeek(tanggal);

  // 1. Cek bentrok dengan Jadwal Tetap (Recurring Schedules) aktif pada hari & ruangan ini
  var recurringList = getActiveRecurringSchedules();
  for (var r = 0; r < recurringList.length; r++) {
    var rec = recurringList[r];
    if (rec.room_id !== roomId) continue;
    if (Number(rec.hari) !== dayOfWeek) continue;
    // Abaikan jadwal tetap yang merupakan sumber booking yang sedang diedit/diperpanjang
    if (excludeId && String(excludeId) === buildRecurringBookingId(rec.id, tanggal)) continue;

    var recStart = timeToMinutes(rec.jam_mulai);
    var recBlockEnd = Math.min(
      timeToMinutes(rec.jam_blokir_sampai || rec.jam_selesai),
      closeMin
    );
    if (startMin < recBlockEnd && blockUntilMin > recStart) {
      return {
        conflict: true,
        reason:
          'Jadwal bentrok dengan Jadwal Tetap setiap hari ' +
          (DAYS_ID_BACKEND[dayOfWeek] || '') +
          ' pukul ' +
          rec.jam_mulai +
          ' - ' +
          rec.jam_selesai +
          ' WIB (' +
          rec.judul_kegiatan +
          (rec.asal_instansi ? ' - ' + rec.asal_instansi : '') +
          ', blokir s/d ' +
          (rec.jam_blokir_sampai || rec.jam_selesai) +
          ' WIB).',
      };
    }
  }

  for (var i = 0; i < allBookings.length; i++) {
    var b = allBookings[i];
    if (b.room_id !== roomId) continue;
    if (excludeId && b.id === excludeId) continue;
    if (BLOCKING_STATUSES.indexOf(b.status) === -1) continue;

    if (b.status === 'berlangsung') {
      if (b.tanggal === tanggal) {
        var ongoingStart = timeToMinutes(b.jam_mulai);
        if (blockUntilMin > ongoingStart) {
          return {
            conflict: true,
            reason:
              'Ruangan sedang digunakan oleh ' +
              b.nama_pemesan +
              ' (' +
              b.asal_instansi +
              ') sejak ' +
              b.jam_mulai +
              ' dan belum checkout (estimasi selesai ' +
              b.jam_selesai +
              ' WIB). Ruangan baru bisa dibooking setelah checkout.',
          };
        }
      } else if (tanggal === todayStr && b.tanggal < todayStr) {
        return {
          conflict: true,
          reason:
            'Ruangan masih berstatus digunakan sejak ' +
            b.tanggal +
            ' oleh ' +
            b.nama_pemesan +
            ' dan belum checkout.',
        };
      }
      continue;
    }

    if (b.tanggal !== tanggal) continue;

    var oldStart = timeToMinutes(b.jam_mulai);
    var oldBlockEnd = Math.min(
      timeToMinutes(b.jam_blokir_sampai || b.jam_selesai),
      closeMin
    );

    if (startMin < oldBlockEnd && blockUntilMin > oldStart) {
      return {
        conflict: true,
        reason:
          'Jadwal bentrok dengan booking lain (' +
          b.jam_mulai +
          ' - ' +
          b.jam_selesai +
          ' WIB, termasuk masa toleransi hingga ' +
          (b.jam_blokir_sampai || b.jam_selesai) +
          ' WIB).',
      };
    }
  }

  return { conflict: false };
}

function findAvailableSlotSuggestions(roomId, tanggal, durationMin, settings, allBookings) {
  var openMin = timeToMinutes(settings.jam_buka || '07:00');
  var closeMin = timeToMinutes(settings.jam_tutup || '21:00');
  var toleransiMin = clampNumber(Number(settings.durasi_toleransi_menit || 30), 20, 30);
  var now = new Date();
  var todayStr = formatWibDate(now);
  var nowMin = getWibMinutesNow(now);

  var minStart = openMin;
  if (tanggal === todayStr) {
    minStart = Math.max(openMin, Math.ceil(nowMin / 30) * 30);
  }

  var suggestions = [];
  for (var candStart = minStart; candStart + durationMin <= closeMin; candStart += 30) {
    var candEnd = candStart + durationMin;
    var candBlock = Math.min(candEnd + toleransiMin, closeMin);
    var res = checkBookingConflict({
      roomId: roomId,
      tanggal: tanggal,
      startMin: candStart,
      blockUntilMin: candBlock,
      allBookings: allBookings,
      settings: settings,
      now: now,
      excludeBookingId: null,
    });
    if (!res.conflict) {
      suggestions.push({
        jam_mulai: minutesToTime(candStart),
        jam_selesai: minutesToTime(candEnd),
        jam_blokir_sampai: minutesToTime(candBlock),
      });
      if (suggestions.length >= 4) break;
    }
  }
  return suggestions;
}

// ============================================================================
// CHECK-IN, CHECKOUT & TIDAK HADIR
// ============================================================================

function handlePublicCheckin(body) {
  var kode = String(body.kode_booking || '').trim().toUpperCase();
  var pin = String(body.pin || '').trim();
  if (!kode || !pin) {
    return { ok: false, error: 'Kode booking dan PIN checkout wajib diisi.' };
  }

  checkRateLimit(
    'rl_pin_' + kode,
    5,
    900,
    'Terlalu banyak percobaan PIN salah untuk kode ini. Silakan tunggu 15 menit atau hubungi admin.'
  );

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { ok: false, error: 'Server sibuk, coba beberapa detik lagi.' };
  }

  try {
    var found = findBookingRowByCode(kode);
    if (!found) {
      recordRateLimitHit('rl_pin_' + kode, 900);
      return { ok: false, error: 'Kode booking tidak ditemukan.' };
    }
    var b = found.booking;
    if (!verifySecret(pin, b.pin_checkout)) {
      recordRateLimitHit('rl_pin_' + kode, 900);
      writeLog('public:' + kode, 'CHECKIN_PIN_FAILED', 'Percobaan PIN salah saat check-in.');
      return { ok: false, error: 'PIN tidak cocok. Periksa kembali PIN checkout Anda.' };
    }
    if (b.status !== 'approved') {
      return {
        ok: false,
        error:
          'Check-in hanya dapat dilakukan pada booking berstatus Disetujui (status saat ini: ' +
          b.status +
          ').',
      };
    }

    var now = new Date();
    var todayStr = formatWibDate(now);
    var nowMin = getWibMinutesNow(now);
    var startMin = timeToMinutes(b.jam_mulai);

    if (b.tanggal > todayStr) {
      return { ok: false, error: 'Belum waktunya check-in. Tanggal booking adalah ' + b.tanggal + '.' };
    }
    if (b.tanggal === todayStr && nowMin < startMin - 15) {
      return {
        ok: false,
        error:
          'Check-in baru dapat dilakukan mulai 15 menit sebelum jadwal (' +
          minutesToTime(Math.max(0, startMin - 15)) +
          ' WIB).',
      };
    }

    var ongoingSameRoom = findOngoingBookingInRoom(b.room_id, b.id);
    if (ongoingSameRoom) {
      return {
        ok: false,
        error:
          'Ruangan masih digunakan oleh ' +
          ongoingSameRoom.nama_pemesan +
          ' yang belum checkout. Mohon hubungi admin untuk tindak lanjut.',
      };
    }

    var nowIso = now.toISOString();
    updateBookingFieldsByRow(found.rowIndex, {
      status: 'berlangsung',
      checkin_at: nowIso,
      updated_at: nowIso,
    });

    clearRateLimit('rl_pin_' + kode);
    writeLog('public:' + b.nama_pemesan, 'CHECKIN_PUBLIC', kode + ' berhasil check-in.');
    var newVer = bumpDataVersion();

    return {
      ok: true,
      data_version: newVer,
      message: 'Check-in berhasil! Selamat menggunakan ruangan. Jangan lupa checkout setelah selesai.',
      checkin_at: nowIso,
    };
  } finally {
    lock.releaseLock();
  }
}

function handlePublicCheckout(body) {
  var kode = String(body.kode_booking || '').trim().toUpperCase();
  var pin = String(body.pin || '').trim();
  if (!kode || !pin) {
    return { ok: false, error: 'Kode booking dan PIN checkout wajib diisi.' };
  }

  checkRateLimit(
    'rl_pin_' + kode,
    5,
    900,
    'Terlalu banyak percobaan PIN salah. Silakan tunggu 15 menit atau hubungi admin.'
  );

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { ok: false, error: 'Server sibuk, coba beberapa detik lagi.' };
  }

  try {
    var found = findBookingRowByCode(kode);
    if (!found) {
      recordRateLimitHit('rl_pin_' + kode, 900);
      return { ok: false, error: 'Kode booking tidak ditemukan.' };
    }
    var b = found.booking;
    if (!verifySecret(pin, b.pin_checkout)) {
      recordRateLimitHit('rl_pin_' + kode, 900);
      writeLog('public:' + kode, 'CHECKOUT_PIN_FAILED', 'Percobaan PIN salah saat checkout.');
      return { ok: false, error: 'PIN tidak cocok. Periksa kembali PIN checkout Anda.' };
    }
    if (b.status === 'selesai') {
      return { ok: false, error: 'Booking ini sudah di-checkout sebelumnya.' };
    }
    if (b.status !== 'berlangsung') {
      return {
        ok: false,
        error:
          'Checkout hanya dapat dilakukan pada booking yang sedang berlangsung (status saat ini: ' +
          b.status +
          ').',
      };
    }

    var nowIso = new Date().toISOString();
    updateBookingFieldsByRow(found.rowIndex, {
      status: 'selesai',
      checkout_at: nowIso,
      checkout_oleh: 'pemesan',
      updated_at: nowIso,
    });

    clearRateLimit('rl_pin_' + kode);
    writeLog(
      'public:' + b.nama_pemesan,
      'CHECKOUT_PUBLIC',
      kode + ' selesai & checkout oleh pemesan. Ruangan langsung tersedia.'
    );
    var newVer = bumpDataVersion();

    return {
      ok: true,
      data_version: newVer,
      message:
        'Checkout berhasil! Terima kasih telah menggunakan RuangHub. Ruangan kini langsung tersedia kembali.',
      checkout_at: nowIso,
    };
  } finally {
    lock.releaseLock();
  }
}

function handleAdminCheckin(body) {
  var user = requireAuth(body.token, ['admin', 'superadmin']);
  var bookingId = String(body.booking_id || '').trim();
  if (!bookingId) return { ok: false, error: 'booking_id wajib diisi.' };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Server sibuk.' };

  try {
    var found = findBookingRowById(bookingId);
    if (!found) return { ok: false, error: 'Booking tidak ditemukan.' };
    var b = found.booking;
    if (b.status !== 'approved') {
      return { ok: false, error: 'Hanya booking berstatus Disetujui yang dapat di-check-in.' };
    }

    var ongoingSameRoom = findOngoingBookingInRoom(b.room_id, b.id);
    if (ongoingSameRoom) {
      return {
        ok: false,
        error:
          'Ruangan masih digunakan oleh ' +
          ongoingSameRoom.nama_pemesan +
          ' (' +
          ongoingSameRoom.kode_booking +
          '). Lakukan checkout pada pemakai sebelumnya terlebih dahulu.',
      };
    }

    var nowIso = new Date().toISOString();
    updateBookingFieldsByRow(found.rowIndex, {
      status: 'berlangsung',
      checkin_at: nowIso,
      updated_at: nowIso,
    });

    writeLog(
      user.username,
      'CHECKIN_ADMIN',
      b.kode_booking + ' di-check-in atas nama pemesan oleh ' + user.role + '.'
    );
    var newVer = bumpDataVersion();
    return { ok: true, data_version: newVer, checkin_at: nowIso };
  } finally {
    lock.releaseLock();
  }
}

function handleAdminCheckout(body) {
  var user = requireAuth(body.token, ['admin', 'superadmin']);
  var bookingId = String(body.booking_id || '').trim();
  var alasan = sanitizeText(body.alasan || 'Checkout oleh admin', 300);
  if (!bookingId) return { ok: false, error: 'booking_id wajib diisi.' };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Server sibuk.' };

  try {
    var found = findBookingRowById(bookingId);
    if (!found) return { ok: false, error: 'Booking tidak ditemukan.' };
    var b = found.booking;
    if (b.status !== 'berlangsung') {
      return { ok: false, error: 'Hanya booking yang sedang berlangsung yang dapat di-checkout.' };
    }

    var nowIso = new Date().toISOString();
    var existingNote = b.catatan_admin ? b.catatan_admin + ' | ' : '';
    updateBookingFieldsByRow(found.rowIndex, {
      status: 'selesai',
      checkout_at: nowIso,
      checkout_oleh: user.role,
      catatan_admin: escapeFormula(
        existingNote + 'Checkout paksa (' + user.username + '): ' + alasan
      ),
      updated_at: nowIso,
    });

    writeLog(
      user.username,
      'CHECKOUT_ADMIN',
      b.kode_booking + ' di-checkout paksa oleh ' + user.role + '. Alasan: ' + alasan
    );
    var newVer = bumpDataVersion();
    return { ok: true, data_version: newVer, checkout_at: nowIso };
  } finally {
    lock.releaseLock();
  }
}

function handleMarkNoShow(body) {
  var user = requireAuth(body.token, ['admin', 'superadmin']);
  var bookingId = String(body.booking_id || '').trim();
  var catatan = sanitizeText(body.catatan || 'Pemesan tidak hadir melewati batas waktu check-in', 300);
  if (!bookingId) return { ok: false, error: 'booking_id wajib diisi.' };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Server sibuk.' };

  try {
    var found = findBookingRowById(bookingId);
    if (!found) return { ok: false, error: 'Booking tidak ditemukan.' };
    var b = found.booking;
    if (b.status !== 'approved') {
      return { ok: false, error: 'Hanya booking berstatus Disetujui yang dapat ditandai Tidak Hadir.' };
    }

    var nowIso = new Date().toISOString();
    updateBookingFieldsByRow(found.rowIndex, {
      status: 'tidak_hadir',
      catatan_admin: escapeFormula(catatan),
      updated_at: nowIso,
    });

    writeLog(
      user.username,
      'MARK_NO_SHOW',
      b.kode_booking + ' ditandai tidak_hadir. Slot dilepas. Catatan: ' + catatan
    );
    var newVer = bumpDataVersion();
    return { ok: true, data_version: newVer };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// ADMIN BOOKING MANAGEMENT (LIST, STATUS, EXTEND, DELETE)
// ============================================================================

function handleGetAdminBookings(body) {
  var actor = requireAuth(body.token, ['admin', 'superadmin', 'tkc', 'ob']);
  var now = new Date();
  try {
    syncTodayRecurringBookings(now, false);
  } catch (e) {}
  var ver = getDataVersion();
  var rooms = getAllRooms();
  var roomsMap = indexRoomsById(rooms);
  var bookings = getAllBookings();
  var settings = getSettingsMap();

  // Untuk role TKC, hanya tampilkan jadwal yang sudah ACC admin (approved, berlangsung, selesai)
  var sourceList =
    actor.role === 'tkc' || actor.role === 'ob'
      ? bookings.filter(function (x) {
          return ['approved', 'berlangsung', 'selesai'].indexOf(x.status) !== -1;
        })
      : bookings;

  var enriched = sourceList.map(function (b) {
    return enrichAdminBooking(b, roomsMap, settings, now, bookings);
  });

  enriched.sort(function (a, b) {
    return String(b.created_at).localeCompare(String(a.created_at));
  });

  return {
    ok: true,
    data_version: ver,
    server_time: now.toISOString(),
    server_timestamp_ms: now.getTime(),
    bookings: enriched,
    rooms: rooms,
    items: getAllItems(),
    recurring_schedules: getActiveRecurringSchedules(),
    settings: settings,
  };
}

/**
 * Endpoint khusus Panel TKC (dapat diakses TKC, Admin, & Super Admin):
 * Mengembalikan seluruh booking yang sudah ACC Admin beserta pesan_ob & status persiapan TKC.
 */
function handleGetObTasks(body) {
  requireAuth(body.token, ['tkc', 'ob', 'admin', 'superadmin']);
  var now = new Date();
  try {
    syncTodayRecurringBookings(now, false);
  } catch (e) {}
  var ver = getDataVersion();
  var todayStr = formatWibDate(now);
  var rooms = getAllRooms();
  var roomsMap = indexRoomsById(rooms);
  var allBookings = getAllBookings();
  var settings = getSettingsMap();

  var accBookings = allBookings
    .filter(function (b) {
      return ['approved', 'berlangsung', 'selesai'].indexOf(b.status) !== -1;
    })
    .map(function (b) {
      return enrichAdminBooking(b, roomsMap, settings, now, allBookings);
    });

  // Urutkan: booking hari ini & mendatang yang belum siap dulu, lalu jam mulai
  accBookings.sort(function (a, b) {
    var aDone = a.status === 'selesai' ? 1 : 0;
    var bDone = b.status === 'selesai' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    if (a.tanggal !== b.tanggal) return String(a.tanggal).localeCompare(String(b.tanggal));
    return String(a.jam_mulai).localeCompare(String(b.jam_mulai));
  });

  var belumCount = 0;
  var prosesCount = 0;
  var siapCount = 0;
  var todayCount = 0;

  for (var i = 0; i < accBookings.length; i++) {
    var item = accBookings[i];
    if (item.status !== 'selesai') {
      if (item.status_ob === 'siap') siapCount++;
      else if (item.status_ob === 'proses') prosesCount++;
      else belumCount++;
    }
    if (item.tanggal === todayStr && item.status !== 'selesai') {
      todayCount++;
    }
  }

  return {
    ok: true,
    data_version: ver,
    server_time: now.toISOString(),
    server_timestamp_ms: now.getTime(),
    stats: {
      belum: belumCount,
      proses: prosesCount,
      siap: siapCount,
      today: todayCount,
      total_active: belumCount + prosesCount + siapCount,
    },
    tasks: accBookings,
    rooms: rooms,
    settings: getPublicSettingsMap(),
  };
}

/**
 * Memperbarui status persiapan TKC ('belum' | 'proses' | 'siap') & catatan TKC.
 */
function handleUpdateObStatus(body) {
  var user = requireAuth(body.token, ['tkc', 'ob', 'admin', 'superadmin']);
  var bookingId = String(body.booking_id || '').trim();
  var statusOb = String(body.status_ob || '').trim().toLowerCase();
  var catatanOb = sanitizeText(body.catatan_ob || '', 300);
  var hasFotoParam = body.foto_ob !== undefined;
  var fotoOb = '';
  if (hasFotoParam) {
    var rawFoto = Array.isArray(body.foto_ob) ? body.foto_ob.join(', ') : String(body.foto_ob || '');
    fotoOb = sanitizeText(rawFoto, 3000);
  }

  if (!bookingId || VALID_OB_STATUSES.indexOf(statusOb) === -1) {
    return { ok: false, error: 'Parameter booking_id atau status_ob tidak valid.' };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Server sibuk.' };

  try {
    var sheet = getSheet(SHEET_NAMES.BOOKINGS);
    ensureBookingsObColumns(sheet);

    var found = findBookingRowById(bookingId);
    if (!found) return { ok: false, error: 'Booking tidak ditemukan.' };
    var b = found.booking;

    if (['approved', 'berlangsung'].indexOf(b.status) === -1) {
      return {
        ok: false,
        error: 'Persiapan TKC hanya dapat diperbarui untuk booking yang sudah disetujui atau sedang berlangsung.',
      };
    }

    var finalFotoOb = hasFotoParam ? fotoOb : b.foto_ob || '';
    var fotoList = parseFotoObList(finalFotoOb);
    var nowIso = new Date().toISOString();
    updateBookingFieldsByRow(found.rowIndex, {
      status_ob: statusOb,
      catatan_ob: catatanOb ? escapeFormula(catatanOb) : b.catatan_ob || '',
      ob_updated_by: escapeFormula(user.nama),
      ob_updated_at: nowIso,
      foto_ob: escapeFormula(finalFotoOb),
      updated_at: nowIso,
    });

    writeLog(
      user.username,
      'UPDATE_TKC_STATUS_' + statusOb.toUpperCase(),
      b.kode_booking +
        ' status TKC -> ' +
        statusOb +
        (catatanOb ? ' | Catatan TKC: ' + catatanOb : '') +
        (fotoList.length ? ' | Foto dokumentasi: ' + fotoList.length + ' file' : '')
    );

    return {
      ok: true,
      data_version: bumpDataVersion(),
      status_ob: statusOb,
      ob_updated_by: user.nama,
      ob_updated_at: nowIso,
      foto_ob: finalFotoOb,
      foto_ob_list: fotoList,
    };
  } finally {
    lock.releaseLock();
  }
}

function handleUpdateBookingStatus(body) {
  var user = requireAuth(body.token, ['admin', 'superadmin']);
  var bookingId = String(body.booking_id || '').trim();
  var newStatus = String(body.status || '').trim();
  var catatan = sanitizeText(body.catatan_admin || '', 300);

  if (!bookingId || ['approved', 'rejected', 'cancelled'].indexOf(newStatus) === -1) {
    return { ok: false, error: 'Parameter booking_id atau status tidak valid.' };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Server sibuk.' };

  try {
    var found = findBookingRowById(bookingId);
    if (!found) return { ok: false, error: 'Booking tidak ditemukan.' };
    var b = found.booking;

    if (newStatus === 'approved' && b.status !== 'pending') {
      return { ok: false, error: 'Hanya booking berstatus Pending yang dapat disetujui.' };
    }
    if (newStatus === 'rejected' && b.status !== 'pending') {
      return { ok: false, error: 'Hanya booking berstatus Pending yang dapat ditolak.' };
    }
    if (newStatus === 'cancelled' && ['pending', 'approved'].indexOf(b.status) === -1) {
      return { ok: false, error: 'Booking dengan status ' + b.status + ' tidak dapat dibatalkan.' };
    }

    var nowIso = new Date().toISOString();
    var sheet = getSheet(SHEET_NAMES.BOOKINGS);
    ensureBookingsObColumns(sheet);

    var patch = {
      status: newStatus,
      catatan_admin: catatan ? escapeFormula(catatan) : b.catatan_admin,
      updated_at: nowIso,
    };
    if (newStatus === 'approved' && !b.status_ob) {
      patch.status_ob = 'belum';
    }
    updateBookingFieldsByRow(found.rowIndex, patch);

    writeLog(
      user.username,
      'UPDATE_STATUS_' + newStatus.toUpperCase(),
      b.kode_booking + ' diubah menjadi ' + newStatus + (catatan ? ' | Catatan: ' + catatan : '')
    );
    var newVer = bumpDataVersion();
    return { ok: true, data_version: newVer };
  } finally {
    lock.releaseLock();
  }
}

function handleExtendBooking(body) {
  var user = requireAuth(body.token, ['admin', 'superadmin']);
  var bookingId = String(body.booking_id || '').trim();
  var newJamSelesai = normalizeTimeStr(body.jam_selesai);
  var catatan = sanitizeText(body.catatan_admin || '', 300);
  var overrideFlag = Boolean(body.override) && user.role === 'superadmin';
  // Default true: jadwal pemesan berikutnya di ruangan & tanggal yang sama mundur otomatis secara berantai
  var autoShift = body.auto_shift !== false;

  if (!bookingId || !newJamSelesai) {
    return { ok: false, error: 'booking_id dan estimasi jam_selesai baru wajib diisi.' };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Server sibuk.' };

  try {
    var sheet = getSheet(SHEET_NAMES.BOOKINGS);
    var allRows = readSheetObjects(sheet, HEADERS.Bookings);
    var targetIdx = -1;
    for (var idx = 0; idx < allRows.length; idx++) {
      if (String(allRows[idx].id) === bookingId) {
        targetIdx = idx;
        break;
      }
    }
    if (targetIdx === -1) return { ok: false, error: 'Booking tidak ditemukan.' };
    var b = allRows[targetIdx];

    if (['pending', 'approved', 'berlangsung'].indexOf(b.status) === -1) {
      return { ok: false, error: 'Jam selesai hanya dapat diubah pada booking aktif.' };
    }

    var settings = getSettingsMap();
    var startMin = timeToMinutes(b.jam_mulai);
    var newEndMin = timeToMinutes(newJamSelesai);
    var closeMin = timeToMinutes(settings.jam_tutup || '21:00');
    var maxDurasiMin = Number(settings.max_durasi_jam || 8) * 60;
    var toleransiMin = clampNumber(Number(settings.durasi_toleransi_menit || 30), 20, 30);

    if (newEndMin <= startMin) {
      return { ok: false, error: 'Estimasi jam selesai baru harus lebih besar dari jam mulai.' };
    }
    if (!overrideFlag && newEndMin > closeMin) {
      return {
        ok: false,
        error: 'Jam selesai tidak boleh melewati jam tutup (' + settings.jam_tutup + ' WIB).',
      };
    }
    if (!overrideFlag && newEndMin - startMin > maxDurasiMin) {
      return {
        ok: false,
        error: 'Total durasi melebihi batas maksimal ' + maxDurasiMin / 60 + ' jam.',
      };
    }

    var newBlockEnd = Math.min(newEndMin + toleransiMin, closeMin);
    var newBlockStr = minutesToTime(newBlockEnd);

    // Kumpulkan booking berikutnya di ruangan & tanggal yang sama (pending / approved) untuk dicek atau digeser mundur otomatis
    var subsequentItems = [];
    for (var j = 0; j < allRows.length; j++) {
      var other = allRows[j];
      if (other.id === b.id) continue;
      if (other.room_id !== b.room_id || other.tanggal !== b.tanggal) continue;
      if (BLOCKING_STATUSES.indexOf(other.status) === -1) continue;

      var otherStart = timeToMinutes(other.jam_mulai);
      if (otherStart >= startMin && other.status !== 'berlangsung') {
        subsequentItems.push({ rowIndex: j + 2, booking: other });
      }
    }
    subsequentItems.sort(function (a, c) {
      return timeToMinutes(a.booking.jam_mulai) - timeToMinutes(c.booking.jam_mulai);
    });

    var shiftPlan = [];
    if (autoShift && subsequentItems.length > 0) {
      var cursorBlockEnd = newBlockEnd;
      for (var s = 0; s < subsequentItems.length; s++) {
        var item = subsequentItems[s];
        var nextB = item.booking;
        var origStart = timeToMinutes(nextB.jam_mulai);
        var origEnd = timeToMinutes(nextB.jam_selesai);
        var origDur = Math.max(15, origEnd - origStart);

        if (origStart < cursorBlockEnd) {
          var shiftedStart = cursorBlockEnd;
          var shiftedEnd = shiftedStart + origDur;
          if (!overrideFlag && shiftedEnd > closeMin) {
            return {
              ok: false,
              error:
                'Tidak dapat menggeser jadwal ' +
                nextB.nama_pemesan +
                ' (' +
                nextB.kode_booking +
                ') karena akan melewati jam tutup operasional (' +
                settings.jam_tutup +
                ' WIB).',
            };
          }
          var shiftedBlock = Math.min(shiftedEnd + toleransiMin, closeMin);
          shiftPlan.push({
            rowIndex: item.rowIndex,
            booking: nextB,
            old_mulai: nextB.jam_mulai,
            old_selesai: nextB.jam_selesai,
            new_mulai: minutesToTime(shiftedStart),
            new_selesai: minutesToTime(shiftedEnd),
            new_blokir: minutesToTime(shiftedBlock),
          });
          cursorBlockEnd = shiftedBlock;
        } else {
          var nextOrigBlock = Math.min(
            timeToMinutes(nextB.jam_blokir_sampai || nextB.jam_selesai),
            closeMin
          );
          if (nextOrigBlock > cursorBlockEnd) cursorBlockEnd = nextOrigBlock;
        }
      }
    }

    // Cek konflik jika autoShift dimatikan, atau cek konflik dengan booking sebelum/lainnya & jadwal tetap
    if (!overrideFlag) {
      var shiftedIds = {};
      shiftPlan.forEach(function (sp) {
        shiftedIds[sp.booking.id] = true;
      });
      var filteredBookings = allRows.filter(function (row) {
        return !shiftedIds[row.id];
      });
      var conflict = checkBookingConflict({
        roomId: b.room_id,
        tanggal: b.tanggal,
        startMin: startMin,
        blockUntilMin: newBlockEnd,
        allBookings: filteredBookings,
        settings: settings,
        now: new Date(),
        excludeBookingId: b.id,
      });
      if (conflict.conflict) {
        return { ok: false, error: 'Tidak dapat memperpanjang: ' + conflict.reason };
      }
    }

    var nowIso = new Date().toISOString();
    var note = b.catatan_admin ? b.catatan_admin + ' | ' : '';
    note += 'Perpanjang s/d ' + newJamSelesai + (catatan ? ' (' + catatan + ')' : '');

    // 1. Simpan perpanjangan pemesan pertama
    updateBookingFieldsByRow(targetIdx + 2, {
      jam_selesai: newJamSelesai,
      jam_blokir_sampai: newBlockStr,
      catatan_admin: escapeFormula(note),
      updated_at: nowIso,
    });

    // 2. Terapkan pergeseran mundur otomatis untuk seluruh pemesan berikutnya yang terdampak
    var shiftedSummary = [];
    for (var p = 0; p < shiftPlan.length; p++) {
      var sp = shiftPlan[p];
      var prevNote = sp.booking.catatan_admin ? sp.booking.catatan_admin + ' | ' : '';
      var shiftReason =
        'Digeser otomatis dari ' +
        sp.old_mulai +
        '-' +
        sp.old_selesai +
        ' menjadi ' +
        sp.new_mulai +
        '-' +
        sp.new_selesai +
        ' WIB akibat perpanjangan ' +
        b.nama_pemesan +
        ' (' +
        b.kode_booking +
        ')';

      updateBookingFieldsByRow(sp.rowIndex, {
        jam_mulai: sp.new_mulai,
        jam_selesai: sp.new_selesai,
        jam_blokir_sampai: sp.new_blokir,
        catatan_admin: escapeFormula(prevNote + shiftReason),
        updated_at: nowIso,
      });

      writeLog(user.username, 'AUTO_SHIFT_BOOKING', sp.booking.kode_booking + ' | ' + shiftReason);
      shiftedSummary.push({
        id: sp.booking.id,
        kode_booking: sp.booking.kode_booking,
        nama_pemesan: sp.booking.nama_pemesan,
        old_mulai: sp.old_mulai,
        old_selesai: sp.old_selesai,
        new_mulai: sp.new_mulai,
        new_selesai: sp.new_selesai,
      });
    }

    writeLog(
      user.username,
      'EXTEND_BOOKING',
      b.kode_booking +
        ' diubah selesai ' +
        b.jam_selesai +
        ' -> ' +
        newJamSelesai +
        ' (blokir s/d ' +
        newBlockStr +
        ')' +
        (shiftedSummary.length > 0 ? ' | Menggeser ' + shiftedSummary.length + ' booking berikutnya' : '')
    );

    var newVer = bumpDataVersion();
    return {
      ok: true,
      data_version: newVer,
      jam_selesai: newJamSelesai,
      jam_blokir_sampai: newBlockStr,
      shifted_bookings: shiftedSummary,
    };
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteBooking(body) {
  var user = requireAuth(body.token, ['superadmin']);
  var bookingId = String(body.booking_id || '').trim();
  var sheet = getSheet(SHEET_NAMES.BOOKINGS);
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === bookingId) {
      var code = data[i][1];
      sheet.deleteRow(i + 1);
      writeLog(user.username, 'DELETE_BOOKING', bookingId + ' (' + code + ') dihapus permanen.');
      return { ok: true, data_version: bumpDataVersion() };
    }
  }
  return { ok: false, error: 'Booking tidak ditemukan.' };
}

// ============================================================================
// SANITASI & ENRICHMENT BOOKING
// ============================================================================

function parseFotoObList(raw) {
  if (!raw) return [];
  return String(raw)
    .split(',')
    .map(function (u) {
      return u.trim();
    })
    .filter(function (u) {
      return u.indexOf('http') === 0;
    });
}

function sanitizePublicBooking(b) {
  return {
    id: b.id,
    kode_booking: b.kode_booking,
    room_id: b.room_id,
    nama_pemesan: b.nama_pemesan,
    asal_instansi: b.asal_instansi,
    keperluan: b.keperluan,
    tanggal: b.tanggal,
    jam_mulai: b.jam_mulai,
    jam_selesai: b.jam_selesai,
    jam_blokir_sampai: b.jam_blokir_sampai,
    jumlah_orang: Number(b.jumlah_orang),
    tambahan_orang: Math.max(0, Number(b.tambahan_orang || 0)),
    total_orang: Number(b.jumlah_orang || 0) + Math.max(0, Number(b.tambahan_orang || 0)),
    status: b.status,
    checkin_at: b.checkin_at,
    checkout_at: b.checkout_at,
    barang_pinjam: parseBorrowedItems(b.barang_pinjam),
  };
}

function enrichPublicStatusBooking(b, roomsMap, settings, now) {
  var safe = sanitizePublicBooking(b);
  var room = roomsMap[b.room_id];
  safe.room_name = room ? room.nama : b.room_id;
  safe.keterangan = b.keterangan;
  safe.pesan_ob = b.pesan_ob || '';
  safe.status_ob = b.status_ob || 'belum';
  safe.catatan_ob = b.catatan_ob || '';
  safe.ob_updated_by = b.ob_updated_by || '';
  safe.ob_updated_at = b.ob_updated_at || '';
  safe.foto_ob = b.foto_ob || '';
  safe.foto_ob_list = parseFotoObList(b.foto_ob);
  safe.barang_pinjam = parseBorrowedItems(b.barang_pinjam);
  safe.catatan_admin = b.catatan_admin;
  safe.checkout_oleh = b.checkout_oleh;
  safe.created_at = b.created_at;

  var todayStr = formatWibDate(now);
  var nowMin = getWibMinutesNow(now);
  var startMin = timeToMinutes(b.jam_mulai);
  var endMin = timeToMinutes(b.jam_selesai);

  safe.can_checkin =
    b.status === 'approved' &&
    (b.tanggal < todayStr || (b.tanggal === todayStr && nowMin >= startMin - 15));
  safe.can_checkout = b.status === 'berlangsung';

  var isOverdue = false;
  var approachingEnd = false;
  var minutesRemaining = null;
  var overdueMinutes = 0;

  if (b.status === 'berlangsung') {
    if (b.tanggal < todayStr) {
      isOverdue = true;
      overdueMinutes = 60;
    } else if (b.tanggal === todayStr) {
      var diff = endMin - nowMin;
      minutesRemaining = diff;
      if (diff < 0) {
        isOverdue = true;
        overdueMinutes = Math.abs(diff);
      } else if (diff <= 15) {
        approachingEnd = true;
      }
    }
  }

  safe.is_overdue = isOverdue;
  safe.overdue_minutes = overdueMinutes;
  safe.approaching_end = approachingEnd;
  safe.minutes_remaining = minutesRemaining;
  return safe;
}

function enrichAdminBooking(b, roomsMap, settings, now, allBookings) {
  var copy = Object.assign({}, b);
  delete copy.pin_checkout;
  var room = roomsMap[b.room_id];
  copy.room_name = room ? room.nama : b.room_id;
  copy.jumlah_orang = Number(b.jumlah_orang);
  copy.tambahan_orang = Math.max(0, Number(b.tambahan_orang || 0));
  copy.total_orang = copy.jumlah_orang + copy.tambahan_orang;
  copy.pesan_ob = b.pesan_ob || '';
  copy.status_ob = b.status_ob || 'belum';
  copy.catatan_ob = b.catatan_ob || '';
  copy.ob_updated_by = b.ob_updated_by || '';
  copy.ob_updated_at = b.ob_updated_at || '';
  copy.foto_ob = b.foto_ob || '';
  copy.foto_ob_list = parseFotoObList(b.foto_ob);
  copy.barang_pinjam = parseBorrowedItems(b.barang_pinjam);

  var todayStr = formatWibDate(now);
  var nowMin = getWibMinutesNow(now);
  var startMin = timeToMinutes(b.jam_mulai);
  var endMin = timeToMinutes(b.jam_selesai);
  var noShowLimit = Number(settings.batas_tidak_hadir_menit || 30);

  copy.is_overdue =
    b.status === 'berlangsung' &&
    (b.tanggal < todayStr || (b.tanggal === todayStr && nowMin > endMin));

  copy.overdue_minutes = copy.is_overdue
    ? b.tanggal === todayStr
      ? nowMin - endMin
      : 60
    : 0;

  copy.needs_no_show_action =
    b.status === 'approved' &&
    (b.tanggal < todayStr || (b.tanggal === todayStr && nowMin > startMin + noShowLimit));

  copy.next_booking_warning = '';
  if (b.status === 'berlangsung') {
    var nextBooking = findNextBookingInRoom(b.room_id, todayStr, b.id, endMin, allBookings);
    if (nextBooking && (copy.is_overdue || timeToMinutes(nextBooking.jam_mulai) - nowMin <= 45)) {
      copy.next_booking_warning =
        copy.room_name +
        ' belum checkout, ada booking berikutnya pukul ' +
        nextBooking.jam_mulai +
        ' WIB (' +
        nextBooking.nama_pemesan +
        ')';
    }
  }

  return copy;
}

function findNextBookingInRoom(roomId, tanggal, excludeId, afterMin, allBookings) {
  var candidates = allBookings.filter(function (x) {
    return (
      x.room_id === roomId &&
      x.id !== excludeId &&
      x.tanggal === tanggal &&
      (x.status === 'approved' || x.status === 'pending') &&
      timeToMinutes(x.jam_mulai) >= afterMin - 15
    );
  });
  candidates.sort(function (a, b) {
    return timeToMinutes(a.jam_mulai) - timeToMinutes(b.jam_mulai);
  });
  return candidates.length ? candidates[0] : null;
}

function findOngoingBookingInRoom(roomId, excludeId) {
  var all = getAllBookings();
  for (var i = 0; i < all.length; i++) {
    if (all[i].room_id === roomId && all[i].id !== excludeId && all[i].status === 'berlangsung') {
      return all[i];
    }
  }
  return null;
}
