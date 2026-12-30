/**
 * ============================================================================
 * RUANGHUB — Code.gs (Entry Point & Router REST API)
 * ============================================================================
 * File-file pendukung di dalam proyek Google Apps Script ini:
 *   1. appsscript.json  -> Manifest timezone Asia/Jakarta & OAuth scopes
 *   2. Config.gs        -> Nama 6 sheet, struktur kolom HEADERS, status & default settings
 *   3. Setup.gs         -> setupRuangHub(), menu Spreadsheet, seed 5 ruangan, seed booking, diagnosa
 *   4. Utils.gs         -> Akses Spreadsheet, caching, data_version, SHA-256+salt, rate limit, waktu WIB
 *   5. AuthService.gs   -> Login, logout, sesi token, dan CRUD akun admin/superadmin
 *   6. BookingService.gs-> Booking publik/manual, anti-bentrok, toleransi, check-in, checkout, tidak hadir
 *   7. RoomService.gs   -> CRUD katalog ruangan & upload gambar ke Google Drive
 *   8. AdminService.gs  -> getVersion, getPublicData, dashboard live, laporan, log, pengaturan
 *   9. Code.gs          -> Router doGet & doPost (file ini)
 * ============================================================================
 */

function doGet(e) {
  try {
    var params = e && e.parameter ? e.parameter : {};
    var action = String(params.action || 'health').trim();

    switch (action) {
      case 'health':
        return jsonResponse({
          ok: true,
          app: 'RuangHub REST API',
          status: 'ready',
          data_version: getDataVersion(),
          server_time: new Date().toISOString(),
          server_time_wib:
            formatWibDate(new Date()) +
            ' ' +
            Utilities.formatDate(new Date(), 'Asia/Jakarta', 'HH:mm:ss') +
            ' WIB',
        });
      case 'getVersion':
        return jsonResponse(handleGetVersion());
      case 'getChanges':
        return jsonResponse(handleGetChanges(params));
      case 'getPublicData':
        return jsonResponse(handleGetPublicData());
      case 'getRooms':
        return jsonResponse(handleGetRooms(params));
      case 'getAvailability':
        return jsonResponse(handleGetAvailability(params));
      case 'checkStatus':
        return jsonResponse(handleCheckStatus(params));
      case 'getSettings':
        return jsonResponse(handleGetSettings(params));
      case 'getAdminPresence':
        return jsonResponse(getAdminPresence(params));
      default:
        return jsonResponse({ ok: false, error: 'Aksi GET tidak dikenali: ' + action });
    }
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message || 'Terjadi kesalahan pada server.' });
  }
}

