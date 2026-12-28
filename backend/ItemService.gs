/**
 * ============================================================================
 * RUANGHUB — ItemService.gs
 * Manajemen Barang Pinjaman Resepsionis (Kabel HDMI, Charger, Pointer, dll.)
 * - Dikelola penuh oleh Super Admin (tambah, edit, aktif/nonaktif, hapus)
 * - Validasi anti-bentrok & ketersediaan stok realtime (LockService)
 * - Barang yang sedang dipakai / dipesan tidak dapat dipinjam orang lain
 *   sampai peminjam sebelumnya selesai / checkout.
 * ============================================================================
 */

function ensureItemsSheet() {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAMES.ITEMS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAMES.ITEMS);
    sheet.getRange(1, 1, 1, HEADERS.Items.length).setValues([HEADERS.Items]);
    styleSheetHeader(sheet, HEADERS.Items.length);
    applyItemsSheetFormats(sheet);
    seedSampleItems(sheet);
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, HEADERS.Items.length).setValues([HEADERS.Items]);
    styleSheetHeader(sheet, HEADERS.Items.length);
    applyItemsSheetFormats(sheet);
  }
  return sheet;
}

function applyItemsSheetFormats(sheet) {
  var maxRows = Math.max(sheet.getMaxRows(), 200);
  [1, 2, 3, 4, 6, 7, 8].forEach(function (colIdx) {
    sheet.getRange(2, colIdx, maxRows - 1, 1).setNumberFormat('@');
  });
  var statusRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['aktif', 'nonaktif'], true)
    .setAllowInvalid(false)
    .build();
  sheet.getRange(2, 6, maxRows - 1, 1).setDataValidation(statusRule);
}

function seedSampleItems(sheetObj) {
  var sheet = sheetObj || ensureItemsSheet();
  if (sheet.getLastRow() > 1) return;
  var nowIso = new Date().toISOString();
  var sampleItems = [
    [
      'ITM-001',
      'Kabel HDMI',
      'Kabel & Adapter',
      'Kabel HDMI panjang untuk koneksi laptop ke Smart TV / proyektor',
      1,
      'aktif',
      nowIso,
      nowIso,
    ],
    [
      'ITM-002',
      'Charger Laptop Type-C',
      'Charger & Daya',
      'Adaptor charger USB-C 65W universal',
      1,
      'aktif',
      nowIso,
      nowIso,
    ],
    [
      'ITM-003',
      'Pointer Presentasi (Laser)',
      'Presentasi',
      'Wireless presenter clicker + laser pointer',
      1,
      'aktif',
      nowIso,
      nowIso,
    ],
    [
      'ITM-004',
      'Adapter HDMI to Type-C / VGA',
      'Kabel & Adapter',
      'Converter multi-port untuk laptop tanpa port HDMI',
      1,
      'aktif',
      nowIso,
      nowIso,
    ],
    [
      'ITM-005',
      'Kabel Roll / Stop Kontak',
      'Charger & Daya',
      'Stop kontak ekstensi 4 lubang kabel 5 meter',
      1,
      'aktif',
      nowIso,
      nowIso,
    ],
  ];
  sheet.getRange(2, 1, sampleItems.length, HEADERS.Items.length).setValues(sampleItems);
}

function seedSampleItemsIfEmpty() {
  var sheet = ensureItemsSheet();
  if (sheet.getLastRow() <= 1) {
    seedSampleItems(sheet);
    bumpDataVersion();
  }
}

function getAllItems() {
  var ver = getDataVersion();
  var key = 'items_all_v_' + ver;
  var cached = getCachedJson(key);
  if (cached) return cached;

  var sheet = ensureItemsSheet();
  var rows = readSheetObjects(sheet, HEADERS.Items).map(function (item) {
    item.stok = Math.max(1, Number(item.stok || 1));
    item.status = String(item.status || 'aktif').toLowerCase() === 'nonaktif' ? 'nonaktif' : 'aktif';
    return item;
  });

  putCachedJson(key, rows, 180);
  return rows;
}

function getActiveItems() {
  return getAllItems().filter(function (it) {
    return it.status === 'aktif';
  });
}

function parseBorrowedItems(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map(function (x) {
        if (!x) return null;
        if (typeof x === 'string') return { id: x.trim(), nama: x.trim() };
        return {
          id: String(x.id || '').trim(),
          nama: String(x.nama || x.id || '').trim(),
        };
      })
      .filter(function (x) {
        return x && x.id;
      });
  }
  var str = String(raw).trim();
  if (!str) return [];
  try {
    var parsed = JSON.parse(str);
    if (Array.isArray(parsed)) {
      return parseBorrowedItems(parsed);
    }
  } catch (e) {
    // Fallback jika tersimpan sebagai teks dipisah koma
  }
  return str
    .split(',')
    .map(function (s) {
      var clean = s.trim();
      return clean ? { id: clean, nama: clean } : null;
    })
    .filter(Boolean);
}

