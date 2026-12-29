import { BLOCKING_STATUSES, DAYS_ID, MONTHS_ID, MONTHS_SHORT_ID } from '../config/constants';

/**
 * Mengambil bagian tanggal & waktu pada zona waktu Asia/Jakarta (WIB) secara presisi.
 */
export function getWibParts(dateInput = new Date()) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return getWibParts(new Date());
  }

  // Hitung waktu WIB (UTC+7) secara deterministik agar konsisten di semua browser
  const wibMs = date.getTime() + 7 * 60 * 60 * 1000;
  const wib = new Date(wibMs);

  const year = wib.getUTCFullYear();
  const monthIdx = wib.getUTCMonth();
  const day = wib.getUTCDate();
  const weekdayIdx = wib.getUTCDay();
  const hours = wib.getUTCHours();
  const minutes = wib.getUTCMinutes();
  const seconds = wib.getUTCSeconds();

  const pad = (n) => String(n).padStart(2, '0');

  return {
    year,
    monthIdx,
    month: monthIdx + 1,
    day,
    weekdayIdx,
    dayName: DAYS_ID[weekdayIdx],
    monthName: MONTHS_ID[monthIdx],
    monthShort: MONTHS_SHORT_ID[monthIdx],
    hours,
    minutes,
    seconds,
    dateStr: `${year}-${pad(monthIdx + 1)}-${pad(day)}`,
    timeStr: `${pad(hours)}:${pad(minutes)}`,
    timeSecStr: `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`,
    totalMinutes: hours * 60 + minutes,
  };
}

/**
 * Format lengkap untuk header desktop: "Senin, 21 Desember 2026 | 14:35:08 WIB"
 */
export function formatClockDesktop(dateInput) {
  const p = getWibParts(dateInput);
  return `${p.dayName}, ${p.day} ${p.monthName} ${p.year} | ${p.timeSecStr} WIB`;
}

/**
 * Format ringkas untuk header HP: "21 Des 2026 | 14:35"
 */
export function formatClockMobile(dateInput) {
  const p = getWibParts(dateInput);
  return `${p.day} ${p.monthShort} ${p.year} | ${p.timeStr}`;
}

/**
 * Format tanggal YYYY-MM-DD menjadi "Senin, 21 Desember 2026"
 */
export function formatTanggalId(dateStr, short = false) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '-';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const dayName = DAYS_ID[dt.getUTCDay()];
  const monthName = short ? MONTHS_SHORT_ID[m - 1] : MONTHS_ID[m - 1];
  return short ? `${d} ${monthName} ${y}` : `${dayName}, ${d} ${monthName} ${y}`;
}

/**
 * Format ISO timestamp menjadi "21 Des 2026, 14:35 WIB"
 */
export function formatIsoWib(isoStr) {
  if (!isoStr) return '-';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return isoStr;
  const p = getWibParts(dt);
  return `${p.day} ${p.monthShort} ${p.year}, ${p.timeStr} WIB`;
}

export function formatIsoTimeOnly(isoStr) {
  if (!isoStr) return '-';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return isoStr;
  const p = getWibParts(dt);
  return `${p.timeSecStr} WIB`;
}

export function timeToMinutes(hhmm) {
  if (!hhmm) return 0;
  const [h, m] = String(hhmm).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(totalMin) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMin)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatDuration(startTime, endTime) {
  const diff = timeToMinutes(endTime) - timeToMinutes(startTime);
  if (diff <= 0) return '-';
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  if (h > 0 && m > 0) return `${h} jam ${m} menit`;
  if (h > 0) return `${h} jam`;
  return `${m} menit`;
}

export function formatMinutesLabel(mins) {
  const abs = Math.max(0, Math.round(mins));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h > 0 && m > 0) return `${h} jam ${m} mnt`;
  if (h > 0) return `${h} jam`;
  return `${m} menit`;
}

/**
 * Hitung durasi berjalan secara live sejak checkin_at menggunakan waktu server tersinkron.
 */
