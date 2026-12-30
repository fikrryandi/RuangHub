/**
 * ============================================================================
 * RUANGHUB — Setup.gs
 * Pembuatan otomatis seluruh sheet, format kolom teks (anti-rusak tanggal/HP),
 * validasi data, akun awal, seed 5 ruangan, seed contoh booking, menu Spreadsheet,
 * serta fungsi diagnosa untuk memastikan backend siap menerima data.
 * ============================================================================
 */

/**
 * Otomatis menambahkan menu khusus "RuangHub" di toolbar atas Google Spreadsheet
 * setiap kali file Spreadsheet dibuka.
 */
function onOpen() {
  try {
    var ui = SpreadsheetApp.getUi();
    ui.createMenu('RuangHub')
      .addItem('1. Setup Database & Sheet Otomatis', 'setupRuangHub')
      .addItem('2. Otorisasi & Cek Folder Google Drive', 'authorizeDriveAccess')
      .addItem('3. Tambah 5 Ruangan Contoh (Seed)', 'seedSampleRoomsIfEmpty')
      .addItem('4. Tambah Contoh Booking Hari Ini', 'seedSampleBookings')
      .addSeparator()
      .addItem('Diagnosa Kesiapan Database & Drive', 'diagnoseRuangHub')
      .addItem('Bersihkan Cache & Sinkron Ulang', 'clearAllRuangHubCacheAndBump')
      .addToUi();
  } catch (e) {
    // Abaikan jika dijalankan di luar konteks UI Spreadsheet
  }
}

/**
 * FUNGSI UTAMA SETUP:
 * Jalankan fungsi ini PERTAMA KALI (dari menu RuangHub atau editor Apps Script)
 * untuk membuat seluruh 6 sheet, header, styling, format kolom, pengaturan awal,
 * akun superadmin/admin awal, dan 5 ruangan contoh.
 */
