import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Repeat,
  Clock,
  Users,
  Building2,
  Coffee,
  Sparkles,
  Filter,
} from 'lucide-react';
import { api } from '../../services/api';
import { useLiveData } from '../../hooks/useLiveData';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';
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

const COLOR_LEGEND = [
  {
    key: 'recurring',
    label: 'Jadwal Tetap',
    desc: 'Rutin mingguan',
    dotClass: 'bg-gradient-to-r from-[#7c3aed] to-[#a855f7]',
    pillClass:
      'border-violet-200 bg-violet-50/90 text-violet-900 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-200',
  },
  {
    key: 'berlangsung',
    label: 'Sedang Dipakai',
    desc: 'Aktif live',
    dotClass: 'bg-gradient-to-r from-[#10b981] to-[#34d399]',
    pillClass:
      'border-emerald-200 bg-emerald-50/90 text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200',
  },
  {
    key: 'approved',
    label: 'Disetujui',
    desc: 'Terjadwal',
    dotClass: 'bg-gradient-to-r from-[#0ea5e9] to-[#2563eb]',
    pillClass:
      'border-sky-200 bg-sky-50/90 text-sky-900 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-200',
  },
  {
    key: 'pending',
    label: 'Menunggu ACC',
    desc: 'Pending admin',
    dotClass: 'bg-gradient-to-r from-[#fbbf24] to-[#f59e0b]',
    pillClass:
      'border-amber-200 bg-amber-50/90 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200',
  },
  {
    key: 'overdue',
    label: 'Melewati Estimasi',
    desc: 'Belum checkout',
    dotClass: 'bg-gradient-to-r from-[#f43f5e] to-[#e11d48]',
    pillClass:
      'border-rose-200 bg-rose-50/90 text-rose-900 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200',
  },
  {
    key: 'selesai',
    label: 'Selesai',
    desc: 'Sudah checkout',
    dotClass: 'bg-gradient-to-r from-slate-400 to-teal-500',
    pillClass:
      'border-slate-200 bg-slate-100/90 text-slate-700 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-300',
  },
];

function getEventCategory(b) {
  if (b.is_overdue) return 'overdue';
  if (b.status === 'berlangsung') return 'berlangsung';
  if (b.is_recurring || b.dibuat_oleh === 'jadwal_tetap') {
    if (b.status === 'selesai') return 'selesai';
    return 'recurring';
  }
  if (b.status === 'pending') return 'pending';
  if (b.status === 'selesai') return 'selesai';
  return 'approved';
}

