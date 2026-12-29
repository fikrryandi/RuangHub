/**
 * ============================================================================
 * RUANGHUB — NotificationService.gs
 * Notifikasi otomatis ke Admin saat ada booking baru masuk:
 * 1. Email HTML otomatis via MailApp (mendukung 1 atau banyak email dipisah koma
 *    pada Settings `email_admin`).
 * 2. Opsional: Notifikasi instan Telegram Bot jika `telegram_bot_token` &
 *    `telegram_chat_id` diisi di Pengaturan Super Admin.
 * Seluruh pengiriman dibungkus try/catch agar tidak pernah menghambat proses booking.
 * ============================================================================
 */

function sendNewBookingAdminNotifications(booking, room, settings) {
  var results = { email_sent: false, telegram_sent: false, errors: [] };

  // 1. Notifikasi Email Otomatis
  var emailEnabled = String(settings.notifikasi_email_aktif || 'true').toLowerCase() !== 'false';
  var rawEmails = String(settings.email_admin || '').trim();
  if (emailEnabled && rawEmails) {
    try {
      sendBookingEmailHtml(rawEmails, booking, room, settings);
      results.email_sent = true;
      writeLog('system', 'EMAIL_NOTIFY_SENT', booking.kode_booking + ' -> ' + rawEmails);
    } catch (err) {
      results.errors.push('Email: ' + err.message);
      writeLog('system', 'EMAIL_NOTIFY_FAILED', booking.kode_booking + ' | ' + err.message);
    }
  }

  // 2. Notifikasi Telegram Bot (Opsional)
  var tgToken = String(settings.telegram_bot_token || '').trim();
  var tgChatId = String(settings.telegram_chat_id || '').trim();
  if (tgToken && tgChatId) {
    try {
      sendBookingTelegramAlert(tgToken, tgChatId, booking, room, settings);
      results.telegram_sent = true;
      writeLog('system', 'TELEGRAM_NOTIFY_SENT', booking.kode_booking + ' -> chat ' + tgChatId);
    } catch (tgErr) {
      results.errors.push('Telegram: ' + tgErr.message);
      writeLog('system', 'TELEGRAM_NOTIFY_FAILED', booking.kode_booking + ' | ' + tgErr.message);
    }
  }

  return results;
}

