/**
 * ============================================================================
 * RUANGHUB — ChatService.gs
 * Layanan LIVE CHAT REALTIME antara Pegawai (publik, tanpa login) dan
 * Admin Resepsionis (terautentikasi) menggunakan Google Sheets + Apps Script.
 *
 * Fitur & Keamanan:
 * - Sheet khusus: CHAT_SESSIONS, CHAT_MESSAGES, CHAT_ADMINS (tidak menyentuh sheet booking)
 * - Token sesi pegawai acak aman -> disimpan sebagai hash SHA-256 + salt (bukan plaintext)
 * - Pembatasan akses ketat per Chat_ID (pegawai hanya bisa membaca & mengirim di sesinya sendiri)
 * - Autentikasi admin via requireAuth(token, ['admin', 'superadmin'])
 * - LockService untuk cegah benturan penulisan (race condition)
 * - Idempotensi pesan via Client_Message_ID untuk mencegah duplikasi pesan
 * - Delta / incremental polling berdasarkan after_timestamp / after_message_id + CacheService
 * - Rate limit pengiriman pesan & sanitasi anti-XSS + anti-formula injection
 * - Tracking online/offline multi-admin resepsionis & indikator mengetik
 * ============================================================================
 */

var CHAT_SESSION_TEXT_COLS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
var CHAT_MESSAGE_TEXT_COLS = [1, 2, 3, 4, 5, 6, 7, 8];
var CHAT_ADMIN_TEXT_COLS = [1, 2, 3, 4, 5, 6, 7, 8];
var ADMIN_ONLINE_TTL_MS = 90 * 1000; // Otomatis dianggap offline bila tidak heartbeat > 90 detik
var ADMIN_TYPING_TTL_MS = 8 * 1000; // Indikator mengetik aktif selama 8 detik

// ============================================================================
// INISIALISASI SHEET CHAT & VERSIONING TERPISAH (HEMAT KUOTA)
// ============================================================================

function ensureChatSheets() {
  var ss = getSpreadsheet();
  var chatSheetNames = [
    SHEET_NAMES.CHAT_SESSIONS,
    SHEET_NAMES.CHAT_MESSAGES,
    SHEET_NAMES.CHAT_ADMINS,
  ];
  var map = {};
  for (var i = 0; i < chatSheetNames.length; i++) {
    var name = chatSheetNames[i];
    var sheet = ss.getSheetByName(name);
    var cols = HEADERS[name];
    if (!sheet) {
      sheet = ss.insertSheet(name);
      sheet.getRange(1, 1, 1, cols.length).setValues([cols]);
      styleSheetHeader(sheet, cols.length);
      applyChatSheetFormats(sheet, name);
    } else if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, cols.length).setValues([cols]);
      styleSheetHeader(sheet, cols.length);
      applyChatSheetFormats(sheet, name);
    }
    map[name] = sheet;
  }
  return map;
}

function applyChatSheetFormats(sheet, sheetName) {
  var maxRows = Math.max(sheet.getMaxRows(), 300);
  var colCount = HEADERS[sheetName].length;
  sheet.getRange(2, 1, maxRows - 1, colCount).setNumberFormat('@');

  if (sheetName === SHEET_NAMES.CHAT_SESSIONS) {
    var statusRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(VALID_CHAT_STATUSES, true)
      .setAllowInvalid(false)
      .build();
    sheet.getRange(2, 9, maxRows - 1, 1).setDataValidation(statusRule);
  }
}

function getChatVersion() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('ruanghub_chat_version');
  if (cached) return Number(cached);
  var props = PropertiesService.getScriptProperties();
  var ver = Number(props.getProperty('chat_version') || '1');
  cache.put('ruanghub_chat_version', String(ver), 300);
  return ver;
}

function bumpChatVersion() {
  var props = PropertiesService.getScriptProperties();
  var current = Number(props.getProperty('chat_version') || '1');
  var next = current + 1;
  props.setProperty('chat_version', String(next));
  CacheService.getScriptCache().put('ruanghub_chat_version', String(next), 300);
  return next;
}

/**
 * Sanitasi pesan chat agar aman dari XSS, script tag, kontrol karakter, dan formula injection Sheets.
 */
function sanitizeChatMessage(str, maxLen) {
  var raw = String(str || '')
    .replace(/<\s*\/?\s*(script|style|iframe|object|embed)[^>]*>/gi, '')
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  if (maxLen && raw.length > maxLen) {
    raw = raw.slice(0, maxLen);
  }
  return raw;
}

function unescapeSheetFormula(val) {
  var s = String(val || '');
  if (s.charAt(0) === "'" && /^[=+\-@]/.test(s.charAt(1))) {
    return s.slice(1);
  }
  return s;
}

function generateSecureSessionToken() {
  var raw = Utilities.getUuid() + ':' + Utilities.getUuid() + ':' + new Date().getTime();
  return computeSha256Hex(raw);
}

function generateChatId() {
  var datePart = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd');
  var randPart = Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase();
  return 'CHT-' + datePart + '-' + randPart;
}

function generateMessageId() {
  return 'MSG-' + new Date().getTime().toString(36).toUpperCase() + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
}

// ============================================================================
// REPOSITORY INTERNAL (TERCACHE PER CHAT_VERSION AGAR HEMAT KUOTA)
// ============================================================================

