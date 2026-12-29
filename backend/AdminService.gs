/**
 * ============================================================================
 * RUANGHUB — AdminService.gs
 * Endpoint live versioning (getVersion, getChanges, getPublicData), Dashboard live,
 * Statistik & Laporan, Log Aktivitas, dan Pengaturan Sistem.
 * ============================================================================
 */

function handleGetVersion() {
  var now = new Date();
  // Sinkronisasi ringan Jadwal Tetap hari ini (dibatasi maksimal 1x per menit via CacheService)
  // agar saat jam mulai tiba, ruangan langsung otomatis aktif di seluruh layar live!
  try {
    syncTodayRecurringBookings(now, false);
  } catch (syncErr) {
    Logger.log('Peringatan sync jadwal tetap: ' + syncErr.message);
  }
  var ver = getDataVersion();
  var settings = getSettingsMap();
  return {
    ok: true,
    data_version: ver,
    server_time: now.toISOString(),
    server_timestamp_ms: now.getTime(),
    interval_refresh_detik: Math.max(3, Number(settings.interval_refresh_detik || 5)),
    zona_waktu: settings.zona_waktu || 'Asia/Jakarta',
  };
}

function handleGetChanges(params) {
  var since = Number(params.since || 0);
  var ver = getDataVersion();
  var now = new Date();
  if (since >= ver && since > 0) {
    return {
      ok: true,
      unchanged: true,
      data_version: ver,
      server_time: now.toISOString(),
      server_timestamp_ms: now.getTime(),
    };
  }
  var pub = handleGetPublicData();
  pub.unchanged = false;
  return pub;
}

function handleGetPublicData() {
  var now = new Date();
  try {
    syncTodayRecurringBookings(now, false);
  } catch (e) {}
  var ver = getDataVersion();
  var cacheKey = 'public_data_v_' + ver;
  var cached = getCachedJson(cacheKey);

  if (cached) {
    cached.server_time = now.toISOString();
    cached.server_timestamp_ms = now.getTime();
    return cached;
  }

  var settings = getPublicSettingsMap();
  var rooms = getAllRooms().filter(function (r) {
    return String(r.status).toLowerCase() === 'aktif';
  });
  var allBookings = getAllBookings();

  var todayStr = formatWibDate(now);
  var publicBookings = [];
  for (var i = 0; i < allBookings.length; i++) {
    var b = allBookings[i];
    var isBlocking = BLOCKING_STATUSES.indexOf(b.status) !== -1;
    if (isBlocking && (b.status === 'berlangsung' || b.tanggal >= todayStr)) {
      publicBookings.push(sanitizePublicBooking(b));
    }
  }

  var payload = {
    ok: true,
    data_version: ver,
    server_time: now.toISOString(),
    server_timestamp_ms: now.getTime(),
    settings: settings,
    rooms: rooms,
    items: getActiveItems(),
    bookings: publicBookings,
    recurring_schedules: getActiveRecurringSchedules(),
  };

  putCachedJson(cacheKey, payload, 120);
  return payload;
}

function handleGetSettings(params) {
  var isSuper = false;
  if (params.token) {
    var u = verifySessionToken(params.token);
    if (u && u.role === 'superadmin') isSuper = true;
  }
  return {
    ok: true,
    data_version: getDataVersion(),
    server_time: new Date().toISOString(),
    settings: isSuper ? getSettingsMap() : getPublicSettingsMap(),
  };
}

