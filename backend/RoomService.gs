/**
 * ============================================================================
 * RUANGHUB — RoomService.gs
 * CRUD katalog ruangan dan upload foto ruangan langsung ke Google Drive.
 * ============================================================================
 */

function handleGetRooms(params) {
  var includeInactive = false;
  if (params.token) {
    var user = verifySessionToken(params.token);
    if (user) includeInactive = true;
  }
  var rooms = getAllRooms();
  if (!includeInactive) {
    rooms = rooms.filter(function (r) {
      return String(r.status).toLowerCase() === 'aktif';
    });
  }
  return {
    ok: true,
    data_version: getDataVersion(),
    server_time: new Date().toISOString(),
    rooms: rooms,
  };
}

function handleSaveRoom(body) {
  var user = requireAuth(body.token, ['admin', 'superadmin']);
  var roomId = String(body.id || '').trim();
  var nama = sanitizeText(body.nama, 120);
  var deskripsi = sanitizeText(body.deskripsi || '', 1200);
  var kapasitas = Number(body.kapasitas || 0);
  var tipeLayout = sanitizeText(body.tipe_layout || '', 300);
  var fasilitas = sanitizeText(body.fasilitas || '', 500);
  var gambar = sanitizeText(body.gambar || '', 2000);
  var aturan = sanitizeText(body.aturan || '', 1200);
  var harga = sanitizeText(body.harga || '', 120);
  var status = String(body.status || 'aktif').toLowerCase() === 'nonaktif' ? 'nonaktif' : 'aktif';
  var rawAkses = String(body.akses_booking || '').trim().toLowerCase();
  var aksesBooking =
    rawAkses === 'admin_only'
      ? 'admin_only'
      : rawAkses === 'publik'
      ? 'publik'
      : /\bbali\b/i.test(nama)
      ? 'admin_only'
      : 'publik';

  if (!nama || kapasitas < 1) {
    return { ok: false, error: 'Nama ruangan dan kapasitas (minimal 1) wajib diisi.' };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Server sibuk.' };

  try {
    var sheet = getSheet(SHEET_NAMES.ROOMS);
    if (sheet.getLastColumn() < HEADERS.Rooms.length) {
      sheet.getRange(1, 1, 1, HEADERS.Rooms.length).setValues([HEADERS.Rooms]);
    }
    var data = sheet.getDataRange().getValues();

    if (roomId) {
      for (var i = 1; i < data.length; i++) {
        if (String(data[i][0]) === roomId) {
          sheet.getRange(i + 1, 1, 1, HEADERS.Rooms.length).setValues([
            [
              roomId,
              escapeFormula(nama),
              escapeFormula(deskripsi),
              kapasitas,
              escapeFormula(tipeLayout),
              escapeFormula(fasilitas),
              escapeFormula(gambar),
              escapeFormula(aturan),
              escapeFormula(harga),
              status,
              aksesBooking,
            ],
          ]);
          writeLog(user.username, 'UPDATE_ROOM', roomId + ' - ' + nama + ' (' + aksesBooking + ')');
          return { ok: true, data_version: bumpDataVersion(), id: roomId };
        }
      }
      return { ok: false, error: 'Ruangan tidak ditemukan.' };
    }

    var newId = 'RM-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    sheet.appendRow([
      newId,
      escapeFormula(nama),
      escapeFormula(deskripsi),
      kapasitas,
      escapeFormula(tipeLayout),
      escapeFormula(fasilitas),
      escapeFormula(gambar),
      escapeFormula(aturan),
      escapeFormula(harga),
      status,
      aksesBooking,
    ]);
    writeLog(user.username, 'CREATE_ROOM', newId + ' - ' + nama + ' (' + aksesBooking + ')');
    return { ok: true, data_version: bumpDataVersion(), id: newId };
  } finally {
    lock.releaseLock();
  }
}

function handleToggleRoomStatus(body) {
  var user = requireAuth(body.token, ['admin', 'superadmin']);
  var roomId = String(body.room_id || '').trim();
  if (!roomId) return { ok: false, error: 'room_id wajib diisi.' };

  var sheet = getSheet(SHEET_NAMES.ROOMS);
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === roomId) {
      var nextStatus = String(data[i][9]).toLowerCase() === 'aktif' ? 'nonaktif' : 'aktif';
      sheet.getRange(i + 1, 10).setValue(nextStatus);
      writeLog(user.username, 'TOGGLE_ROOM_STATUS', roomId + ' -> ' + nextStatus);
      return { ok: true, status: nextStatus, data_version: bumpDataVersion() };
    }
  }
  return { ok: false, error: 'Ruangan tidak ditemukan.' };
}