/**
 * Validasi anti-bentrok peminjaman barang resepsionis:
 * Barang dianggap sedang dipakai / tidak tersedia jika jumlah booking aktif
 * (pending, approved, berlangsung) yang beririsan waktu (atau sedang berlangsung
 * belum checkout) telah mencapai stok barang tersebut.
 */
function checkItemsAvailabilityConflict(opts) {
  var requestedIds = opts.itemIds || [];
  if (!requestedIds.length) return { conflict: false, resolvedItems: [] };

  var tanggal = opts.tanggal;
  var startMin = opts.startMin;
  var blockUntilMin = opts.blockUntilMin;
  var allBookings = opts.allBookings || [];
  var settings = opts.settings || {};
  var now = opts.now || new Date();
  var excludeId = opts.excludeBookingId || null;

  var todayStr = formatWibDate(now);
  var closeMin = timeToMinutes(settings.jam_tutup || '21:00');
  var allItems = getAllItems();
  var itemsMap = {};
  for (var k = 0; k < allItems.length; k++) {
    itemsMap[allItems[k].id] = allItems[k];
  }

  var resolvedItems = [];
  var seen = {};
  for (var i = 0; i < requestedIds.length; i++) {
    var rawId =
      typeof requestedIds[i] === 'object' && requestedIds[i]
        ? String(requestedIds[i].id || '').trim()
        : String(requestedIds[i] || '').trim();
    if (!rawId || seen[rawId]) continue;
    seen[rawId] = true;

    var item = itemsMap[rawId];
    if (!item) {
      return {
        conflict: true,
        reason: 'Barang pinjaman dengan ID "' + rawId + '" tidak ditemukan.',
      };
    }
    if (item.status !== 'aktif') {
      return {
        conflict: true,
        reason: 'Barang "' + item.nama + '" sedang nonaktif dan tidak dapat dipinjam.',
      };
    }

    var usedCount = 0;
    var conflictHolder = null;

    for (var j = 0; j < allBookings.length; j++) {
      var b = allBookings[j];
      if (excludeId && b.id === excludeId) continue;
      if (BLOCKING_STATUSES.indexOf(b.status) === -1) continue;

      var borrowed = parseBorrowedItems(b.barang_pinjam);
      var hasThisItem = false;
      for (var m = 0; m < borrowed.length; m++) {
        if (borrowed[m].id === item.id) {
          hasThisItem = true;
          break;
        }
      }
      if (!hasThisItem) continue;

      var overlaps = false;
      if (b.status === 'berlangsung') {
        // Sedang dipakai dan belum checkout -> open-ended memblokir hari ini / jadwal yang beririsan
        if (b.tanggal === tanggal) {
          var ongoingStart = timeToMinutes(b.jam_mulai);
          if (blockUntilMin > ongoingStart) overlaps = true;
        } else if (tanggal === todayStr && b.tanggal < todayStr) {
          overlaps = true;
        }
      } else if (b.tanggal === tanggal) {
        var bStart = timeToMinutes(b.jam_mulai);
        var bBlock = Math.min(timeToMinutes(b.jam_blokir_sampai || b.jam_selesai), closeMin);
        if (startMin < bBlock && blockUntilMin > bStart) {
          overlaps = true;
        }
      }

      if (overlaps) {
        usedCount++;
        if (!conflictHolder) conflictHolder = b;
      }
    }

    if (usedCount >= item.stok) {
      var holderInfo = conflictHolder
        ? conflictHolder.status === 'berlangsung'
          ? 'sedang dipakai oleh ' +
            conflictHolder.nama_pemesan +
            ' (' +
            conflictHolder.asal_instansi +
            ') dan belum checkout'
          : 'sudah dipesan oleh ' +
            conflictHolder.nama_pemesan +
            ' pukul ' +
            conflictHolder.jam_mulai +
            '–' +
            conflictHolder.jam_selesai +
            ' WIB'
        : 'sedang tidak tersedia pada jadwal tersebut';
      return {
        conflict: true,
        reason:
          'Barang "' +
          item.nama +
          '" tidak tersedia karena ' +
          holderInfo +
          '. Lepas pilihan barang ini atau pilih jadwal lain.',
      };
    }

    resolvedItems.push({ id: item.id, nama: item.nama });
  }

  return { conflict: false, resolvedItems: resolvedItems };
}

// ============================================================================
// ENDPOINT KELOLA BARANG RESEPSIONIS (SUPER ADMIN CRUD + LIVE MONITOR)
// ============================================================================

