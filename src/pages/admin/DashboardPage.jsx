import { useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Clock,
  CalendarCheck2,
  CalendarRange,
  DoorOpen,
  AlertTriangle,
  ArrowRight,
  UserX,
  Building2,
  CalendarPlus,
  Sparkles,
  CheckCircle2,
  TrendingUp,
  PieChart,
  BarChart3,
  Coffee,
  MessageCircle,
  Package,
  Repeat,
  Users,
  Activity,
  Lock,
  ChevronRight,
  Headphones,
} from 'lucide-react';
import { api } from '../../services/api';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Skeleton } from '../../components/common/Skeleton';
import { useAuth } from '../../contexts/AuthContext';
import { useLiveData } from '../../hooks/useLiveData';
import { DAYS_ID, MONTHS_SHORT_ID, OB_STATUS } from '../../config/constants';
import { formatTanggalId, getWibParts, timeToMinutes } from '../../utils/time';
import { isAdminOnlyRoom } from '../../utils/roomAccess';
import { parseBorrowedItems } from '../../utils/items';

/**
 * Helper tanggal mundur N hari dalam zona WIB (YYYY-MM-DD)
 */
function shiftWibDateStr(baseDateStr, offsetDays) {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return {
    dateStr: `${yy}-${mm}-${dd}`,
    dayShort: DAYS_ID[dt.getUTCDay()].slice(0, 3),
    labelShort: `${dt.getUTCDate()} ${MONTHS_SHORT_ID[dt.getUTCMonth()]}`,
  };
}

