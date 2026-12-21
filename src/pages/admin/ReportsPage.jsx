import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Download,
  FileSpreadsheet,
  BarChart3,
  Clock,
  AlertTriangle,
  Building2,
  Briefcase,
  CheckCircle2,
  TrendingUp,
} from 'lucide-react';
import { api } from '../../services/api';
import { useLiveData } from '../../hooks/useLiveData';
import { exportToCsv, exportToExcel } from '../../utils/export';
import { formatMinutesLabel } from '../../utils/time';
import { Skeleton } from '../../components/common/Skeleton';

const BAR_GRADIENTS = [
  'from-emerald-500 to-teal-400',
  'from-sky-500 to-blue-500',
  'from-indigo-500 to-violet-500',
  'from-amber-500 to-orange-400',
  'from-rose-500 to-pink-500',
];

export function ReportsPage() {
  const { apiConfigured } = useLiveData();
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const query = useQuery({
    queryKey: ['admin-reports', startDate, endDate],
    queryFn: () => api.getReports(startDate, endDate),
    enabled: apiConfigured,
    staleTime: 1000 * 60 * 5,
    placeholderData: (prev) => prev,
  });

  const data = query.data;
  const summary = data?.summary || {};
  const roomStats = data?.room_stats || [];
  const instansiStats = data?.instansi_stats || [];
  const keperluanStats = data?.keperluan_stats || [];
  const lateCheckouts = data?.late_checkouts || [];
  const rawBookings = data?.raw_bookings || [];

  const maxRoomCount = Math.max(1, ...roomStats.map((r) => r.total));

  const exportColumns = [
    { key: 'kode_booking', label: 'Kode Booking' },
    { key: 'tanggal', label: 'Tanggal' },
    { key: 'room_name', label: 'Ruangan' },
    { key: 'nama_pemesan', label: 'Nama Pemesan' },
    { key: 'asal_instansi', label: 'Asal / Instansi' },
    { key: 'keperluan', label: 'Keperluan' },
    { key: 'jumlah_orang', label: 'Jumlah Orang' },
    { key: 'jam_mulai', label: 'Jam Mulai' },
    { key: 'jam_selesai', label: 'Estimasi Selesai' },
    { key: 'jam_blokir_sampai', label: 'Blokir Sampai' },
    { key: 'status', label: 'Status' },
    { key: 'checkin_at', label: 'Check-in' },
    { key: 'checkout_at', label: 'Checkout' },
    { key: 'checkout_oleh', label: 'Checkout Oleh' },
  ];

  return (
    <div className="space-y-6">
      {/* Banner Header Berwarna + Filter Periode & Ekspor */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-navy-950 via-indigo-950 to-teal-900 p-5 text-white shadow-elevated sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-gold-400/20 blur-3xl"
        />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-gold-300 backdrop-blur-sm">
              <TrendingUp className="h-3.5 w-3.5" /> Analitik &amp; Rekapitulasi RuangHub
            </span>
            <h2 className="mt-2 text-xl font-extrabold text-white sm:text-2xl">
              Statistik Penggunaan &amp; Kepatuhan Checkout
            </h2>
            <p className="mt-0.5 text-xs text-slate-300">
              Filter berdasarkan periode tanggal lalu ekspor langsung ke format CSV atau Microsoft
              Excel.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-2.5">
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-300">
                Dari Tanggal
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white backdrop-blur-md focus:border-emerald-400 focus:outline-none [color-scheme:dark]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-300">
                Sampai Tanggal
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white backdrop-blur-md focus:border-emerald-400 focus:outline-none [color-scheme:dark]"
              />
            </div>
            {(startDate || endDate) && (
              <button
                type="button"
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                }}
                className="rounded-xl bg-white/15 px-3 py-2 text-xs font-bold text-rose-200 hover:bg-white/25"
              >
                Reset
              </button>
            )}
            <button
              type="button"
              disabled={!rawBookings.length}
              onClick={() =>
                exportToCsv(
                  `RuangHub-Laporan-${startDate || 'semua'}.csv`,
                  exportColumns,
                  rawBookings
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/15 px-4 py-2 text-xs font-bold text-white backdrop-blur-md transition hover:bg-white/25 disabled:opacity-45"
            >
              <Download className="h-4 w-4" />
              CSV
            </button>
            <button
              type="button"
              disabled={!rawBookings.length}
              onClick={() =>
                exportToExcel(
                  `RuangHub-Laporan-${startDate || 'semua'}.xls`,
                  'Laporan Penggunaan Ruangan RuangHub',
                  exportColumns,
                  rawBookings
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 px-4 py-2 text-xs font-extrabold text-navy-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-105 disabled:opacity-45"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Ekspor Excel
            </button>
          </div>
        </div>
      </div>

      {/* 3 Kartu Statistik Berwarna Gradien */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-500 to-violet-600 p-5 text-white shadow-lg shadow-indigo-500/20">
          <div className="pointer-events-none absolute -bottom-6 -right-6 h-24 w-24 rounded-full bg-white/15 blur-xl" />
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-indigo-100">Total Booking Periode</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20">
              <BarChart3 className="h-4 w-4 text-white" />
            </span>
          </div>
          <p className="tabular-nums mt-3 text-4xl font-extrabold">{summary.total_bookings ?? 0}</p>
          <p className="mt-1 text-[11px] text-indigo-100/90">
            Seluruh permintaan masuk pada periode terpilih
          </p>
        </div>

        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-sky-500 via-blue-500 to-cyan-600 p-5 text-white shadow-lg shadow-sky-500/20">
          <div className="pointer-events-none absolute -bottom-6 -right-6 h-24 w-24 rounded-full bg-white/15 blur-xl" />
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-sky-100">Rata-rata Estimasi Durasi</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20">
              <Clock className="h-4 w-4 text-white" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-extrabold">
            {formatMinutesLabel(summary.avg_estimated_minutes || 0)}
          </p>
          <p className="mt-1 text-[11px] text-sky-100/90">
            Dari {summary.completed_sample_count || 0} sesi yang telah selesai
          </p>
        </div>

        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-500 via-emerald-500 to-teal-600 p-5 text-white shadow-lg shadow-emerald-500/20">
          <div className="pointer-events-none absolute -bottom-6 -right-6 h-24 w-24 rounded-full bg-white/15 blur-xl" />
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-emerald-100">Rata-rata Durasi Aktual</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20">
              <Clock className="h-4 w-4 text-white" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-extrabold">
            {formatMinutesLabel(summary.avg_actual_minutes || 0)}
          </p>
          <p className="mt-1 text-[11px] text-emerald-100/90">
            Dihitung akurat dari waktu check-in ke checkout
          </p>
        </div>
      </div>

      {/* Grafik Penggunaan Ruangan */}
      <div className="overflow-hidden rounded-3xl border border-emerald-200/70 bg-white shadow-soft dark:border-navy-800 dark:bg-navy-900">
        <div className="flex items-center justify-between border-b border-emerald-100 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-sky-50/50 px-6 py-4 dark:border-navy-800 dark:from-emerald-500/15 dark:via-teal-500/10 dark:to-navy-900">
          <h3 className="flex items-center gap-2.5 text-base font-extrabold text-navy-950 dark:text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-sm">
              <BarChart3 className="h-4 w-4" />
            </span>
            Grafik Penggunaan per Ruangan
          </h3>
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
            {roomStats.length} Ruangan Terpakai
          </span>
        </div>

        <div className="p-6">
          {query.isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </div>
          ) : roomStats.length === 0 ? (
            <div className="flex flex-col items-center rounded-2xl border border-dashed border-emerald-200 bg-gradient-to-b from-emerald-50/50 to-sky-50/30 py-10 text-center dark:border-navy-700 dark:from-navy-800/40 dark:to-navy-900">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                <BarChart3 className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-bold text-slate-700 dark:text-slate-200">
                Belum ada data penggunaan pada periode ini
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Grafik batang berwarna akan tampil otomatis begitu ada pemesanan masuk.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {roomStats.map((r, idx) => {
                const pct = Math.round((r.total / maxRoomCount) * 100);
                const grad = BAR_GRADIENTS[idx % BAR_GRADIENTS.length];
                return (
                  <div key={r.room_id}>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800 dark:text-slate-100">
                        {r.nama}
                      </span>
                      <span className="tabular-nums rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700 dark:bg-navy-800 dark:text-slate-200">
                        <strong>{r.total}</strong> booking • {r.durasi_jam} jam
                      </span>
                    </div>
                    <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-navy-800">
                      <div
                        style={{ width: `${pct}%` }}
                        className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${grad}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Rekap Instansi, Keperluan & Pemesan Sering Telat Checkout (Masing-masing dengan aksen warna unik) */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Instansi - Indigo */}
        <div className="overflow-hidden rounded-3xl border border-indigo-200/70 bg-white shadow-soft dark:border-navy-800 dark:bg-navy-900">
          <div className="flex items-center gap-2.5 border-b border-indigo-100 bg-gradient-to-r from-indigo-50 to-violet-50/70 px-5 py-3.5 dark:border-navy-800 dark:from-indigo-500/15 dark:to-violet-500/10">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500 text-white">
              <Building2 className="h-4 w-4" />
            </span>
            <h3 className="text-sm font-extrabold text-navy-950 dark:text-white">
              Rekap per Asal / Instansi
            </h3>
          </div>
          <div className="p-5">
            <ul className="divide-y divide-slate-100 text-xs dark:divide-navy-800">
              {instansiStats.slice(0, 10).map((it, idx) => (
                <li key={it.nama} className="flex items-center justify-between py-2.5">
                  <span className="flex items-center gap-2 truncate pr-2 font-semibold text-slate-700 dark:text-slate-200">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-indigo-100 text-[10px] font-extrabold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                      {idx + 1}
                    </span>
                    <span className="truncate">{it.nama}</span>
                  </span>
                  <span className="tabular-nums rounded-full bg-indigo-100 px-2.5 py-0.5 font-bold text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200">
                    {it.total}
                  </span>
                </li>
              ))}
              {instansiStats.length === 0 && (
                <li className="rounded-2xl bg-indigo-50/50 py-7 text-center font-medium text-indigo-700/70 dark:bg-indigo-500/5 dark:text-indigo-300/70">
                  Belum ada data instansi.
                </li>
              )}
            </ul>
          </div>
        </div>

        {/* Keperluan - Emerald */}
        <div className="overflow-hidden rounded-3xl border border-emerald-200/70 bg-white shadow-soft dark:border-navy-800 dark:bg-navy-900">
          <div className="flex items-center gap-2.5 border-b border-emerald-100 bg-gradient-to-r from-emerald-50 to-teal-50/70 px-5 py-3.5 dark:border-navy-800 dark:from-emerald-500/15 dark:to-teal-500/10">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500 text-white">
              <Briefcase className="h-4 w-4" />
            </span>
            <h3 className="text-sm font-extrabold text-navy-950 dark:text-white">
              Rekap per Jenis Keperluan
            </h3>
          </div>
          <div className="p-5">
            <ul className="divide-y divide-slate-100 text-xs dark:divide-navy-800">
              {keperluanStats.map((it) => (
                <li key={it.nama} className="flex items-center justify-between py-2.5">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {it.nama}
                  </span>
                  <span className="tabular-nums rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                    {it.total}
                  </span>
                </li>
              ))}
              {keperluanStats.length === 0 && (
                <li className="rounded-2xl bg-emerald-50/50 py-7 text-center font-medium text-emerald-700/70 dark:bg-emerald-500/5 dark:text-emerald-300/70">
                  Belum ada data keperluan.
                </li>
              )}
            </ul>
          </div>
        </div>

        {/* Telat Checkout - Amber/Rose */}
        <div className="overflow-hidden rounded-3xl border border-amber-200/80 bg-white shadow-soft dark:border-navy-800 dark:bg-navy-900">
          <div className="flex items-center gap-2.5 border-b border-amber-100 bg-gradient-to-r from-amber-50 to-orange-50/70 px-5 py-3.5 dark:border-navy-800 dark:from-amber-500/15 dark:to-orange-500/10">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500 text-white">
              <AlertTriangle className="h-4 w-4" />
            </span>
            <h3 className="text-sm font-extrabold text-navy-950 dark:text-white">
              Daftar Pemesan Telat Checkout
            </h3>
          </div>
          <div className="p-5">
            <ul className="divide-y divide-slate-100 text-xs dark:divide-navy-800">
              {lateCheckouts.slice(0, 10).map((it, idx) => (
                <li key={idx} className="py-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 dark:text-white">
                      {it.nama_pemesan}
                    </span>
                    <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-800 dark:bg-rose-500/20 dark:text-rose-300">
                      {it.jumlah_telat}x telat
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {it.asal_instansi} • Rata-rata +{it.rata_menit_telat} mnt
                  </p>
                </li>
              ))}
              {lateCheckouts.length === 0 && (
                <li className="flex flex-col items-center rounded-2xl bg-emerald-50/70 py-6 text-center font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                  <CheckCircle2 className="mb-1.5 h-6 w-6 text-emerald-500" />
                  Belum ada pemesan yang terlambat checkout.
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