function getEventChipStyle(b) {
  const cat = getEventCategory(b);
  switch (cat) {
    case 'overdue':
      return {
        chip: 'border-l-[3px] border-l-rose-600 bg-gradient-to-r from-rose-100 to-pink-50 text-rose-950 dark:from-rose-500/30 dark:to-pink-500/20 dark:text-rose-100',
        card: 'border-rose-200 border-l-4 border-l-rose-500 bg-gradient-to-br from-rose-50 via-pink-50/60 to-white dark:border-rose-500/40 dark:from-rose-500/15 dark:to-navy-900',
        bar: 'bg-gradient-to-r from-[#f43f5e] to-[#e11d48] text-white',
        text: 'text-rose-700 dark:text-rose-300',
      };
    case 'berlangsung':
      return {
        chip: 'border-l-[3px] border-l-emerald-600 bg-gradient-to-r from-emerald-100 to-teal-50 text-emerald-950 dark:from-emerald-500/30 dark:to-teal-500/20 dark:text-emerald-100',
        card: 'border-emerald-200 border-l-4 border-l-emerald-500 bg-gradient-to-br from-emerald-50 via-teal-50/70 to-white dark:border-emerald-500/40 dark:from-emerald-500/15 dark:to-navy-900',
        bar: 'bg-gradient-to-r from-[#059669] via-[#10b981] to-[#34d399] text-white',
        text: 'text-emerald-700 dark:text-emerald-300',
      };
    case 'recurring':
      return {
        chip: 'border-l-[3px] border-l-violet-600 bg-gradient-to-r from-violet-100 to-purple-50 text-violet-950 dark:from-violet-500/30 dark:to-purple-500/20 dark:text-violet-100',
        card: 'border-violet-200 border-l-4 border-l-violet-500 bg-gradient-to-br from-violet-50 via-purple-50/60 to-white dark:border-violet-500/40 dark:from-violet-500/15 dark:to-navy-900',
        bar: 'bg-gradient-to-r from-[#6d28d9] via-[#7c3aed] to-[#a855f7] text-white',
        text: 'text-violet-700 dark:text-violet-300',
      };
    case 'pending':
      return {
        chip: 'border-l-[3px] border-l-amber-500 bg-gradient-to-r from-amber-100 to-yellow-50 text-amber-950 dark:from-amber-500/30 dark:to-yellow-500/20 dark:text-amber-100',
        card: 'border-amber-200 border-l-4 border-l-amber-500 bg-gradient-to-br from-amber-50 via-yellow-50/60 to-white dark:border-amber-500/40 dark:from-amber-500/15 dark:to-navy-900',
        bar: 'bg-gradient-to-r from-[#f59e0b] to-[#ea580c] text-white',
        text: 'text-amber-700 dark:text-amber-300',
      };
    case 'selesai':
      return {
        chip: 'border-l-[3px] border-l-slate-400 bg-slate-100 text-slate-700 dark:bg-navy-800 dark:text-slate-300',
        card: 'border-slate-200 border-l-4 border-l-slate-400 bg-gradient-to-br from-slate-50 to-white dark:border-navy-700 dark:from-navy-800/80 dark:to-navy-900',
        bar: 'bg-gradient-to-r from-slate-500 to-teal-600 text-white',
        text: 'text-slate-600 dark:text-slate-300',
      };
    default:
      return {
        chip: 'border-l-[3px] border-l-sky-600 bg-gradient-to-r from-sky-100 to-blue-50 text-sky-950 dark:from-sky-500/30 dark:to-blue-500/20 dark:text-sky-100',
        card: 'border-sky-200 border-l-4 border-l-sky-500 bg-gradient-to-br from-sky-50 via-blue-50/60 to-white dark:border-sky-500/40 dark:from-sky-500/15 dark:to-navy-900',
        bar: 'bg-gradient-to-r from-[#0ea5e9] via-[#2563eb] to-[#4f46e5] text-white',
        text: 'text-sky-700 dark:text-sky-300',
      };
  }
}