export function DashboardPage() {
  const { user, isSuperAdmin } = useAuth();
  const { apiConfigured, getSyncedNow } = useLiveData();
  const { dashboardQuery } = useOutletContext();

  const [trendRange, setTrendRange] = useState(7); // 7 | 14 hari
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState(null);
  const [hoveredDonutKey, setHoveredDonutKey] = useState(null);
  const [analyticsTab, setAnalyticsTab] = useState('rooms'); // rooms | instansi | hours

  // Data tambahan live untuk analitik grafik menyeluruh (tercache & auto-sync)
  const bookingsQuery = useQuery({
    queryKey: ['admin-bookings'],
    queryFn: () => api.getAdminBookings(),
    enabled: apiConfigured,
    staleTime: 1000 * 60 * 5,
    placeholderData: (prev) => prev,
  });

  const obQuery = useQuery({
    queryKey: ['ob-tasks'],
    queryFn: () => api.getObTasks(),
    enabled: apiConfigured,
    staleTime: 1000 * 60 * 5,
    placeholderData: (prev) => prev,
  });

  const itemsQuery = useQuery({
    queryKey: ['admin-items'],
    queryFn: () => api.getItems(),
    enabled: apiConfigured,
    staleTime: 1000 * 60 * 5,
    placeholderData: (prev) => prev,
  });

  const chatQuery = useQuery({
    queryKey: ['dashboard-chat-summary'],
    queryFn: () => api.getChatSessions(),
    enabled: apiConfigured,
    staleTime: 1000 * 20,
    refetchInterval: 15000,
    placeholderData: (prev) => prev,
  });

  const data = dashboardQuery.data;
  const stats = data?.stats || {};
  const activeBookings = data?.active_bookings || [];
  const nextWarnings = data?.next_booking_warnings || [];
  const recentBookings = data?.recent_bookings || [];
  const recurringToday = data?.recurring_today || [];
  const rooms = data?.rooms || bookingsQuery.data?.rooms || [];
  const settings = data?.settings || {};

  const allBookings = bookingsQuery.data?.bookings || recentBookings;
  const obStats = obQuery.data?.stats || { belum: 0, proses: 0, siap: 0, total_active: 0 };
  const allItems = itemsQuery.data?.items || [];
  const chatSummary = chatQuery.data?.summary || { total: 0, baru: 0, belum_dibaca: 0, sedang_dilayani: 0 };
  const chatPresence = chatQuery.data?.admin_presence || { online_count: 0 };

  const syncedNow = getSyncedNow();
  const todayStr = getWibParts(syncedNow).dateStr;

  // 1. Data Grafik Tren 7 / 14 Hari Terakhir
  const trendData = useMemo(() => {
    const days = [];
    for (let i = trendRange - 1; i >= 0; i--) {
      days.push(shiftWibDateStr(todayStr, -i));
    }

    const byDate = {};
    days.forEach((d) => {
      byDate[d.dateStr] = { ...d, count: 0, hours: 0, people: 0, isToday: d.dateStr === todayStr };
    });

    allBookings.forEach((b) => {
      if (!byDate[b.tanggal]) return;
      if (b.status === 'rejected' || b.status === 'cancelled') return;
      byDate[b.tanggal].count += 1;
      const mins = Math.max(0, timeToMinutes(b.jam_selesai) - timeToMinutes(b.jam_mulai));
      byDate[b.tanggal].hours += mins / 60;
      byDate[b.tanggal].people += Number(b.jumlah_orang || 0) + Number(b.tambahan_orang || 0);
    });

    const list = days.map((d) => ({
      ...byDate[d.dateStr],
      hours: Number(byDate[d.dateStr].hours.toFixed(1)),
    }));
    const maxCount = Math.max(4, ...list.map((x) => x.count));
    const totalCount = list.reduce((s, x) => s + x.count, 0);
    const totalHours = Number(list.reduce((s, x) => s + x.hours, 0).toFixed(1));
    const totalPeople = list.reduce((s, x) => s + x.people, 0);
    const busiest = list.reduce((best, cur) => (cur.count > best.count ? cur : best), list[0]);

    return { list, maxCount, totalCount, totalHours, totalPeople, busiest };
  }, [allBookings, todayStr, trendRange]);

  // 2. Data Donut Distribusi Status Booking
  const statusDonut = useMemo(() => {
    const counts = {
      selesai: 0,
      berlangsung: 0,
      approved: 0,
      pending: 0,
      other: 0,
    };
    allBookings.forEach((b) => {
      if (b.status === 'selesai') counts.selesai += 1;
      else if (b.status === 'berlangsung') counts.berlangsung += 1;
      else if (b.status === 'approved') counts.approved += 1;
      else if (b.status === 'pending') counts.pending += 1;
      else counts.other += 1;
    });

    const total = allBookings.length;
    const segments = [
      { key: 'selesai', label: 'Selesai', count: counts.selesai, color: '#0ea5e9', dot: 'bg-sky-500' },
      { key: 'berlangsung', label: 'Berlangsung', count: counts.berlangsung, color: '#10b981', dot: 'bg-emerald-500' },
      { key: 'approved', label: 'Disetujui', count: counts.approved, color: '#6366f1', dot: 'bg-indigo-500' },
      { key: 'pending', label: 'Pending', count: counts.pending, color: '#f59e0b', dot: 'bg-amber-500' },
      { key: 'other', label: 'Batal / Tolak / No-Show', count: counts.other, color: '#f43f5e', dot: 'bg-rose-500' },
    ];

    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    let cumulative = 0;

    const arcs = segments.map((seg) => {
      const pct = total > 0 ? seg.count / total : 0;
      const length = pct * circumference;
      const offset = -cumulative;
      cumulative += length;
      return {
        ...seg,
        pct: Math.round(pct * 100),
        dashArray: `${length} ${circumference}`,
        dashOffset: offset,
      };
    });

    return { total, radius, circumference, arcs };
  }, [allBookings]);

  // 3. Analitik Ruangan Terpopuler, Top Instansi, & Jam Sibuk (Peak Hours)
  const breakdownAnalytics = useMemo(() => {
    const valid = allBookings.filter((b) => b.status !== 'rejected' && b.status !== 'cancelled');
    const byRoom = {};
    const byInstansi = {};
    const byHour = {};
    for (let h = 7; h <= 20; h++) byHour[h] = 0;

    rooms.forEach((r) => {
      byRoom[r.id] = { id: r.id, name: r.nama, count: 0, hours: 0 };
    });

    valid.forEach((b) => {
      const mins = Math.max(0, timeToMinutes(b.jam_selesai) - timeToMinutes(b.jam_mulai));
      if (!byRoom[b.room_id]) {
        byRoom[b.room_id] = { id: b.room_id, name: b.room_name || b.room_id, count: 0, hours: 0 };
      }
      byRoom[b.room_id].count += 1;
      byRoom[b.room_id].hours += mins / 60;

      const inst = (b.asal_instansi || 'Internal').trim();
      byInstansi[inst] = (byInstansi[inst] || 0) + 1;

      const startH = Math.floor(timeToMinutes(b.jam_mulai) / 60);
      const endH = Math.ceil(timeToMinutes(b.jam_selesai) / 60);
      for (let h = Math.max(7, startH); h < Math.min(21, endH); h++) {
        byHour[h] = (byHour[h] || 0) + 1;
      }
    });

    const topRooms = Object.values(byRoom)
      .map((r) => ({ ...r, hours: Number(r.hours.toFixed(1)) }))
      .sort((a, b) => b.count - a.count || b.hours - a.hours)
      .slice(0, 6);

    const topInstansi = Object.entries(byInstansi)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const peakHours = Object.entries(byHour).map(([h, count]) => ({
      hour: Number(h),
      label: `${String(h).padStart(2, '0')}:00`,
      count,
    }));

    return {
      topRooms,
      maxRoomCount: Math.max(1, ...topRooms.map((r) => r.count)),
      topInstansi,
      maxInstansiCount: Math.max(1, ...topInstansi.map((i) => i.count)),
      peakHours,
      maxHourCount: Math.max(1, ...peakHours.map((p) => p.count)),
    };
  }, [allBookings, rooms]);

  // 4. Papan Status Live Seluruh Ruangan Aktif
  const liveRoomBoard = useMemo(() => {
    const activeCatalog = rooms.filter((r) => String(r.status).toLowerCase() === 'aktif');
    return activeCatalog.map((room) => {
      const ongoing = activeBookings.find((b) => b.room_id === room.id);
      const todayBookings = allBookings
        .filter(
          (b) =>
            b.room_id === room.id &&
            b.tanggal === todayStr &&
            ['pending', 'approved', 'berlangsung'].includes(b.status)
        )
        .sort((a, b) => String(a.jam_mulai).localeCompare(String(b.jam_mulai)));
      const nextUpcoming = todayBookings.find((b) => b.status === 'approved' || b.status === 'pending');

      return {
        room,
        ongoing,
        nextUpcoming,
        todayCount: todayBookings.length,
        adminOnly: isAdminOnlyRoom(room),
      };
    });
  }, [rooms, activeBookings, allBookings, todayStr]);

  // Ringkasan Inventaris Barang Resepsionis
  const itemsStats = useMemo(() => {
    const activeItems = allItems.filter((it) => it.status === 'aktif');
    const totalUnits = activeItems.reduce((s, it) => s + Number(it.stok || 1), 0);
    const borrowedUnits = activeItems.reduce((s, it) => s + Number(it.borrowed_now_count || 0), 0);
    return { activeTypes: activeItems.length, totalUnits, borrowedUnits };
  }, [allItems]);

  const activeCatalogCount = liveRoomBoard.length || Number(stats.active_rooms_catalog || 0);
  const occupancyPct =
    activeCatalogCount > 0 ? Math.round(((stats.active_rooms || 0) / activeCatalogCount) * 100) : 0;

  const kpiCards = [
    {
      label: 'Booking Pending',
      value: stats.pending ?? 0,
      sub: 'Menunggu persetujuan',
      icon: Clock,
      to: '/admin/bookings?status=pending',
      gradient: 'from-[#fbbf24] via-[#f59e0b] to-[#ea580c]',
      shadow: 'shadow-orange-500/25',
      iconBg: 'bg-white/25 text-white ring-1 ring-white/30',
    },
    {
      label: 'Jadwal Hari Ini',
      value: stats.today ?? 0,
      sub: 'Booking aktif hari ini',
      icon: CalendarCheck2,
      to: '/admin/kalender',
      gradient: 'from-[#38bdf8] via-[#0ea5e9] to-[#2563eb]',
      shadow: 'shadow-blue-500/25',
      iconBg: 'bg-white/25 text-white ring-1 ring-white/30',
    },
    {
      label: 'Booking Bulan Ini',
      value: stats.month ?? 0,
      sub: 'Total pemakaian bulan ini',
      icon: CalendarRange,
      to: '/admin/bookings',
      gradient: 'from-[#a855f7] via-[#7c3aed] to-[#6d28d9]',
      shadow: 'shadow-violet-500/25',
      iconBg: 'bg-white/25 text-white ring-1 ring-white/30',
    },
    {
      label: 'Sedang Dipakai',
      value: stats.active_rooms ?? 0,
      sub: `${occupancyPct}% dari ${activeCatalogCount} ruang aktif`,
      icon: DoorOpen,
      to: '/admin/sedang-dipakai',
      gradient: 'from-[#34d399] via-[#10b981] to-[#059669]',
      shadow: 'shadow-emerald-500/25',
      iconBg: 'bg-white/25 text-white ring-1 ring-white/30',
    },
    {
      label: 'Melewati Estimasi',
      value: stats.overdue_rooms ?? 0,
      sub: 'Belum checkout lewat jam',
      icon: AlertTriangle,
      to: '/admin/sedang-dipakai',
      gradient: 'from-[#fb7185] via-[#f43f5e] to-[#e11d48]',
      shadow: 'shadow-rose-500/25',
      iconBg: 'bg-white/25 text-white ring-1 ring-white/30',
    },
  ];

  const hoveredDonutSeg = statusDonut.arcs.find((a) => a.key === hoveredDonutKey);
  const hoveredTrendPoint =
    hoveredTrendIdx !== null ? trendData.list[hoveredTrendIdx] : null;

  // Bangun koordinat polyline untuk grafik area tren
  const svgW = 560;
  const svgH = 190;
  const padX = 24;
  const padTop = 22;
  const padBottom = 28;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padTop - padBottom;
  const stepX = trendData.list.length > 1 ? plotW / (trendData.list.length - 1) : 0;

  const trendPoints = trendData.list.map((d, idx) => {
    const x = padX + idx * stepX;
    const y = padTop + plotH - (d.count / trendData.maxCount) * plotH;
    return { ...d, x, y, idx };
  });

  const linePath = trendPoints
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    trendPoints.length > 0
      ? `${linePath} L ${trendPoints[trendPoints.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${trendPoints[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  return (
    <div className="space-y-6">
      {/* Banner Sambutan Berwarna Premium + Pintasan Cepat */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-navy-950 via-[#153159] to-emerald-900 p-6 text-white shadow-elevated sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-emerald-400/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 right-40 h-44 w-44 rounded-full bg-gold-400/20 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-200">
                <Sparkles className="h-3.5 w-3.5 text-gold-300" />
                {settings.nama_instansi || 'Booking Room'} • Pusat Kendali Operasional Live
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-100">
                <Activity className="h-3.5 w-3.5 text-emerald-300" />
                Okupansi: {occupancyPct}%
              </span>
            </div>
            <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Halo, {user?.nama || 'Administrator'}
            </h2>
            <p className="mt-1 text-xs text-slate-200/90 sm:text-sm">
              Pantau grafik pemakaian, status seluruh ruangan, persiapan TKC, Live Chat resepsionis,
              hingga peminjaman barang dalam satu tampilan realtime.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              to="/admin/buat-booking"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 px-4 py-2.5 text-xs font-extrabold text-navy-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-105"
            >
              <CalendarPlus className="h-4 w-4" />
              Buat Booking Manual
            </Link>
            <Link
              to="/admin/live-chat"
              className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white backdrop-blur-md transition hover:bg-white/20"
            >
              <MessageCircle className="h-4 w-4 text-emerald-300" />
              Live Chat
              {chatSummary.belum_dibaca > 0 && (
                <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                  {chatSummary.belum_dibaca}
                </span>
              )}
            </Link>
            <Link
              to="/admin/laporan"
              className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white backdrop-blur-md transition hover:bg-white/20"
            >
              <BarChart3 className="h-4 w-4 text-gold-300" />
              Laporan Lengkap
            </Link>
          </div>
        </div>
      </div>

      {/* Peringatan Kritis: Booking Berikutnya Terancam Karena Belum Checkout */}
      {nextWarnings.length > 0 && (
        <div className="space-y-2">
          {nextWarnings.map((w) => (
            <div
              key={w.booking_id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-gradient-to-r from-rose-50 to-pink-50 px-4 py-3.5 text-sm text-rose-900 shadow-sm dark:border-rose-500/40 dark:from-rose-500/20 dark:to-pink-500/10 dark:text-rose-100"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
                <div>
                  <p className="font-extrabold">Peringatan Checkout Segera!</p>
                  <p className="text-xs opacity-90">{w.message}</p>
                </div>
              </div>
              <Link
                to="/admin/sedang-dipakai"
                className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-rose-700"
              >
                Tindak Lanjuti
              </Link>
            </div>
          ))}
        </div>
      )}

      {/* Peringatan Tidak Hadir */}
      {(stats.no_show_action || 0) > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-300/80 bg-gradient-to-r from-orange-50 to-amber-50 px-4 py-3 text-xs text-orange-950 shadow-sm dark:border-orange-500/30 dark:from-orange-500/15 dark:to-amber-500/10 dark:text-orange-200">
          <div className="flex items-center gap-2.5">
            <UserX className="h-4 w-4 shrink-0 text-orange-600 dark:text-orange-400" />
            <span>
              Ada <strong>{stats.no_show_action} booking disetujui</strong> yang belum check-in
              melewati batas toleransi keterlambatan.
            </span>
          </div>
          <Link
            to="/admin/bookings?status=approved"
            className="font-bold text-orange-700 hover:underline dark:text-orange-300"
          >
            Tinjau Sekarang →
          </Link>
        </div>
      )}

      {/* BARIS 1: 5 KPI Utama Berwarna Gradien Penuh (Sesuai Tema Visual) */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {dashboardQuery.isLoading
          ? [1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-32 rounded-3xl" />)
          : kpiCards.map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.label}
                  to={card.to}
                  className={`group relative overflow-hidden rounded-3xl bg-gradient-to-br p-5 text-white shadow-lg transition-all duration-200 hover:-translate-y-1 hover:shadow-xl ${card.gradient} ${card.shadow}`}
                >
                  {/* Watermark ikon besar lembut di sudut kanan bawah */}
                  <Icon
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-3 -right-3 h-24 w-24 text-white/15 transition-transform duration-300 group-hover:scale-110"
                  />
                  <div className="relative flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl backdrop-blur-sm shadow-sm ${card.iconBg}`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <span className="block truncate text-xs font-bold text-white/95">
                          {card.label}
                        </span>
                        <p className="tabular-nums mt-0.5 text-3xl font-extrabold leading-none tracking-tight text-white">
                          {card.value}
                        </p>
                      </div>
                    </div>
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/25 text-white backdrop-blur-sm transition-transform group-hover:translate-x-0.5">
                      <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <p className="relative mt-4 flex items-center gap-1 text-[11px] font-semibold text-white/90">
                    <Clock className="h-3 w-3 shrink-0 opacity-80" />
                    <span className="truncate">{card.sub}</span>
                  </p>
                </Link>
              );
            })}
      </div>

      {/* BARIS 2: 4 Kartu Ringkasan Operasional Pastel Berwarna (Mint, Cream, Sky, Lavender) */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Okupansi Gedung — Soft Mint Green */}
        <Link
          to="/admin/sedang-dipakai"
          className="group relative overflow-hidden rounded-3xl border border-emerald-200 bg-gradient-to-br from-[#ecfdf5] via-[#f0fdf4] to-white p-4 shadow-soft transition-all duration-200 hover:-translate-y-1 hover:border-emerald-300 hover:shadow-lg hover:shadow-emerald-500/10 dark:border-emerald-500/30 dark:from-emerald-500/15 dark:via-teal-500/10 dark:to-navy-900"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-4 -top-4 h-20 w-20 rounded-full bg-emerald-200/50 blur-lg dark:bg-emerald-500/15"
          />
          <div className="relative flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-sm shadow-emerald-500/30">
              <Building2 className="h-4 w-4" />
            </span>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-navy-900 dark:text-emerald-200">
              Okupansi Ruangan Live
            </span>
          </div>
          <div className="relative mt-3 flex items-center justify-between gap-2">
            <p className="tabular-nums text-3xl font-extrabold text-navy-950 dark:text-white">
              {occupancyPct}%
            </p>
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-800 dark:bg-emerald-500/25 dark:text-emerald-200">
              {stats.active_rooms ?? 0} / {activeCatalogCount} ruang
            </span>
          </div>
          <div className="relative mt-3 h-2.5 overflow-hidden rounded-full bg-emerald-100 dark:bg-navy-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#10b981] to-[#34d399] transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(occupancyPct, stats.active_rooms ? 10 : 0))}%` }}
            />
          </div>
        </Link>

        {/* Persiapan Tim TKC — Soft Warm Amber Cream */}
        <Link
          to="/admin/tkc"
          className="group relative overflow-hidden rounded-3xl border border-amber-200 bg-gradient-to-br from-[#fffbeb] via-[#fef3c7]/50 to-white p-4 shadow-soft transition-all duration-200 hover:-translate-y-1 hover:border-amber-300 hover:shadow-lg hover:shadow-amber-500/10 dark:border-amber-500/30 dark:from-amber-500/15 dark:via-orange-500/10 dark:to-navy-900"
        >
          <Coffee
            aria-hidden="true"
            className="pointer-events-none absolute -right-2 top-2 h-16 w-16 text-amber-300/45 dark:text-amber-400/15"
          />
          <div className="relative flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-sm shadow-amber-500/30">
              <Coffee className="h-4 w-4" />
            </span>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-navy-900 dark:text-amber-200">
              Persiapan Tim TKC
            </span>
          </div>
          <div className="relative mt-3 flex items-center justify-between gap-2">
            <p className="tabular-nums text-3xl font-extrabold text-navy-950 dark:text-white">
              {obStats.siap}/{obStats.total_active}
            </p>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-800 ring-1 ring-amber-200/80 dark:bg-amber-500/25 dark:text-amber-200">
              <CheckCircle2 className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
              Sudah Siap
            </span>
          </div>
          <div className="relative mt-3 flex flex-wrap gap-1.5 text-[10px] font-extrabold">
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800 dark:bg-amber-500/25 dark:text-amber-200">
              Belum: {obStats.belum}
            </span>
            <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-sky-800 dark:bg-sky-500/25 dark:text-sky-200">
              Proses: {obStats.proses}
            </span>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800 dark:bg-emerald-500/25 dark:text-emerald-200">
              Siap: {obStats.siap}
            </span>
          </div>
        </Link>

        {/* Live Chat Resepsionis — Soft Sky Blue */}
        <Link
          to="/admin/live-chat"
          className="group relative overflow-hidden rounded-3xl border border-sky-200 bg-gradient-to-br from-[#eff6ff] via-[#e0f2fe]/65 to-white p-4 shadow-soft transition-all duration-200 hover:-translate-y-1 hover:border-sky-300 hover:shadow-lg hover:shadow-sky-500/10 dark:border-sky-500/30 dark:from-sky-500/15 dark:via-blue-500/10 dark:to-navy-900"
        >
          <Headphones
            aria-hidden="true"
            className="pointer-events-none absolute right-2 top-2 h-14 w-14 text-sky-300/55 dark:text-sky-400/15"
          />
          <div className="relative flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0ea5e9] text-white shadow-sm shadow-sky-500/30">
              <MessageCircle className="h-4 w-4" />
            </span>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-navy-900 dark:text-sky-200">
              Live Chat Resepsionis
            </span>
          </div>
          <div className="relative mt-3 flex items-center justify-between gap-2">
            <p className="tabular-nums text-3xl font-extrabold text-navy-950 dark:text-white">
              {chatSummary.belum_dibaca}
            </p>
            <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-extrabold text-sky-800 ring-1 ring-sky-200/80 dark:bg-sky-500/25 dark:text-sky-200">
              Belum Dibaca
            </span>
          </div>
          <div className="relative mt-3 flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span>Total sesi: {chatSummary.total}</span>
            <span className="inline-flex items-center gap-1 font-extrabold text-emerald-700 dark:text-emerald-400">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              {chatPresence.online_count} admin online
            </span>
          </div>
        </Link>

        {/* Barang Pinjaman Resepsionis — Soft Lavender Violet */}
        <Link
          to={isSuperAdmin ? '/admin/barang' : '/admin/sedang-dipakai'}
          className="group relative overflow-hidden rounded-3xl border border-violet-200 bg-gradient-to-br from-[#f5f3ff] via-[#ede9fe]/70 to-white p-4 shadow-soft transition-all duration-200 hover:-translate-y-1 hover:border-violet-300 hover:shadow-lg hover:shadow-violet-500/10 dark:border-violet-500/30 dark:from-violet-500/15 dark:via-purple-500/10 dark:to-navy-900"
        >
          <Package
            aria-hidden="true"
            className="pointer-events-none absolute right-2 top-2 h-14 w-14 text-violet-300/55 dark:text-violet-400/15"
          />
          <div className="relative flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#7c3aed] text-white shadow-sm shadow-violet-500/30">
              <Package className="h-4 w-4" />
            </span>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-navy-900 dark:text-violet-200">
              Barang Resepsionis
            </span>
          </div>
          <div className="relative mt-3 flex items-center justify-between gap-2">
            <p className="tabular-nums text-3xl font-extrabold text-navy-950 dark:text-white">
              {itemsStats.borrowedUnits}/{itemsStats.totalUnits}
            </p>
            <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-extrabold text-violet-800 ring-1 ring-violet-200/80 dark:bg-violet-500/25 dark:text-violet-200">
              Unit Dipinjam
            </span>
          </div>
          <p className="relative mt-3 truncate text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            {itemsStats.activeTypes} jenis perlengkapan aktif (HDMI, Charger, dll.)
          </p>
        </Link>
      </div>

      {/* BARIS 3: GRAFIK UTAMA — Tren Pemakaian Ruangan (Header Emerald) + Donut Status (Header Ungu) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Grafik Tren Booking (Header Emerald -> Spring Green seperti referensi) */}
        <div className="overflow-hidden rounded-3xl border border-emerald-200/80 bg-gradient-to-b from-white via-white to-emerald-50/40 shadow-soft dark:border-navy-800 dark:from-navy-900 dark:via-navy-900 dark:to-navy-950 lg:col-span-7">
          <div className="relative flex flex-wrap items-center justify-between gap-2 overflow-hidden bg-gradient-to-r from-[#047857] via-[#059669] to-[#10b981] px-5 py-4 text-white">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-6 -top-10 h-32 w-48 rotate-12 bg-white/10"
            />
            <div className="relative flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 text-white backdrop-blur-sm">
                <TrendingUp className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  Tren Pemakaian Ruangan
                </h3>
                <p className="text-[11px] text-emerald-100">
                  Grafik harian jumlah booking &amp; jam pemakaian (arahkan kursor untuk detail)
                </p>
              </div>
            </div>

            <div className="relative flex rounded-xl bg-black/25 p-1 text-[11px] font-bold backdrop-blur-sm">
              {[7, 14].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => {
                    setTrendRange(n);
                    setHoveredTrendIdx(null);
                  }}
                  className={`rounded-lg px-3 py-1 transition ${
                    trendRange === n
                      ? 'bg-white text-emerald-800 shadow-sm'
                      : 'text-white/85 hover:text-white'
                  }`}
                >
                  {n} Hari
                </button>
              ))}
            </div>
          </div>

          <div className="p-5">
            {/* Tooltip bar interaktif */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200/70 bg-gradient-to-r from-sky-50/90 via-white to-emerald-50/90 px-3.5 py-2.5 text-xs dark:border-navy-700 dark:from-navy-950/90 dark:via-navy-900 dark:to-navy-950/90">
              {hoveredTrendPoint ? (
                <>
                  <span className="font-extrabold text-navy-950 dark:text-white">
                    {formatTanggalId(hoveredTrendPoint.dateStr, true)}
                    {hoveredTrendPoint.isToday ? ' (Hari Ini)' : ''}
                  </span>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold">
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                      {hoveredTrendPoint.count} booking
                    </span>
                    <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
                      {hoveredTrendPoint.hours} jam
                    </span>
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300">
                      {hoveredTrendPoint.people} peserta
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <span className="font-extrabold text-sky-950 dark:text-sky-200">
                    Ringkasan {trendRange} Hari Terakhir
                  </span>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold">
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                      {trendData.totalCount} booking
                    </span>
                    <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
                      {trendData.totalHours} jam total
                    </span>
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300">
                      {trendData.totalPeople} peserta
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* SVG Area + Bar Chart */}
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="h-48 w-full min-w-[360px] select-none"
                role="img"
                aria-label={`Grafik tren pemakaian ruangan ${trendRange} hari terakhir`}
              >
                <defs>
                  <linearGradient id="rhTrendAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity="0.34" />
                    <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
                  </linearGradient>
                  <linearGradient id="rhTrendLineGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#0ea5e9" />
                    <stop offset="55%" stopColor="#10b981" />
                    <stop offset="100%" stopColor="#f59e0b" />
                  </linearGradient>
                </defs>

                {/* Horizontal Grid Lines */}
                {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                  const y = padTop + plotH * (1 - frac);
                  const val = Math.round(trendData.maxCount * frac);
                  return (
                    <g key={frac}>
                      <line
                        x1={padX}
                        y1={y}
                        x2={svgW - padX}
                        y2={y}
                        stroke="currentColor"
                        className="text-slate-200 dark:text-navy-800"
                        strokeDasharray={frac === 0 ? undefined : '4 4'}
                        strokeWidth="1"
                      />
                      <text
                        x={padX - 6}
                        y={y + 3}
                        textAnchor="end"
                        className="fill-slate-400 text-[9px] font-semibold"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {/* Filled Area */}
                {areaPath && <path d={areaPath} fill="url(#rhTrendAreaGrad)" />}

                {/* Subtle Vertical Bars behind line */}
                {trendPoints.map((pt) => {
                  const barW = trendRange === 7 ? 24 : 12;
                  const barH = Math.max(0, padTop + plotH - pt.y);
                  const isHov = hoveredTrendIdx === pt.idx;
                  return (
                    <rect
                      key={`bar-${pt.dateStr}`}
                      x={pt.x - barW / 2}
                      y={pt.y}
                      width={barW}
                      height={barH}
                      rx={5}
                      fill={pt.isToday ? '#10b981' : isHov ? '#0ea5e9' : '#38bdf8'}
                      opacity={isHov ? 0.32 : pt.isToday ? 0.24 : 0.14}
                    />
                  );
                })}

                {/* Smooth Trend Line */}
                {linePath && (
                  <path
                    d={linePath}
                    fill="none"
                    stroke="url(#rhTrendLineGrad)"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {/* Points + Interactive Hit Areas + X Labels */}
                {trendPoints.map((pt) => {
                  const isHov = hoveredTrendIdx === pt.idx;
                  const showLabel = trendRange === 7 || pt.idx % 2 === 0 || pt.isToday;
                  return (
                    <g
                      key={pt.dateStr}
                      onMouseEnter={() => setHoveredTrendIdx(pt.idx)}
                      onMouseLeave={() => setHoveredTrendIdx(null)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={pt.x - (stepX / 2 || 20)}
                        y={0}
                        width={stepX || 40}
                        height={svgH}
                        fill="transparent"
                      />
                      {(isHov || pt.count > 0) && (
                        <text
                          x={pt.x}
                          y={Math.max(12, pt.y - 9)}
                          textAnchor="middle"
                          className={`text-[10px] font-extrabold ${
                            pt.isToday
                              ? 'fill-emerald-600 dark:fill-emerald-400'
                              : 'fill-slate-600 dark:fill-slate-300'
                          }`}
                        >
                          {pt.count}
                        </text>
                      )}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isHov ? 6 : pt.isToday ? 5 : 3.8}
                        fill={pt.isToday ? '#10b981' : isHov ? '#0ea5e9' : '#ffffff'}
                        stroke={pt.isToday ? '#047857' : '#0ea5e9'}
                        strokeWidth="2.5"
                      />
                      {showLabel && (
                        <text
                          x={pt.x}
                          y={svgH - 8}
                          textAnchor="middle"
                          className={`text-[9.5px] font-bold ${
                            pt.isToday
                              ? 'fill-emerald-700 dark:fill-emerald-400'
                              : 'fill-slate-400'
                          }`}
                        >
                          {trendRange === 7 ? `${pt.dayShort} ${pt.labelShort.split(' ')[0]}` : pt.labelShort}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Footer Mini Insights Berwarna */}
            <div className="mt-3 grid grid-cols-3 gap-2.5 border-t border-sky-100 pt-3 text-center dark:border-navy-800">
              <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50 to-teal-50/80 px-2.5 py-2.5 dark:border-emerald-500/30 dark:from-emerald-500/15 dark:to-teal-500/10">
                <p className="text-[10px] font-extrabold uppercase text-emerald-700 dark:text-emerald-300">
                  Hari Tersibuk
                </p>
                <p className="mt-0.5 truncate text-xs font-extrabold text-emerald-950 dark:text-white">
                  {trendData.busiest?.count > 0
                    ? `${trendData.busiest.labelShort} (${trendData.busiest.count})`
                    : '-'}
                </p>
              </div>
              <div className="rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-50 to-blue-50/80 px-2.5 py-2.5 dark:border-sky-500/30 dark:from-sky-500/15 dark:to-blue-500/10">
                <p className="text-[10px] font-extrabold uppercase text-sky-700 dark:text-sky-300">
                  Total Jam Rapat
                </p>
                <p className="tabular-nums mt-0.5 text-xs font-extrabold text-sky-950 dark:text-white">
                  {trendData.totalHours} jam
                </p>
              </div>
              <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50 to-violet-50/80 px-2.5 py-2.5 dark:border-indigo-500/30 dark:from-indigo-500/15 dark:to-violet-500/10">
                <p className="text-[10px] font-extrabold uppercase text-indigo-700 dark:text-indigo-300">
                  Total Peserta
                </p>
                <p className="tabular-nums mt-0.5 text-xs font-extrabold text-indigo-950 dark:text-white">
                  {trendData.totalPeople} org
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Grafik Donut Distribusi Status Booking (Header Ungu -> Violet seperti referensi) */}
        <div className="overflow-hidden rounded-3xl border border-violet-200/80 bg-gradient-to-b from-white via-white to-violet-50/55 shadow-soft dark:border-navy-800 dark:from-navy-900 dark:via-navy-900 dark:to-navy-950 lg:col-span-5">
          <div className="relative flex items-center justify-between overflow-hidden bg-gradient-to-r from-[#6d28d9] via-[#7c3aed] to-[#a855f7] px-5 py-4 text-white">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-6 -top-10 h-32 w-44 rotate-12 bg-white/10"
            />
            <div className="relative flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 text-white backdrop-blur-sm">
                <PieChart className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  Distribusi Status Booking
                </h3>
                <p className="text-[11px] text-violet-100">
                  Proporsi keseluruhan riwayat pemesanan
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center gap-5 p-5 sm:flex-row lg:flex-col xl:flex-row">
            {/* SVG Donut Ring */}
            <div className="relative flex h-44 w-44 shrink-0 items-center justify-center rounded-full bg-white/80 p-2 shadow-inner ring-1 ring-violet-100 dark:bg-navy-950/60 dark:ring-navy-800">
              <svg viewBox="0 0 150 150" className="h-full w-full -rotate-90">
                <circle
                  cx="75"
                  cy="75"
                  r={statusDonut.radius}
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-100 dark:text-navy-800"
                  strokeWidth="18"
                />
                {statusDonut.total > 0 &&
                  statusDonut.arcs.map((arc) =>
                    arc.count > 0 ? (
                      <circle
                        key={arc.key}
                        cx="75"
                        cy="75"
                        r={statusDonut.radius}
                        fill="none"
                        stroke={arc.color}
                        strokeWidth={hoveredDonutKey === arc.key ? '22' : '18'}
                        strokeDasharray={arc.dashArray}
                        strokeDashoffset={arc.dashOffset}
                        strokeLinecap="butt"
                        onMouseEnter={() => setHoveredDonutKey(arc.key)}
                        onMouseLeave={() => setHoveredDonutKey(null)}
                        className="cursor-pointer transition-all duration-200"
                      />
                    ) : null
                  )}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="tabular-nums text-2xl font-extrabold text-navy-950 dark:text-white">
                  {hoveredDonutSeg ? hoveredDonutSeg.count : statusDonut.total}
                </span>
                <span className="max-w-[82px] truncate text-[10px] font-bold uppercase tracking-wider text-violet-600 dark:text-violet-300">
                  {hoveredDonutSeg ? `${hoveredDonutSeg.pct}%` : 'Total Data'}
                </span>
              </div>
            </div>

            {/* Legend Interaktif Berwarna */}
            <div className="w-full flex-1 space-y-2">
              {statusDonut.arcs.map((seg) => {
                const rowTint = {
                  selesai: 'border-sky-200/80 bg-sky-50/70 dark:border-sky-500/25 dark:bg-sky-500/10',
                  berlangsung: 'border-emerald-200/80 bg-emerald-50/80 dark:border-emerald-500/25 dark:bg-emerald-500/10',
                  approved: 'border-indigo-200/80 bg-indigo-50/70 dark:border-indigo-500/25 dark:bg-indigo-500/10',
                  pending: 'border-amber-200/80 bg-amber-50/70 dark:border-amber-500/25 dark:bg-amber-500/10',
                  other: 'border-rose-200/80 bg-rose-50/70 dark:border-rose-500/25 dark:bg-rose-500/10',
                }[seg.key];
                return (
                  <div
                    key={seg.key}
                    onMouseEnter={() => setHoveredDonutKey(seg.key)}
                    onMouseLeave={() => setHoveredDonutKey(null)}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition ${rowTint} ${
                      hoveredDonutKey === seg.key ? 'scale-[1.02] shadow-sm' : ''
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2 font-bold text-slate-800 dark:text-slate-100">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${seg.dot}`} />
                      <span className="truncate">{seg.label}</span>
                    </span>
                    <span className="tabular-nums shrink-0 font-extrabold text-navy-950 dark:text-white">
                      {seg.count}{' '}
                      <span className="font-semibold text-slate-500 dark:text-slate-400">
                        ({seg.pct}%)
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* BARIS 4: Papan Status Semua Ruangan Live + Grafik Ranking Ruangan / Instansi / Jam Sibuk */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Papan Monitor Semua Ruangan Live */}
        <div className="overflow-hidden rounded-3xl border border-emerald-200/80 bg-gradient-to-b from-white via-white to-emerald-50/40 shadow-soft dark:border-navy-800 dark:from-navy-900 dark:via-navy-900 dark:to-navy-950 lg:col-span-6">
          <div className="relative flex items-center justify-between overflow-hidden bg-gradient-to-r from-[#047857] via-[#059669] to-[#10b981] px-5 py-4 text-white">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-6 -top-10 h-32 w-44 rotate-12 bg-white/10"
            />
            <div className="relative flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 text-white backdrop-blur-sm">
                <Building2 className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  Papan Status Ruangan Live ({liveRoomBoard.length})
                </h3>
                <p className="text-[11px] text-emerald-100">
                  Kondisi seluruh ruangan aktif pada hari ini secara realtime
                </p>
              </div>
            </div>
            <Link
              to="/admin/ruangan"
              className="inline-flex items-center gap-1 rounded-xl bg-white/20 px-3 py-1.5 text-xs font-extrabold text-white backdrop-blur-sm transition hover:bg-white/30"
            >
              Kelola <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid gap-2.5 p-5 sm:grid-cols-2">
            {liveRoomBoard.length === 0 ? (
              <p className="col-span-2 py-8 text-center text-xs text-slate-400">
                Memuat daftar ruangan...
              </p>
            ) : (
              liveRoomBoard.map(({ room, ongoing, nextUpcoming, todayCount, adminOnly }) => {
                const isOverdue = ongoing?.is_overdue;
                const cardStyle = isOverdue
                  ? 'border-amber-300 border-l-4 border-l-amber-500 bg-gradient-to-br from-amber-50 via-orange-50/80 to-rose-50/60 shadow-sm dark:border-amber-500/50 dark:from-amber-500/20 dark:via-orange-500/15 dark:to-navy-900'
                  : ongoing
                  ? 'border-emerald-300 border-l-4 border-l-emerald-500 bg-gradient-to-br from-emerald-100/80 via-teal-50/80 to-cyan-50/50 shadow-sm dark:border-emerald-500/50 dark:from-emerald-500/25 dark:via-teal-500/15 dark:to-navy-900'
                  : adminOnly
                  ? 'border-amber-200/90 border-l-4 border-l-gold-400 bg-gradient-to-br from-amber-50/70 via-yellow-50/40 to-white dark:border-amber-500/35 dark:from-amber-500/10 dark:to-navy-950/70'
                  : 'border-sky-200/80 border-l-4 border-l-sky-400 bg-gradient-to-br from-sky-50/70 via-emerald-50/30 to-white hover:border-emerald-300 dark:border-navy-700 dark:border-l-emerald-500/70 dark:from-navy-800/80 dark:to-navy-950/70';

                return (
                  <div
                    key={room.id}
                    className={`rounded-2xl border p-3.5 transition hover:-translate-y-0.5 ${cardStyle}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex items-center gap-1 truncate text-xs font-extrabold text-navy-950 dark:text-white">
                          <span className="truncate">{room.nama}</span>
                          {adminOnly && (
                            <Lock
                              className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400"
                              title="Khusus Admin GA"
                            />
                          )}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          <Users className="h-3 w-3 text-sky-500" /> Maks. {room.kapasitas} org •{' '}
                          {todayCount} jadwal hari ini
                        </p>
                      </div>

                      {isOverdue ? (
                        <span className="shrink-0 rounded-full bg-gradient-to-r from-amber-500 to-rose-500 px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow-xs">
                          Overdue
                        </span>
                      ) : ongoing ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow-xs">
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-lime-200" />
                          Dipakai
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                          Tersedia
                        </span>
                      )}
                    </div>

                    {ongoing ? (
                      <p className="mt-2 truncate text-[11px] font-bold text-emerald-950 dark:text-emerald-100">
                        {ongoing.nama_pemesan} • s/d {ongoing.jam_selesai} WIB
                      </p>
                    ) : nextUpcoming ? (
                      <p className="mt-2 truncate text-[11px] font-medium text-sky-900 dark:text-sky-200">
                        Berikutnya: <strong>{nextUpcoming.jam_mulai} WIB</strong> ({nextUpcoming.nama_pemesan})
                      </p>
                    ) : (
                      <p className="mt-2 text-[11px] font-medium text-slate-400">
                        Siap dipesan — belum ada antrean berikutnya
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Grafik Analitik Multi-Tab: Ruangan Terpopuler / Top Instansi / Jam Sibuk */}
        <div className="overflow-hidden rounded-3xl border border-amber-200/80 bg-gradient-to-b from-white via-white to-amber-50/45 shadow-soft dark:border-navy-800 dark:from-navy-900 dark:via-navy-900 dark:to-navy-950 lg:col-span-6">
          <div className="relative flex flex-wrap items-center justify-between gap-2 overflow-hidden bg-gradient-to-r from-[#f59e0b] via-[#f97316] to-[#ea580c] px-5 py-4 text-white">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-6 -top-10 h-32 w-44 rotate-12 bg-white/10"
            />
            <div className="relative flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 text-white backdrop-blur-sm">
                <BarChart3 className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  Analitik Penggunaan &amp; Jam Sibuk
                </h3>
                <p className="text-[11px] text-amber-100">
                  Peringkat ruangan, departemen teraktif, &amp; distribusi jam rapat
                </p>
              </div>
            </div>

            <div className="flex rounded-xl bg-black/20 p-1 text-[11px] font-bold backdrop-blur-sm">
              {[
                { id: 'rooms', label: 'Ruangan' },
                { id: 'instansi', label: 'Departemen' },
                { id: 'hours', label: 'Jam Sibuk' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setAnalyticsTab(t.id)}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    analyticsTab === t.id
                      ? 'bg-white text-orange-700 shadow-sm'
                      : 'text-white/85 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5">
            {analyticsTab === 'rooms' && (
              <div className="space-y-2.5">
                {breakdownAnalytics.topRooms.map((r, i) => {
                  const pct = Math.round((r.count / breakdownAnalytics.maxRoomCount) * 100);
                  const rowStyles = [
                    {
                      wrap: 'border-emerald-200/80 bg-emerald-50/55 dark:border-emerald-500/25 dark:bg-emerald-500/10',
                      rank: 'bg-emerald-500 text-white',
                      bar: 'from-emerald-500 to-teal-400',
                    },
                    {
                      wrap: 'border-sky-200/80 bg-sky-50/55 dark:border-sky-500/25 dark:bg-sky-500/10',
                      rank: 'bg-sky-500 text-white',
                      bar: 'from-sky-500 to-blue-500',
                    },
                    {
                      wrap: 'border-violet-200/80 bg-violet-50/55 dark:border-violet-500/25 dark:bg-violet-500/10',
                      rank: 'bg-violet-500 text-white',
                      bar: 'from-indigo-500 to-violet-500',
                    },
                    {
                      wrap: 'border-amber-200/80 bg-amber-50/55 dark:border-amber-500/25 dark:bg-amber-500/10',
                      rank: 'bg-amber-500 text-white',
                      bar: 'from-amber-500 to-orange-500',
                    },
                    {
                      wrap: 'border-rose-200/80 bg-rose-50/55 dark:border-rose-500/25 dark:bg-rose-500/10',
                      rank: 'bg-rose-500 text-white',
                      bar: 'from-pink-500 to-rose-500',
                    },
                    {
                      wrap: 'border-cyan-200/80 bg-cyan-50/55 dark:border-cyan-500/25 dark:bg-cyan-500/10',
                      rank: 'bg-cyan-500 text-white',
                      bar: 'from-cyan-500 to-sky-500',
                    },
                  ];
                  const st = rowStyles[i % rowStyles.length];
                  return (
                    <div key={r.id} className={`rounded-2xl border px-3.5 py-2.5 ${st.wrap}`}>
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 truncate font-extrabold text-slate-800 dark:text-slate-100">
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-extrabold shadow-xs ${st.rank}`}
                          >
                            #{i + 1}
                          </span>
                          <span className="truncate">{r.name}</span>
                        </span>
                        <span className="tabular-nums shrink-0 font-extrabold text-navy-950 dark:text-white">
                          {r.count}x{' '}
                          <span className="font-semibold text-slate-500 dark:text-slate-400">
                            ({r.hours} jam)
                          </span>
                        </span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-white/90 dark:bg-navy-800">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r ${st.bar} transition-all duration-500`}
                          style={{ width: `${r.count > 0 ? Math.max(8, pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                {breakdownAnalytics.topRooms.length === 0 && (
                  <p className="py-8 text-center text-xs text-slate-400">Belum ada data pemakaian.</p>
                )}
              </div>
            )}

            {analyticsTab === 'instansi' && (
              <div className="space-y-3">
                {breakdownAnalytics.topInstansi.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    Belum ada data departemen/instansi.
                  </p>
                ) : (
                  breakdownAnalytics.topInstansi.map((inst, i) => {
                    const pct = Math.round((inst.count / breakdownAnalytics.maxInstansiCount) * 100);
                    return (
                      <div key={inst.name}>
                        <div className="mb-1 flex items-center justify-between text-xs">
                          <span className="flex items-center gap-2 truncate font-bold text-slate-800 dark:text-slate-200">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-amber-100 text-[10px] font-extrabold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                              #{i + 1}
                            </span>
                            <span className="truncate">{inst.name}</span>
                          </span>
                          <span className="tabular-nums shrink-0 font-extrabold text-navy-950 dark:text-white">
                            {inst.count} booking
                          </span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-navy-800">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 transition-all duration-500"
                            style={{ width: `${Math.max(10, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {analyticsTab === 'hours' && (
              <div>
                <div className="flex h-44 items-end gap-1.5 pt-4">
                  {breakdownAnalytics.peakHours.map((slot) => {
                    const pct = Math.round((slot.count / breakdownAnalytics.maxHourCount) * 100);
                    return (
                      <div
                        key={slot.hour}
                        className="group flex flex-1 flex-col items-center justify-end gap-1.5"
                        title={`Pukul ${slot.label} WIB: ${slot.count} sesi rapat`}
                      >
                        <span className="tabular-nums text-[10px] font-extrabold text-slate-500 opacity-80 group-hover:text-emerald-600 dark:text-slate-400">
                          {slot.count > 0 ? slot.count : ''}
                        </span>
                        <div className="flex h-32 w-full items-end rounded-t-lg bg-slate-100/90 p-0.5 dark:bg-navy-800/80">
                          <div
                            className="w-full rounded-t-md bg-gradient-to-t from-emerald-600 via-teal-500 to-sky-400 transition-all duration-500 group-hover:brightness-110"
                            style={{ height: `${slot.count > 0 ? Math.max(12, pct) : 0}%` }}
                          />
                        </div>
                        <span className="tabular-nums text-[9px] font-bold text-slate-400">
                          {String(slot.hour).padStart(2, '0')}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-2 text-center text-[11px] text-slate-500 dark:text-slate-400">
                  Distribusi kepadatan rapat per jam operasional (07:00 – 20:00 WIB)
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* BARIS 5: Operasional Live (Ruangan Sedang Dipakai + Jadwal Tetap Hari Ini & Booking Terbaru) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Kiri: Ruangan Sedang Dipakai + Jadwal Tetap Hari Ini */}
        <div className="space-y-5 lg:col-span-5">
          <div className="overflow-hidden rounded-3xl border border-emerald-200/80 bg-gradient-to-b from-white via-emerald-50/20 to-teal-50/20 shadow-soft dark:border-navy-800 dark:from-navy-900 dark:via-navy-900 dark:to-navy-950">
            <div className="flex items-center justify-between bg-gradient-to-r from-teal-600 via-emerald-600 to-green-600 px-5 py-4 text-white">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-white">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/20 text-white backdrop-blur-sm">
                  <DoorOpen className="h-4 w-4" />
                </span>
                Ruangan Sedang Dipakai
              </h2>
              <Link
                to="/admin/sedang-dipakai"
                className="inline-flex items-center gap-1 rounded-xl bg-white/20 px-3 py-1.5 text-xs font-extrabold text-white backdrop-blur-sm transition hover:bg-white/30"
              >
                Kelola <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="space-y-3 p-5">
              {activeBookings.length === 0 ? (
                <div className="flex flex-col items-center rounded-2xl border border-dashed border-emerald-200 bg-emerald-50/40 px-4 py-8 text-center dark:border-emerald-500/20 dark:bg-emerald-500/5">
                  <CheckCircle2 className="h-8 w-8 text-emerald-500" />
                  <p className="mt-2 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    Semua Ruangan Bebas Sesi Aktif
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Data akan tampil otomatis begitu ada pemesan yang check-in.
                  </p>
                </div>
              ) : (
                activeBookings.map((b) => {
                  const borrowed = parseBorrowedItems(b.barang_pinjam);
                  return (
                    <div
                      key={b.id}
                      className={`rounded-2xl border p-3.5 transition ${
                        b.is_overdue
                          ? 'border-amber-300 bg-gradient-to-r from-amber-50 to-orange-50 dark:border-amber-500/40 dark:from-amber-500/15 dark:to-orange-500/10'
                          : 'border-emerald-200/80 bg-gradient-to-r from-emerald-50/60 to-teal-50/40 dark:border-emerald-500/30 dark:from-emerald-500/10 dark:to-navy-800/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-sm font-extrabold text-navy-950 dark:text-white">
                              {b.room_name}
                            </p>
                            {b.dibuat_oleh === 'jadwal_tetap' && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-violet-100 px-1.5 py-0.5 text-[9px] font-extrabold text-violet-800 dark:bg-violet-500/25 dark:text-violet-200">
                                <Repeat className="h-2.5 w-2.5" /> Jadwal Tetap
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {b.nama_pemesan} • {b.asal_instansi}
                          </p>
                        </div>
                        <StatusBadge status={b.status} isOverdue={b.is_overdue} compact />
                      </div>
                      {borrowed.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {borrowed.map((it) => (
                            <span
                              key={it.id}
                              className="inline-flex items-center gap-1 rounded-md bg-indigo-100/80 px-2 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200"
                            >
                              <Package className="h-2.5 w-2.5" /> {it.nama}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="tabular-nums">
                          Estimasi selesai: <strong>{b.jam_selesai} WIB</strong>
                        </span>
                        <span className="font-mono font-semibold">{b.kode_booking}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Kartu Jadwal Tetap Hari Ini */}
          {recurringToday.length > 0 && (
            <div className="overflow-hidden rounded-3xl border border-violet-200/80 bg-gradient-to-b from-white via-violet-50/25 to-indigo-50/25 shadow-soft dark:border-navy-800 dark:from-navy-900 dark:to-navy-950">
              <div className="flex items-center justify-between bg-gradient-to-r from-violet-600 via-indigo-600 to-purple-600 px-5 py-3.5 text-white">
                <h3 className="flex items-center gap-2 text-xs font-extrabold text-white">
                  <Repeat className="h-4 w-4 text-violet-200" />
                  Jadwal Tetap Hari Ini ({recurringToday.length})
                </h3>
                {isSuperAdmin && (
                  <Link
                    to="/admin/jadwal-tetap"
                    className="rounded-lg bg-white/20 px-2.5 py-1 text-[11px] font-extrabold text-white transition hover:bg-white/30"
                  >
                    Atur →
                  </Link>
                )}
              </div>
              <div className="space-y-2 p-4">
                {recurringToday.map((rec) => (
                  <div
                    key={rec.booking_id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-violet-200/70 bg-gradient-to-r from-violet-50/90 to-indigo-50/60 px-3.5 py-2.5 text-xs dark:border-violet-500/25 dark:from-violet-500/15 dark:to-indigo-500/10"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-extrabold text-navy-950 dark:text-white">
                        {rec.room_name} — {rec.judul_kegiatan}
                      </p>
                      <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                        {rec.penanggung_jawab} • {rec.asal_instansi}
                      </p>
                    </div>
                    <span className="tabular-nums shrink-0 rounded-lg bg-violet-600 px-2.5 py-1 text-[11px] font-extrabold text-white shadow-xs">
                      {rec.jam_mulai}–{rec.jam_selesai}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Kanan: Booking Masuk Terbaru */}
        <div className="overflow-hidden rounded-3xl border border-sky-200/80 bg-gradient-to-b from-white via-white to-sky-50/45 shadow-soft dark:border-navy-800 dark:from-navy-900 dark:via-navy-900 dark:to-navy-950 lg:col-span-7">
          <div className="relative flex items-center justify-between overflow-hidden bg-gradient-to-r from-[#0ea5e9] via-[#2563eb] to-[#4f46e5] px-5 py-4 text-white">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-6 -top-10 h-32 w-44 rotate-12 bg-white/10"
            />
            <h2 className="relative flex items-center gap-2 text-sm font-extrabold text-white">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/20 text-white backdrop-blur-sm">
                <Building2 className="h-4 w-4" />
              </span>
              Booking Terbaru
            </h2>
            <Link
              to="/admin/bookings"
              className="inline-flex items-center gap-1 rounded-xl bg-white/20 px-3 py-1.5 text-xs font-extrabold text-white backdrop-blur-sm transition hover:bg-white/30"
            >
              Lihat Semua <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto p-5">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:border-navy-800">
                  <th className="pb-2.5 pr-3">Pemesan &amp; Instansi</th>
                  <th className="pb-2.5 pr-3">Ruangan</th>
                  <th className="pb-2.5 pr-3">Jadwal</th>
                  <th className="pb-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                {recentBookings.slice(0, 8).map((b) => {
                  const obCfg = OB_STATUS[b.status_ob] || OB_STATUS.belum;
                  return (
                    <tr
                      key={b.id}
                      className="transition hover:bg-indigo-50/40 dark:hover:bg-navy-800/40"
                    >
                      <td className="py-3 pr-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-bold text-slate-900 dark:text-white">{b.nama_pemesan}</p>
                          {b.dibuat_oleh === 'jadwal_tetap' && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-violet-100 px-1.5 py-0.5 text-[9px] font-extrabold text-violet-800 dark:bg-violet-500/20 dark:text-violet-300">
                              <Repeat className="h-2.5 w-2.5" /> Tetap
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {b.asal_instansi} • {b.keperluan}
                        </p>
                      </td>
                      <td className="py-3 pr-3 font-semibold text-navy-900 dark:text-slate-200">
                        {b.room_name}
                      </td>
                      <td className="tabular-nums py-3 pr-3 text-slate-600 dark:text-slate-300">
                        <p className="font-semibold">{formatTanggalId(b.tanggal, true)}</p>
                        <p className="text-[11px] text-slate-500">
                          {b.jam_mulai}–{b.jam_selesai} WIB
                        </p>
                      </td>
                      <td className="py-3">
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge status={b.status} isOverdue={b.is_overdue} compact />
                          {['approved', 'berlangsung'].includes(b.status) && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${obCfg.badgeClass}`}
                            >
                              TKC: {obCfg.shortLabel}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {recentBookings.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      Belum ada data booking masuk.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