function setupRuangHub() {
  var ss = getSpreadsheet();

  // 1. Buat seluruh sheet, header, styling, lebar kolom & format Plain Text
  Object.keys(HEADERS).forEach(function (sheetName) {
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
    }

    var cols = HEADERS[sheetName];
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, cols.length).setValues([cols]);
    } else {
      // Pastikan baris header selalu konsisten dengan skema
      var existingHeaders = sheet.getRange(1, 1, 1, cols.length).getValues()[0];
      var mismatch = false;
      for (var c = 0; c < cols.length; c++) {
        if (String(existingHeaders[c]).trim() !== cols[c]) {
          mismatch = true;
          break;
        }
      }
      if (mismatch && sheet.getLastRow() === 1) {
        sheet.getRange(1, 1, 1, cols.length).setValues([cols]);
      }
    }

    styleSheetHeader(sheet, cols.length);
    applySheetColumnFormats(sheet, sheetName);
  });

  // 2. Hapus sheet bawaan "Sheet1" jika masih kosong dan bukan bagian dari RuangHub
  var defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && defaultSheet.getLastRow() === 0 && ss.getSheets().length > 1) {
    ss.deleteSheet(defaultSheet);
  }

  // 3. Isi pengaturan awal di sheet Settings
  var settingsSheet = ss.getSheetByName(SHEET_NAMES.SETTINGS);
  if (settingsSheet.getLastRow() <= 1) {
    var settingRows = Object.keys(DEFAULT_SETTINGS).map(function (k) {
      return [k, String(DEFAULT_SETTINGS[k])];
    });
    settingsSheet.getRange(2, 1, settingRows.length, 2).setNumberFormat('@').setValues(settingRows);
  }

  // 4. Buat akun awal Super Admin & Admin jika sheet Users masih kosong
  var usersSheet = ss.getSheetByName(SHEET_NAMES.USERS);
  if (usersSheet.getLastRow() <= 1) {
    var superHash = hashSecret('RuangHub#2026');
    var adminHash = hashSecret('AdminHub#2026');
    var tkcHash = hashSecret('TkcHub#2026');
    var initialUsers = [
      ['USR-001', 'Super Administrator', 'superadmin', superHash, 'superadmin', 'aktif', ''],
      ['USR-002', 'Admin Operasional', 'admin', adminHash, 'admin', 'aktif', ''],
      ['USR-003', 'Petugas TKC', 'tkc', tkcHash, 'tkc', 'aktif', ''],
    ];
    usersSheet.getRange(2, 1, initialUsers.length, HEADERS.Users.length).setValues(initialUsers);
    Logger.log('Akun awal berhasil dibuat:');
    Logger.log('  Super Admin -> username: superadmin | password: RuangHub#2026');
    Logger.log('  Admin       -> username: admin      | password: AdminHub#2026');
    Logger.log('  TKC         -> username: tkc        | password: TkcHub#2026');
  }

  // 5. Seed 5 ruangan contoh & 5 barang resepsionis contoh jika masih kosong
  seedSampleRoomsIfEmpty();
  seedSampleItemsIfEmpty();

  // 6. Inisialisasi data_version pada PropertiesService
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('data_version')) {
    props.setProperty('data_version', '1');
  }

  // 7. Cek & picu otorisasi akses folder Google Drive dokumentasi ruangan & TKC
  var driveStatus = verifyDriveFolderAccess();
  var tkcDriveStatus = verifyTkcDriveFolderAccess();
  if (driveStatus.authorized) {
    Logger.log('Google Drive terhubung ke folder dokumentasi: ' + driveStatus.folder_name + ' (' + driveStatus.folder_id + ')');
  } else {
    Logger.log('[PERINGATAN DRIVE RUANGAN] ' + driveStatus.error);
  }
  if (tkcDriveStatus.authorized) {
    Logger.log('Google Drive TKC terhubung ke folder: ' + tkcDriveStatus.folder_name + ' (' + tkcDriveStatus.folder_id + ')');
  } else {
    Logger.log('[PERINGATAN DRIVE TKC] ' + tkcDriveStatus.error);
  }

  clearAllRuangHubCache();
  writeLog(
    'system',
    'SETUP_RUANGHUB',
    'Inisialisasi sheet, pengaturan awal, akun, ruangan, & barang resepsionis selesai. Drive Ruangan: ' +
      (driveStatus.authorized ? 'OK' : 'ERROR') +
      ' | Drive TKC: ' +
      (tkcDriveStatus.authorized ? 'OK' : 'ERROR')
  );
  Logger.log('Setup RuangHub selesai 100%! Lanjutkan dengan Deploy > New deployment > Web app.');

  notifyUiIfAvailable(
    'Setup RuangHub Berhasil!',
    'Seluruh sheet (termasuk Items Barang Resepsionis), pengaturan awal, akun, dan data contoh berhasil disiapkan.\n\nStatus Google Drive Ruangan: ' +
      (driveStatus.authorized
        ? 'TERHUBUNG (' + driveStatus.folder_name + ')'
        : 'PERLU IZIN EDITOR (' + driveStatus.error + ')') +
      '\nStatus Google Drive TKC: ' +
      (tkcDriveStatus.authorized
        ? 'TERHUBUNG (' + tkcDriveStatus.folder_name + ')'
        : 'PERLU IZIN EDITOR (' + tkcDriveStatus.error + ')')
  );
}

/**
 * Jalankan fungsi ini dari editor Apps Script (atau menu RuangHub di Spreadsheet)
 * untuk memicu dialog Otorisasi Google Drive dan memastikan akun pemilik Web App
 * dapat menyimpan foto dokumentasi ruangan ke folder Drive yang ditentukan.
 */