export function CalendarPage() {
  const { apiConfigured, getSyncedNow } = useLiveData();
  const todayStr = getWibParts(getSyncedNow()).dateStr;

  const [view, setView] = useState('month'); // month | week | day
  const [anchorDate, setAnchorDate] = useState(todayStr);
  const [roomFilter, setRoomFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all'); // all | recurring | berlangsung | approved | pending | overdue | selesai
  const [selectedEvent, setSelectedEvent] = useState(null);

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
        dayOfWeek: idx % 7,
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

  // Gabungkan booking nyata + jadwal tetap virtual (deduplikasi otomatis bila jadwal tetap hari itu sudah masuk Bookings!)
  const getItemsForDate = (dateStr, applyCategoryFilter = true) => {
    const regular = bookingsByDate[dateStr] || [];
    const dow = getDayOfWeekWib(dateStr);

    const materializedKeys = new Set(
      regular
        .filter((b) => b.dibuat_oleh === 'jadwal_tetap')
        .map((b) => `${b.room_id}|${b.jam_mulai}`)
    );

    const recItems = recurringSchedules
      .filter((r) => Number(r.hari) === dow && !materializedKeys.has(`${r.room_id}|${r.jam_mulai}`))
      .map((r) => ({
        id: `rec-${r.id}-${dateStr}`,
        is_recurring: true,
        dibuat_oleh: 'jadwal_tetap',
        room_id: r.room_id,
        room_name: roomsMap[r.room_id] || r.room_id,
        nama_pemesan: r.penanggung_jawab || 'Jadwal Tetap',
        asal_instansi: r.asal_instansi || 'Rutin Mingguan',
        keperluan: r.judul_kegiatan,
        pesan_ob: r.pesan_ob || '',
        tanggal: dateStr,
        jam_mulai: r.jam_mulai,
        jam_selesai: r.jam_selesai,
        jam_blokir_sampai: r.jam_blokir_sampai || r.jam_selesai,
        status: 'approved',
      }));

    const combined = [...recItems, ...regular].sort((a, b) =>
      a.jam_mulai.localeCompare(b.jam_mulai)
    );

    if (!applyCategoryFilter || categoryFilter === 'all') return combined;
    return combined.filter((item) => getEventCategory(item) === categoryFilter);
  };

  // Hitung jumlah event per kategori pada periode yang sedang ditampilkan untuk legend interaktif
  const visibleCategoryCounts = useMemo(() => {
    const dates =
      view === 'month'
        ? monthDays.filter((d) => d.inCurrentMonth).map((d) => d.dateStr)
        : view === 'week'
        ? weekDays
        : [anchorDate];

    const counts = {
      all: 0,
      recurring: 0,
      berlangsung: 0,
      approved: 0,
      pending: 0,
      overdue: 0,
      selesai: 0,
    };
    dates.forEach((ds) => {
      const items = getItemsForDate(ds, false);
      items.forEach((it) => {
        counts.all += 1;
        const cat = getEventCategory(it);
        if (counts[cat] !== undefined) counts[cat] += 1;
      });
    });
    return counts;
  }, [view, monthDays, weekDays, anchorDate, bookingsByDate, recurringSchedules, roomsMap]);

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
      {/* Toolbar Kalender Berwarna Gradien Mewah */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#047857] via-[#059669] to-[#0ea5e9] p-5 text-white shadow-elevated sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-12 h-44 w-56 rotate-12 bg-white/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-14 left-1/3 h-40 w-40 rounded-full bg-gold-400/20 blur-3xl"
        />

        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => navigatePeriod(-1)}
                aria-label="Periode sebelumnya"
                className="rounded-xl border border-white/25 bg-white/15 p-2 text-white backdrop-blur-sm transition hover:bg-white/25"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate(todayStr)}
                className="rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold text-emerald-800 shadow-sm transition hover:bg-emerald-50"
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={() => navigatePeriod(1)}
                aria-label="Periode berikutnya"
                className="rounded-xl border border-white/25 bg-white/15 p-2 text-white backdrop-blur-sm transition hover:bg-white/25"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="ml-1">
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-white sm:text-xl">
                <CalendarIcon className="h-5 w-5 text-gold-300" />
                {periodLabel}
              </h2>
              <p className="text-[11px] font-medium text-emerald-100">
                {visibleCategoryCounts.all} jadwal terjadwal pada tampilan ini • Update otomatis LIVE
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value)}
              className="rounded-xl border border-white/25 bg-navy-950/40 px-3.5 py-2 text-xs font-bold text-white backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-white/40"
            >
              <option value="" className="text-slate-900">
                Semua Ruangan
              </option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id} className="text-slate-900">
                  {r.nama}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-xl bg-black/25 p-1 backdrop-blur-md">
              {[
                { id: 'month', label: 'Bulan' },
                { id: 'week', label: 'Minggu' },
                { id: 'day', label: 'Hari' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setView(tab.id)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-extrabold transition ${
                    view === tab.id
                      ? 'bg-white text-emerald-800 shadow-sm'
                      : 'text-white/85 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* KETERANGAN WARNA INTERAKTIF (Legend + Filter Cepat per Status) */}
      <div className="rounded-3xl border border-slate-200/80 bg-gradient-to-r from-white via-emerald-50/30 to-violet-50/30 p-4 shadow-soft dark:border-navy-800 dark:from-navy-900 dark:via-navy-900 dark:to-navy-950">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold text-navy-950 dark:text-white">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-emerald-500 text-white shadow-xs">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <span>Keterangan Warna Jadwal</span>
            <span className="hidden text-[11px] font-medium text-slate-400 sm:inline">
              (Klik label warna untuk menyaring tampilan kalender)
            </span>
          </div>

          {categoryFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-200/80 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-300 dark:bg-navy-800 dark:text-slate-200"
            >
              <Filter className="h-3 w-3" />
              Tampilkan Semua ({visibleCategoryCounts.all})
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {COLOR_LEGEND.map((item) => {
            const isSelected = categoryFilter === item.key;
            const count = visibleCategoryCounts[item.key] || 0;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setCategoryFilter((prev) => (prev === item.key ? 'all' : item.key))}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  item.pillClass
                } ${
                  isSelected
                    ? 'scale-[1.03] ring-2 ring-navy-900/30 shadow-sm dark:ring-white/40'
                    : 'hover:scale-[1.02] hover:shadow-xs'
                }`}
              >
                <span className={`h-3 w-3 shrink-0 rounded-full shadow-xs ${item.dotClass}`} />
                <span>{item.label}</span>
                <span className="tabular-nums rounded-full bg-white/80 px-1.5 py-0.5 text-[10px] font-extrabold text-navy-900 dark:bg-navy-950/70 dark:text-white">
                  {count}
                </span>
              </button>
            );
          })}

          {/* Legend Masa Toleransi */}
          <span className="inline-flex items-center gap-2 rounded-xl border border-amber-300/80 bg-amber-50/70 px-3 py-1.5 text-xs font-bold text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <span className="h-3.5 w-5 rounded border border-amber-400 bg-tolerance-hatch" />
            <span>Masa Toleransi ({settings.durasi_toleransi_menit || 30} mnt)</span>
          </span>
        </div>
      </div>

      {/* TAMPILAN BULAN */}
      {view === 'month' && (
        <div className="overflow-hidden rounded-3xl border border-emerald-200/80 bg-white shadow-soft dark:border-navy-800 dark:bg-navy-900">
          {/* Header Hari Berwarna */}
          <div className="grid grid-cols-7 bg-gradient-to-r from-[#0f172a] via-[#1e3a5f] to-[#065f46] text-center text-[11px] font-extrabold uppercase tracking-wider text-white">
            {[
              { label: 'Min', weekend: true },
              { label: 'Sen', weekend: false },
              { label: 'Sel', weekend: false },
              { label: 'Rab', weekend: false },
              { label: 'Kam', weekend: false },
              { label: 'Jum', weekend: false },
              { label: 'Sab', weekend: true },
            ].map((d) => (
              <div
                key={d.label}
                className={`py-3.5 ${d.weekend ? 'bg-rose-500/20 text-rose-200' : 'text-emerald-50'}`}
              >
                {d.label}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200/70 dark:divide-navy-800">
            {monthDays.map((cell) => {
              const items = getItemsForDate(cell.dateStr);
              const isToday = cell.dateStr === todayStr;
              const isWeekend = cell.dayOfWeek === 0 || cell.dayOfWeek === 6;

              return (
                <div
                  key={cell.dateStr}
                  onClick={() => {
                    setAnchorDate(cell.dateStr);
                    setView('day');
                  }}
                  className={`min-h-[110px] cursor-pointer p-2 transition hover:bg-emerald-50/50 dark:hover:bg-navy-800/50 ${
                    isToday
                      ? 'bg-gradient-to-br from-emerald-50 via-teal-50/70 to-white ring-2 ring-inset ring-emerald-400 dark:from-emerald-500/15 dark:via-teal-500/10 dark:to-navy-900 dark:ring-emerald-500/60'
                      : !cell.inCurrentMonth
                      ? 'bg-slate-50/70 opacity-45 dark:bg-navy-950/60'
                      : isWeekend
                      ? 'bg-rose-50/25 dark:bg-rose-500/5'
                      : 'bg-white dark:bg-navy-900'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-extrabold ${
                        isToday
                          ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm shadow-emerald-500/40'
                          : isWeekend && cell.inCurrentMonth
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {cell.dayNum}
                    </span>

                    {items.length > 0 && (
                      <span
                        className={`tabular-nums rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                          isToday
                            ? 'bg-emerald-600 text-white'
                            : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200'
                        }`}
                      >
                        {items.length}
                      </span>
                    )}
                  </div>

                  <div className="mt-1.5 space-y-1">
                    {items.slice(0, 3).map((b) => {
                      const style = getEventChipStyle(b);
                      const isRec = b.is_recurring || b.dibuat_oleh === 'jadwal_tetap';
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedEvent(b);
                          }}
                          title={`${b.jam_mulai}–${b.jam_selesai} WIB • ${b.room_name} (${b.keperluan})`}
                          className={`block w-full truncate rounded-lg px-2 py-1 text-left text-[10px] font-bold shadow-2xs transition hover:brightness-95 ${style.chip}`}
                        >
                          {isRec ? '★ ' : ''}
                          {b.jam_mulai} {b.room_name}
                        </button>
                      );
                    })}
                    {items.length > 3 && (
                      <p className="px-1 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-400">
                        +{items.length - 3} jadwal lainnya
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
          {weekDays.map((dateStr, idx) => {
            const items = getItemsForDate(dateStr);
            const isToday = dateStr === todayStr;
            const isWeekend = idx === 0 || idx === 6;

            return (
              <div
                key={dateStr}
                className={`overflow-hidden rounded-3xl border bg-white shadow-soft dark:bg-navy-900 ${
                  isToday
                    ? 'border-emerald-400 ring-2 ring-emerald-400/25 dark:border-emerald-500'
                    : 'border-slate-200/90 dark:border-navy-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setAnchorDate(dateStr);
                    setView('day');
                  }}
                  className={`w-full px-3.5 py-3 text-left transition ${
                    isToday
                      ? 'bg-gradient-to-r from-[#059669] to-[#10b981] text-white'
                      : isWeekend
                      ? 'bg-gradient-to-r from-rose-50 to-amber-50/70 text-rose-950 dark:from-rose-500/15 dark:to-amber-500/10 dark:text-rose-100'
                      : 'bg-gradient-to-r from-sky-50 to-indigo-50/60 text-navy-950 dark:from-navy-800 dark:to-navy-800/80 dark:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <p
                      className={`text-[11px] font-extrabold uppercase tracking-wider ${
                        isToday
                          ? 'text-emerald-100'
                          : isWeekend
                          ? 'text-rose-600 dark:text-rose-300'
                          : 'text-sky-700 dark:text-sky-300'
                      }`}
                    >
                      {formatTanggalId(dateStr).split(',')[0]}
                    </p>
                    {items.length > 0 && (
                      <span
                        className={`tabular-nums rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                          isToday
                            ? 'bg-white/25 text-white'
                            : 'bg-white text-navy-900 shadow-2xs dark:bg-navy-950 dark:text-white'
                        }`}
                      >
                        {items.length}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs font-extrabold">
                    {formatTanggalId(dateStr, true)}
                  </p>
                </button>

                <div className="space-y-2 p-2.5">
                  {items.length === 0 ? (
                    <p className="py-6 text-center text-[11px] text-slate-400">Kosong</p>
                  ) : (
                    items.map((b) => {
                      const style = getEventChipStyle(b);
                      const isRec = b.is_recurring || b.dibuat_oleh === 'jadwal_tetap';
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setSelectedEvent(b)}
                          className={`block w-full overflow-hidden rounded-2xl border text-left text-[11px] shadow-2xs transition hover:-translate-y-0.5 ${style.card}`}
                        >
                          <div className="p-2.5">
                            <p className="tabular-nums flex items-center justify-between gap-1 font-extrabold text-navy-950 dark:text-white">
                              <span>
                                {b.jam_mulai}–{b.jam_selesai}
                              </span>
                              {isRec && <Repeat className="h-3 w-3 shrink-0 text-violet-600" />}
                            </p>
                            <p className={`mt-0.5 truncate font-extrabold ${style.text}`}>
                              {b.room_name}
                            </p>
                            <p className="truncate text-[10px] font-medium text-slate-600 dark:text-slate-300">
                              {b.keperluan || b.nama_pemesan}
                            </p>
                          </div>
                          {BLOCKING_STATUSES.includes(b.status) &&
                            b.jam_blokir_sampai > b.jam_selesai && (
                              <div className="bg-tolerance-hatch border-t border-amber-300/60 px-2.5 py-1 text-[10px] font-bold text-amber-900 dark:text-gold-200">
                                Toleransi s/d {b.jam_blokir_sampai}
                              </div>
                            )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAMPILAN HARI (Timeline Berwarna + Blok Toleransi Jelas) */}
      {view === 'day' && (
        <div className="overflow-hidden rounded-3xl border border-sky-200/80 bg-white shadow-soft dark:border-navy-800 dark:bg-navy-900">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-[#0ea5e9] via-[#2563eb] to-[#6d28d9] px-5 py-4 text-white">
            <div>
              <h3 className="text-base font-extrabold text-white">
                Timeline Harian — {formatTanggalId(anchorDate)}
              </h3>
              <p className="text-[11px] text-sky-100">
                Klik kartu jadwal untuk melihat rincian pemesan, peserta, &amp; kebutuhan TKC
              </p>
            </div>
            <span className="inline-flex items-center gap-2 rounded-xl bg-white/20 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-sm">
              <span className="h-3 w-5 rounded border border-gold-300 bg-tolerance-hatch" />
              Blok Masa Toleransi
            </span>
          </div>

          <div className="p-5">
            {getItemsForDate(anchorDate).length === 0 ? (
              <div className="rounded-2xl border border-dashed border-sky-200 bg-sky-50/40 py-12 text-center dark:border-navy-700 dark:bg-navy-950/40">
                <CalendarIcon className="mx-auto h-9 w-9 text-sky-400" />
                <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-200">
                  Belum Ada Jadwal pada {formatTanggalId(anchorDate)}
                </p>
                <p className="mt-0.5 text-xs text-slate-400">
                  Seluruh ruangan tersedia sesuai jam operasional ({settings.jam_buka || '07:00'}–
                  {settings.jam_tutup || '21:00'} WIB).
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {getItemsForDate(anchorDate).map((b) => {
                  const style = getEventChipStyle(b);
                  const isRec = b.is_recurring || b.dibuat_oleh === 'jadwal_tetap';
                  const openMin = timeToMinutes(settings.jam_buka || '07:00');
                  const closeMin = timeToMinutes(settings.jam_tutup || '21:00');
                  const totalSpan = Math.max(60, closeMin - openMin);
                  const startPct = Math.max(
                    0,
                    ((timeToMinutes(b.jam_mulai) - openMin) / totalSpan) * 100
                  );
                  const mainPct = Math.max(
                    5,
                    ((timeToMinutes(b.jam_selesai) - timeToMinutes(b.jam_mulai)) / totalSpan) * 100
                  );
                  const tolEnd = Math.min(
                    closeMin,
                    timeToMinutes(b.jam_blokir_sampai || b.jam_selesai)
                  );
                  const tolPct = Math.max(
                    0,
                    ((tolEnd - timeToMinutes(b.jam_selesai)) / totalSpan) * 100
                  );

                  return (
                    <div
                      key={b.id}
                      onClick={() => setSelectedEvent(b)}
                      className={`cursor-pointer rounded-2xl border p-4 shadow-2xs transition hover:shadow-md ${style.card}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-extrabold text-navy-950 dark:text-white">
                              {b.room_name}
                            </p>
                            {isRec && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-[10px] font-extrabold text-violet-800 dark:bg-violet-500/25 dark:text-violet-200">
                                <Repeat className="h-3 w-3" />
                                Jadwal Tetap
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                            <strong>{b.nama_pemesan}</strong> ({b.asal_instansi}) • {b.keperluan}
                          </p>
                        </div>
                        {b.is_recurring ? (
                          <span className="inline-flex items-center rounded-full bg-gradient-to-r from-[#7c3aed] to-[#a855f7] px-3 py-1 text-xs font-extrabold text-white shadow-xs">
                            Jadwal Tetap Mingguan
                          </span>
                        ) : (
                          <StatusBadge status={b.status} isOverdue={b.is_overdue} />
                        )}
                      </div>

                      {/* Visual Bar Timeline */}
                      <div className="mt-3">
                        <div className="relative h-8 w-full overflow-hidden rounded-xl bg-white/90 shadow-inner ring-1 ring-slate-200/80 dark:bg-navy-950 dark:ring-navy-800">
                          <div
                            style={{ left: `${startPct}%`, width: `${mainPct}%` }}
                            className={`absolute bottom-0 top-0 flex items-center justify-center rounded-l-lg px-2 text-[11px] font-extrabold shadow-xs ${style.bar}`}
                          >
                            <span className="truncate">
                              {b.jam_mulai}–{b.jam_selesai}
                            </span>
                          </div>
                          {tolPct > 0 && BLOCKING_STATUSES.includes(b.status) && (
                            <div
                              style={{ left: `${startPct + mainPct}%`, width: `${tolPct}%` }}
                              className="bg-tolerance-hatch absolute bottom-0 top-0 border-l-2 border-dashed border-amber-500"
                              title={`Masa toleransi hingga ${b.jam_blokir_sampai} WIB`}
                            />
                          )}
                        </div>
                        <div className="mt-1.5 flex justify-between text-[10px] font-bold text-slate-400">
                          <span>{dayHours[0]}</span>
                          <span>{dayHours[Math.floor(dayHours.length / 4)]}</span>
                          <span>{dayHours[Math.floor(dayHours.length / 2)]}</span>
                          <span>{dayHours[Math.floor((dayHours.length * 3) / 4)]}</span>
                          <span>{dayHours[dayHours.length - 1]}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Detail Cepat saat Klik Jadwal di Kalender */}
      <Modal
        open={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        title={selectedEvent?.room_name || 'Detail Jadwal'}
        subtitle={
          selectedEvent
            ? `${formatTanggalId(selectedEvent.tanggal)} • ${selectedEvent.jam_mulai}–${selectedEvent.jam_selesai} WIB`
            : ''
        }
        maxWidth="max-w-md"
      >
        {selectedEvent && (
          <div className="space-y-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {selectedEvent.is_recurring ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#7c3aed] to-[#a855f7] px-3 py-1 text-xs font-extrabold text-white">
                  <Repeat className="h-3.5 w-3.5" /> Jadwal Tetap Mingguan
                </span>
              ) : (
                <StatusBadge status={selectedEvent.status} isOverdue={selectedEvent.is_overdue} />
              )}
              {selectedEvent.kode_booking && (
                <span className="font-mono text-xs font-bold text-slate-400">
                  {selectedEvent.kode_booking}
                </span>
              )}
            </div>

            <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-navy-700 dark:bg-navy-800/60">
              <div>
                <dt className="text-slate-400">Pemesan / PIC</dt>
                <dd className="mt-0.5 font-extrabold text-navy-950 dark:text-white">
                  {selectedEvent.nama_pemesan}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Asal / Divisi</dt>
                <dd className="mt-0.5 font-extrabold text-navy-950 dark:text-white">
                  {selectedEvent.asal_instansi}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-400">Kegiatan / Keperluan</dt>
                <dd className="mt-0.5 flex items-center gap-1.5 font-extrabold text-navy-950 dark:text-white">
                  <Building2 className="h-3.5 w-3.5 text-emerald-600" />
                  {selectedEvent.keperluan}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Waktu &amp; Toleransi</dt>
                <dd className="tabular-nums mt-0.5 flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400">
                  <Clock className="h-3.5 w-3.5" />
                  {selectedEvent.jam_mulai}–{selectedEvent.jam_selesai} (s/d{' '}
                  {selectedEvent.jam_blokir_sampai})
                </dd>
              </div>
              {selectedEvent.jumlah_orang && (
                <div>
                  <dt className="text-slate-400">Peserta</dt>
                  <dd className="mt-0.5 flex items-center gap-1 font-bold text-slate-700 dark:text-slate-200">
                    <Users className="h-3.5 w-3.5" />
                    {Number(selectedEvent.tambahan_orang || 0) > 0
                      ? `${Number(selectedEvent.jumlah_orang) + Number(selectedEvent.tambahan_orang)} org (+${selectedEvent.tambahan_orang})`
                      : `${selectedEvent.jumlah_orang} org`}
                  </dd>
                </div>
              )}
            </dl>

            {selectedEvent.pesan_ob && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                <p className="flex items-center gap-1.5 font-extrabold text-amber-800 dark:text-amber-300">
                  <Coffee className="h-3.5 w-3.5" /> Pesan untuk TKC:
                </p>
                <p className="mt-1 whitespace-pre-line">{selectedEvent.pesan_ob}</p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
