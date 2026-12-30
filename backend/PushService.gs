/**
 * ============================================================================
 * RUANGHUB — PushService.gs
 * Penyimpanan aman Web Push Subscription di sheet `PushSubscriptions`
 * agar notifikasi Admin GA, Super Admin, dan Tim TKC tetap masuk ke perangkat
 * (Android, iOS PWA, Windows, macOS) walaupun aplikasi/browser sedang ditutup.
 * ============================================================================
 */

function ensurePushSubscriptionsSheet() {
  var ss = getSpreadsheet();
  var sheetName = SHEET_NAMES.PUSH_SUBSCRIPTIONS;
  var sheet = ss.getSheetByName(sheetName);
  var cols = HEADERS.PushSubscriptions;

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.getRange(1, 1, 1, cols.length).setValues([cols]);
    styleSheetHeader(sheet, cols.length);
    applyPushSheetFormats(sheet);
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, cols.length).setValues([cols]);
    styleSheetHeader(sheet, cols.length);
    applyPushSheetFormats(sheet);
  }
  return sheet;
}

function applyPushSheetFormats(sheet) {
  var maxRows = Math.max(sheet.getMaxRows(), 200);
  sheet.getRange(2, 1, maxRows - 1, HEADERS.PushSubscriptions.length).setNumberFormat('@');
}

function verifyServerPushSecret(rawSecret) {
  var candidate = String(rawSecret || '').trim();
  if (!candidate || candidate.length < 24) return false;
  var storedHash = PropertiesService.getScriptProperties().getProperty('push_api_secret_hash');
  if (!storedHash) return false;
  return verifySecret(candidate, storedHash);
}

function bindServerPushSecretFromAuthUser(rawSecret) {
  var candidate = String(rawSecret || '').trim();
  if (!candidate || candidate.length < 24) return;
  var props = PropertiesService.getScriptProperties();
  var existing = props.getProperty('push_api_secret_hash');
  if (!existing || !verifySecret(candidate, existing)) {
    props.setProperty('push_api_secret_hash', hashSecret(candidate));
  }
}

/**
 * Menyimpan / memperbarui subscription Web Push milik Admin, Super Admin, atau Tim TKC.
 */