function authorizeDriveAccess() {
  var status = verifyDriveFolderAccess();
  var tkcStatus = verifyTkcDriveFolderAccess();
  var lines = [];
  if (status.authorized) {
    lines.push('1. Folder Dokumentasi Ruangan: OK (' + status.folder_name + ') — ' + status.folder_url);
  } else {
    lines.push('1. Folder Dokumentasi Ruangan: GAGAL — ' + status.error);
  }
  if (tkcStatus.authorized) {
    lines.push('2. Folder Dokumentasi TKC: OK (' + tkcStatus.folder_name + ') — ' + tkcStatus.folder_url);
  } else {
    lines.push('2. Folder Dokumentasi TKC: GAGAL — ' + tkcStatus.error);
  }
  var msg = lines.join('\n\n');
  Logger.log(msg);
  notifyUiIfAvailable(
    status.authorized && tkcStatus.authorized
      ? 'Google Drive Terotorisasi (Ruangan & TKC)'
      : 'Periksa Izin Google Drive',
    msg
  );
  return { room_drive: status, tkc_drive: tkcStatus };
}

/**
 * Styling header & freeze baris pertama pada setiap sheet.
 */
function styleSheetHeader(sheet, colCount) {
  var headerRange = sheet.getRange(1, 1, 1, colCount);
  headerRange
    .setBackground('#0b172a')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setVerticalAlignment('middle');
  sheet.setFrozenRows(1);
  sheet.setRowHeight(1, 32);
}

/**
 * Mengatur format Plain Text (@) pada kolom penting agar Google Sheets tidak merusak
 * angka 0 di depan no_hp, format tanggal YYYY-MM-DD, maupun jam HH:mm.
 */
function applySheetColumnFormats(sheet, sheetName) {
  var maxRows = Math.max(sheet.getMaxRows(), 500);

  if (sheetName === SHEET_NAMES.BOOKINGS) {
    // Kolom teks penting: kode_booking (2), pin_checkout (3), no_hp (9), tanggal (10), jam_mulai (11), jam_selesai (12), jam_blokir_sampai (13), foto_ob (28), barang_pinjam (29)
    var textCols = [1, 2, 3, 4, 9, 10, 11, 12, 13, 15, 16, 17, 21, 22, 24, 27, 28, 29];
    textCols.forEach(function (colIdx) {
      sheet.getRange(2, colIdx, maxRows - 1, 1).setNumberFormat('@');
    });

    // Data validation dropdown untuk kolom status (kolom 15)
    var statusRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(VALID_STATUSES, true)
      .setAllowInvalid(false)
      .build();
    sheet.getRange(2, 15, maxRows - 1, 1).setDataValidation(statusRule);
  } else if (sheetName === SHEET_NAMES.ROOMS) {
    var roomStatusRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(['aktif', 'nonaktif'], true)
      .setAllowInvalid(false)
      .build();
    sheet.getRange(2, 10, maxRows - 1, 1).setDataValidation(roomStatusRule);
  } else if (sheetName === SHEET_NAMES.USERS) {
    var roleRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(VALID_ROLES, true)
      .setAllowInvalid(false)
      .build();
    var userStatusRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(['aktif', 'nonaktif'], true)
      .setAllowInvalid(false)
      .build();
    sheet.getRange(2, 5, maxRows - 1, 1).setDataValidation(roleRule);
    sheet.getRange(2, 6, maxRows - 1, 1).setDataValidation(userStatusRule);
  } else if (sheetName === SHEET_NAMES.SETTINGS) {
    sheet.getRange(2, 1, maxRows - 1, 2).setNumberFormat('@');
  } else if (sheetName === SHEET_NAMES.RECURRING) {
    applyRecurringSheetFormats(sheet);
  } else if (sheetName === SHEET_NAMES.ITEMS) {
    applyItemsSheetFormats(sheet);
  } else if (
    sheetName === SHEET_NAMES.CHAT_SESSIONS ||
    sheetName === SHEET_NAMES.CHAT_MESSAGES ||
    sheetName === SHEET_NAMES.CHAT_ADMINS
  ) {
    applyChatSheetFormats(sheet, sheetName);
  } else if (sheetName === SHEET_NAMES.PUSH_SUBSCRIPTIONS) {
    applyPushSheetFormats(sheet);
  }
}