function sendBookingEmailHtml(recipients, booking, room, settings) {
  var appUrl = String(settings.app_url || 'https://ruanghub-himpwk.vercel.app').replace(/\/+$/, '');
  var adminBookingUrl = appUrl + '/admin/bookings?status=pending';
  var instansiApp = settings.nama_instansi || 'RuangHub';

  var isMultiDay = Number(booking.multi_day_count || 1) > 1;
  var tanggalDisplay = isMultiDay
    ? booking.tanggal +
      ' s/d ' +
      (booking.multi_day_end_date || booking.tanggal) +
      ' (' +
      booking.multi_day_count +
      ' hari berturut-turut)'
    : booking.tanggal;

  var subject =
    '[RuangHub] Booking Baru' +
    (isMultiDay ? ' (' + booking.multi_day_count + ' Hari)' : '') +
    ': ' +
    (room ? room.nama : booking.room_id) +
    ' — ' +
    booking.nama_pemesan +
    ' (' +
    booking.asal_instansi +
    ')';

  var waLink = '';
  if (booking.no_hp) {
    var digits = String(booking.no_hp).replace(/[^0-9]/g, '');
    if (digits.indexOf('0') === 0) digits = '62' + digits.slice(1);
    waLink = 'https://wa.me/' + digits;
  }

  var htmlBody =
    '<div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;background:#f8fafc;padding:24px;">' +
    '  <div style="background:linear-gradient(135deg,#0b172a,#153159,#065f46);color:#ffffff;padding:24px;border-radius:16px 16px 0 0;">' +
    '    <div style="font-size:12px;font-weight:bold;letter-spacing:1px;color:#6ee7b7;text-transform:uppercase;">Notifikasi Booking Baru • ' +
    escapeHtmlEmail(instansiApp) +
    '</div>' +
    '    <h2 style="margin:8px 0 4px;font-size:20px;color:#ffffff;">Ada Permintaan Booking Masuk</h2>' +
    '    <p style="margin:0;font-size:13px;color:#cbd5e1;">Menunggu persetujuan Admin di panel RuangHub.</p>' +
    '  </div>' +
    '  <div style="background:#ffffff;padding:24px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 16px 16px;">' +
    '    <table style="width:100%;border-collapse:collapse;font-size:13px;color:#1e293b;">' +
    emailRow(
      'Kode Booking',
      isMultiDay && Array.isArray(booking.multi_day_codes)
        ? '<strong style="font-family:monospace;color:#059669;">' +
            escapeHtmlEmail(booking.multi_day_count + ' kode booking') +
            '</strong><br/><span style="font-size:11px;color:#475569;">' +
            escapeHtmlEmail(booking.multi_day_codes.slice(0, 8).join(', ')) +
            (booking.multi_day_codes.length > 8 ? ' ...' : '') +
            '</span>'
        : '<strong style="font-family:monospace;color:#059669;">' + escapeHtmlEmail(booking.kode_booking) + '</strong>'
    ) +
    emailRow('Ruangan', '<strong>' + escapeHtmlEmail(room ? room.nama : booking.room_id) + '</strong>') +
    emailRow('Pemesan', escapeHtmlEmail(booking.nama_pemesan)) +
    emailRow('Asal / Instansi', escapeHtmlEmail(booking.asal_instansi)) +
    emailRow('Keperluan', escapeHtmlEmail(booking.keperluan)) +
    emailRow('Tanggal', '<strong>' + escapeHtmlEmail(tanggalDisplay) + '</strong>') +
    emailRow(
      'Jam Pemakaian',
      '<strong>' +
        escapeHtmlEmail(booking.jam_mulai + ' – ' + booking.jam_selesai + ' WIB') +
        '</strong> (blokir toleransi s/d ' +
        escapeHtmlEmail(booking.jam_blokir_sampai) +
        ' WIB)'
    ) +
    emailRow('Jumlah Peserta', escapeHtmlEmail(String(booking.jumlah_orang) + ' orang')) +
    (booking.no_hp
      ? emailRow(
          'No. HP / WhatsApp',
          '<a href="' + waLink + '" style="color:#059669;font-weight:bold;">' + escapeHtmlEmail(booking.no_hp) + ' (Chat WA)</a>'
        )
      : '') +
    (booking.keterangan ? emailRow('Keterangan', escapeHtmlEmail(booking.keterangan)) : '') +
    (booking.pesan_ob ? emailRow('Pesan untuk TKC', '<strong>' + escapeHtmlEmail(booking.pesan_ob) + '</strong>') : '') +
    '    </table>' +
    '    <div style="margin-top:24px;text-align:center;">' +
    '      <a href="' +
    adminBookingUrl +
    '" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px;padding:12px 24px;border-radius:10px;">Buka Panel Admin &amp; Tinjau Booking</a>' +
    '    </div>' +
    '    <p style="margin-top:20px;font-size:11px;color:#64748b;text-align:center;">Email ini dikirim otomatis oleh sistem RuangHub.</p>' +
    '  </div>' +
    '</div>';

  var plainBody =
    'Notifikasi Booking Baru RuangHub\n\n' +
    'Kode Booking : ' + booking.kode_booking + '\n' +
    'Ruangan      : ' + (room ? room.nama : booking.room_id) + '\n' +
    'Pemesan      : ' + booking.nama_pemesan + ' (' + booking.asal_instansi + ')\n' +
    'Keperluan    : ' + booking.keperluan + '\n' +
    'Jadwal       : ' + tanggalDisplay + ' ' + booking.jam_mulai + '-' + booking.jam_selesai + ' WIB\n' +
    'Peserta      : ' + booking.jumlah_orang + ' orang\n' +
    (booking.no_hp ? 'No. HP/WA    : ' + booking.no_hp + '\n' : '') +
    (booking.pesan_ob ? 'Pesan TKC    : ' + booking.pesan_ob + '\n' : '') +
    '\nTinjau di Panel Admin: ' + adminBookingUrl;

  MailApp.sendEmail({
    to: recipients,
    subject: subject,
    body: plainBody,
    htmlBody: htmlBody,
    name: 'RuangHub Notification',
  });
}