function handleGetItems(body) {
  requireAuth(body.token, ['admin', 'superadmin', 'tkc', 'ob']);
  var items = getAllItems();
  var allBookings = getAllBookings();
  var roomsMap = indexRoomsById(getAllRooms());
  var now = new Date();
  var todayStr = formatWibDate(now);

  var enriched = items.map(function (item) {
    var activeHolders = [];
    var upcomingReservations = [];
    for (var i = 0; i < allBookings.length; i++) {
      var b = allBookings[i];
      if (BLOCKING_STATUSES.indexOf(b.status) === -1) continue;
      var borrowed = parseBorrowedItems(b.barang_pinjam);
      var match = false;
      for (var m = 0; m < borrowed.length; m++) {
        if (borrowed[m].id === item.id) {
          match = true;
          break;
        }
      }
      if (!match) continue;
      var holderObj = {
        booking_id: b.id,
        kode_booking: b.kode_booking,
        nama_pemesan: b.nama_pemesan,
        asal_instansi: b.asal_instansi,
        room_name: roomsMap[b.room_id] ? roomsMap[b.room_id].nama : b.room_id,
        tanggal: b.tanggal,
        jam_mulai: b.jam_mulai,
        jam_selesai: b.jam_selesai,
        status: b.status,
      };
      if (b.status === 'berlangsung') {
        activeHolders.push(holderObj);
      } else if (b.tanggal >= todayStr) {
        upcomingReservations.push(holderObj);
      }
    }
    return Object.assign({}, item, {
      borrowed_now_count: activeHolders.length,
      available_now_count: Math.max(0, item.stok - activeHolders.length),
      active_holders: activeHolders,
      upcoming_reservations: upcomingReservations.slice(0, 5),
    });
  });

  return {
    ok: true,
    data_version: getDataVersion(),
    server_time: now.toISOString(),
    items: enriched,
  };
}

function handleSaveItem(body) {
  var user = requireAuth(body.token, ['superadmin']);
  var itemId = String(body.id || '').trim();
  var nama = sanitizeText(body.nama, 120);
  var kategori = sanitizeText(body.kategori || 'Umum', 80);
  var deskripsi = sanitizeText(body.deskripsi || '', 400);
  var stok = Math.max(1, Math.min(99, Number(body.stok || 1)));
  var status = String(body.status || 'aktif').toLowerCase() === 'nonaktif' ? 'nonaktif' : 'aktif';

  if (!nama) {
    return { ok: false, error: 'Nama barang wajib diisi.' };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Server sibuk.' };

  try {
    var sheet = ensureItemsSheet();
    var data = sheet.getDataRange().getValues();
    var nowIso = new Date().toISOString();

    if (itemId) {
      for (var i = 1; i < data.length; i++) {
        if (String(data[i][0]) === itemId) {
          var createdAt = data[i][6] || nowIso;
          sheet.getRange(i + 1, 1, 1, HEADERS.Items.length).setValues([
            [
              itemId,
              escapeFormula(nama),
              escapeFormula(kategori),
              escapeFormula(deskripsi),
              stok,
              status,
              createdAt,
              nowIso,
            ],
          ]);
          writeLog(
            user.username,
            'UPDATE_ITEM',
            itemId + ' - ' + nama + ' (stok: ' + stok + ', ' + status + ')'
          );
          return { ok: true, id: itemId, data_version: bumpDataVersion() };
        }
      }
      return { ok: false, error: 'Barang tidak ditemukan.' };
    }

    var newId = 'ITM-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    sheet.appendRow([
      newId,
      escapeFormula(nama),
      escapeFormula(kategori),
      escapeFormula(deskripsi),
      stok,
      status,
      nowIso,
      nowIso,
    ]);
    writeLog(
      user.username,
      'CREATE_ITEM',
      newId + ' - ' + nama + ' (stok: ' + stok + ', kategori: ' + kategori + ')'
    );
    return { ok: true, id: newId, data_version: bumpDataVersion() };
  } finally {
    lock.releaseLock();
  }
}

function handleToggleItemStatus(body) {
  var user = requireAuth(body.token, ['superadmin']);
  var itemId = String(body.item_id || '').trim();
  if (!itemId) return { ok: false, error: 'item_id wajib diisi.' };

  var sheet = ensureItemsSheet();
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === itemId) {
      var nextStatus = String(data[i][5]).toLowerCase() === 'aktif' ? 'nonaktif' : 'aktif';
      sheet.getRange(i + 1, 6).setValue(nextStatus);
      sheet.getRange(i + 1, 8).setValue(new Date().toISOString());
      writeLog(user.username, 'TOGGLE_ITEM_STATUS', itemId + ' -> ' + nextStatus);
      return { ok: true, status: nextStatus, data_version: bumpDataVersion() };
    }
  }
  return { ok: false, error: 'Barang tidak ditemukan.' };
}

function handleDeleteItem(body) {
  var user = requireAuth(body.token, ['superadmin']);
  var itemId = String(body.item_id || '').trim();
  if (!itemId) return { ok: false, error: 'item_id wajib diisi.' };

  var sheet = ensureItemsSheet();
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === itemId) {
      var name = data[i][1];
      sheet.deleteRow(i + 1);
      writeLog(user.username, 'DELETE_ITEM', itemId + ' - ' + name);
      return { ok: true, data_version: bumpDataVersion() };
    }
  }
  return { ok: false, error: 'Barang tidak ditemukan.' };
}