function getAllChatSessionsRaw() {
  var ver = getChatVersion();
  var key = 'chat_sessions_v_' + ver;
  var cached = getCachedJson(key);
  if (cached) return cached;

  var sheets = ensureChatSheets();
  var rows = readSheetObjects(sheets[SHEET_NAMES.CHAT_SESSIONS], HEADERS.CHAT_SESSIONS).map(
    function (s) {
      s.Nama = unescapeSheetFormula(s.Nama);
      s.Departemen = unescapeSheetFormula(s.Departemen);
      s.Booking_ID = unescapeSheetFormula(s.Booking_ID);
      s.Last_Message = unescapeSheetFormula(s.Last_Message);
      s.Assigned_Admin = unescapeSheetFormula(s.Assigned_Admin);
      return s;
    }
  );
  putCachedJson(key, rows, 60);
  return rows;
}

function getAllChatMessagesRaw() {
  var ver = getChatVersion();
  var key = 'chat_messages_v_' + ver;
  var cached = getCachedJson(key);
  if (cached) return cached;

  var sheets = ensureChatSheets();
  var rows = readSheetObjects(sheets[SHEET_NAMES.CHAT_MESSAGES], HEADERS.CHAT_MESSAGES).map(
    function (m) {
      m.Message = unescapeSheetFormula(m.Message);
      m.Sender_ID = unescapeSheetFormula(m.Sender_ID);
      return m;
    }
  );
  putCachedJson(key, rows, 45);
  return rows;
}

function sanitizeSessionForClient(s) {
  return {
    chat_id: s.Chat_ID,
    nama: s.Nama,
    departemen: s.Departemen,
    booking_id: s.Booking_ID || '',
    created_at: s.Created_At,
    last_message: s.Last_Message || '',
    last_message_at: s.Last_Message_At || s.Created_At,
    status: s.Status || 'baru',
    assigned_admin: s.Assigned_Admin || '',
    closed_at: s.Closed_At || '',
  };
}

function formatMessageForClient(m) {
  return {
    message_id: m.Message_ID,
    chat_id: m.Chat_ID,
    sender: m.Sender,
    sender_id: m.Sender_ID,
    message: m.Message,
    timestamp: m.Timestamp,
    read_status: m.Read_Status || 'terkirim',
    client_message_id: m.Client_Message_ID || '',
  };
}

/**
 * Validasi akses chat:
 * - Mode Admin: validasi token sesi admin/superadmin via requireAuth (identitas diambil dari server)
 * - Mode Pegawai: wajib cocokkan Chat_ID + session_token terhadap Session_Token_Hash di Google Sheets
 */
function resolveChatActor(body, requireAdminOnly) {
  var adminToken = String(body.token || '').trim();
  if (adminToken) {
    var adminUser = verifySessionToken(adminToken);
    if (adminUser && (adminUser.role === 'admin' || adminUser.role === 'superadmin')) {
      return {
        isAdmin: true,
        admin: adminUser,
        chatId: String(body.chat_id || '').trim(),
      };
    }
    if (requireAdminOnly) {
      throw new Error('UNAUTHORIZED: Akses ditolak. Silakan login sebagai Admin Resepsionis.');
    }
  }

  if (requireAdminOnly) {
    throw new Error('UNAUTHORIZED: Token admin diperlukan untuk mengakses dashboard Live Chat.');
  }

  var chatId = String(body.chat_id || '').trim();
  var sessionToken = String(body.session_token || '').trim();
  if (!chatId || !sessionToken) {
    throw new Error('UNAUTHORIZED: Sesi chat tidak valid. Mulai sesi chat baru terlebih dahulu.');
  }

  var sessions = getAllChatSessionsRaw();
  var target = null;
  for (var i = 0; i < sessions.length; i++) {
    if (sessions[i].Chat_ID === chatId) {
      target = sessions[i];
      break;
    }
  }
  if (!target || !verifySecret(sessionToken, target.Session_Token_Hash)) {
    throw new Error('UNAUTHORIZED: Token sesi chat tidak cocok atau percakapan tidak ditemukan.');
  }

  return {
    isAdmin: false,
    session: target,
    chatId: chatId,
  };
}

function findChatSessionRowById(sheet, chatId) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return null;
  var values = sheet.getRange(2, 1, lastRow - 1, HEADERS.CHAT_SESSIONS.length).getValues();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]) === String(chatId)) {
      var obj = {};
      for (var c = 0; c < HEADERS.CHAT_SESSIONS.length; c++) {
        obj[HEADERS.CHAT_SESSIONS[c]] =
          values[i][c] instanceof Date ? values[i][c].toISOString() : String(values[i][c] || '');
      }
      return { rowIndex: i + 2, row: values[i], session: obj };
    }
  }
  return null;
}

// ============================================================================
// 1. createChatSession() — Pegawai memulai sesi chat baru (tanpa login)
// ============================================================================