function sendBookingTelegramAlert(botToken, chatId, booking, room, settings) {
  var appUrl = String(settings.app_url || 'https://ruanghub-himpwk.vercel.app').replace(/\/+$/, '');
  var isMultiDay = Number(booking.multi_day_count || 1) > 1;
  var tanggalInfo = isMultiDay
    ? booking.tanggal + ' s/d ' + (booking.multi_day_end_date || booking.tanggal) + ' (' + booking.multi_day_count + ' hari)'
    : booking.tanggal;
  var text =
    '🔔 *BOOKING BARU RUANGHUB' +
    (isMultiDay ? ' (' + booking.multi_day_count + ' HARI BERTURUT-TURUT)' : '') +
    '*\n\n' +
    '🏢 *Ruangan:* ' + (room ? room.nama : booking.room_id) + '\n' +
    '👤 *Pemesan:* ' + booking.nama_pemesan + ' (' + booking.asal_instansi + ')\n' +
    '📝 *Keperluan:* ' + booking.keperluan + '\n' +
    '📅 *Jadwal:* ' + tanggalInfo + ' | ' + booking.jam_mulai + '–' + booking.jam_selesai + ' WIB\n' +
    '👥 *Peserta:* ' + booking.jumlah_orang + ' orang\n' +
    '🎫 *Kode:* `' +
    booking.kode_booking +
    (isMultiDay ? '` (+' + (booking.multi_day_count - 1) + ' kode lainnya)\n' : '`\n') +
    (booking.no_hp ? '📱 *WA/HP:* ' + booking.no_hp + '\n' : '') +
    '\n👉 Tinjau di Panel Admin:\n' +
    appUrl +
    '/admin/bookings?status=pending';

  var url = 'https://api.telegram.org/bot' + botToken + '/sendMessage';
  var res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      chat_id: chatId,
      text: text,
      parse_mode: 'Markdown',
    }),
    muteHttpExceptions: true,
  });

  if (res.getResponseCode() >= 400) {
    throw new Error('HTTP ' + res.getResponseCode() + ': ' + res.getContentText());
  }
}

/**
 * Endpoint khusus Super Admin untuk menguji pengiriman Email / Telegram notifikasi.
 */
function handleTestAdminNotification(body) {
  var user = requireAuth(body.token, ['admin', 'superadmin']);
  var settings = getSettingsMap();
  var now = new Date();
  var dummyBooking = {
    kode_booking: 'RH-TEST-001',
    room_id: 'RM-001',
    nama_pemesan: 'Uji Coba Notifikasi (' + user.nama + ')',
    asal_instansi: settings.nama_instansi || 'RuangHub',
    keperluan: 'Pengujian Notifikasi Admin Otomatis',
    keterangan: 'Ini adalah pesan pengujian untuk memastikan notifikasi admin bekerja normal.',
    no_hp: '',
    tanggal: formatWibDate(now),
    jam_mulai: '09:00',
    jam_selesai: '10:00',
    jam_blokir_sampai: '10:30',
    jumlah_orang: 10,
  };
  var dummyRoom = { nama: 'Ruang Uji Notifikasi RuangHub' };
  var result = sendNewBookingAdminNotifications(dummyBooking, dummyRoom, settings);

  if (!result.email_sent && !result.telegram_sent) {
    return {
      ok: false,
      error:
        result.errors.length > 0
          ? 'Gagal mengirim notifikasi: ' + result.errors.join(' | ')
          : 'Email Admin maupun Telegram Bot belum diisi di Pengaturan.',
    };
  }

  return {
    ok: true,
    email_sent: result.email_sent,
    telegram_sent: result.telegram_sent,
    message:
      'Tes notifikasi terkirim!' +
      (result.email_sent ? ' (Email ✓)' : '') +
      (result.telegram_sent ? ' (Telegram ✓)' : ''),
  };
}

function emailRow(label, valueHtml) {
  return (
    '<tr>' +
    '<td style="padding:8px 10px 8px 0;color:#64748b;width:36%;border-bottom:1px solid #f1f5f9;vertical-align:top;">' +
    label +
    '</td>' +
    '<td style="padding:8px 0;color:#0f172a;border-bottom:1px solid #f1f5f9;">' +
    valueHtml +
    '</td>' +
    '</tr>'
  );
}

function escapeHtmlEmail(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