function doPost(e) {
  try {
    var body = {};
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    }
    var action = String(body.action || '').trim();
    if (!action) {
      return jsonResponse({ ok: false, error: 'Parameter action wajib diisi.' });
    }

    switch (action) {
      // --- Publik ---
      case 'createBooking':
        return jsonResponse(handleCreateBooking(body, false));
      case 'publicCheckin':
        return jsonResponse(handlePublicCheckin(body));
      case 'publicCheckout':
        return jsonResponse(handlePublicCheckout(body));

      // --- Autentikasi ---
      case 'login':
        return jsonResponse(handleLogin(body));
      case 'logout':
        return jsonResponse(handleLogout(body));
      case 'me':
        return jsonResponse(handleMe(body));
      case 'updateOwnProfile':
        return jsonResponse(handleUpdateOwnProfile(body));

      // --- Admin & Superadmin ---
      case 'getAdminDashboard':
        return jsonResponse(handleGetAdminDashboard(body));
      case 'getAdminBookings':
        return jsonResponse(handleGetAdminBookings(body));
      case 'getObTasks':
        return jsonResponse(handleGetObTasks(body));
      case 'updateObStatus':
        return jsonResponse(handleUpdateObStatus(body));
      case 'updateBookingStatus':
        return jsonResponse(handleUpdateBookingStatus(body));
      case 'adminCheckin':
        return jsonResponse(handleAdminCheckin(body));
      case 'adminCheckout':
        return jsonResponse(handleAdminCheckout(body));
      case 'markNoShow':
        return jsonResponse(handleMarkNoShow(body));
      case 'extendBooking':
        return jsonResponse(handleExtendBooking(body));
      case 'createManualBooking':
        return jsonResponse(handleCreateBooking(body, true));
      case 'saveRoom':
        return jsonResponse(handleSaveRoom(body));
      case 'toggleRoomStatus':
        return jsonResponse(handleToggleRoomStatus(body));
      case 'uploadRoomImage':
        return jsonResponse(handleUploadRoomImage(body));
      case 'checkDriveAccess':
        return jsonResponse(handleCheckDriveAccess(body));

      // --- Khusus Superadmin ---
      case 'deleteRoom':
        return jsonResponse(handleDeleteRoom(body));
      case 'deleteBooking':
        return jsonResponse(handleDeleteBooking(body));
      case 'getUsers':
        return jsonResponse(handleGetUsers(body));
      case 'saveUser':
        return jsonResponse(handleSaveUser(body));
      case 'resetUserPassword':
        return jsonResponse(handleResetUserPassword(body));
      case 'toggleUserStatus':
        return jsonResponse(handleToggleUserStatus(body));
      case 'deleteUser':
        return jsonResponse(handleDeleteUser(body));
      case 'getLogs':
        return jsonResponse(handleGetLogs(body));
      case 'getReports':
        return jsonResponse(handleGetReports(body));
      case 'updateSettings':
        return jsonResponse(handleUpdateSettings(body));
      case 'getRecurringSchedules':
        return jsonResponse(handleGetRecurringSchedules(body));
      case 'saveRecurringSchedule':
        return jsonResponse(handleSaveRecurringSchedule(body));
      case 'toggleRecurringSchedule':
        return jsonResponse(handleToggleRecurringSchedule(body));
      case 'deleteRecurringSchedule':
        return jsonResponse(handleDeleteRecurringSchedule(body));
      case 'getItems':
        return jsonResponse(handleGetItems(body));
      case 'saveItem':
        return jsonResponse(handleSaveItem(body));
      case 'toggleItemStatus':
        return jsonResponse(handleToggleItemStatus(body));
      case 'deleteItem':
        return jsonResponse(handleDeleteItem(body));
      case 'testAdminNotification':
        return jsonResponse(handleTestAdminNotification(body));

      // --- Live Chat Realtime (Pegawai & Admin Resepsionis) ---
      case 'createChatSession':
        return jsonResponse(createChatSession(body));
      case 'sendChatMessage':
        return jsonResponse(sendChatMessage(body));
      case 'getChatMessages':
        return jsonResponse(getChatMessages(body));
      case 'getChatSessions':
        return jsonResponse(getChatSessions(body));
      case 'markMessageAsRead':
        return jsonResponse(markMessageAsRead(body));
      case 'updateChatStatus':
        return jsonResponse(updateChatStatus(body));
      case 'updateAdminPresence':
        return jsonResponse(updateAdminPresence(body));
      case 'getAdminPresence':
        return jsonResponse(getAdminPresence(body));
      case 'closeChatSession':
        return jsonResponse(closeChatSession(body));
      case 'deleteChatSession':
        return jsonResponse(deleteChatSession(body));

      // --- Background Web Push Notification (PWA) ---
      case 'savePushSubscription':
        return jsonResponse(handleSavePushSubscription(body));
      case 'deletePushSubscription':
        return jsonResponse(handleDeletePushSubscription(body));
      case 'getPushSubscriptions':
        return jsonResponse(handleGetPushSubscriptions(body));

      default:
        return jsonResponse({ ok: false, error: 'Aksi POST tidak dikenali: ' + action });
    }
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err.message || 'Terjadi kesalahan saat memproses permintaan.',
    });
  }
}
