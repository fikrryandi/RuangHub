/**
 * ============================================================================
 * RUANGHUB — AuthService.gs
 * Autentikasi Admin & Super Admin, pengelolaan session token, serta CRUD akun admin.
 * ============================================================================
 */

function ensureUsersAvatarColumn(sheet) {
  if (sheet.getLastColumn() < HEADERS.Users.length) {
    sheet.getRange(1, HEADERS.Users.length).setValue('avatar_url');
    sheet
      .getRange(1, HEADERS.Users.length)
      .setBackground('#0b172a')
      .setFontColor('#ffffff')
      .setFontWeight('bold');
  }
  // Pastikan aturan dropdown kolom Role (kolom E) mencakup superadmin, admin, tkc, dan ob
  try {
    var maxRows = Math.max(sheet.getMaxRows(), 200);
    var roleRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(VALID_ROLES, true)
      .setAllowInvalid(false)
      .build();
    sheet.getRange(2, 5, maxRows - 1, 1).setDataValidation(roleRule);
  } catch (e) {
    // Abaikan jika validasi gagal diterapkan
  }
}

function handleLogin(body) {
  var username = String(body.username || '').trim().toLowerCase();
  var password = String(body.password || '');
  if (!username || !password) {
    return { ok: false, error: 'Username dan password wajib diisi.' };
  }

  var rlKey = 'rl_login_' + cleanKey(username);
  checkRateLimit(
    rlKey,
    5,
    900,
    'Terlalu banyak percobaan login gagal. Akun dikunci sementara selama 15 menit.'
  );

  var users = getAllUsers();
  var matched = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].username).toLowerCase() === username) {
      matched = users[i];
      break;
    }
  }

  if (!matched || !verifySecret(password, matched.password_hash)) {
    recordRateLimitHit(rlKey, 900);
    writeLog(username, 'LOGIN_FAILED', 'Username atau password salah.');
    return { ok: false, error: 'Username atau password salah.' };
  }

  if (String(matched.status).toLowerCase() !== 'aktif') {
    return { ok: false, error: 'Akun Anda sedang dinonaktifkan. Hubungi Super Admin.' };
  }

  clearRateLimit(rlKey);

  var rawToken = Utilities.getUuid() + '-' + Utilities.getUuid();
  var token = computeSha256Hex(rawToken + ':' + new Date().getTime());
  var expiredAt = new Date(
    new Date().getTime() + SESSION_DURATION_HOURS * 60 * 60 * 1000
  ).toISOString();

  var sessSheet = getSheet(SHEET_NAMES.SESSIONS);
  cleanupExpiredSessions(sessSheet);
  sessSheet.appendRow([token, matched.id, expiredAt]);

  writeLog(matched.username, 'LOGIN_SUCCESS', 'Berhasil masuk sebagai ' + matched.role);

  return {
    ok: true,
    token: token,
    expired_at: expiredAt,
    user: {
      id: matched.id,
      nama: matched.nama,
      username: matched.username,
      role: matched.role,
      avatar_url: matched.avatar_url || '',
    },
  };
}

function handleLogout(body) {
  var token = String(body.token || '').trim();
  if (token) {
    var user = verifySessionToken(token);
    removeSessionToken(token);
    if (user) {
      writeLog(user.username, 'LOGOUT', 'Keluar dari panel admin.');
    }
  }
  return { ok: true };
}

function handleMe(body) {
  var user = verifySessionToken(body.token);
  if (!user) {
    return { ok: false, code: 'UNAUTHORIZED', error: 'Sesi tidak valid atau telah berakhir.' };
  }
  return {
    ok: true,
    user: {
      id: user.id,
      nama: user.nama,
      username: user.username,
      role: user.role,
      avatar_url: user.avatar_url || '',
    },
  };
}

function requireAuth(token, allowedRoles) {
  var user = verifySessionToken(token);
  if (!user) {
    throw new Error('UNAUTHORIZED: Sesi Anda telah berakhir. Silakan login kembali.');
  }
  if (allowedRoles && allowedRoles.indexOf(user.role) === -1) {
    throw new Error('FORBIDDEN: Anda tidak memiliki hak akses untuk tindakan ini.');
  }
  return user;
}