function handleGetAdminDashboard(body) {
  requireAuth(body.token, ['admin', 'superadmin']);
  var now = new Date();
  try {
    syncTodayRecurringBookings(now, false);
  } catch (e) {}
  var ver = getDataVersion();
  var todayStr = formatWibDate(now);
  var monthPrefix = todayStr.slice(0, 7);

  var rooms = getAllRooms();
  var roomsMap = indexRoomsById(rooms);
  var bookings = getAllBookings();
  var settings = getSettingsMap();

  var enriched = bookings.map(function (b) {
    return enrichAdminBooking(b, roomsMap, settings, now, bookings);
  });

  var pendingCount = 0;
  var todayCount = 0;
  var monthCount = 0;
  var activeBookings = [];
  var overdueBookings = [];
  var noShowActionCount = 0;
  var nextBookingWarnings = [];

  for (var i = 0; i < enriched.length; i++) {
    var item = enriched[i];
    if (item.status === 'pending') pendingCount++;
    if (item.tanggal === todayStr && BLOCKING_STATUSES.indexOf(item.status) !== -1) todayCount++;
    if (
      String(item.tanggal).indexOf(monthPrefix) === 0 &&
      item.status !== 'rejected' &&
      item.status !== 'cancelled'
    ) {
      monthCount++;
    }
    if (item.status === 'berlangsung') {
      activeBookings.push(item);
      if (item.is_overdue) overdueBookings.push(item);
      if (item.next_booking_warning) {
        nextBookingWarnings.push({
          booking_id: item.id,
          kode_booking: item.kode_booking,
          room_id: item.room_id,
          room_name: item.room_name,
          nama_pemesan: item.nama_pemesan,
          message: item.next_booking_warning,
        });
      }
    }
    if (item.needs_no_show_action) noShowActionCount++;
  }

  enriched.sort(function (a, b) {
    return String(b.created_at).localeCompare(String(a.created_at));
  });

  var todayRecurring = getTodayRecurringReminders(roomsMap, bookings, now);

  return {
    ok: true,
    data_version: ver,
    server_time: now.toISOString(),
    server_timestamp_ms: now.getTime(),
    stats: {
      pending: pendingCount,
      today: todayCount,
      month: monthCount,
      active_rooms: activeBookings.length,
      overdue_rooms: overdueBookings.length,
      no_show_action: noShowActionCount,
      total_rooms: rooms.length,
      active_rooms_catalog: rooms.filter(function (r) {
        return r.status === 'aktif';
      }).length,
    },
    active_bookings: activeBookings,
    overdue_bookings: overdueBookings,
    next_booking_warnings: nextBookingWarnings,
    recurring_today: todayRecurring,
    recent_bookings: enriched.slice(0, 15),
    rooms: rooms,
    settings: settings,
  };
}

function handleGetLogs(body) {
  requireAuth(body.token, ['superadmin']);
  var sheet = getSheet(SHEET_NAMES.LOGS);
  var rows = readSheetObjects(sheet, HEADERS.Logs);
  rows.reverse();
  return {
    ok: true,
    data_version: getDataVersion(),
    server_time: new Date().toISOString(),
    logs: rows.slice(0, 400),
  };
}