function handleDeleteRoom(body) {
  var user = requireAuth(body.token, ['superadmin']);
  var roomId = String(body.room_id || '').trim();
  var sheet = getSheet(SHEET_NAMES.ROOMS);
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === roomId) {
      var name = data[i][1];
      sheet.deleteRow(i + 1);
      writeLog(user.username, 'DELETE_ROOM', roomId + ' - ' + name);
      return { ok: true, data_version: bumpDataVersion() };
    }
  }
  return { ok: false, error: 'Ruangan tidak ditemukan.' };
}

/**
 * Mengambil folder Google Drive dokumentasi resmi RuangHub berdasarkan ID folder di Config.gs.
 * Memverifikasi izin akses akun pemilik Apps Script (harus memiliki izin Editor).
 */
function getDocumentationDriveFolder() {
  if (!DRIVE_DOCUMENTATION_FOLDER_ID) {
    throw new Error('DRIVE_DOCUMENTATION_FOLDER_ID belum dikonfigurasi di Config.gs.');
  }
  try {
    var folder = DriveApp.getFolderById(DRIVE_DOCUMENTATION_FOLDER_ID);
    // Pastikan folder tidak berada di Trash dan dapat dibaca metadata-nya
    if (folder.isTrashed()) {
      throw new Error('Folder Google Drive dokumentasi berada di Trash.');
    }
    return folder;
  } catch (err) {
    throw new Error(
      'Gagal mengakses folder Google Drive dokumentasi (' +
        DRIVE_DOCUMENTATION_FOLDER_ID +
        '). Pastikan Anda sudah menjalankan authorizeDriveAccess() di Setup.gs dan akun Google pemilik Web App memiliki izin EDITOR pada folder tersebut. Detail: ' +
        err.message
    );
  }
}

/**
 * Memverifikasi status otorisasi & akses tulis Google Drive ke folder dokumentasi ruangan.
 */
function verifyDriveFolderAccess() {
  try {
    var folder = getDocumentationDriveFolder();
    var folderName = folder.getName();
    var accessLevel = '';
    try {
      var me = Session.getEffectiveUser().getEmail();
      if (me) {
        var perm = folder.getAccess(me);
        accessLevel = String(perm);
        if (
          perm !== DriveApp.Permission.OWNER &&
          perm !== DriveApp.Permission.EDIT &&
          perm !== DriveApp.Permission.ORGANIZER &&
          perm !== DriveApp.Permission.FILE_ORGANIZER
        ) {
          return {
            authorized: false,
            folder_id: DRIVE_DOCUMENTATION_FOLDER_ID,
            folder_url: DRIVE_DOCUMENTATION_FOLDER_URL,
            folder_name: folderName,
            error:
              'Akun ' +
              me +
              ' hanya memiliki izin "' +
              accessLevel +
              '" pada folder "' +
              folderName +
              '". Berikan izin EDITOR agar dokumentasi ruangan bisa diunggah.',
          };
        }
      }
    } catch (permErr) {
      // Pada Shared Drive atau domain tertentu getAccess bisa terbatas; tetap izinkan selama getFolderById sukses
    }

    return {
      authorized: true,
      folder_id: DRIVE_DOCUMENTATION_FOLDER_ID,
      folder_name: folderName,
      folder_url: folder.getUrl() || DRIVE_DOCUMENTATION_FOLDER_URL,
      access_level: accessLevel || 'AUTHORIZED',
    };
  } catch (err) {
    return {
      authorized: false,
      folder_id: DRIVE_DOCUMENTATION_FOLDER_ID,
      folder_url: DRIVE_DOCUMENTATION_FOLDER_URL,
      folder_name: '',
      error: err.message,
    };
  }
}

/**
 * Endpoint admin untuk mengecek status otorisasi Google Drive di halaman Kelola Ruangan.
 */
function handleCheckDriveAccess(body) {
  requireAuth(body.token, ['admin', 'superadmin']);
  var status = verifyDriveFolderAccess();
  return Object.assign({ ok: true }, status);
}

function getTkcDriveFolder() {
  if (!DRIVE_TKC_FOLDER_ID) {
    throw new Error('DRIVE_TKC_FOLDER_ID belum dikonfigurasi di Config.gs.');
  }
  try {
    var folder = DriveApp.getFolderById(DRIVE_TKC_FOLDER_ID);
    if (folder.isTrashed()) {
      throw new Error('Folder Google Drive dokumentasi TKC berada di Trash.');
    }
    return folder;
  } catch (err) {
    throw new Error(
      'Gagal mengakses folder Google Drive dokumentasi TKC (' +
        DRIVE_TKC_FOLDER_ID +
        '). Pastikan akun pemilik Web App memiliki izin EDITOR pada folder dokumentasi TKC tersebut. Detail: ' +
        err.message
    );
  }
}

