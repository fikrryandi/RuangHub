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
} from 'lucide-react';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Skeleton } from '../../components/common/Skeleton';
import { formatTanggalId } from '../../utils/time';

export function DashboardPage() {
  const { dashboardQuery } = useOutletContext();
  const data = dashboardQuery.data;
  const stats = data?.stats || {};
  const activeBookings = data?.active_bookings || [];
  const nextWarnings = data?.next_booking_warnings || [];
  const recentBookings = data?.recent_bookings || [];

  const kpiCards = [
    {
      label: 'Booking Pending',
      value: stats.pending ?? 0,
      sub: 'Menunggu persetujuan',
      icon: Clock,
      to: '/admin/bookings?status=pending',
      accent: 'text-amber-600 bg-amber-100 dark:bg-amber-500/15 dark:text-amber-400',
    },
    {
      label: 'Jadwal Hari Ini',
      value: stats.today ?? 0,
      sub: 'Booking aktif hari ini',
      icon: CalendarCheck2,
      to: '/admin/kalender',
      accent: 'text-sky-600 bg-sky-100 dark:bg-sky-500/15 dark:text-sky-400',
    },
    {
      label: 'Booking Bulan Ini',
      value: stats.month ?? 0,
      sub: 'Total pemakaian bulan ini',
      icon: CalendarRange,
      to: '/admin/bookings',
      accent: 'text-indigo-600 bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-400',
    },
    {
      label: 'Sedang Dipakai',
      value: stats.active_rooms ?? 0,
      sub: 'Status berlangsung (live)',
      icon: DoorOpen,
      to: '/admin/sedang-dipakai',
      accent: 'text-emerald-600 bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400',
    },
    {
      label: 'Melewati Estimasi',
      value: stats.overdue_rooms ?? 0,
      sub: 'Belum checkout melewati jam',
      icon: AlertTriangle,
      to: '/admin/sedang-dipakai',
      accent: 'text-rose-600 bg-rose-100 dark:bg-rose-500/15 dark:text-rose-400',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Peringatan Kritis: Booking Berikutnya Terancam Karena Belum Checkout */}
      {nextWarnings.length > 0 && (
        <div className="space-y-2">
          {nextWarnings.map((w) => (
            <div
              key={w.booking_id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3.5 text-sm text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-100"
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
                className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                Tindak Lanjuti
              </Link>
            </div>
          ))}
        </div>
      )}

      {/* Peringatan Tidak Hadir */}
      {(stats.no_show_action || 0) > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3 text-xs text-orange-900 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-200">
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

      {/* Grid KPI Live */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {dashboardQuery.isLoading
          ? [1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)
          : kpiCards.map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.label}
                  to={card.to}
                  className="group rounded-2xl border border-slate-200/90 bg-white p-4 shadow-soft transition hover:-translate-y-0.5 hover:border-emerald-300 dark:border-navy-800 dark:bg-navy-900 dark:hover:border-emerald-500/40"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      {card.label}
                    </span>
                    <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${card.accent}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="tabular-nums mt-2 text-3xl font-extrabold text-navy-950 dark:text-white">
                    {card.value}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{card.sub}</p>
                </Link>
              );
            })}
      </div>

      {/* 2 Kolom: Sedang Dipakai Live & Booking Terbaru */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Ruangan Sedang Dipakai */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-soft dark:border-navy-800 dark:bg-navy-900 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-navy-950 dark:text-white">
              <DoorOpen className="h-5 w-5 text-emerald-500" />
              Ruangan Sedang Dipakai
            </h2>
            <Link
              to="/admin/sedang-dipakai"
              className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              Kelola <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 space-y-3">
            {activeBookings.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-navy-700 dark:text-slate-400">
                Saat ini tidak ada ruangan yang sedang dipakai.
              </div>
            ) : (
              activeBookings.map((b) => (
                <div
                  key={b.id}
                  className={`rounded-2xl border p-3.5 ${
                    b.is_overdue
                      ? 'border-amber-300 bg-amber-50/70 dark:border-amber-500/40 dark:bg-amber-500/10'
                      : 'border-slate-200/80 bg-slate-50/70 dark:border-navy-700 dark:bg-navy-800/60'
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
                    <span className="font-mono">{b.kode_booking}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Booking Masuk Terbaru */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-soft dark:border-navy-800 dark:bg-navy-900 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-navy-950 dark:text-white">
              <Building2 className="h-5 w-5 text-emerald-500" />
              Booking Terbaru
            </h2>
            <Link
              to="/admin/bookings"
              className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              Lihat Semua <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-400 dark:border-navy-800">
                  <th className="pb-2.5 pr-3">Pemesan &amp; Instansi</th>
                  <th className="pb-2.5 pr-3">Ruangan</th>
                  <th className="pb-2.5 pr-3">Jadwal</th>
                  <th className="pb-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                {recentBookings.slice(0, 7).map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-navy-800/40">
                    <td className="py-3 pr-3">
                      <p className="font-bold text-slate-900 dark:text-white">{b.nama_pemesan}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {b.asal_instansi} • {b.keperluan}
                      </p>
                    </td>
                    <td className="py-3 pr-3 font-semibold text-slate-700 dark:text-slate-200">
                      {b.room_name}
                    </td>
                    <td className="tabular-nums py-3 pr-3 text-slate-600 dark:text-slate-300">
                      <p>{formatTanggalId(b.tanggal, true)}</p>
                      <p className="text-[11px] text-slate-400">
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
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      Belum ada riwayat booking.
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
