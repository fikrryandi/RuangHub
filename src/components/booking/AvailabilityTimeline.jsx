import { useMemo } from 'react';
import { Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { BLOCKING_STATUSES } from '../../config/constants';
import {
  generateTimeOptions,
  getDayOfWeekWib,
  getWibParts,
  minutesToTime,
  timeToMinutes,
} from '../../utils/time';

/**
 * Kalender/Timeline ketersediaan slot live per 30 menit:
 * - Kosong (hijau lembut, dapat diklik untuk langsung mengisi jam booking)
 * - Terisi (abu-abu/merah, tidak dapat dipilih)
 * - Jadwal Tetap Mingguan (ungu/violet, tidak dapat dipilih)
 * - Masa Toleransi (arsir amber bg-tolerance-hatch)
 * - Sedang Digunakan / Melewati Estimasi (amber, open-ended hingga checkout)
 */
export function AvailabilityTimeline({
  roomId,
  tanggal,
  bookings = [],
  recurringSchedules = [],
  settings = {},
  syncedNow,
  onSelectSlot,
}) {
  const jamBuka = settings.jam_buka || '07:00';
  const jamTutup = settings.jam_tutup || '21:00';
  const closeMin = timeToMinutes(jamTutup);
  const nowParts = getWibParts(syncedNow || new Date());
  const isToday = tanggal === nowParts.dateStr;
  const dayOfWeek = getDayOfWeekWib(tanggal);

  const dayRecurring = useMemo(
    () =>
      recurringSchedules.filter(
        (r) =>
          r.room_id === roomId &&
          Number(r.hari) === dayOfWeek &&
          String(r.status || 'aktif').toLowerCase() === 'aktif'
      ),
    [recurringSchedules, roomId, dayOfWeek]
  );

  const roomBookings = useMemo(
    () =>
      bookings.filter(
        (b) =>
          b.room_id === roomId &&
          BLOCKING_STATUSES.includes(b.status) &&
          (b.tanggal === tanggal || b.status === 'berlangsung')
      ),
    [bookings, roomId, tanggal]
  );

  const ongoingBooking = useMemo(
    () => roomBookings.find((b) => b.status === 'berlangsung'),
    [roomBookings]
  );

  const slots = useMemo(() => {
    const times = generateTimeOptions(jamBuka, jamTutup, 30);
    // Hapus titik akhir jamTutup karena tiap slot mewakili blok 30 menit [t, t+30]
    return times.slice(0, -1).map((startStr) => {
      const sMin = timeToMinutes(startStr);
      const eMin = Math.min(sMin + 30, closeMin);
      const endStr = minutesToTime(eMin);

      const isPast = tanggal < nowParts.dateStr || (isToday && eMin <= nowParts.totalMinutes);

      // Cek apakah ruangan sedang dipakai open-ended (berlangsung belum checkout)
      if (ongoingBooking) {
        const isOngoingTodayOrEarlier =
          ongoingBooking.tanggal === tanggal ||
          (isToday && ongoingBooking.tanggal < nowParts.dateStr);
        if (isOngoingTodayOrEarlier) {
          const ongoingStart =
            ongoingBooking.tanggal < nowParts.dateStr ? 0 : timeToMinutes(ongoingBooking.jam_mulai);
          const ongoingEstEnd = timeToMinutes(ongoingBooking.jam_selesai);
          if (eMin > ongoingStart) {
            const pastEstimation =
              ongoingBooking.tanggal < nowParts.dateStr ||
              sMin >= ongoingEstEnd ||
              nowParts.totalMinutes > ongoingEstEnd;
            return {
              startStr,
              endStr,
              state: pastEstimation ? 'overdue' : 'in_use',
              label: pastEstimation ? 'Melewati estimasi' : 'Sedang digunakan',
              booking: ongoingBooking,
            };
          }
        }
      }

      // Cek Jadwal Tetap mingguan pada hari ini
      for (const rec of dayRecurring) {
        const rStart = timeToMinutes(rec.jam_mulai);
        const rEnd = timeToMinutes(rec.jam_selesai);
        const rBlock = Math.min(timeToMinutes(rec.jam_blokir_sampai || rec.jam_selesai), closeMin);
        if (sMin < rEnd && eMin > rStart) {
          return {
            startStr,
            endStr,
            state: 'recurring',
            label: 'Jadwal Tetap',
            booking: {
              jam_mulai: rec.jam_mulai,
              jam_selesai: rec.jam_selesai,
              asal_instansi: rec.judul_kegiatan,
            },
          };
        }
        if (sMin < rBlock && eMin > rEnd) {
          return {
            startStr,
            endStr,
            state: 'tolerance',
            label: 'Masa Toleransi',
            booking: {
              jam_mulai: rec.jam_mulai,
              jam_selesai: rec.jam_selesai,
              asal_instansi: rec.judul_kegiatan,
            },
          };
        }
      }

      // Cek pending / approved pada tanggal yang sama
      for (const b of roomBookings) {
        if (b.tanggal !== tanggal || b.status === 'berlangsung') continue;
        const bStart = timeToMinutes(b.jam_mulai);
        const bEnd = timeToMinutes(b.jam_selesai);
        const bBlock = Math.min(timeToMinutes(b.jam_blokir_sampai || b.jam_selesai), closeMin);

        if (sMin < bEnd && eMin > bStart) {
          return {
            startStr,
            endStr,
            state: 'occupied',
            label: 'Terisi',
            booking: b,
          };
        }
        if (sMin < bBlock && eMin > bEnd) {
          return {
            startStr,
            endStr,
            state: 'tolerance',
            label: 'Masa Toleransi',
            booking: b,
          };
        }
      }

      if (isPast) {
        return { startStr, endStr, state: 'past', label: 'Lewat', booking: null };
      }

      return { startStr, endStr, state: 'available', label: 'Tersedia', booking: null };
    });
  }, [jamBuka, jamTutup, closeMin, tanggal, nowParts, isToday, ongoingBooking, roomBookings, dayRecurring]);

  const canSelect = typeof onSelectSlot === 'function';
  const tileStyle = {
    available: canSelect
      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:border-emerald-400 hover:bg-emerald-100 cursor-pointer dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200 dark:hover:bg-emerald-500/20'
      : 'border-emerald-200 bg-emerald-50/70 text-emerald-900 cursor-default dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200',
    occupied:
      'border-rose-200 bg-rose-50 text-rose-800 cursor-not-allowed dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200',
    recurring:
      'border-violet-300 bg-violet-100/90 text-violet-900 cursor-not-allowed dark:border-violet-500/40 dark:bg-violet-500/20 dark:text-violet-200',
    tolerance:
      'border-gold-300 bg-tolerance-hatch text-amber-900 cursor-not-allowed dark:border-gold-500/40 dark:text-gold-200',
    in_use:
      'border-amber-300 bg-amber-100 text-amber-950 cursor-not-allowed dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200',
    overdue:
      'border-amber-400 bg-amber-200/80 text-amber-950 cursor-not-allowed dark:border-amber-400/60 dark:bg-amber-500/30 dark:text-amber-100',
    past: 'border-slate-200 bg-slate-100/80 text-slate-400 cursor-not-allowed dark:border-navy-800 dark:bg-navy-800/40 dark:text-slate-500',
  };

  return (
    <div className="min-w-0 w-full space-y-4">
      {/* Peringatan jika ruangan sedang dipakai belum checkout */}
      {ongoingBooking && (ongoingBooking.tanggal === tanggal || isToday) && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-100 sm:p-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="min-w-0">
            <p className="font-bold">
              Ruangan Sedang Digunakan — Menunggu Checkout
            </p>
            <p className="mt-0.5 text-xs leading-relaxed opacity-90">
              Sedang digunakan oleh <strong>{ongoingBooking.nama_pemesan}</strong> ({ongoingBooking.asal_instansi}) sejak{' '}
              <strong>{ongoingBooking.jam_mulai} WIB</strong> dengan estimasi selesai{' '}
              <strong>{ongoingBooking.jam_selesai} WIB</strong>. Ruangan tetap berstatus terisi sampai pemesan melakukan checkout.
            </p>
          </div>
        </div>
      )}

      {/* Legenda */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 sm:text-xs">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 shrink-0 rounded border border-emerald-300 bg-emerald-100 dark:bg-emerald-500/30" />
          {canSelect ? 'Tersedia (klik untuk pesan)' : 'Tersedia'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 shrink-0 rounded border border-rose-300 bg-rose-100 dark:bg-rose-500/30" />
          Terisi
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 shrink-0 rounded border border-violet-300 bg-violet-100 dark:bg-violet-500/30" />
          Jadwal Tetap
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 shrink-0 rounded border border-gold-400 bg-tolerance-hatch" />
          Toleransi ({settings.durasi_toleransi_menit || 30} mnt)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 shrink-0 rounded border border-amber-400 bg-amber-200 dark:bg-amber-500/40" />
          Dipakai / Lewat Estimasi
        </span>
      </div>

      {/* Grid Slot 30 Menit */}
      <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-3">
        {slots.map((slot) => {
          const selectable = slot.state === 'available' && typeof onSelectSlot === 'function';
          return (
            <button
              key={slot.startStr}
              type="button"
              disabled={!selectable}
              onClick={() => selectable && onSelectSlot(slot.startStr)}
              className={`flex min-w-0 w-full flex-col items-start rounded-xl border px-2.5 py-2 text-left transition sm:px-3 ${tileStyle[slot.state]}`}
              title={
                slot.booking
                  ? `${slot.label}: ${slot.booking.jam_mulai}–${slot.booking.jam_selesai} (${slot.booking.asal_instansi})`
                  : `${slot.startStr}–${slot.endStr} WIB (${slot.label})`
              }
            >
              <span className="tabular-nums flex w-full items-center gap-1 text-[11.5px] font-bold sm:text-xs">
                <Clock className="h-3 w-3 shrink-0 opacity-70" />
                <span className="truncate">{slot.startStr}–{slot.endStr}</span>
              </span>
              <span className="mt-0.5 w-full truncate text-[11px] font-semibold opacity-85">
                {slot.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Daftar Jadwal Terisi & Jadwal Tetap Hari Ini */}
      {roomBookings.filter((b) => b.tanggal === tanggal).length > 0 || dayRecurring.length > 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-navy-800 dark:bg-navy-900/50">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Jadwal Terdaftar pada Tanggal Ini
          </h4>
          <ul className="mt-2.5 divide-y divide-slate-200/70 dark:divide-navy-800">
            {dayRecurring
              .slice()
              .sort((a, b) => a.jam_mulai.localeCompare(b.jam_mulai))
              .map((rec) => (
                <li key={rec.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <span className="tabular-nums font-bold text-violet-900 dark:text-violet-200">
                      {rec.jam_mulai} – {rec.jam_selesai} WIB
                    </span>
                    <span className="ml-2 text-slate-500 dark:text-slate-400">
                      (blokir s/d {rec.jam_blokir_sampai} WIB)
                    </span>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                      {rec.judul_kegiatan} • {rec.asal_instansi || 'Internal'}
                    </p>
                  </div>
                  <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-bold text-violet-800 dark:bg-violet-500/20 dark:text-violet-200">
                    Jadwal Tetap Mingguan
                  </span>
                </li>
              ))}
            {roomBookings
              .filter((b) => b.tanggal === tanggal)
              .sort((a, b) => a.jam_mulai.localeCompare(b.jam_mulai))
              .map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <span className="tabular-nums font-bold text-navy-950 dark:text-white">
                      {b.jam_mulai} – {b.jam_selesai} WIB
                    </span>
                    <span className="ml-2 text-slate-500 dark:text-slate-400">
                      (blokir s/d {b.jam_blokir_sampai} WIB)
                    </span>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                      {b.keperluan} • {b.asal_instansi}
                    </p>
                  </div>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 dark:bg-navy-800 dark:text-slate-300 dark:ring-navy-700">
                    {b.status === 'berlangsung' ? 'Sedang Digunakan' : b.status === 'approved' ? 'Disetujui' : 'Pending'}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200/70 bg-emerald-50/50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
          Belum ada jadwal terisi pada tanggal ini. Seluruh slot masih tersedia!
        </div>
      )}
    </div>
  );
}