function handleGetReports(body) {
  requireAuth(body.token, ['admin', 'superadmin']);
  var startDate = String(body.start_date || '').trim();
  var endDate = String(body.end_date || '').trim();

  var rooms = getAllRooms();
  var roomsMap = indexRoomsById(rooms);
  var bookings = getAllBookings().filter(function (b) {
    if (startDate && b.tanggal < startDate) return false;
    if (endDate && b.tanggal > endDate) return false;
    return true;
  });

  var byRoom = {};
  var byInstansi = {};
  var byKeperluan = {};
  var byStatus = {};
  var lateCheckoutMap = {};

  var totalEstimatedMin = 0;
  var totalActualMin = 0;
  var completedWithTimesCount = 0;

  for (var i = 0; i < bookings.length; i++) {
    var b = bookings[i];
    var rName = roomsMap[b.room_id] ? roomsMap[b.room_id].nama : b.room_id;

    byStatus[b.status] = (byStatus[b.status] || 0) + 1;

    if (b.status !== 'rejected' && b.status !== 'cancelled') {
      if (!byRoom[b.room_id]) {
        byRoom[b.room_id] = { room_id: b.room_id, nama: rName, total: 0, selesai: 0, durasi_jam: 0 };
      }
      byRoom[b.room_id].total++;
      if (b.status === 'selesai') byRoom[b.room_id].selesai++;
      var estMin = Math.max(0, timeToMinutes(b.jam_selesai) - timeToMinutes(b.jam_mulai));
      byRoom[b.room_id].durasi_jam += Number((estMin / 60).toFixed(2));

      var inst = b.asal_instansi || 'Tidak diketahui';
      byInstansi[inst] = (byInstansi[inst] || 0) + 1;

      var kep = b.keperluan || 'Lainnya';
      byKeperluan[kep] = (byKeperluan[kep] || 0) + 1;

      if (b.status === 'selesai' && b.checkin_at && b.checkout_at) {
        var actMs = new Date(b.checkout_at).getTime() - new Date(b.checkin_at).getTime();
        var actMin = Math.max(1, Math.round(actMs / 60000));
        totalEstimatedMin += estMin;
        totalActualMin += actMin;
        completedWithTimesCount++;

        var checkoutWibDate = formatWibDate(new Date(b.checkout_at));
        var checkoutWibMin = getWibMinutesNow(new Date(b.checkout_at));
        var estEndMin = timeToMinutes(b.jam_selesai);
        var lateMin = 0;
        if (checkoutWibDate > b.tanggal) {
          lateMin = 60;
        } else if (checkoutWibMin > estEndMin + 5) {
          lateMin = checkoutWibMin - estEndMin;
        }
        if (lateMin > 0) {
          var lateKey = b.nama_pemesan + ' — ' + b.asal_instansi;
          if (!lateCheckoutMap[lateKey]) {
            lateCheckoutMap[lateKey] = {
              nama_pemesan: b.nama_pemesan,
              asal_instansi: b.asal_instansi,
              jumlah_telat: 0,
              total_menit_telat: 0,
            };
          }
          lateCheckoutMap[lateKey].jumlah_telat++;
          lateCheckoutMap[lateKey].total_menit_telat += lateMin;
        }
      }
    }
  }

  var roomStats = Object.keys(byRoom)
    .map(function (k) {
      byRoom[k].durasi_jam = Number(byRoom[k].durasi_jam.toFixed(1));
      return byRoom[k];
    })
    .sort(function (a, b) {
      return b.total - a.total;
    });

  var instansiStats = Object.keys(byInstansi)
    .map(function (k) {
      return { nama: k, total: byInstansi[k] };
    })
    .sort(function (a, b) {
      return b.total - a.total;
    });

  var keperluanStats = Object.keys(byKeperluan)
    .map(function (k) {
      return { nama: k, total: byKeperluan[k] };
    })
    .sort(function (a, b) {
      return b.total - a.total;
    });

  var lateCheckouts = Object.keys(lateCheckoutMap)
    .map(function (k) {
      var item = lateCheckoutMap[k];
      item.rata_menit_telat = Math.round(item.total_menit_telat / item.jumlah_telat);
      return item;
    })
    .sort(function (a, b) {
      return b.jumlah_telat - a.jumlah_telat || b.total_menit_telat - a.total_menit_telat;
    });

  return {
    ok: true,
    data_version: getDataVersion(),
    summary: {
      total_bookings: bookings.length,
      by_status: byStatus,
      avg_estimated_minutes: completedWithTimesCount
        ? Math.round(totalEstimatedMin / completedWithTimesCount)
        : 0,
      avg_actual_minutes: completedWithTimesCount
        ? Math.round(totalActualMin / completedWithTimesCount)
        : 0,
      completed_sample_count: completedWithTimesCount,
    },
    room_stats: roomStats,
    instansi_stats: instansiStats,
    keperluan_stats: keperluanStats,
    late_checkouts: lateCheckouts,
    raw_bookings: bookings.map(function (b) {
      var copy = Object.assign({}, b);
      delete copy.pin_checkout;
      copy.room_name = roomsMap[b.room_id] ? roomsMap[b.room_id].nama : b.room_id;
      return copy;
    }),
  };
}

function handleUpdateSettings(body) {
  var user = requireAuth(body.token, ['superadmin']);
  var incoming = body.settings || {};

  var allowedKeys = Object.keys(DEFAULT_SETTINGS);
  var current = getSettingsMap();

  allowedKeys.forEach(function (k) {
    if (incoming[k] !== undefined) {
      var val = String(incoming[k]).trim();
      if (k === 'durasi_toleransi_menit') {
        val = String(clampNumber(Number(val), 20, 30));
      } else if (k === 'interval_refresh_detik') {
        val = String(Math.max(3, Number(val) || 5));
      } else if (k === 'batas_tidak_hadir_menit') {
        val = String(Math.max(10, Number(val) || 30));
      } else if (k === 'max_durasi_jam') {
        val = String(clampNumber(Number(val) || 8, 1, 16));
      }
      current[k] = val;
    }
  });

  var sheet = getSheet(SHEET_NAMES.SETTINGS);
  sheet.clearContents();
  sheet.getRange(1, 1, 1, 2).setValues([HEADERS.Settings]);
  var rows = allowedKeys.map(function (k) {
    return [k, escapeFormula(current[k])];
  });
  sheet.getRange(2, 1, rows.length, 2).setNumberFormat('@').setValues(rows);

  writeLog(user.username, 'UPDATE_SETTINGS', 'Pengaturan sistem diperbarui.');
  return { ok: true, settings: current, data_version: bumpDataVersion() };
}