function createChatSession(body) {
  var nama = sanitizeChatMessage(body.nama, 100);
  var departemen = sanitizeChatMessage(body.departemen, 120);
  var bookingId = sanitizeChatMessage(body.booking_id || '', 40).toUpperCase();

  if (!nama || nama.length < 2) {
    return { ok: false, error: 'Nama pegawai wajib diisi (minimal 2 karakter).' };
  }
  if (!departemen || departemen.length < 2) {
    return { ok: false, error: 'Departemen / asal divisi wajib diisi.' };
  }

  var rlKey = 'rl_chat_create_' + cleanKey(nama + '_' + departemen);
  checkRateLimit(
    rlKey,
    10,
    600,
    'Terlalu banyak sesi chat dibuat dalam waktu singkat. Coba lagi beberapa menit lagi.'
  );

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { ok: false, error: 'Server sibuk memproses permintaan. Silakan coba sesaat lagi.' };
  }

  try {
    var sheets = ensureChatSheets();
    var sessSheet = sheets[SHEET_NAMES.CHAT_SESSIONS];
    var msgSheet = sheets[SHEET_NAMES.CHAT_MESSAGES];

    var chatId = generateChatId();
    var rawToken = generateSecureSessionToken();
    var tokenHash = hashSecret(rawToken);
    var nowIso = new Date().toISOString();

    var welcomeText =
      'Halo ' +
      nama +
      '! Selamat datang di Live Chat Resepsionis Booking Room. Silakan tulis pertanyaan atau kebutuhan ruangan Anda, admin kami akan segera membantu.';
    var welcomeMsgId = generateMessageId();

    appendSafeRow(
      sessSheet,
      [
        chatId,
        tokenHash,
        escapeFormula(nama),
        escapeFormula(departemen),
        escapeFormula(bookingId),
        nowIso,
        escapeFormula(welcomeText),
        nowIso,
        'baru',
        '',
        '',
      ],
      CHAT_SESSION_TEXT_COLS
    );

    appendSafeRow(
      msgSheet,
      [
        welcomeMsgId,
        chatId,
        'system',
        'Resepsionis System',
        escapeFormula(welcomeText),
        nowIso,
        'dibaca',
        'SYS-WELCOME-' + chatId,
      ],
      CHAT_MESSAGE_TEXT_COLS
    );

    recordRateLimitHit(rlKey, 600);
    var newVer = bumpChatVersion();
    writeLog(
      'public:' + nama,
      'CHAT_CREATE_SESSION',
      chatId + ' | ' + nama + ' (' + departemen + ')' + (bookingId ? ' | Booking: ' + bookingId : '')
    );

    return {
      ok: true,
      chat_version: newVer,
      chat_id: chatId,
      session_token: rawToken, // Hanya dikirim sekali saat pembuatan sesi; di DB tersimpan hash-nya
      session: {
        chat_id: chatId,
        nama: nama,
        departemen: departemen,
        booking_id: bookingId,
        created_at: nowIso,
        last_message: welcomeText,
        last_message_at: nowIso,
        status: 'baru',
        assigned_admin: '',
        closed_at: '',
      },
      messages: [
        {
          message_id: welcomeMsgId,
          chat_id: chatId,
          sender: 'system',
          sender_id: 'Resepsionis System',
          message: welcomeText,
          timestamp: nowIso,
          read_status: 'dibaca',
          client_message_id: 'SYS-WELCOME-' + chatId,
        },
      ],
      admin_presence: getAdminPresenceInternal(chatId),
      server_time: nowIso,
    };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// 2. sendChatMessage() — Kirim pesan teks (Pegawai / Admin) + Idempotensi
// ============================================================================

function sendChatMessage(body) {
  var actor = resolveChatActor(body, false);
  var chatId = actor.chatId;
  var messageText = sanitizeChatMessage(body.message, 1000);
  var clientMsgId = sanitizeChatMessage(body.client_message_id || '', 80);

  if (!chatId) {
    return { ok: false, error: 'Chat_ID wajib diisi.' };
  }
  if (!messageText) {
    return { ok: false, error: 'Pesan tidak boleh kosong.' };
  }
  if (!clientMsgId) {
    clientMsgId = 'AUTO-' + Utilities.getUuid();
  }

  // Rate limit anti-spam (khusus pegawai maks 25 pesan / menit per sesi)
  if (!actor.isAdmin) {
    var msgRlKey = 'rl_chat_msg_' + cleanKey(chatId);
    checkRateLimit(
      msgRlKey,
      25,
      60,
      'Pengiriman pesan terlalu cepat. Mohon tunggu beberapa detik sebelum mengirim lagi.'
    );
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { ok: false, error: 'Server sibuk mengirim pesan lain. Silakan coba sesaat lagi.' };
  }

  try {
    var sheets = ensureChatSheets();
    var sessSheet = sheets[SHEET_NAMES.CHAT_SESSIONS];
    var msgSheet = sheets[SHEET_NAMES.CHAT_MESSAGES];

    var found = findChatSessionRowById(sessSheet, chatId);
    if (!found) {
      return { ok: false, error: 'Percakapan tidak ditemukan.' };
    }
    var sess = found.session;
    if (sess.Status === 'selesai') {
      return {
        ok: false,
        code: 'CHAT_CLOSED',
        error: 'Percakapan ini telah ditutup. Silakan mulai sesi chat baru bila masih ada pertanyaan.',
      };
    }

    // Cek idempotensi berdasarkan Client_Message_ID agar pesan tidak pernah duplikat
    var existingLastRow = msgSheet.getLastRow();
    if (existingLastRow > 1) {
      var checkStart = Math.max(2, existingLastRow - 100);
      var recentRows = msgSheet
        .getRange(checkStart, 1, existingLastRow - checkStart + 1, HEADERS.CHAT_MESSAGES.length)
        .getValues();
      for (var r = recentRows.length - 1; r >= 0; r--) {
        if (
          String(recentRows[r][1]) === chatId &&
          String(recentRows[r][7]) === clientMsgId
        ) {
          var dupTimestamp =
            recentRows[r][5] instanceof Date
              ? recentRows[r][5].toISOString()
              : String(recentRows[r][5] || '');
          return {
            ok: true,
            duplicate: true,
            chat_version: getChatVersion(),
            message: {
              message_id: String(recentRows[r][0]),
              chat_id: chatId,
              sender: String(recentRows[r][2]),
              sender_id: unescapeSheetFormula(recentRows[r][3]),
              message: unescapeSheetFormula(recentRows[r][4]),
              timestamp: dupTimestamp,
              read_status: String(recentRows[r][6] || 'terkirim'),
              client_message_id: clientMsgId,
            },
            session: sanitizeSessionForClient(sess),
          };
        }
      }
    }

    var nowIso = new Date().toISOString();
    var msgId = generateMessageId();
    var senderRole = actor.isAdmin ? 'admin' : 'pegawai';
    var senderId = actor.isAdmin
      ? actor.admin.nama + ' (@' + actor.admin.username + ')'
      : unescapeSheetFormula(sess.Nama);

    appendSafeRow(
      msgSheet,
      [
        msgId,
        chatId,
        senderRole,
        escapeFormula(senderId),
        escapeFormula(messageText),
        nowIso,
        'terkirim',
        clientMsgId,
      ],
      CHAT_MESSAGE_TEXT_COLS
    );

    // Update metadata sesi di CHAT_SESSIONS
    var nextStatus = sess.Status || 'baru';
    var nextAssigned = unescapeSheetFormula(sess.Assigned_Admin || '');
    if (actor.isAdmin) {
      if (nextStatus === 'baru') {
        nextStatus = 'sedang_dilayani';
      }
      if (!nextAssigned) {
        nextAssigned = actor.admin.nama;
      }
      // Hentikan indikator mengetik admin setelah pesan terkirim
      setAdminTypingInCache(actor.admin.id, '');
    }

    var previewText = messageText.length > 140 ? messageText.slice(0, 140) + '...' : messageText;
    var updatedRow = found.row.slice();
    updatedRow[6] = escapeFormula(previewText); // Last_Message
    updatedRow[7] = nowIso; // Last_Message_At
    updatedRow[8] = nextStatus; // Status
    updatedRow[9] = escapeFormula(nextAssigned); // Assigned_Admin
    sessSheet
      .getRange(found.rowIndex, 1, 1, HEADERS.CHAT_SESSIONS.length)
      .setNumberFormat('@')
      .setValues([updatedRow]);

    if (!actor.isAdmin) {
      recordRateLimitHit('rl_chat_msg_' + cleanKey(chatId), 60);
    }

    var newVer = bumpChatVersion();

    return {
      ok: true,
      duplicate: false,
      chat_version: newVer,
      message: {
        message_id: msgId,
        chat_id: chatId,
        sender: senderRole,
        sender_id: senderId,
        message: messageText,
        timestamp: nowIso,
        read_status: 'terkirim',
        client_message_id: clientMsgId,
      },
      session: {
        chat_id: chatId,
        nama: unescapeSheetFormula(sess.Nama),
        departemen: unescapeSheetFormula(sess.Departemen),
        booking_id: unescapeSheetFormula(sess.Booking_ID || ''),
        created_at: sess.Created_At,
        last_message: previewText,
        last_message_at: nowIso,
        status: nextStatus,
        assigned_admin: nextAssigned,
        closed_at: sess.Closed_At || '',
      },
      server_time: nowIso,
    };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// 3. getChatMessages() — Ambil pesan incremental (hanya yang lebih baru)
// ============================================================================

function getChatMessages(body) {
  var actor = resolveChatActor(body, false);
  var chatId = actor.chatId;
  if (!chatId) {
    return { ok: false, error: 'Chat_ID wajib diisi.' };
  }

  var afterTimestamp = String(body.after_timestamp || '').trim();
  var afterMessageId = String(body.after_message_id || '').trim();
  var includeReadSync = body.include_read_sync !== false;
  var limit = Math.min(100, Math.max(10, Number(body.limit || 60)));

  var sessions = getAllChatSessionsRaw();
  var sessionObj = null;
  for (var i = 0; i < sessions.length; i++) {
    if (sessions[i].Chat_ID === chatId) {
      sessionObj = sessions[i];
      break;
    }
  }
  if (!sessionObj) {
    return { ok: false, error: 'Percakapan tidak ditemukan.' };
  }

  var allMessages = getAllChatMessagesRaw().filter(function (m) {
    return m.Chat_ID === chatId;
  });

  // Urutkan kronologis
  allMessages.sort(function (a, b) {
    return String(a.Timestamp).localeCompare(String(b.Timestamp));
  });

  // Hitung pesan belum dibaca untuk sisi pemanggil & daftar ID pesan yang sudah dibaca lawan bicara
  var unreadFromOther = 0;
  var readOwnMessageIds = [];
  var otherSender = actor.isAdmin ? 'pegawai' : 'admin';
  var ownSender = actor.isAdmin ? 'admin' : 'pegawai';

  for (var k = 0; k < allMessages.length; k++) {
    var msg = allMessages[k];
    if (msg.Sender === otherSender && msg.Read_Status !== 'dibaca') {
      unreadFromOther++;
    }
    if (includeReadSync && msg.Sender === ownSender && msg.Read_Status === 'dibaca') {
      readOwnMessageIds.push(msg.Message_ID);
    }
  }

  // Ambil hanya pesan yang lebih baru dari after_message_id / after_timestamp (delta polling)
  var filtered = allMessages;
  if (afterMessageId) {
    var anchorIdx = -1;
    for (var idx = allMessages.length - 1; idx >= 0; idx--) {
      if (allMessages[idx].Message_ID === afterMessageId) {
        anchorIdx = idx;
        break;
      }
    }
    if (anchorIdx !== -1) {
      filtered = allMessages.slice(anchorIdx + 1);
    } else if (afterTimestamp) {
      filtered = allMessages.filter(function (m) {
        return String(m.Timestamp) > afterTimestamp;
      });
    }
  } else if (afterTimestamp) {
    filtered = allMessages.filter(function (m) {
      return String(m.Timestamp) > afterTimestamp;
    });
  } else if (allMessages.length > limit) {
    filtered = allMessages.slice(allMessages.length - limit);
  }

  if (filtered.length > limit) {
    filtered = filtered.slice(0, limit);
  }

  return {
    ok: true,
    chat_version: getChatVersion(),
    server_time: new Date().toISOString(),
    session: sanitizeSessionForClient(sessionObj),
    messages: filtered.map(formatMessageForClient),
    total_messages: allMessages.length,
    unread_count: unreadFromOther,
    read_message_ids: readOwnMessageIds,
    admin_presence: getAdminPresenceInternal(chatId),
  };
}

// ============================================================================
// 4. getChatSessions() — Dashboard daftar percakapan & ringkasan Admin
// ============================================================================

function getChatSessions(body) {
  var actor = resolveChatActor(body, true);
  var search = String(body.search || '').trim().toLowerCase();
  var statusFilter = String(body.status || '').trim().toLowerCase();

  var allSessions = getAllChatSessionsRaw();
  var allMessages = getAllChatMessagesRaw();

  // Hitung pesan pegawai yang belum dibaca per Chat_ID
  var unreadByChat = {};
  var msgCountByChat = {};
  for (var i = 0; i < allMessages.length; i++) {
    var m = allMessages[i];
    msgCountByChat[m.Chat_ID] = (msgCountByChat[m.Chat_ID] || 0) + 1;
    if (m.Sender === 'pegawai' && m.Read_Status !== 'dibaca') {
      unreadByChat[m.Chat_ID] = (unreadByChat[m.Chat_ID] || 0) + 1;
    }
  }

  var summary = {
    total: allSessions.length,
    baru: 0,
    belum_dibaca: 0,
    total_unread_messages: 0,
    sedang_dilayani: 0,
    selesai: 0,
  };

  var enriched = allSessions.map(function (s) {
    var unreadCount = unreadByChat[s.Chat_ID] || 0;
    var st = String(s.Status || 'baru').toLowerCase();
    if (st === 'baru') summary.baru++;
    else if (st === 'sedang_dilayani') summary.sedang_dilayani++;
    else if (st === 'selesai') summary.selesai++;

    if (unreadCount > 0 && st !== 'selesai') {
      summary.belum_dibaca++;
      summary.total_unread_messages += unreadCount;
    }

    var clean = sanitizeSessionForClient(s);
    clean.unread_count = unreadCount;
    clean.message_count = msgCountByChat[s.Chat_ID] || 0;
    return clean;
  });

  // Urutkan: belum selesai + belum dibaca di atas, lalu waktu pesan terakhir terbaru
  enriched.sort(function (a, b) {
    var aClosed = a.status === 'selesai' ? 1 : 0;
    var bClosed = b.status === 'selesai' ? 1 : 0;
    if (aClosed !== bClosed) return aClosed - bClosed;
    return String(b.last_message_at || b.created_at).localeCompare(
      String(a.last_message_at || a.created_at)
    );
  });

  var filtered = enriched.filter(function (item) {
    if (statusFilter && statusFilter !== 'all') {
      if (statusFilter === 'belum_dibaca') {
        if (item.unread_count <= 0 || item.status === 'selesai') return false;
      } else if (item.status !== statusFilter) {
        return false;
      }
    }
    if (search) {
      var hay = (
        item.nama +
        ' ' +
        item.departemen +
        ' ' +
        item.booking_id +
        ' ' +
        item.chat_id +
        ' ' +
        item.last_message
      ).toLowerCase();
      if (hay.indexOf(search) === -1) return false;
    }
    return true;
  });

  return {
    ok: true,
    chat_version: getChatVersion(),
    server_time: new Date().toISOString(),
    summary: summary,
    sessions: filtered,
    admin_presence: getAdminPresenceInternal(''),
    current_admin: {
      id: actor.admin.id,
      nama: actor.admin.nama,
      username: actor.admin.username,
      role: actor.admin.role,
    },
  };
}

// ============================================================================
// 5. markMessageAsRead() — Tandai pesan lawan bicara telah dibaca
// ============================================================================

function markMessageAsRead(body) {
  var actor = resolveChatActor(body, false);
  var chatId = actor.chatId;
  if (!chatId) return { ok: false, error: 'Chat_ID wajib diisi.' };

  var targetSender = actor.isAdmin ? 'pegawai' : 'admin';

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return { ok: false, error: 'Server sibuk.' };
  }

  try {
    var sheets = ensureChatSheets();
    var msgSheet = sheets[SHEET_NAMES.CHAT_MESSAGES];
    var lastRow = msgSheet.getLastRow();
    if (lastRow <= 1) {
      return { ok: true, updated_count: 0, chat_version: getChatVersion() };
    }

    var values = msgSheet.getRange(2, 1, lastRow - 1, HEADERS.CHAT_MESSAGES.length).getValues();
    var updatedCount = 0;
    for (var i = 0; i < values.length; i++) {
      if (
        String(values[i][1]) === chatId &&
        String(values[i][2]) === targetSender &&
        String(values[i][6]) !== 'dibaca'
      ) {
        msgSheet.getRange(i + 2, 7).setValue('dibaca');
        updatedCount++;
      }
    }

    var ver = updatedCount > 0 ? bumpChatVersion() : getChatVersion();
    return {
      ok: true,
      updated_count: updatedCount,
      chat_version: ver,
    };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// 6. updateChatStatus() — Ambil alih / ubah status percakapan (Admin only)
// ============================================================================

function updateChatStatus(body) {
  var actor = resolveChatActor(body, true);
  var chatId = String(body.chat_id || '').trim();
  var nextStatus = String(body.status || '').trim().toLowerCase();
  var takeOver = Boolean(body.take_over);

  if (!chatId) return { ok: false, error: 'Chat_ID wajib diisi.' };
  if (nextStatus && VALID_CHAT_STATUSES.indexOf(nextStatus) === -1) {
    return { ok: false, error: 'Status percakapan tidak valid.' };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { ok: false, error: 'Server sibuk.' };
  }

  try {
    var sheets = ensureChatSheets();
    var sessSheet = sheets[SHEET_NAMES.CHAT_SESSIONS];
    var msgSheet = sheets[SHEET_NAMES.CHAT_MESSAGES];

    var found = findChatSessionRowById(sessSheet, chatId);
    if (!found) return { ok: false, error: 'Percakapan tidak ditemukan.' };

    var sess = found.session;
    var nowIso = new Date().toISOString();
    var finalStatus = nextStatus || (takeOver ? 'sedang_dilayani' : sess.Status || 'sedang_dilayani');
    var finalAssigned = takeOver
      ? actor.admin.nama
      : unescapeSheetFormula(sess.Assigned_Admin || '') || actor.admin.nama;
    var closedAt = finalStatus === 'selesai' ? nowIso : '';

    var updatedRow = found.row.slice();
    updatedRow[8] = finalStatus;
    updatedRow[9] = escapeFormula(finalAssigned);
    updatedRow[10] = closedAt;

    // Kirim catatan sistem saat admin mengambil alih atau melayani percakapan
    if (takeOver) {
      var sysText = 'Admin Resepsionis (' + actor.admin.nama + ') kini melayani percakapan Anda.';
      appendSafeRow(
        msgSheet,
        [
          generateMessageId(),
          chatId,
          'system',
          'Resepsionis System',
          escapeFormula(sysText),
          nowIso,
          'dibaca',
          'SYS-ASSIGN-' + chatId + '-' + new Date().getTime(),
        ],
        CHAT_MESSAGE_TEXT_COLS
      );
      updatedRow[6] = escapeFormula(sysText);
      updatedRow[7] = nowIso;
    }

    sessSheet
      .getRange(found.rowIndex, 1, 1, HEADERS.CHAT_SESSIONS.length)
      .setNumberFormat('@')
      .setValues([updatedRow]);

    writeLog(
      actor.admin.username,
      takeOver ? 'CHAT_TAKE_OVER' : 'CHAT_UPDATE_STATUS',
      chatId + ' -> ' + finalStatus + ' (Admin: ' + finalAssigned + ')'
    );

    return {
      ok: true,
      chat_version: bumpChatVersion(),
      session: {
        chat_id: chatId,
        nama: unescapeSheetFormula(sess.Nama),
        departemen: unescapeSheetFormula(sess.Departemen),
        booking_id: unescapeSheetFormula(sess.Booking_ID || ''),
        created_at: sess.Created_At,
        last_message: unescapeSheetFormula(updatedRow[6]),
        last_message_at: updatedRow[7] || nowIso,
        status: finalStatus,
        assigned_admin: finalAssigned,
        closed_at: closedAt,
      },
    };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// 7. closeChatSession() — Tutup percakapan (Admin atau Pegawai pemilik sesi)
// ============================================================================

function closeChatSession(body) {
  var actor = resolveChatActor(body, false);
  var chatId = actor.chatId;
  if (!chatId) return { ok: false, error: 'Chat_ID wajib diisi.' };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { ok: false, error: 'Server sibuk.' };
  }

  try {
    var sheets = ensureChatSheets();
    var sessSheet = sheets[SHEET_NAMES.CHAT_SESSIONS];
    var msgSheet = sheets[SHEET_NAMES.CHAT_MESSAGES];

    var found = findChatSessionRowById(sessSheet, chatId);
    if (!found) return { ok: false, error: 'Percakapan tidak ditemukan.' };
    var sess = found.session;

    if (sess.Status === 'selesai') {
      return {
        ok: true,
        chat_version: getChatVersion(),
        session: sanitizeSessionForClient(sess),
      };
    }

    var nowIso = new Date().toISOString();
    var closedBy = actor.isAdmin ? 'Admin Resepsionis (' + actor.admin.nama + ')' : 'Pegawai';
    var closeMsg =
      'Percakapan telah ditutup oleh ' +
      closedBy +
      '. Terima kasih telah menghubungi Resepsionis Booking Room.';

    appendSafeRow(
      msgSheet,
      [
        generateMessageId(),
        chatId,
        'system',
        'Resepsionis System',
        escapeFormula(closeMsg),
        nowIso,
        'dibaca',
        'SYS-CLOSE-' + chatId,
      ],
      CHAT_MESSAGE_TEXT_COLS
    );

    var updatedRow = found.row.slice();
    updatedRow[6] = escapeFormula(closeMsg);
    updatedRow[7] = nowIso;
    updatedRow[8] = 'selesai';
    if (actor.isAdmin && !unescapeSheetFormula(sess.Assigned_Admin || '')) {
      updatedRow[9] = escapeFormula(actor.admin.nama);
    }
    updatedRow[10] = nowIso;

    sessSheet
      .getRange(found.rowIndex, 1, 1, HEADERS.CHAT_SESSIONS.length)
      .setNumberFormat('@')
      .setValues([updatedRow]);

    writeLog(
      actor.isAdmin ? actor.admin.username : 'public:' + unescapeSheetFormula(sess.Nama),
      'CHAT_CLOSE_SESSION',
      chatId + ' ditutup oleh ' + closedBy
    );

    return {
      ok: true,
      chat_version: bumpChatVersion(),
      session: {
        chat_id: chatId,
        nama: unescapeSheetFormula(sess.Nama),
        departemen: unescapeSheetFormula(sess.Departemen),
        booking_id: unescapeSheetFormula(sess.Booking_ID || ''),
        created_at: sess.Created_At,
        last_message: closeMsg,
        last_message_at: nowIso,
        status: 'selesai',
        assigned_admin: unescapeSheetFormula(updatedRow[9]),
        closed_at: nowIso,
      },
    };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// 7B. deleteChatSession() — Hapus permanen sesi & seluruh pesannya di Spreadsheet
// ============================================================================

function deleteChatSession(body) {
  var actor = resolveChatActor(body, true);
  var chatId = String(body.chat_id || '').trim();
  if (!chatId) {
    return { ok: false, error: 'Chat_ID wajib diisi.' };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { ok: false, error: 'Server sibuk memproses penghapusan. Coba sesaat lagi.' };
  }

  try {
    var sheets = ensureChatSheets();
    var sessSheet = sheets[SHEET_NAMES.CHAT_SESSIONS];
    var msgSheet = sheets[SHEET_NAMES.CHAT_MESSAGES];

    var found = findChatSessionRowById(sessSheet, chatId);
    if (!found) {
      return { ok: false, error: 'Percakapan tidak ditemukan atau sudah dihapus.' };
    }
    var sessNama = unescapeSheetFormula(found.session.Nama || '');
    var sessDept = unescapeSheetFormula(found.session.Departemen || '');

    // 1. Hapus seluruh baris pesan milik Chat_ID ini di CHAT_MESSAGES (dari bawah ke atas agar indeks aman)
    var deletedMessagesCount = 0;
    var msgLastRow = msgSheet.getLastRow();
    if (msgLastRow > 1) {
      var chatIdColValues = msgSheet.getRange(2, 2, msgLastRow - 1, 1).getValues();
      for (var i = chatIdColValues.length - 1; i >= 0; i--) {
        if (String(chatIdColValues[i][0]) === chatId) {
          msgSheet.deleteRow(i + 2);
          deletedMessagesCount++;
        }
      }
    }

    // 2. Hapus baris sesi dari CHAT_SESSIONS
    sessSheet.deleteRow(found.rowIndex);

    // 3. Bersihkan cache chat & naikkan chat_version
    var oldVer = getChatVersion();
    var newVer = bumpChatVersion();
    CacheService.getScriptCache().removeAll([
      'chat_sessions_v_' + oldVer,
      'chat_messages_v_' + oldVer,
      'chat_sessions_v_' + newVer,
      'chat_messages_v_' + newVer,
    ]);

    writeLog(
      actor.admin.username,
      'CHAT_DELETE_SESSION',
      chatId +
        ' (' +
        sessNama +
        ' - ' +
        sessDept +
        ') dihapus permanen beserta ' +
        deletedMessagesCount +
        ' pesan.'
    );

    return {
      ok: true,
      chat_id: chatId,
      deleted_messages_count: deletedMessagesCount,
      chat_version: newVer,
    };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// 8 & 9. updateAdminPresence() & getAdminPresence() — Multi-Admin Online & Typing
// ============================================================================

function getPresenceMapFromCacheOrSheet() {
  var cacheKey = 'chat_admin_presence_map';
  var cached = getCachedJson(cacheKey);
  if (cached) return cached;

  var sheets = ensureChatSheets();
  var rows = readSheetObjects(sheets[SHEET_NAMES.CHAT_ADMINS], HEADERS.CHAT_ADMINS);
  var map = {};
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (!r.Admin_ID) continue;
    map[r.Admin_ID] = {
      admin_id: r.Admin_ID,
      username: r.Username,
      nama: unescapeSheetFormula(r.Nama),
      role: r.Role,
      online: String(r.Online_Status).toLowerCase() === 'online',
      last_seen: r.Last_Seen || '',
      typing_chat_id: r.Typing_Chat_ID || '',
      typing_at: r.Typing_At || '',
    };
  }
  putCachedJson(cacheKey, map, 120);
  return map;
}

function setAdminTypingInCache(adminId, typingChatId) {
  var map = getPresenceMapFromCacheOrSheet();
  if (map[adminId]) {
    map[adminId].typing_chat_id = typingChatId || '';
    map[adminId].typing_at = typingChatId ? new Date().toISOString() : '';
    putCachedJson('chat_admin_presence_map', map, 120);
  }
}

function updateAdminPresence(body) {
  var actor = resolveChatActor(body, true);
  var admin = actor.admin;
  var isOnline = body.online !== false && String(body.online).toLowerCase() !== 'false';
  var typingChatId = sanitizeChatMessage(body.typing_chat_id || '', 60);
  var persistSheet = body.typing_only !== true;
  var nowIso = new Date().toISOString();

  var map = getPresenceMapFromCacheOrSheet();
  map[admin.id] = {
    admin_id: admin.id,
    username: admin.username,
    nama: admin.nama,
    role: admin.role,
    online: isOnline,
    last_seen: nowIso,
    typing_chat_id: isOnline ? typingChatId : '',
    typing_at: isOnline && typingChatId ? nowIso : '',
  };
  putCachedJson('chat_admin_presence_map', map, 120);

  // Simpan status online/offline ke sheet CHAT_ADMINS (skip write sheet bila hanya sinyal mengetik agar hemat kuota)
  if (persistSheet) {
    var lock = LockService.getScriptLock();
    if (lock.tryLock(8000)) {
      try {
        var sheets = ensureChatSheets();
        var sheet = sheets[SHEET_NAMES.CHAT_ADMINS];
        var lastRow = sheet.getLastRow();
        var rowIndex = -1;
        if (lastRow > 1) {
          var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
          for (var i = 0; i < ids.length; i++) {
            if (String(ids[i][0]) === String(admin.id)) {
              rowIndex = i + 2;
              break;
            }
          }
        }
        var rowData = [
          admin.id,
          admin.username,
          escapeFormula(admin.nama),
          admin.role,
          isOnline ? 'online' : 'offline',
          nowIso,
          isOnline ? typingChatId : '',
          isOnline && typingChatId ? nowIso : '',
        ];
        if (rowIndex !== -1) {
          sheet
            .getRange(rowIndex, 1, 1, HEADERS.CHAT_ADMINS.length)
            .setNumberFormat('@')
            .setValues([rowData]);
        } else {
          appendSafeRow(sheet, rowData, CHAT_ADMIN_TEXT_COLS);
        }
      } finally {
        lock.releaseLock();
      }
    }
  }

  return {
    ok: true,
    server_time: nowIso,
    admin_presence: getAdminPresenceInternal(typingChatId),
  };
}

function getAdminPresenceInternal(forChatId) {
  var map = getPresenceMapFromCacheOrSheet();
  var nowMs = new Date().getTime();
  var onlineAdmins = [];
  var typingAdminName = '';

  Object.keys(map).forEach(function (key) {
    var entry = map[key];
    if (!entry || !entry.online) return;
    var lastSeenMs = entry.last_seen ? new Date(entry.last_seen).getTime() : 0;
    if (!lastSeenMs || nowMs - lastSeenMs > ADMIN_ONLINE_TTL_MS) return;

    onlineAdmins.push({
      admin_id: entry.admin_id,
      nama: entry.nama,
      role: entry.role,
      last_seen: entry.last_seen,
    });

    if (forChatId && entry.typing_chat_id === forChatId && entry.typing_at) {
      var typingMs = new Date(entry.typing_at).getTime();
      if (typingMs && nowMs - typingMs <= ADMIN_TYPING_TTL_MS) {
        typingAdminName = entry.nama;
      }
    }
  });

  return {
    online: onlineAdmins.length > 0,
    online_count: onlineAdmins.length,
    online_admins: onlineAdmins,
    is_typing: Boolean(typingAdminName),
    typing_admin_name: typingAdminName,
  };
}

function getAdminPresence(params) {
  var forChatId = params && params.chat_id ? String(params.chat_id).trim() : '';
  return {
    ok: true,
    server_time: new Date().toISOString(),
    chat_version: getChatVersion(),
    admin_presence: getAdminPresenceInternal(forChatId),
  };
}