function verifySessionToken(token) {
  if (!token) return null;
  var cleanTok = String(token).trim();
  var cacheKey = 'sess_' + cleanTok.slice(0, 32);
  var cached = getCachedJson(cacheKey);
  if (cached && cached.expired_at && new Date(cached.expired_at).getTime() > new Date().getTime()) {
    return cached.user;
  }

  var sessSheet = getSheet(SHEET_NAMES.SESSIONS);
  var rows = readSheetObjects(sessSheet, HEADERS.Sessions);
  var nowMs = new Date().getTime();
  var validSess = null;
  for (var i = rows.length - 1; i >= 0; i--) {
    if (rows[i].token === cleanTok) {
      if (new Date(rows[i].expired_at).getTime() > nowMs) {
        validSess = rows[i];
      }
      break;
    }
  }
  if (!validSess) return null;

  var users = getAllUsers();
  var user = findById(users, validSess.user_id);
  if (!user || String(user.status).toLowerCase() !== 'aktif') return null;

  var safeUser = {
    id: user.id,
    nama: user.nama,
    username: user.username,
    role: user.role,
    avatar_url: user.avatar_url || '',
  };
  putCachedJson(cacheKey, { user: safeUser, expired_at: validSess.expired_at }, 300);
  return safeUser;
}

/**
 * Pengaturan akun sendiri untuk Admin, Super Admin, & TKC (ubah nama, foto profil, & password).
 */
function handleUpdateOwnProfile(body) {
  var actor = requireAuth(body.token, ['admin', 'superadmin', 'tkc', 'ob']);
  var nama = sanitizeText(body.nama, 100);
  var avatarUrl = body.avatar_url !== undefined ? sanitizeText(body.avatar_url, 500) : undefined;
  var currentPassword = String(body.current_password || '');
  var newPassword = String(body.new_password || '');

  if (!nama) {
    return { ok: false, error: 'Nama lengkap wajib diisi.' };
  }

  var sheet = getSheet(SHEET_NAMES.USERS);
  ensureUsersAvatarColumn(sheet);
  var data = sheet.getRange(1, 1, sheet.getLastRow(), HEADERS.Users.length).getValues();

  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === actor.id) {
      var existingHash = String(data[i][3] || '');
      var nextHash = existingHash;
      var passwordChanged = false;

      if (newPassword) {
        if (!currentPassword) {
          return { ok: false, error: 'Masukkan password saat ini untuk mengganti password.' };
        }
        if (!verifySecret(currentPassword, existingHash)) {
          return { ok: false, error: 'Password saat ini tidak sesuai.' };
        }
        if (newPassword.length < 6) {
          return { ok: false, error: 'Password baru minimal 6 karakter.' };
        }
        nextHash = hashSecret(newPassword);
        passwordChanged = true;
      }

      var nextAvatar = avatarUrl !== undefined ? avatarUrl : String(data[i][6] || '');
      sheet
        .getRange(i + 1, 1, 1, HEADERS.Users.length)
        .setValues([
          [
            actor.id,
            escapeFormula(nama),
            data[i][2],
            nextHash,
            data[i][4],
            data[i][5],
            escapeFormula(nextAvatar),
          ],
        ]);

      // Perbarui cache sesi token aktif agar perubahan profil langsung terasa
      var cleanTok = String(body.token || '').trim();
      if (cleanTok) {
        CacheService.getScriptCache().remove('sess_' + cleanTok.slice(0, 32));
      }

      writeLog(
        actor.username,
        'UPDATE_OWN_PROFILE',
        'Memperbarui profil sendiri' + (passwordChanged ? ' (+ ganti password)' : '')
      );

      return {
        ok: true,
        data_version: bumpDataVersion(),
        user: {
          id: actor.id,
          nama: nama,
          username: String(data[i][2]),
          role: String(data[i][4]),
          avatar_url: nextAvatar,
        },
      };
    }
  }
  return { ok: false, error: 'Data akun tidak ditemukan.' };
}

function removeSessionToken(token) {
  var sessSheet = getSheet(SHEET_NAMES.SESSIONS);
  var data = sessSheet.getDataRange().getValues();
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][0]) === String(token)) {
      sessSheet.deleteRow(i + 1);
    }
  }
  CacheService.getScriptCache().remove('sess_' + String(token).slice(0, 32));
}

function invalidateUserSessions(userId) {
  var sessSheet = getSheet(SHEET_NAMES.SESSIONS);
  var data = sessSheet.getDataRange().getValues();
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][1]) === String(userId)) {
      CacheService.getScriptCache().remove('sess_' + String(data[i][0]).slice(0, 32));
      sessSheet.deleteRow(i + 1);
    }
  }
}

function cleanupExpiredSessions(sessSheet) {
  var data = sessSheet.getDataRange().getValues();
  if (data.length <= 25) return;
  var nowMs = new Date().getTime();
  for (var i = data.length - 1; i >= 1; i--) {
    if (new Date(data[i][2]).getTime() <= nowMs) {
      sessSheet.deleteRow(i + 1);
    }
  }
}

// ============================================================================
// KELOLA AKUN ADMIN (KHUSUS SUPER ADMIN)
// ============================================================================

function handleGetUsers(body) {
  requireAuth(body.token, ['superadmin']);
  var users = getAllUsers().map(function (u) {
    return {
      id: u.id,
      nama: u.nama,
      username: u.username,
      role: u.role,
      status: u.status,
      avatar_url: u.avatar_url || '',
    };
  });
  return { ok: true, users: users, data_version: getDataVersion() };
}