/**
 * Mengisi 5 ruangan contoh hanya jika sheet Rooms belum berisi data.
 */
function seedSampleRoomsIfEmpty() {
  var sheet = getSheet(SHEET_NAMES.ROOMS);
  if (sheet.getLastRow() > 1) {
    Logger.log('Sheet Rooms sudah berisi data. Seed dilewati.');
    return;
  }
  seedSampleRooms();
}

/**
 * Data contoh (seed) 5 ruangan RuangHub dengan foto, susunan layout, fasilitas, dan aturan.
 */
function seedSampleRooms() {
  var sheet = getSheet(SHEET_NAMES.ROOMS);
  var sampleRooms = [
    [
      'RM-001',
      'Aula Nusantara Grand Hall',
      'Aula utama berdesain modern dengan pencahayaan hangat dan akustik prima. Ideal untuk seminar nasional, townhall perusahaan, konferensi, maupun acara komunitas berskala besar.',
      120,
      'Teater:120, Kelas:80, U-Shape:48, Meja Bundar:72',
      'Proyektor 4K, Sound System, Panggung Modular, AC Sentral, WiFi Gigabit, Mic Wireless, Podium, Layar LED',
      'https://images.unsplash.com/photo-1517457373958-b7bdd4587205?auto=format&fit=crop&w=1200&q=80, https://images.unsplash.com/photo-1505373877841-8d25f7d46678?auto=format&fit=crop&w=1200&q=80, https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1200&q=80',
      'Wajib menjaga kebersihan aula; Dilarang membawa makanan berkuah ke area panggung; Wajib melakukan checkout di sistem RuangHub segera setelah acara selesai; Penggunaan sound system maksimal 85 dB.',
      'Gratis (Internal) / Hubungi Admin',
      'aktif',
      'publik',
    ],
    [
      'RM-002',
      'Ruang Rapat Executive Garuda',
      'Ruang rapat eksklusif dengan meja konferensi kayu solid, kursi ergonomis kulit, dan sistem video conference beresolusi tinggi untuk rapat direksi maupun presentasi klien strategis.',
      20,
      'Boardroom:20, U-Shape:16, Teater:28',
      'Smart TV 85 Inch, Video Conference, Whiteboard Kaca, AC Inverter, WiFi Gigabit, Coffee & Tea Station, Stop Kontak Meja',
      'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1200&q=80, https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=1200&q=80, https://images.unsplash.com/photo-1577412647305-991150c7d163?auto=format&fit=crop&w=1200&q=80',
      'Harap rapikan kursi dan matikan perangkat Smart TV setelah selesai; Dilarang merokok atau vape di dalam ruangan; Wajib checkout tepat waktu agar jadwal berikutnya tidak terganggu.',
      'Gratis',
      'aktif',
      'publik',
    ],
    [
      'RM-003',
      'Ruang Pelatihan Cendrawasih',
      'Ruang pelatihan nyaman dengan konfigurasi meja fleksibel, pencahayaan natural, dan stop kontak di setiap baris meja untuk mendukung pelatihan intensif dan sertifikasi.',
      45,
      'Kelas:45, Teater:60, U-Shape:30, Meja Bundar:36',
      'Proyektor HD, Layar Dual, Flipchart, Whiteboard, AC Sentral, WiFi Cepat, Mic Wireless, Stop Kontak Meja',
      'https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&w=1200&q=80, https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&w=1200&q=80',
      'Kembalikan tata letak meja sesuai kondisi awal bila diubah; Hapus papan tulis setelah pelatihan; Pastikan seluruh peserta meninggalkan ruangan sebelum melakukan checkout.',
      'Gratis',
      'aktif',
      'publik',
    ],
    [
      'RM-004',
      'Ruang Workshop & Kreatif Merapi',
      'Ruang kolaboratif penuh inspirasi yang dirancang khusus untuk design thinking, hackathon internal, workshop interaktif, dan sesi brainstorming lintas tim.',
      30,
      'Meja Bundar:30, Kelas:28, U-Shape:22, Teater:40',
      'Interactive Smart Board, Whiteboard Modular, WiFi Gigabit, AC Inverter, Bean Bag Corner, Sound System Mini, Stop Kontak Meja',
      'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=1200&q=80, https://images.unsplash.com/photo-1531973576160-7125cd663d86?auto=format&fit=crop&w=1200&q=80',
      'Dilarang menempelkan selotip kuat pada dinding cat (gunakan papan modular yang tersedia); Buang sampah pada tempat yang disediakan; Lakukan checkout setelah selesai.',
      'Gratis',
      'aktif',
      'publik',
    ],
    [
      'RM-005',
      'Ruang Diskusi Privat Bromo',
      'Ruang rapat kompak dan kedap suara yang cocok untuk diskusi tim kecil, wawancara kandidat, konsultasi, ataupun rapat daring yang membutuhkan fokus tinggi.',
      10,
      'Boardroom:10, U-Shape:8',
      'TV 55 Inch Wireless Cast, Video Conference, Kedap Suara, Whiteboard Kaca, WiFi Cepat, AC Inverter',
      'https://images.unsplash.com/photo-1556761175-5973dc0f32e7?auto=format&fit=crop&w=1200&q=80, https://images.unsplash.com/photo-1604328698692-f76ea9498e76?auto=format&fit=crop&w=1200&q=80',
      'Jaga ketenangan area koridor sekitar ruangan; Dilarang membawa makanan beraroma menyengat; Wajib tekan tombol Checkout pada halaman Cek Status saat selesai.',
      'Gratis',
      'aktif',
      'publik',
    ],
  ];

  sheet
    .getRange(sheet.getLastRow() + 1, 1, sampleRooms.length, HEADERS.Rooms.length)
    .setValues(sampleRooms);
  bumpDataVersion();
  Logger.log('5 ruangan contoh berhasil ditambahkan ke sheet Rooms.');
}

