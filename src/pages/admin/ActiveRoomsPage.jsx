import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  DoorOpen,
  Clock,
  AlertTriangle,
  LogOut,
  Users,
  Phone,
  Building2,
  CheckCircle2,
  Package,
  Repeat,
} from 'lucide-react';
import { api } from '../../services/api';
import { parseBorrowedItems } from '../../utils/items';
import { useLiveData } from '../../hooks/useLiveData';
import { useToast } from '../../contexts/ToastContext';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { formatElapsedSince, formatIsoWib } from '../../utils/time';

export function ActiveRoomsPage() {
  const { dashboardQuery } = useOutletContext();
  const { serverOffsetMs, notifyLocalMutation } = useLiveData();
  const { toast } = useToast();

  const [nowMs, setNowMs] = useState(() => Date.now() + serverOffsetMs);
  const [checkoutTarget, setCheckoutTarget] = useState(null);
  const [alasan, setAlasan] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now() + serverOffsetMs), 1000);
    return () => clearInterval(t);
  }, [serverOffsetMs]);

  const activeBookings = dashboardQuery.data?.active_bookings || [];
  const upcomingRecurringToday = (dashboardQuery.data?.recurring_today || []).filter(
    (r) => r.status === 'approved'
  );

  const handleConfirmAdminCheckout = async () => {
    if (!checkoutTarget) return;
    setLoading(true);
    try {
      const res = await api.adminCheckout(
        checkoutTarget.id,
        alasan.trim() || 'Checkout oleh admin melalui halaman Ruangan Sedang Dipakai'
      );
      notifyLocalMutation(res.data_version);
      toast.success(
        `${checkoutTarget.room_name} telah di-checkout. Ruangan kini langsung tersedia kembali.`
      );
      setCheckoutTarget(null);
      setAlasan('');
    } catch (err) {
      toast.error(err.message || 'Gagal melakukan checkout.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-emerald-900 via-teal-800 to-navy-950 p-5 text-white shadow-elevated sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-emerald-400/25 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-3 py-1 text-[11px] font-bold text-emerald-200">
              Monitoring Realtime
            </span>
            <h2 className="mt-1.5 text-xl font-extrabold text-white sm:text-2xl">
              Ruangan Sedang Dipakai (Live)
            </h2>
            <p className="mt-0.5 text-xs text-emerald-100/85">
              Seluruh ruangan berstatus berlangsung tetap terisi sampai pemesan atau admin menekan
              Checkout.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-2xl border border-emerald-300/30 bg-white/15 px-4 py-2.5 text-xs font-extrabold text-white backdrop-blur-md">
            <DoorOpen className="h-4 w-4 text-gold-300" />
            {activeBookings.length} Ruangan Aktif
          </div>
        </div>
      </div>

      {activeBookings.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="Tidak Ada Ruangan yang Sedang Digunakan"
          description="Seluruh ruangan saat ini bebas dari sesi aktif. Halaman ini akan otomatis diperbarui ketika pemesan melakukan check-in."
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {activeBookings.map((b) => (
            <div
              key={b.id}
              className={`flex flex-col justify-between overflow-hidden rounded-3xl border bg-white shadow-soft dark:bg-navy-900 ${
                b.is_overdue
                  ? 'border-amber-400 ring-2 ring-amber-400/30 dark:border-amber-500/60'
                  : 'border-slate-200/90 dark:border-navy-800'
              }`}
            >
              {/* Banner Peringatan Booking Berikutnya */}
              {b.next_booking_warning && (
                <div className="flex items-start gap-2.5 border-b border-rose-200 bg-rose-50 px-5 py-3 text-xs font-bold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span>{b.next_booking_warning}</span>
                </div>
              )}

              <div className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-slate-400">
                        {b.kode_booking}
                      </span>
                      {b.dibuat_oleh === 'jadwal_tetap' && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-100 px-2 py-0.5 text-[10px] font-extrabold text-violet-800 dark:border-violet-500/30 dark:bg-violet-500/20 dark:text-violet-200">
                          <Repeat className="h-3 w-3" />
                          Jadwal Tetap
                        </span>
                      )}
                    </div>
                    <h3 className="mt-0.5 flex items-center gap-2 text-lg font-extrabold text-navy-950 dark:text-white">
                      <Building2 className="h-5 w-5 text-emerald-500" />
                      {b.room_name}
                    </h3>
                  </div>
                  <StatusBadge status={b.status} isOverdue={b.is_overdue} />
                </div>

                {/* Durasi Berjalan Live */}
                <div
                  className={`mt-4 flex items-center justify-between rounded-2xl px-4 py-3 ${
                    b.is_overdue
                      ? 'bg-amber-100/80 text-amber-950 dark:bg-amber-500/20 dark:text-amber-100'
                      : 'bg-emerald-50 text-emerald-950 dark:bg-emerald-500/15 dark:text-emerald-100'
                  }`}
                >
                  <div>
                    <p className="text-[11px] font-semibold opacity-80">Durasi Pemakaian Berjalan</p>
                    <p className="tabular-nums font-mono text-2xl font-extrabold">
                      {formatElapsedSince(b.checkin_at, nowMs)}
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    <p className="opacity-80">Estimasi Selesai</p>
                    <p className="tabular-nums text-base font-extrabold">{b.jam_selesai} WIB</p>
                    {b.is_overdue && (
                      <p className="text-[11px] font-bold text-rose-700 dark:text-rose-300">
                        Lewat +{b.overdue_minutes} menit
                      </p>
                    )}
                  </div>
                </div>

                {/* Info Pemesan */}
                <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <dt className="text-slate-400">Pemesan</dt>
                    <dd className="font-bold text-slate-900 dark:text-white">{b.nama_pemesan}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Asal / Instansi</dt>
                    <dd className="font-bold text-slate-900 dark:text-white">{b.asal_instansi}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Check-in Pada</dt>
                    <dd className="flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                      <Clock className="h-3.5 w-3.5 text-emerald-500" />
                      {formatIsoWib(b.checkin_at)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Peserta &amp; Kontak</dt>
                    <dd className="flex flex-wrap items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />{' '}
                        {Number(b.tambahan_orang || 0) > 0
                          ? `${Number(b.jumlah_orang) + Number(b.tambahan_orang)} org (+${b.tambahan_orang} tambahan)`
                          : `${b.jumlah_orang} org`}
                      </span>
                      {b.no_hp && (
                        <a
                          href={`tel:${b.no_hp}`}
                          className="inline-flex items-center gap-1 text-emerald-600 hover:underline dark:text-emerald-400"
                        >
                          <Phone className="h-3 w-3" /> {b.no_hp}
                        </a>
                      )}
                    </dd>
                  </div>
                </dl>

                {parseBorrowedItems(b.barang_pinjam).length > 0 && (
                  <div className="mt-3.5 rounded-2xl border border-indigo-200/80 bg-indigo-50/70 px-3.5 py-2.5 text-xs dark:border-indigo-500/30 dark:bg-indigo-500/10">
                    <p className="flex items-center gap-1.5 font-extrabold text-indigo-800 dark:text-indigo-300">
                      <Package className="h-3.5 w-3.5" />
                      Barang Dipinjam (Pastikan Dikembalikan Saat Checkout):
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {parseBorrowedItems(b.barang_pinjam).map((it) => (
                        <span
                          key={it.id}
                          className="rounded-lg bg-white px-2 py-0.5 text-[11px] font-bold text-indigo-800 ring-1 ring-indigo-200 dark:bg-navy-900 dark:text-indigo-200 dark:ring-indigo-500/40"
                        >
                          {it.nama}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="border-t border-slate-100 bg-slate-50/70 p-4 dark:border-navy-800 dark:bg-navy-950/50">
                <button
                  type="button"
                  onClick={() => {
                    setCheckoutTarget(b);
                    setAlasan('');
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-navy-900 py-3.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-navy-800 dark:bg-gold-500 dark:text-navy-950 dark:hover:bg-gold-400"
                >
                  <LogOut className="h-4 w-4" />
                  Checkout Ruangan (Atas Nama Pemesan)
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Jadwal Tetap Hari Ini yang Akan Berjalan */}
      {upcomingRecurringToday.length > 0 && (
        <div className="rounded-3xl border border-violet-200/80 bg-violet-50/60 p-5 dark:border-violet-500/30 dark:bg-violet-500/10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-violet-950 dark:text-violet-200">
              <Repeat className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              Jadwal Tetap Hari Ini (Akan Berjalan Otomatis)
            </h3>
            <span className="rounded-full bg-violet-200/80 px-2.5 py-0.5 text-[11px] font-bold text-violet-900 dark:bg-violet-500/30 dark:text-violet-200">
              {upcomingRecurringToday.length} jadwal
            </span>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {upcomingRecurringToday.map((rec) => (
              <div
                key={rec.booking_id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-violet-200/80 bg-white px-4 py-3 text-xs shadow-xs dark:border-navy-700 dark:bg-navy-900"
              >
                <div className="min-w-0">
                  <p className="truncate font-extrabold text-navy-950 dark:text-white">
                    {rec.room_name} — {rec.judul_kegiatan}
                  </p>
                  <p className="mt-0.5 truncate text-slate-500 dark:text-slate-400">
                    PIC: {rec.penanggung_jawab} ({rec.asal_instansi})
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="tabular-nums font-extrabold text-violet-700 dark:text-violet-300">
                    {rec.jam_mulai}–{rec.jam_selesai} WIB
                  </p>
                  <p className="text-[10px] font-semibold text-slate-400">
                    {rec.minutes_until_start > 0
                      ? `Mulai dlm ${rec.minutes_until_start} mnt`
                      : 'Segera aktif'}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Dialog Checkout Paksa oleh Admin */}
      <ConfirmDialog
        open={Boolean(checkoutTarget)}
        onClose={() => setCheckoutTarget(null)}
        onConfirm={handleConfirmAdminCheckout}
        loading={loading}
        variant="warning"
        title="Konfirmasi Checkout oleh Admin"
        description={`Checkout ${checkoutTarget?.room_name} atas nama ${checkoutTarget?.nama_pemesan}? Tindakan ini akan langsung membuka ruangan kembali dan dicatat di Log Aktivitas.`}
        confirmLabel="Ya, Checkout Sekarang"
      >
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
            Alasan / Catatan Checkout
          </label>
          <input
            type="text"
            value={alasan}
            onChange={(e) => setAlasan(e.target.value)}
            placeholder="Contoh: Acara telah selesai, pemesan lupa menekan checkout"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}
