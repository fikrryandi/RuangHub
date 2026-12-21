import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon } from 'lucide-react';
import { api } from '../../services/api';
import { useLiveData } from '../../hooks/useLiveData';
import { StatusBadge } from '../../components/common/StatusBadge';
import { BLOCKING_STATUSES, MONTHS_ID } from '../../config/constants';
import {
  formatTanggalId,
  generateTimeOptions,
  getDayOfWeekWib,
  getWibParts,
  timeToMinutes,
} from '../../utils/time';

function addDays(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta, 12, 0, 0));
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function CalendarPage() {
  const { apiConfigured, getSyncedNow } = useLiveData();
  const todayStr = getWibParts(getSyncedNow()).dateStr;

  const [view, setView] = useState('month'); // month | week | day
  const [anchorDate, setAnchorDate] = useState(todayStr);
  const [roomFilter, setRoomFilter] = useState('');

  const query = useQuery({
    queryKey: ['admin-bookings'],
    queryFn: () => api.getAdminBookings(),
    enabled: apiConfigured,
    staleTime: 1000 * 60 * 5,
    placeholderData: (prev) => prev,
  });

  const rooms = query.data?.rooms || [];
  const settings = query.data?.settings || {};
  const roomsMap = useMemo(() => {
    const m = {};
    rooms.forEach((r) => {
      m[r.id] = r.nama;
    });
    return m;
  }, [rooms]);
  const recurringSchedules = useMemo(() => {
    return (query.data?.recurring_schedules || []).filter((r) => {
      if (roomFilter && r.room_id !== roomFilter) return false;
      return String(r.status || 'aktif').toLowerCase() === 'aktif';
    });
  }, [query.data?.recurring_schedules, roomFilter]);
  const bookings = useMemo(() => {
    return (query.data?.bookings || []).filter((b) => {
      if (roomFilter && b.room_id !== roomFilter) return false;
      return b.status !== 'rejected' && b.status !== 'cancelled';
    });
  }, [query.data?.bookings, roomFilter]);

  const navigatePeriod = (dir) => {
    if (view === 'day') {
      setAnchorDate((d) => addDays(d, dir));
    } else if (view === 'week') {
      setAnchorDate((d) => addDays(d, dir * 7));
    } else {
      const [y, m] = anchorDate.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1 + dir, 1, 12, 0, 0));
      const pad = (n) => String(n).padStart(2, '0');
      setAnchorDate(`${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-01`);
    }
  };

  // Generate grid bulan
  const monthDays = useMemo(() => {
    const [y, m] = anchorDate.split('-').map(Number);
    const firstDay = new Date(Date.UTC(y, m - 1, 1, 12, 0, 0));
    const startOffset = firstDay.getUTCDay(); // 0=Minggu
    const startDate = addDays(`${y}-${String(m).padStart(2, '0')}-01`, -startOffset);
    return Array.from({ length: 42 }, (_, idx) => {
      const dateStr = addDays(startDate, idx);
      return {
        dateStr,
        inCurrentMonth: Number(dateStr.split('-')[1]) === m,
        dayNum: Number(dateStr.split('-')[2]),
      };
    });
  }, [anchorDate]);

  // Generate 7 hari untuk tampilan minggu
  const weekDays = useMemo(() => {
    const [y, m, d] = anchorDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    const offset = dt.getUTCDay();
    const sunday = addDays(anchorDate, -offset);
    return Array.from({ length: 7 }, (_, i) => addDays(sunday, i));
  }, [anchorDate]);

  const bookingsByDate = useMemo(() => {
    const map = {};
    bookings.forEach((b) => {
      if (!map[b.tanggal]) map[b.tanggal] = [];
      map[b.tanggal].push(b);
    });
    Object.values(map).forEach((arr) =>
      arr.sort((a, b) => a.jam_mulai.localeCompare(b.jam_mulai))
    );
    return map;
  }, [bookings]);

  const getItemsForDate = (dateStr) => {
    const regular = bookingsByDate[dateStr] || [];
    const dow = getDayOfWeekWib(dateStr);
    const recItems = recurringSchedules
      .filter((r) => Number(r.hari) === dow)
      .map((r) => ({
        id: `rec-${r.id}-${dateStr}`,
        is_recurring: true,
        room_id: r.room_id,
        room_name: roomsMap[r.room_id] || r.room_id,
        nama_pemesan: r.penanggung_jawab || 'Jadwal Tetap',
        asal_instansi: r.asal_instansi || 'Rutin Mingguan',
        keperluan: r.judul_kegiatan,
        tanggal: dateStr,
        jam_mulai: r.jam_mulai,
        jam_selesai: r.jam_selesai,
        jam_blokir_sampai: r.jam_blokir_sampai || r.jam_selesai,
        status: 'approved',
      }));
    return [...recItems, ...regular].sort((a, b) => a.jam_mulai.localeCompare(b.jam_mulai));
  };

  const [ay, am] = anchorDate.split('-').map(Number);
  const periodLabel =
    view === 'month'
      ? `${MONTHS_ID[am - 1]} ${ay}`
      : view === 'week'
      ? `${formatTanggalId(weekDays[0], true)} – ${formatTanggalId(weekDays[6], true)}`
      : formatTanggalId(anchorDate);

  const dayHours = useMemo(
    () => generateTimeOptions(settings.jam_buka || '07:00', settings.jam_tutup || '21:00', 60),
    [settings.jam_buka, settings.jam_tutup]
  );

  return (
    <div className="space-y-5">
      {/* Toolbar Kalender Berwarna */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-gradient-to-r from-navy-950 via-sky-950 to-teal-900 p-4 text-white shadow-elevated sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigatePeriod(-1)}
            aria-label="Periode sebelumnya"
            className="rounded-xl border border-white/20 bg-white/10 p-2 text-white transition hover:bg-white/20"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setAnchorDate(todayStr)}
            className="rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/30"
          >
            Hari Ini
          </button>
          <button
            type="button"
            onClick={() => navigatePeriod(1)}
            aria-label="Periode berikutnya"
            className="rounded-xl border border-white/20 bg-white/10 p-2 text-white transition hover:bg-white/20"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <h2 className="ml-2 flex items-center gap-2 text-sm font-extrabold text-white sm:text-base">
            <CalendarIcon className="h-4 w-4 text-gold-300" />
            {periodLabel}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={roomFilter}
            onChange={(e) => setRoomFilter(e.target.value)}
            className="rounded-xl border border-white/20 bg-navy-900/80 px-3 py-2 text-xs font-semibold text-white"
          >
            <option value="">Semua Ruangan</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nama}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-xl bg-white/10 p-1 backdrop-blur-md">
            {[
              { id: 'month', label: 'Bulan' },
              { id: 'week', label: 'Minggu' },
              { id: 'day', label: 'Hari' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setView(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  view === tab.id
                    ? 'bg-emerald-400 text-navy-950 shadow-sm'
                    : 'text-slate-200 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* TAMPILAN BULAN */}
      {view === 'month' && (
        <div className="overflow-hidden rounded-3xl border border-sky-200/70 bg-white shadow-soft dark:border-navy-800 dark:bg-navy-900">
          <div className="grid grid-cols-7 bg-gradient-to-r from-navy-950 via-navy-900 to-sky-950 text-center text-[11px] font-bold uppercase text-sky-100">
            {['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'].map((d) => (
              <div key={d} className="py-3">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-navy-800">
            {monthDays.map((cell) => {
              const items = getItemsForDate(cell.dateStr);
              const isToday = cell.dateStr === todayStr;
              return (
                <div
                  key={cell.dateStr}
                  onClick={() => {
                    setAnchorDate(cell.dateStr);
                    setView('day');
                  }}
                  className={`min-h-[96px] cursor-pointer p-2 transition hover:bg-slate-50/90 dark:hover:bg-navy-800/40 ${
                    !cell.inCurrentMonth ? 'bg-slate-50/50 opacity-50 dark:bg-navy-950/40' : ''
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                        isToday
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {items.length > 0 && (
                      <span className="text-[10px] font-bold text-slate-400">{items.length}</span>
                    )}
                  </div>
                  <div className="mt-1.5 space-y-1">
                    {items.slice(0, 3).map((b) => (
                      <div
                        key={b.id}
                        className={`truncate rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          b.is_recurring
                            ? 'bg-violet-100 text-violet-900 dark:bg-violet-500/25 dark:text-violet-200'
                            : b.is_overdue
                            ? 'bg-amber-200 text-amber-950'
                            : b.status === 'berlangsung'
                            ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/25 dark:text-emerald-200'
                            : b.status === 'pending'
                            ? 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200'
                            : 'bg-sky-100 text-sky-900 dark:bg-sky-500/20 dark:text-sky-200'
                        }`}
                      >
                        {b.is_recurring ? '★ ' : ''}
                        {b.jam_mulai} {b.room_name}
                      </div>
                    ))}
                    {items.length > 3 && (
                      <p className="text-[10px] font-bold text-slate-400">
                        +{items.length - 3} lainnya
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAMPILAN MINGGU */}
      {view === 'week' && (
        <div className="grid gap-3 md:grid-cols-7">
          {weekDays.map((dateStr) => {
            const items = getItemsForDate(dateStr);
            const isToday = dateStr === todayStr;
            return (
              <div
                key={dateStr}
                className={`rounded-2xl border bg-white p-3 shadow-soft dark:bg-navy-900 ${
                  isToday
                    ? 'border-emerald-400 ring-2 ring-emerald-400/20 dark:border-emerald-500'
                    : 'border-slate-200/90 dark:border-navy-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setAnchorDate(dateStr);
                    setView('day');
                  }}
                  className="w-full border-b border-slate-100 pb-2 text-left dark:border-navy-800"
                >
                  <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    {formatTanggalId(dateStr).split(',')[0]}
                  </p>
                  <p className="text-xs font-extrabold text-navy-950 dark:text-white">
                    {formatTanggalId(dateStr, true)}
                  </p>
                </button>
                <div className="mt-2.5 space-y-2">
                  {items.length === 0 ? (
                    <p className="py-4 text-center text-[11px] text-slate-400">Kosong</p>
                  ) : (
                    items.map((b) => (
                      <div
                        key={b.id}
                        className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-[11px] dark:border-navy-700 dark:bg-navy-800/70"
                      >
                        <div className="p-2">
                          <p className="tabular-nums font-bold text-navy-950 dark:text-white">
                            {b.jam_mulai}–{b.jam_selesai}
                          </p>
                          <p className="truncate font-semibold text-emerald-700 dark:text-emerald-400">
                            {b.room_name}
                          </p>
                          <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                            {b.nama_pemesan}
                          </p>
                        </div>
                        {BLOCKING_STATUSES.includes(b.status) && b.jam_blokir_sampai > b.jam_selesai && (
                          <div className="bg-tolerance-hatch px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:text-gold-200">
                            Toleransi s/d {b.jam_blokir_sampai}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAMPILAN HARI (Timeline + Blok Toleransi Jelas) */}
      {view === 'day' && (
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-soft dark:border-navy-800 dark:bg-navy-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-navy-950 dark:text-white">
              Jadwal Harian — {formatTanggalId(anchorDate)}
            </h3>
            <span className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="h-3 w-5 rounded border border-gold-400 bg-tolerance-hatch" />
              Blok Masa Toleransi
            </span>
          </div>

          {getItemsForDate(anchorDate).length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-400">
              Tidak ada jadwal booking pada {formatTanggalId(anchorDate)}.
            </p>
          ) : (
            <div className="space-y-3">
              {getItemsForDate(anchorDate).map((b) => {
                const openMin = timeToMinutes(settings.jam_buka || '07:00');
                const closeMin = timeToMinutes(settings.jam_tutup || '21:00');
                const totalSpan = Math.max(60, closeMin - openMin);
                const startPct = Math.max(0, ((timeToMinutes(b.jam_mulai) - openMin) / totalSpan) * 100);
                const mainPct = Math.max(
                  4,
                  ((timeToMinutes(b.jam_selesai) - timeToMinutes(b.jam_mulai)) / totalSpan) * 100
                );
                const tolEnd = Math.min(closeMin, timeToMinutes(b.jam_blokir_sampai || b.jam_selesai));
                const tolPct = Math.max(
                  0,
                  ((tolEnd - timeToMinutes(b.jam_selesai)) / totalSpan) * 100
                );

                return (
                  <div
                    key={b.id}
                    className="rounded-2xl border border-slate-200/80 p-4 dark:border-navy-800"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-extrabold text-navy-950 dark:text-white">
                          {b.room_name}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {b.nama_pemesan} ({b.asal_instansi}) • {b.keperluan}
                        </p>
                      </div>
                      {b.is_recurring ? (
                        <span className="inline-flex items-center rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-800 dark:bg-violet-500/20 dark:text-violet-200">
                          Jadwal Tetap Mingguan
                        </span>
                      ) : (
                        <StatusBadge status={b.status} isOverdue={b.is_overdue} />
                      )}
                    </div>

                    {/* Visual Bar Timeline */}
                    <div className="mt-3">
                      <div className="relative h-7 w-full overflow-hidden rounded-xl bg-slate-100 dark:bg-navy-950">
                        <div
                          style={{ left: `${startPct}%`, width: `${mainPct}%` }}
                          className={`absolute bottom-0 top-0 flex items-center justify-center text-[10px] font-bold text-white ${
                            b.is_recurring
                              ? 'bg-violet-600'
                              : b.is_overdue
                              ? 'bg-amber-500 text-navy-950'
                              : b.status === 'berlangsung'
                              ? 'bg-emerald-600'
                              : b.status === 'pending'
                              ? 'bg-amber-500'
                              : 'bg-sky-600'
                          }`}
                        >
                          {b.jam_mulai}–{b.jam_selesai}
                        </div>
                        {tolPct > 0 && BLOCKING_STATUSES.includes(b.status) && (
                          <div
                            style={{ left: `${startPct + mainPct}%`, width: `${tolPct}%` }}
                            className="bg-tolerance-hatch absolute bottom-0 top-0 border-l border-dashed border-gold-500"
                            title={`Masa toleransi hingga ${b.jam_blokir_sampai} WIB`}
                          />
                        )}
                      </div>
                      <div className="mt-1 flex justify-between text-[10px] font-medium text-slate-400">
                        <span>{dayHours[0]}</span>
                        <span>{dayHours[Math.floor(dayHours.length / 2)]}</span>
                        <span>{dayHours[dayHours.length - 1]}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