/**
 * OPSIONAL: Mengisi 2 contoh data booking untuk hari ini agar tampilan publik,
 * halaman Cek Status, dan panel Admin dapat langsung diuji secara live.
 * PIN contoh untuk kedua booking adalah: 123456
 */
function seedSampleBookings() {
  var sheet = getSheet(SHEET_NAMES.BOOKINGS);
  var now = new Date();
  var todayStr = formatWibDate(now);
  var nowIso = now.toISOString();
  var samplePinHash = hashSecret('123456');

  var rows = [
    [
      'BK-DEMO001',
      'RH-DEMO-001',
      samplePinHash,
      'RM-002',
      'Rina Kusuma',
      'Divisi General Affair',
      'Rapat',
      'Rapat koordinasi operasional mingguan',
      '081234567890',
      todayStr,
      '09:00',
      '11:00',
      '11:30',
      12,
      'approved',
      '',
      '',
      '',
      'Data contoh (PIN Checkout: 123456)',
      'admin',
      nowIso,
      nowIso,
      'Siapkan air mineral 12 botol, kopi & teh, serta nyalakan AC 15 menit sebelum mulai.',
      'belum',
      '',
      '',
      '',
      '',
      '[]',
      0,
    ],
    [
      'BK-DEMO002',
      'RH-DEMO-002',
      samplePinHash,
      'RM-003',
      'Andi Pratama',
      'Departemen HR & Training',
      'Pelatihan',
      'Onboarding karyawan baru batch Q4',
      '085611223344',
      todayStr,
      '13:00',
      '15:00',
      '15:30',
      25,
      'pending',
      '',
      '',
      '',
      'Data contoh (PIN Checkout: 123456)',
      'public',
      nowIso,
      nowIso,
      'Siapkan proyektor, flipchart, dan 2 mic wireless.',
      'belum',
      '',
      '',
      '',
      '',
      '[]',
      0,
    ],
  ];

  var startRow = sheet.getLastRow() + 1;
  var range = sheet.getRange(startRow, 1, rows.length, HEADERS.Bookings.length);
  range.setNumberFormat('@');
  range.setValues(rows);

  writeLog('system', 'SEED_BOOKINGS', '2 contoh booking demo ditambahkan (kode RH-DEMO-001 & RH-DEMO-002, PIN 123456).');
  bumpDataVersion();

  notifyUiIfAvailable(
    'Contoh Booking Ditambahkan',
    'Kode: RH-DEMO-001 (Disetujui) & RH-DEMO-002 (Pending). PIN Checkout untuk uji coba: 123456.'
  );
}

