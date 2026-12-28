import { BLOCKING_STATUSES } from '../config/constants';
import { getWibParts, timeToMinutes } from './time';

/**
 * Parsing aman daftar barang pinjaman dari array objek, JSON string, atau teks dipisah koma.
 */
export function parseBorrowedItems(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((x) => {
        if (!x) return null;
        if (typeof x === 'string') return { id: x.trim(), nama: x.trim() };
        return {
          id: String(x.id || '').trim(),
          nama: String(x.nama || x.id || '').trim(),
        };
      })
      .filter((x) => x && x.id);
  }
  const str = String(raw).trim();
  if (!str) return [];
  try {
    const parsed = JSON.parse(str);
    if (Array.isArray(parsed)) return parseBorrowedItems(parsed);
  } catch {
    // Abaikan jika bukan JSON
  }
  return str
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => ({ id: s, nama: s }));
}

/**
 * Evaluasi ketersediaan barang resepsionis secara live (cerminan aturan backend):
 * - Barang sedang dipakai (`berlangsung`, belum checkout) mengunci stok secara open-ended
 *   sehingga orang lain tidak bisa meminjamnya sampai peminjam sebelumnya checkout.
 * - Booking `pending` / `approved` yang beririsan waktu (+ masa toleransi) juga mengunci stok.
 */
export function evaluateItemAvailability({
  item,
  tanggal,
  jamMulai,
  jamSelesai,
  bookings = [],
  settings = {},
  syncedNow = new Date(),
  excludeBookingId = null,
}) {
  const totalStok = Math.max(1, Number(item?.stok || 1));
  if (!item || String(item.status || 'aktif').toLowerCase() !== 'aktif') {
    return {
      available: false,
      usedCount: totalStok,
      remaining: 0,
      totalStok,
      statusText: 'Nonaktif',
      holder: null,
    };
  }

  const closeMin = timeToMinutes(settings.jam_tutup || '21:00');
  const toleransi = Math.max(20, Math.min(30, Number(settings.durasi_toleransi_menit || 30)));
  const todayStr = getWibParts(syncedNow).dateStr;

  const hasRange = Boolean(tanggal && jamMulai && jamSelesai);
  const startMin = hasRange ? timeToMinutes(jamMulai) : 0;
  const endMin = hasRange ? timeToMinutes(jamSelesai) : 0;
  const blockUntilMin = hasRange ? Math.min(endMin + toleransi, closeMin) : 0;

  let usedCount = 0;
  let holder = null;
  let isOngoingHold = false;

  for (const b of bookings) {
    if (excludeBookingId && b.id === excludeBookingId) continue;
    if (!BLOCKING_STATUSES.includes(b.status)) continue;

    const borrowed = parseBorrowedItems(b.barang_pinjam);
    if (!borrowed.some((x) => x.id === item.id)) continue;

    let overlaps = false;
    if (b.status === 'berlangsung') {
      if (!hasRange) {
        overlaps = true;
      } else if (b.tanggal === tanggal) {
        const ongoingStart = timeToMinutes(b.jam_mulai);
        if (blockUntilMin > ongoingStart) overlaps = true;
      } else if (tanggal === todayStr && b.tanggal < todayStr) {
        overlaps = true;
      }
      if (overlaps) isOngoingHold = true;
    } else if (hasRange && b.tanggal === tanggal) {
      const bStart = timeToMinutes(b.jam_mulai);
      const bBlock = Math.min(timeToMinutes(b.jam_blokir_sampai || b.jam_selesai), closeMin);
      if (startMin < bBlock && blockUntilMin > bStart) {
        overlaps = true;
      }
    }

    if (overlaps) {
      usedCount += 1;
      if (!holder || b.status === 'berlangsung') {
        holder = b;
      }
    }
  }

  const remaining = Math.max(0, totalStok - usedCount);
  const available = remaining > 0;
  let statusText = totalStok > 1 ? `Tersedia (${remaining}/${totalStok})` : 'Tersedia';
  if (!available) {
    if (isOngoingHold && holder) {
      statusText = `Sedang dipakai • ${holder.nama_pemesan}`;
    } else if (holder) {
      statusText = `Dipinjam ${holder.jam_mulai}–${holder.jam_selesai} WIB • ${holder.nama_pemesan}`;
    } else {
      statusText = 'Sedang Dipakai';
    }
  }

  return {
    available,
    usedCount,
    remaining,
    totalStok,
    statusText,
    holder,
    isOngoingHold,
  };
}
