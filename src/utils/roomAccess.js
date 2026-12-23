/**
 * Helper aturan akses pemesanan ruangan.
 * - Jika `akses_booking` = 'admin_only' -> hanya dapat dipesan Admin GA / Super Admin.
 * - Jika `akses_booking` = 'publik' -> dapat dipesan publik.
 * - Default bila kolom `akses_booking` belum diisi di Sheet: Ruang Bali otomatis
 *   diberlakukan sebagai ruangan khusus internal (hanya Admin GA / Super Admin).
 */
export function isAdminOnlyRoom(room) {
  if (!room) return false;
  const akses = String(room.akses_booking || '').trim().toLowerCase();
  if (akses === 'admin_only') return true;
  if (akses === 'publik') return false;
  return /\bbali\b/i.test(String(room.nama || ''));
}

export function getRoomAccessMode(room) {
  return isAdminOnlyRoom(room) ? 'admin_only' : 'publik';
}