function handleSavePushSubscription(body) {
  var user = requireAuth(body.token, ['superadmin', 'admin', 'tkc', 'ob']);
  var sub = body.subscription || {};
  var keys = sub.keys || {};
  var endpoint = String(sub.endpoint || body.endpoint || '').trim();
  var p256dh = String(keys.p256dh || body.p256dh || '').trim();
  var auth = String(keys.auth || body.auth || '').trim();
  var userAgent = sanitizeText(body.user_agent || '', 220);

  if (!endpoint || !p256dh || !auth || endpoint.indexOf('https://') !== 0) {
    return {
      ok: false,
      error: 'Data Push Subscription tidak lengkap atau endpoint tidak valid.',
    };
  }

  // Simpan hash secret server Vercel secara aman (hanya dari sesi admin/TKC terautentikasi)
  if (body.push_secret) {
    bindServerPushSecretFromAuthUser(body.push_secret);
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return { ok: false, error: 'Server sibuk saat menyimpan perangkat notifikasi.' };
  }

  try {
    var sheet = ensurePushSubscriptionsSheet();
    var all = readSheetObjects(sheet, HEADERS.PushSubscriptions);
    var nowIso = new Date().toISOString();
    var normalizedRole = user.role === 'ob' ? 'tkc' : user.role;

    var existingRowIndex = -1;
    var existingId = '';
    for (var i = 0; i < all.length; i++) {
      if (String(all[i].endpoint).trim() === endpoint) {
        existingRowIndex = i + 2;
        existingId = all[i].id;
        break;
      }
    }

    if (existingRowIndex !== -1) {
      var updatedRow = [
        existingId || 'PSH-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
        user.id,
        escapeFormula(user.username),
        escapeFormula(user.nama),
        normalizedRole,
        endpoint,
        p256dh,
        auth,
        escapeFormula(userAgent),
        all[existingRowIndex - 2].created_at || nowIso,
        nowIso,
      ];
      var rng = sheet.getRange(existingRowIndex, 1, 1, HEADERS.PushSubscriptions.length);
      rng.setNumberFormat('@');
      rng.setValues([updatedRow]);
    } else {
      var newId = 'PSH-' + Utilities.getUuid().slice(0, 8).toUpperCase();
      var newRow = [
        newId,
        user.id,
        escapeFormula(user.username),
        escapeFormula(user.nama),
        normalizedRole,
        endpoint,
        p256dh,
        auth,
        escapeFormula(userAgent),
        nowIso,
        nowIso,
      ];
      appendSafeRow(sheet, newRow, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    }

    CacheService.getScriptCache().remove('push_subs_cache');
    writeLog(
      user.username,
      'PUSH_SUBSCRIBED',
      'Perangkat notifikasi latar belakang diaktifkan (' + normalizedRole + ').'
    );

    return {
      ok: true,
      message: 'Notifikasi latar belakang aktif untuk perangkat ini!',
      role: normalizedRole,
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Menghapus 1 atau beberapa Push Subscription (saat user menonaktifkan atau endpoint expired 410).
 */
function handleDeletePushSubscription(body) {
  var isServerAuthorized = verifyServerPushSecret(body.push_secret);
  var user = null;
  if (!isServerAuthorized) {
    user = requireAuth(body.token, ['superadmin', 'admin', 'tkc', 'ob']);
  }

  var endpoints = [];
  if (Array.isArray(body.endpoints)) {
    endpoints = body.endpoints.map(function (e) {
      return String(e || '').trim();
    });
  } else if (body.endpoint) {
    endpoints = [String(body.endpoint).trim()];
  }
  endpoints = endpoints.filter(Boolean);

  if (!endpoints.length) {
    return { ok: true, deleted: 0 };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return { ok: false, error: 'Server sibuk saat menghapus perangkat notifikasi.' };
  }

  try {
    var sheet = ensurePushSubscriptionsSheet();
    var all = readSheetObjects(sheet, HEADERS.PushSubscriptions);
    var endpointSet = {};
    endpoints.forEach(function (ep) {
      endpointSet[ep] = true;
    });

    var deleted = 0;
    for (var i = all.length - 1; i >= 0; i--) {
      var row = all[i];
      if (!endpointSet[String(row.endpoint).trim()]) continue;
      if (!isServerAuthorized && user && row.user_id !== user.id && user.role !== 'superadmin') {
        continue;
      }
      sheet.deleteRow(i + 2);
      deleted += 1;
    }

    if (deleted > 0) {
      CacheService.getScriptCache().remove('push_subs_cache');
    }

    return { ok: true, deleted: deleted };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Mengambil daftar Push Subscription berdasarkan role target untuk pengiriman oleh Vercel API.
 * Wajib autentikasi `push_secret` server Vercel ATAU sesi admin valid (khusus test ke akun sendiri).
 */
function handleGetPushSubscriptions(body) {
  var isServerAuthorized = verifyServerPushSecret(body.push_secret);
  var user = null;
  if (!isServerAuthorized) {
    user = requireAuth(body.token, ['superadmin', 'admin', 'tkc', 'ob']);
  }

  var targetRoles = Array.isArray(body.roles)
    ? body.roles.map(function (r) {
        return String(r || '').toLowerCase().trim();
      })
    : [];
  var onlyOwn = Boolean(body.only_own) || !isServerAuthorized;

  var cache = CacheService.getScriptCache();
  var all = getCachedJson('push_subs_cache');
  if (!all) {
    var sheet = ensurePushSubscriptionsSheet();
    all = readSheetObjects(sheet, HEADERS.PushSubscriptions);
    putCachedJson('push_subs_cache', all, 60);
  }

  var filtered = all.filter(function (row) {
    if (!row.endpoint || !row.p256dh || !row.auth) return false;
    if (onlyOwn && user) {
      return String(row.user_id) === String(user.id);
    }
    if (targetRoles.length > 0) {
      var roleVal = String(row.role || '').toLowerCase();
      if (roleVal === 'ob') roleVal = 'tkc';
      return targetRoles.indexOf(roleVal) !== -1;
    }
    return true;
  });

  return {
    ok: true,
    subscriptions: filtered.map(function (r) {
      return {
        id: r.id,
        user_id: r.user_id,
        username: r.username,
        nama: r.nama,
        role: r.role,
        endpoint: r.endpoint,
        keys: {
          p256dh: r.p256dh,
          auth: r.auth,
        },
      };
    }),
  };
}