function verifyTkcDriveFolderAccess() {
  try {
    var folder = getTkcDriveFolder();
    return {
      authorized: true,
      folder_id: DRIVE_TKC_FOLDER_ID,
      folder_name: folder.getName(),
      folder_url: folder.getUrl() || DRIVE_TKC_FOLDER_URL,
    };
  } catch (err) {
    return {
      authorized: false,
      folder_id: DRIVE_TKC_FOLDER_ID,
      folder_url: DRIVE_TKC_FOLDER_URL,
      folder_name: '',
      error: err.message,
    };
  }
}

function handleUploadRoomImage(body) {
  var category = String(body.category || 'room').toLowerCase(); // room | logo | avatar | tkc
  var allowedRoles =
    category === 'avatar' || category === 'tkc'
      ? ['admin', 'superadmin', 'tkc', 'ob']
      : ['admin', 'superadmin'];
  var user = requireAuth(body.token, allowedRoles);
  var base64Data = String(body.base64 || '');
  var mimeType = String(body.mime_type || 'image/jpeg');
  var rawName = sanitizeText(body.file_name || 'dokumentasi.jpg', 100);
  var roomName = sanitizeText(body.room_name || 'Ruangan', 60);

  if (!base64Data) {
    return { ok: false, error: 'Data gambar tidak boleh kosong.' };
  }
  if (['image/jpeg', 'image/png', 'image/webp'].indexOf(mimeType) === -1) {
    return { ok: false, error: 'Format gambar harus JPG, PNG, atau WEBP.' };
  }

  var cleaned = base64Data.indexOf(',') !== -1 ? base64Data.split(',')[1] : base64Data;
  var decoded = Utilities.base64Decode(cleaned);
  if (decoded.length > 4 * 1024 * 1024) {
    return { ok: false, error: 'Ukuran file gambar maksimal 4 MB.' };
  }

  // Dokumentasi TKC masuk ke folder khusus TKC; lainnya masuk ke folder dokumentasi ruangan resmi
  var isTkc = category === 'tkc';
  var folder = isTkc ? getTkcDriveFolder() : getDocumentationDriveFolder();
  var targetFolderId = isTkc ? DRIVE_TKC_FOLDER_ID : DRIVE_DOCUMENTATION_FOLDER_ID;
  var targetFolderUrl = isTkc ? DRIVE_TKC_FOLDER_URL : DRIVE_DOCUMENTATION_FOLDER_URL;

  var cleanRoom = roomName.replace(/[^a-zA-Z0-9\s-]/g, '').trim().replace(/\s+/g, '_') || 'Ruangan';
  var labelPrefix =
    category === 'logo'
      ? 'Logo_Web'
      : category === 'avatar'
      ? 'Profil_' + cleanKey(user.username)
      : isTkc
      ? 'TKC_' + cleanRoom
      : cleanRoom;
  var safeFileName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_');
  var stamp = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd_HHmmss');
  var finalFileName = (isTkc ? '' : 'RuangHub_') + labelPrefix + '_' + stamp + '_' + safeFileName;

  var blob = Utilities.newBlob(decoded, mimeType, finalFileName);
  var file = folder.createFile(blob);

  // Set akses lihat via link agar foto langsung tampil di RuangHub
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (shareErr) {
    Logger.log('Peringatan sharing file Drive: ' + shareErr.message);
  }

  var imageUrl = 'https://lh3.googleusercontent.com/d/' + file.getId();
  writeLog(
    user.username,
    category === 'logo'
      ? 'UPLOAD_WEB_LOGO'
      : category === 'avatar'
      ? 'UPLOAD_PROFILE_AVATAR'
      : isTkc
      ? 'UPLOAD_TKC_PHOTO'
      : 'UPLOAD_ROOM_IMAGE',
    finalFileName +
      ' -> Folder "' +
      folder.getName() +
      '" (' +
      targetFolderId +
      ') | File ID: ' +
      file.getId()
  );

  return {
    ok: true,
    url: imageUrl,
    drive_view_url: file.getUrl(),
    file_id: file.getId(),
    file_name: finalFileName,
    folder_name: folder.getName(),
    folder_url: folder.getUrl() || targetFolderUrl,
  };
}