export function formatElapsedSince(isoStart, syncedNowMs) {
  if (!isoStart) return '00:00:00';
  const startMs = new Date(isoStart).getTime();
  if (Number.isNaN(startMs)) return '00:00:00';
  const diffSec = Math.max(0, Math.floor((syncedNowMs - startMs) / 1000));
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

/**
 * Hitung jam_blokir_sampai = min(jam_selesai + toleransi, jam_tutup)
 */
export function computeBlockUntil(jamSelesai, toleransiMenit = 30, jamTutup = '21:00') {
  const endMin = timeToMinutes(jamSelesai);
  const closeMin = timeToMinutes(jamTutup);
  const tol = Math.max(20, Math.min(30, Number(toleransiMenit) || 30));
  return minutesToTime(Math.min(endMin + tol, closeMin));
}

/**
 * Generator daftar pilihan waktu per 30 menit antara jam_buka dan jam_tutup.
 */
export function generateTimeOptions(jamBuka = '07:00', jamTutup = '21:00', stepMinutes = 30) {
  const start = timeToMinutes(jamBuka);
  const end = timeToMinutes(jamTutup);
  const list = [];
  for (let m = start; m <= end; m += stepMinutes) {
    list.push(minutesToTime(m));
  }
  return list;
}

export function getDayOfWeekWib(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return -1;
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
}

/**
 * Menambahkan/mengurangi hari dari string tanggal YYYY-MM-DD (deterministik UTC noon).
 */
export function addDaysWib(dateStr, deltaDays = 0) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + Number(deltaDays || 0), 12, 0, 0));
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/**
 * Membangun daftar tanggal berturut-turut dari startDateStr hingga endDateStr (inklusif).
 * Mendukung opsi lewati akhir pekan (Sabtu & Minggu) dan batas maksimal hari kalender (default 31 hari / 1 bulan).
 */
export function buildConsecutiveDateList(
  startDateStr,
  endDateStr,
  { skipWeekend = false, maxDays = 31 } = {}
) {
  if (
    !startDateStr ||
    !endDateStr ||
    !/^\d{4}-\d{2}-\d{2}$/.test(startDateStr) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(endDateStr)
  ) {
    return {
      dates: startDateStr ? [startDateStr] : [],
      totalCalendarDays: startDateStr ? 1 : 0,
      skippedWeekends: 0,
      exceedsMax: false,
      invalidRange: false,
    };
  }

  if (endDateStr < startDateStr) {
    return {
      dates: [],
      totalCalendarDays: 0,
      skippedWeekends: 0,
      exceedsMax: false,
      invalidRange: true,
    };
  }

  const [sy, sm, sd] = startDateStr.split('-').map(Number);
  const [ey, em, ed] = endDateStr.split('-').map(Number);
  const startUtc = Date.UTC(sy, sm - 1, sd, 12, 0, 0);
  const endUtc = Date.UTC(ey, em - 1, ed, 12, 0, 0);
  const totalCalendarDays = Math.round((endUtc - startUtc) / (24 * 60 * 60 * 1000)) + 1;
  const exceedsMax = totalCalendarDays > maxDays;

  const limit = Math.min(totalCalendarDays, maxDays);
  const dates = [];
  let skippedWeekends = 0;

  for (let i = 0; i < limit; i++) {
    const cur = addDaysWib(startDateStr, i);
    const dow = getDayOfWeekWib(cur);
    if (skipWeekend && (dow === 0 || dow === 6)) {
      skippedWeekends += 1;
      continue;
    }
    dates.push(cur);
  }

  return {
    dates,
    totalCalendarDays,
    skippedWeekends,
    exceedsMax,
    invalidRange: false,
  };
}

/**
 * Cek konflik jadwal di sisi frontend (cerminan akurat dari logika backend,
 * mencakup booking reguler, sesi berlangsung open-ended, dan Jadwal Tetap mingguan).
 */
