import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileSpreadsheet, BarChart3, Clock, AlertTriangle } from 'lucide-react';
import { api } from '../../services/api';
import { useLiveData } from '../../hooks/useLiveData';
import { exportToCsv, exportToExcel } from '../../utils/export';
import { formatMinutesLabel } from '../../utils/time';
import { Skeleton } from '../../components/common/Skeleton';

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
      {/* Header & Filter Rentang Tanggal + Ekspor */}
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-soft dark:border-navy-800 dark:bg-navy-900">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase text-slate-400">
              Dari Tanggal
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase text-slate-400">
              Sampai Tanggal
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          {(startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                setStartDate('');
                setEndDate('');
              }}
              className="rounded-xl px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:text-rose-400"
            >
              Reset
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!rawBookings.length}
            onClick={() =>
              exportToCsv(`RuangHub-Laporan-${startDate || 'semua'}.csv`, exportColumns, rawBookings)
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200"
          >
            <Download className="h-4 w-4" />
            Ekspor CSV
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
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Ekspor Excel
          </button>
        </div>
      </div>

      {/* Ringkasan Durasi Aktual vs Estimasi */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-soft dark:border-navy-800 dark:bg-navy-900">
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Total Booking Periode</p>
          <p className="tabular-nums mt-1 text-3xl font-extrabold text-navy-950 dark:text-white">
            {summary.total_bookings ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-soft dark:border-navy-800 dark:bg-navy-900">
          <p className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
            <Clock className="h-3.5 w-3.5 text-sky-500" /> Rata-rata Estimasi Durasi
          </p>
          <p className="mt-1 text-2xl font-extrabold text-navy-950 dark:text-white">
            {formatMinutesLabel(summary.avg_estimated_minutes || 0)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Dari {summary.completed_sample_count || 0} sesi selesai
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-soft dark:border-navy-800 dark:bg-navy-900">
          <p className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
            <Clock className="h-3.5 w-3.5 text-emerald-500" /> Rata-rata Durasi Aktual
          </p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
            {formatMinutesLabel(summary.avg_actual_minutes || 0)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Dihitung dari check-in ke checkout</p>
        </div>
      </div>

      {/* Grafik Penggunaan Ruangan */}
      <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-soft dark:border-navy-800 dark:bg-navy-900">
        <h3 className="flex items-center gap-2 text-base font-extrabold text-navy-950 dark:text-white">
          <BarChart3 className="h-5 w-5 text-emerald-500" />
          Grafik Penggunaan per Ruangan
        </h3>

        {query.isLoading ? (
          <div className="mt-4 space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-10" />
            ))}
          </div>
        ) : roomStats.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-400">Belum ada data pada periode ini.</p>
        ) : (
          <div className="mt-5 space-y-4">
            {roomStats.map((r) => {
              const pct = Math.round((r.total / maxRoomCount) * 100);
              return (
                <div key={r.room_id}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800 dark:text-slate-100">{r.nama}</span>
                    <span className="tabular-nums text-slate-500 dark:text-slate-400">
                      <strong>{r.total}</strong> booking • {r.durasi_jam} jam
                    </span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-navy-800">
                    <div
                      style={{ width: `${pct}%` }}
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Rekap Instansi, Keperluan & Pemesan Sering Telat Checkout */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-soft dark:border-navy-800 dark:bg-navy-900">
          <h3 className="text-sm font-extrabold text-navy-950 dark:text-white">
            Rekap per Asal / Instansi
          </h3>
          <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-navy-800">
            {instansiStats.slice(0, 10).map((it) => (
              <li key={it.nama} className="flex items-center justify-between py-2.5">
                <span className="truncate pr-2 font-medium text-slate-700 dark:text-slate-200">
                  {it.nama}
                </span>
                <span className="tabular-nums rounded-full bg-slate-100 px-2.5 py-0.5 font-bold text-navy-900 dark:bg-navy-800 dark:text-white">
                  {it.total}
                </span>
              </li>
            ))}
            {instansiStats.length === 0 && (
              <li className="py-6 text-center text-slate-400">Belum ada data.</li>
            )}
          </ul>
        </div>

        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-soft dark:border-navy-800 dark:bg-navy-900">
          <h3 className="text-sm font-extrabold text-navy-950 dark:text-white">
            Rekap per Jenis Keperluan
          </h3>
          <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-navy-800">
            {keperluanStats.map((it) => (
              <li key={it.nama} className="flex items-center justify-between py-2.5">
                <span className="font-medium text-slate-700 dark:text-slate-200">{it.nama}</span>
                <span className="tabular-nums rounded-full bg-emerald-50 px-2.5 py-0.5 font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  {it.total}
                </span>
              </li>
            ))}
            {keperluanStats.length === 0 && (
              <li className="py-6 text-center text-slate-400">Belum ada data.</li>
            )}
          </ul>
        </div>

        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-soft dark:border-navy-800 dark:bg-navy-900">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-navy-950 dark:text-white">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            Daftar Pemesan Telat Checkout
          </h3>
          <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-navy-800">
            {lateCheckouts.slice(0, 10).map((it, idx) => (
              <li key={idx} className="py-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 dark:text-white">{it.nama_pemesan}</span>
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
                    {it.jumlah_telat}x telat
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {it.asal_instansi} • Rata-rata +{it.rata_menit_telat} mnt
                </p>
              </li>
            ))}
            {lateCheckouts.length === 0 && (
              <li className="py-6 text-center text-emerald-600 dark:text-emerald-400">
                Belum ada pemesan yang terlambat checkout.
              </li>
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}
