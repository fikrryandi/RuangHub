import { Link, useOutletContext } from 'react-router-dom';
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
} from 'lucide-react';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Skeleton } from '../../components/common/Skeleton';
import { useAuth } from '../../contexts/AuthContext';
import { formatTanggalId } from '../../utils/time';

export function DashboardPage() {
  const { user } = useAuth();
  const { dashboardQuery } = useOutletContext();
  const data = dashboardQuery.data;
  const stats = data?.stats || {};
  const activeBookings = data?.active_bookings || [];
  const nextWarnings = data?.next_booking_warnings || [];
  const recentBookings = data?.recent_bookings || [];
  const settings = data?.settings || {};

  const kpiCards = [
    {
      label: 'Booking Pending',
      value: stats.pending ?? 0,
      sub: 'Menunggu persetujuan',
      icon: Clock,
      to: '/admin/bookings?status=pending',
      gradient: 'from-amber-500 via-amber-500 to-orange-500',
      shadow: 'shadow-amber-500/20',
      iconBg: 'bg-white/20 text-white',
    },
    {
      label: 'Jadwal Hari Ini',
      value: stats.today ?? 0,
      sub: 'Booking aktif hari ini',
      icon: CalendarCheck2,
      to: '/admin/kalender',
      gradient: 'from-sky-500 via-blue-500 to-blue-600',
      shadow: 'shadow-sky-500/20',
      iconBg: 'bg-white/20 text-white',
    },
    {
      label: 'Booking Bulan Ini',
      value: stats.month ?? 0,
      sub: 'Total pemakaian bulan ini',
      icon: CalendarRange,
      to: '/admin/bookings',
      gradient: 'from-indigo-500 via-violet-500 to-purple-600',
      shadow: 'shadow-indigo-500/20',
      iconBg: 'bg-white/20 text-white',
    },
    {
      label: 'Sedang Dipakai',
      value: stats.active_rooms ?? 0,
      sub: 'Status berlangsung (live)',
      icon: DoorOpen,
      to: '/admin/sedang-dipakai',
      gradient: 'from-emerald-500 via-emerald-500 to-teal-600',
      shadow: 'shadow-emerald-500/20',
      iconBg: 'bg-white/20 text-white',
    },
    {
      label: 'Melewati Estimasi',
      value: stats.overdue_rooms ?? 0,
      sub: 'Belum checkout lewat jam',
      icon: AlertTriangle,
      to: '/admin/sedang-dipakai',
      gradient: 'from-rose-500 via-rose-500 to-pink-600',
      shadow: 'shadow-rose-500/20',
      iconBg: 'bg-white/20 text-white',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Banner Sambutan Berwarna Premium */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-navy-950 via-[#153159] to-emerald-900 p-6 text-white shadow-elevated sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full bg-emerald-400/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 right-40 h-44 w-44 rounded-full bg-gold-400/20 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-200">
              <Sparkles className="h-3.5 w-3.5 text-gold-300" />
              {settings.nama_instansi || 'RuangHub'} • Ringkasan Operasional Live
            </span>
            <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Halo, {user?.nama || 'Administrator'}
            </h2>
            <p className="mt-1 text-xs text-slate-200/90 sm:text-sm">
              Pantau persetujuan booking, ruangan yang sedang digunakan, dan ketersediaan secara
              realtime tanpa reload halaman.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link
              to="/admin/buat-booking"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 px-4 py-2.5 text-xs font-extrabold text-navy-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-105"
            >
              <CalendarPlus className="h-4 w-4" />
              Buat Booking Manual
            </Link>
            <Link
              to="/admin/ruangan"
              className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-bold text-white backdrop-blur-md transition hover:bg-white/20"
            >
              <Building2 className="h-4 w-4 text-gold-300" />
              Kelola {stats.total_rooms ?? 0} Ruangan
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

      {/* Grid KPI Live Berwarna Gradien */}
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
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-6 -right-6 h-24 w-24 rounded-full bg-white/15 blur-xl transition-transform group-hover:scale-125"
                  />
                  <div className="relative flex items-center justify-between">
                    <span className="text-xs font-bold text-white/90">{card.label}</span>
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-xl backdrop-blur-sm ${card.iconBg}`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="tabular-nums relative mt-3 text-4xl font-extrabold tracking-tight text-white">
                    {card.value}
                  </p>
                  <p className="relative mt-1.5 text-[11px] font-medium text-white/85">
                    {card.sub}
                  </p>
                </Link>
              );
            })}
      </div>

      {/* 2 Kolom: Sedang Dipakai Live & Booking Terbaru */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Ruangan Sedang Dipakai */}
        <div className="overflow-hidden rounded-3xl border border-emerald-200/70 bg-white shadow-soft dark:border-navy-800 dark:bg-navy-900 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-emerald-100 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-white px-5 py-4 dark:border-navy-800 dark:from-emerald-500/15 dark:via-teal-500/10 dark:to-navy-900">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-950 dark:text-white">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-sm shadow-emerald-500/30">
                <DoorOpen className="h-4 w-4" />
              </span>
              Ruangan Sedang Dipakai
            </h2>
            <Link
              to="/admin/sedang-dipakai"
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800 transition hover:bg-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300"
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
              activeBookings.map((b) => (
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
                      <p className="truncate text-sm font-extrabold text-navy-950 dark:text-white">
                        {b.room_name}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {b.nama_pemesan} • {b.asal_instansi}
                      </p>
                    </div>
                    <StatusBadge status={b.status} isOverdue={b.is_overdue} compact />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="tabular-nums">
                      Estimasi selesai: <strong>{b.jam_selesai} WIB</strong>
                    </span>
                    <span className="font-mono font-semibold">{b.kode_booking}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Booking Masuk Terbaru */}
        <div className="overflow-hidden rounded-3xl border border-indigo-200/70 bg-white shadow-soft dark:border-navy-800 dark:bg-navy-900 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-indigo-100 bg-gradient-to-r from-indigo-50 via-sky-50/70 to-white px-5 py-4 dark:border-navy-800 dark:from-indigo-500/15 dark:via-sky-500/10 dark:to-navy-900">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-950 dark:text-white">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500 text-white shadow-sm shadow-indigo-500/30">
                <Building2 className="h-4 w-4" />
              </span>
              Booking Terbaru
            </h2>
            <Link
              to="/admin/bookings"
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-100 px-2.5 py-1 text-xs font-bold text-indigo-800 transition hover:bg-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-300"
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
                {recentBookings.slice(0, 7).map((b) => (
                  <tr key={b.id} className="hover:bg-indigo-50/40 dark:hover:bg-navy-800/40">
                    <td className="py-3 pr-3">
                      <p className="font-bold text-slate-900 dark:text-white">{b.nama_pemesan}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {b.asal_instansi} • {b.keperluan}
                      </p>
                    </td>
                    <td className="py-3 pr-3 font-semibold text-navy-900 dark:text-slate-100">
                      {b.room_name}
                    </td>
                    <td className="tabular-nums py-3 pr-3 text-slate-600 dark:text-slate-300">
                      <p className="font-semibold">{formatTanggalId(b.tanggal, true)}</p>
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                        {b.jam_mulai}–{b.jam_selesai} WIB
                      </p>
                    </td>
                    <td className="py-3">
                      <StatusBadge status={b.status} isOverdue={b.is_overdue} compact />
                    </td>
                  </tr>
                ))}
                {recentBookings.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-10 text-center">
                      <div className="mx-auto inline-flex flex-col items-center rounded-2xl bg-slate-50 px-6 py-4 dark:bg-navy-800/40">
                        <CalendarCheck2 className="h-7 w-7 text-indigo-400" />
                        <p className="mt-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                          Belum ada riwayat booking masuk.
                        </p>
                      </div>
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