export function evaluateRoomConflict({
  roomId,
  tanggal,
  jamMulai,
  jamSelesai,
  bookings = [],
  recurringSchedules = [],
  settings = {},
  syncedNow = new Date(),
  excludeBookingId = null,
}) {
  const jamTutup = settings.jam_tutup || '21:00';
  const closeMin = timeToMinutes(jamTutup);
  const toleransi = Math.max(20, Math.min(30, Number(settings.durasi_toleransi_menit || 30)));
  const startMin = timeToMinutes(jamMulai);
  const endMin = timeToMinutes(jamSelesai);
  const blockUntilMin = Math.min(endMin + toleransi, closeMin);
  const todayStr = getWibParts(syncedNow).dateStr;
  const dayOfWeek = getDayOfWeekWib(tanggal);

  // 1. Cek bentrok terhadap Jadwal Tetap aktif pada hari tersebut
  for (const rec of recurringSchedules) {
    if (rec.room_id !== roomId) continue;
    if (String(rec.status || 'aktif').toLowerCase() !== 'aktif') continue;
    if (Number(rec.hari) !== dayOfWeek) continue;

    const recStart = timeToMinutes(rec.jam_mulai);
    const recBlockEnd = Math.min(
      timeToMinutes(rec.jam_blokir_sampai || rec.jam_selesai),
      closeMin
    );
    if (startMin < recBlockEnd && blockUntilMin > recStart) {
      return {
        conflict: true,
        type: 'recurring',
        blockingBooking: {
          jam_mulai: rec.jam_mulai,
          jam_selesai: rec.jam_selesai,
          jam_blokir_sampai: rec.jam_blokir_sampai || rec.jam_selesai,
          judul_kegiatan: rec.judul_kegiatan,
          asal_instansi: rec.asal_instansi,
        },
        reason: `Jadwal bentrok dengan Jadwal Tetap setiap hari ${DAYS_ID[dayOfWeek] || ''} pukul ${rec.jam_mulai}–${rec.jam_selesai} WIB (${rec.judul_kegiatan}${rec.asal_instansi ? ` • ${rec.asal_instansi}` : ''}, blokir s/d ${rec.jam_blokir_sampai || rec.jam_selesai} WIB).`,
      };
    }
  }

  for (const b of bookings) {
    if (b.room_id !== roomId) continue;
    if (excludeBookingId && b.id === excludeBookingId) continue;
    if (!BLOCKING_STATUSES.includes(b.status)) continue;

    if (b.status === 'berlangsung') {
      if (b.tanggal === tanggal) {
        const ongoingStart = timeToMinutes(b.jam_mulai);
        if (blockUntilMin > ongoingStart) {
          return {
            conflict: true,
            type: 'ongoing',
            blockingBooking: b,
            reason: `Ruangan sedang digunakan oleh ${b.nama_pemesan} (${b.asal_instansi}) sejak ${b.jam_mulai} WIB dan belum checkout (estimasi selesai ${b.jam_selesai} WIB).`,
          };
        }
      } else if (tanggal === todayStr && b.tanggal < todayStr) {
        return {
          conflict: true,
          type: 'ongoing',
          blockingBooking: b,
          reason: `Ruangan masih berstatus digunakan sejak ${b.tanggal} oleh ${b.nama_pemesan} dan belum checkout.`,
        };
      }
      continue;
    }

    if (b.tanggal !== tanggal) continue;

    const oldStart = timeToMinutes(b.jam_mulai);
    const oldBlockEnd = Math.min(
      timeToMinutes(b.jam_blokir_sampai || b.jam_selesai),
      closeMin
    );

    if (startMin < oldBlockEnd && blockUntilMin > oldStart) {
      return {
        conflict: true,
        type: 'overlap',
        blockingBooking: b,
        reason: `Jadwal beririsan dengan booking ${b.jam_mulai}–${b.jam_selesai} WIB (masa blokir & toleransi hingga ${b.jam_blokir_sampai || b.jam_selesai} WIB).`,
      };
    }
  }

  return { conflict: false };
}

/**
 * Cari saran slot kosong terdekat di tanggal yang sama.
 */
export function findNearestAvailableSlots({
  roomId,
  tanggal,
  durationMin = 60,
  bookings = [],
  recurringSchedules = [],
  settings = {},
  syncedNow = new Date(),
}) {
  const openMin = timeToMinutes(settings.jam_buka || '07:00');
  const closeMin = timeToMinutes(settings.jam_tutup || '21:00');
  const nowParts = getWibParts(syncedNow);

  let minStart = openMin;
  if (tanggal === nowParts.dateStr) {
    minStart = Math.max(openMin, Math.ceil(nowParts.totalMinutes / 30) * 30);
  }

  const results = [];
  for (let s = minStart; s + durationMin <= closeMin; s += 30) {
    const e = s + durationMin;
    const check = evaluateRoomConflict({
      roomId,
      tanggal,
      jamMulai: minutesToTime(s),
      jamSelesai: minutesToTime(e),
      bookings,
      recurringSchedules,
      settings,
      syncedNow,
    });
    if (!check.conflict) {
      results.push({
        jam_mulai: minutesToTime(s),
        jam_selesai: minutesToTime(e),
      });
      if (results.length >= 4) break;
    }
  }
  return results;
}

/**
 * Evaluasi status live suatu ruangan pada tanggal & rentang jam filter (untuk kartu ruangan).
 */