/**
 * Fungsi diagnosa cepat untuk memverifikasi seluruh 6 sheet, header, akun, dan koneksi API.
 */
function diagnoseRuangHub() {
  var ss = getSpreadsheet();
  var report = [];
  var allOk = true;

  Object.keys(HEADERS).forEach(function (sheetName) {
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      allOk = false;
      report.push('[ERROR] Sheet "' + sheetName + '" tidak ditemukan! Jalankan setupRuangHub().');
      return;
    }
    var rowCount = Math.max(0, sheet.getLastRow() - 1);
    var headerCount = sheet.getLastColumn();
    var expectedCols = HEADERS[sheetName].length;
    if (headerCount < expectedCols) {
      allOk = false;
      report.push(
        '[WARN] Sheet "' + sheetName + '" hanya memiliki ' + headerCount + '/' + expectedCols + ' kolom.'
      );
    } else {
      report.push('[OK] Sheet "' + sheetName + '" siap (' + rowCount + ' baris data).');
    }
  });

  var driveCheck = verifyDriveFolderAccess();
  if (driveCheck.authorized) {
    report.push(
      '[OK] Google Drive Dokumentasi Ruangan terhubung: "' +
        driveCheck.folder_name +
        '" (' +
        driveCheck.folder_id +
        ')'
    );
  } else {
    allOk = false;
    report.push('[ERROR] Google Drive Dokumentasi Ruangan: ' + driveCheck.error);
  }

  var tkcDriveCheck = verifyTkcDriveFolderAccess();
  if (tkcDriveCheck.authorized) {
    report.push(
      '[OK] Google Drive Dokumentasi TKC terhubung: "' +
        tkcDriveCheck.folder_name +
        '" (' +
        tkcDriveCheck.folder_id +
        ')'
    );
  } else {
    allOk = false;
    report.push('[ERROR] Google Drive Dokumentasi TKC: ' + tkcDriveCheck.error);
  }

  report.push('Data Version saat ini: ' + getDataVersion());
  report.push('Waktu Server (WIB): ' + formatWibDate(new Date()) + ' ' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'HH:mm:ss') + ' WIB');

  var summary = report.join('\n');
  Logger.log(summary);
  notifyUiIfAvailable(
    allOk ? 'Diagnosa RuangHub: Semua Siap!' : 'Diagnosa RuangHub: Perlu Perbaikan',
    summary
  );
  return { ok: allOk, report: report };
}

function clearAllRuangHubCacheAndBump() {
  clearAllRuangHubCache();
  var ver = bumpDataVersion();
  notifyUiIfAvailable('Cache Dibersihkan', 'Cache server telah dibersihkan. Versi data baru: v' + ver);
}

function notifyUiIfAvailable(title, message) {
  try {
    SpreadsheetApp.getUi().alert(title, message, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    // Dijalankan dari editor Apps Script (tanpa UI Spreadsheet), cukup tulis di Logger
  }
}