function handleSaveUser(body) {
  var actor = requireAuth(body.token, ['superadmin']);
  var userId = String(body.id || '').trim();
  var nama = sanitizeText(body.nama, 100);
  var username = String(body.username || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '');
  var password = String(body.password || '');
  var role =
    body.role === 'superadmin'
      ? 'superadmin'
      : body.role === 'tkc' || body.role === 'ob'
      ? 'tkc'
      : 'admin';
  var status = body.status === 'nonaktif' ? 'nonaktif' : 'aktif';

  if (!nama || !username) {
    return { ok: false, error: 'Nama dan username wajib diisi.' };
  }

  var sheet = getSheet(SHEET_NAMES.USERS);
  ensureUsersAvatarColumn(sheet);
  var data = sheet.getRange(1, 1, sheet.getLastRow(), HEADERS.Users.length).getValues();

  for (var j = 1; j < data.length; j++) {
    if (String(data[j][2]).toLowerCase() === username && String(data[j][0]) !== userId) {
      return { ok: false, error: 'Username sudah digunakan akun lain.' };
    }
  }

  if (userId) {
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0]) === userId) {
        var existingHash = data[i][3];
        var nextHash = password ? hashSecret(password) : existingHash;
        var existingAvatar = String(data[i][6] || '');
        sheet
          .getRange(i + 1, 1, 1, HEADERS.Users.length)
          .setValues([
            [userId, escapeFormula(nama), username, nextHash, role, status, existingAvatar],
          ]);
        if (password || status === 'nonaktif') {
          invalidateUserSessions(userId);
        }
        writeLog(actor.username, 'UPDATE_USER', username + ' (' + role + ', ' + status + ')');
        return { ok: true, data_version: bumpDataVersion() };
      }
    }
    return { ok: false, error: 'Akun tidak ditemukan.' };
  }

  if (password.length < 6) {
    return { ok: false, error: 'Password minimal 6 karakter.' };
  }

  var newId = 'USR-' + Utilities.getUuid().slice(0, 6).toUpperCase();
  sheet.appendRow([newId, escapeFormula(nama), username, hashSecret(password), role, status, '']);
  writeLog(actor.username, 'CREATE_USER', username + ' (' + role + ')');
  return { ok: true, id: newId, data_version: bumpDataVersion() };
}

function handleResetUserPassword(body) {
  var actor = requireAuth(body.token, ['superadmin']);
  var userId = String(body.user_id || '').trim();
  var newPassword = String(body.new_password || '');
  if (!userId || newPassword.length < 6) {
    return { ok: false, error: 'Password baru minimal 6 karakter.' };
  }

  var sheet = getSheet(SHEET_NAMES.USERS);
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === userId) {
      sheet.getRange(i + 1, 4).setValue(hashSecret(newPassword));
      invalidateUserSessions(userId);
      writeLog(actor.username, 'RESET_PASSWORD', 'Reset password untuk ' + data[i][2]);
      return { ok: true, data_version: bumpDataVersion() };
    }
  }
  return { ok: false, error: 'Akun tidak ditemukan.' };
}

function handleToggleUserStatus(body) {
  var actor = requireAuth(body.token, ['superadmin']);
  var userId = String(body.user_id || '').trim();
  if (userId === actor.id) {
    return { ok: false, error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' };
  }

  var sheet = getSheet(SHEET_NAMES.USERS);
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === userId) {
      var nextStatus = String(data[i][5]).toLowerCase() === 'aktif' ? 'nonaktif' : 'aktif';
      sheet.getRange(i + 1, 6).setValue(nextStatus);
      if (nextStatus === 'nonaktif') invalidateUserSessions(userId);
      writeLog(actor.username, 'TOGGLE_USER_STATUS', data[i][2] + ' -> ' + nextStatus);
      return { ok: true, status: nextStatus, data_version: bumpDataVersion() };
    }
  }
  return { ok: false, error: 'Akun tidak ditemukan.' };
}

function handleDeleteUser(body) {
  var actor = requireAuth(body.token, ['superadmin']);
  var userId = String(body.user_id || '').trim();
  if (userId === actor.id) {
    return { ok: false, error: 'Anda tidak dapat menghapus akun Anda sendiri.' };
  }

  var sheet = getSheet(SHEET_NAMES.USERS);
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === userId) {
      var uname = data[i][2];
      sheet.deleteRow(i + 1);
      invalidateUserSessions(userId);
      writeLog(actor.username, 'DELETE_USER', uname + ' dihapus permanen.');
      return { ok: true, data_version: bumpDataVersion() };
    }
  }
  return { ok: false, error: 'Akun tidak ditemukan.' };
}