export function getRoomLiveStatus({
  roomId,
  tanggal,
  jamMulai,
  jamSelesai,
  bookings = [],
  recurringSchedules = [],
  settings = {},
  syncedNow = new Date(),
}) {
  const nowParts = getWibParts(syncedNow);
  const todayStr = nowParts.dateStr;
  const dayOfWeek = getDayOfWeekWib(tanggal);

  // 1. Cek apakah ada booking berlangsung (sedang digunakan & belum checkout)
  const ongoing = bookings.find(
    (b) => b.room_id === roomId && b.status === 'berlangsung'
  );
  if (ongoing && (tanggal === todayStr || tanggal === ongoing.tanggal)) {
    const isOverdue =
      ongoing.tanggal < todayStr ||
      (ongoing.tanggal === todayStr &&
        nowParts.totalMinutes > timeToMinutes(ongoing.jam_selesai));
    return {
      state: isOverdue ? 'overdue' : 'in_use',
      label: isOverdue ? 'Melewati Estimasi' : 'Sedang Digunakan',
      sublabel: isOverdue
        ? `Menunggu checkout • estimasi ${ongoing.jam_selesai} WIB`
        : `Menunggu checkout • estimasi selesai ${ongoing.jam_selesai} WIB`,
      booking: ongoing,
    };
  }

  // 2. Jika user memilih rentang tanggal & jam, cek konflik (termasuk Jadwal Tetap)
  if (tanggal && jamMulai && jamSelesai && timeToMinutes(jamSelesai) > timeToMinutes(jamMulai)) {
    const conflict = evaluateRoomConflict({
      roomId,
      tanggal,
      jamMulai,
      jamSelesai,
      bookings,
      recurringSchedules,
      settings,
      syncedNow,
    });
    if (conflict.conflict) {
      return {
        state: 'occupied',
        label: conflict.type === 'recurring' ? 'Jadwal Tetap' : 'Terisi',
        sublabel:
          conflict.type === 'recurring'
            ? `Jadwal Tetap ${conflict.blockingBooking.jam_mulai}–${conflict.blockingBooking.jam_selesai} WIB`
            : `Terisi ${conflict.blockingBooking.jam_mulai}–${conflict.blockingBooking.jam_selesai} WIB`,
        booking: conflict.blockingBooking,
      };
    }
  } else if (tanggal === todayStr) {
    // Cek apakah saat ini (now) sedang masuk dalam slot booking/toleransi atau Jadwal Tetap hari ini
    const nowMin = nowParts.totalMinutes;
    const currentRecurring = recurringSchedules.find((r) => {
      if (r.room_id !== roomId || Number(r.hari) !== dayOfWeek) return false;
      if (String(r.status || 'aktif').toLowerCase() !== 'aktif') return false;
      const s = timeToMinutes(r.jam_mulai);
      const bl = timeToMinutes(r.jam_blokir_sampai || r.jam_selesai);
      return nowMin >= s && nowMin < bl;
    });
    if (currentRecurring) {
      return {
        state: 'occupied',
        label: 'Jadwal Tetap',
        sublabel: `Rutin ${currentRecurring.jam_mulai}–${currentRecurring.jam_selesai} WIB (${currentRecurring.judul_kegiatan})`,
        booking: currentRecurring,
      };
    }

    const currentBlocking = bookings.find((b) => {
      if (b.room_id !== roomId || b.tanggal !== todayStr) return false;
      if (!BLOCKING_STATUSES.includes(b.status)) return false;
      const s = timeToMinutes(b.jam_mulai);
      const bl = timeToMinutes(b.jam_blokir_sampai || b.jam_selesai);
      return nowMin >= s && nowMin < bl;
    });
    if (currentBlocking) {
      return {
        state: 'occupied',
        label: 'Terisi',
        sublabel: `Jadwal ${currentBlocking.jam_mulai}–${currentBlocking.jam_selesai} WIB`,
        booking: currentBlocking,
      };
    }
  }

  return {
    state: 'available',
    label: 'Tersedia',
    sublabel: 'Siap digunakan',
    booking: null,
  };
}

/**
 * Parse string tipe_layout ("Teater:120, Kelas:80, U-Shape:48") menjadi array objek.
 */
export function parseLayoutCapacities(layoutStr = '', fallbackCapacity = 0) {
  if (!layoutStr) {
    return fallbackCapacity ? [{ name: 'Standar', capacity: fallbackCapacity }] : [];
  }
  return String(layoutStr)
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [name, cap] = part.split(':').map((s) => s.trim());
      return {
        name: name || 'Standar',
        capacity: Number(cap) || fallbackCapacity || 0,
      };
    });
}
