import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  Search,
  KeyRound,
  LogIn,
  LogOut,
  Clock,
  Coffee,
  Calendar,
  Building2,
  User,
  Users,
  AlertTriangle,
  CheckCircle2,
  PartyPopper,
  Loader2,
  BellRing,
  Package,
  Image as ImageIcon,
} from 'lucide-react';
import { api } from '../../services/api';
import { parseBorrowedItems } from '../../utils/items';
import { useLiveData } from '../../hooks/useLiveData';
import { useToast } from '../../contexts/ToastContext';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState } from '../../components/common/EmptyState';
import { OB_STATUS } from '../../config/constants';
import {
  formatElapsedSince,
  formatIsoWib,
  formatTanggalId,
  getWibParts,
} from '../../utils/time';

export function CheckStatusPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { serverOffsetMs, notifyLocalMutation, apiConfigured } = useLiveData();
  const { toast } = useToast();

  const initialKode = searchParams.get('kode') || '';
  const [searchMode, setSearchMode] = useState(initialKode ? 'kode' : 'kode'); // kode | nama
  const [kodeInput, setKodeInput] = useState(initialKode);
  const [namaInput, setNamaInput] = useState('');
  const [tanggalInput, setTanggalInput] = useState(() => getWibParts(new Date()).dateStr);

  const [activeQuery, setActiveQuery] = useState(() =>
    initialKode ? { kode_booking: initialKode.trim().toUpperCase() } : null
  );

  // State modal PIN & Konfirmasi Check-in / Checkout
  const [actionModal, setActionModal] = useState(null); // { type: 'checkin' | 'checkout', booking }
  const [pinInput, setPinInput] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [thankYouBooking, setThankYouBooking] = useState(null);

  // Tick 1 detik untuk timer durasi berjalan live
  const [nowMs, setNowMs] = useState(() => Date.now() + serverOffsetMs);
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now() + serverOffsetMs), 1000);
    return () => clearInterval(t);
  }, [serverOffsetMs]);

  const statusQuery = useQuery({
    queryKey: ['check-status', activeQuery],
    queryFn: () => api.checkStatus(activeQuery),
    enabled: Boolean(activeQuery && apiConfigured),
    placeholderData: (prev) => prev,
    staleTime: 1000 * 60 * 5, // Otomatis di-invalidate oleh sistem LIVE saat data_version naik!
  });

  const handleSearch = (e) => {
    e.preventDefault();
    setThankYouBooking(null);
    if (searchMode === 'kode') {
      const k = kodeInput.trim().toUpperCase();
      if (!k) {
        toast.warning('Masukkan Kode Booking terlebih dahulu.');
        return;
      }
      setSearchParams({ kode: k });
      setActiveQuery({ kode_booking: k });
    } else {
      if (!namaInput.trim() || !tanggalInput) {
        toast.warning('Masukkan Nama Pemesan dan Tanggal booking.');
        return;
      }
      setSearchParams({});
      setActiveQuery({ nama: namaInput.trim(), tanggal: tanggalInput });
    }
  };

  const openActionDialog = (type, booking) => {
    setPinInput('');
    setActionError('');
    setActionModal({ type, booking });
  };

  const handleConfirmAction = async () => {
    if (!actionModal) return;
    if (!pinInput.trim() || pinInput.trim().length < 4) {
      setActionError('Masukkan PIN Checkout (4-6 digit) yang Anda terima saat booking.');
      return;
    }

    setActionLoading(true);
    setActionError('');
    try {
      const { type, booking } = actionModal;
      if (type === 'checkin') {
        const res = await api.publicCheckin(booking.kode_booking, pinInput.trim());
        notifyLocalMutation(res.data_version);
        toast.success(res.message || 'Check-in berhasil!');
        setActionModal(null);
      } else {
        const res = await api.publicCheckout(booking.kode_booking, pinInput.trim());
        notifyLocalMutation(res.data_version);
        toast.success(res.message || 'Checkout berhasil!');
        setThankYouBooking(booking);
        setActionModal(null);
      }
    } catch (err) {
      setActionError(err.message || 'Verifikasi gagal.');
    } finally {
      setActionLoading(false);
    }
  };

  const bookings = statusQuery.data?.bookings || [];

  return (
    <div className="mx-auto w-full max-w-4xl overflow-x-clip px-3.5 py-6 sm:px-6 sm:py-10">
      {/* Header Banner Berwarna */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-navy-950 via-[#153159] to-emerald-900 p-5 text-center text-white shadow-elevated sm:rounded-3xl sm:p-9">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-emerald-400/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-12 -left-12 h-44 w-44 rounded-full bg-gold-400/20 blur-3xl"
        />
        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3.5 py-1 text-xs font-bold text-emerald-200">
            Status Live Otomatis • Tanpa Reload
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
            Cek Status Booking &amp; Check-in / Checkout
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-200/90">
            Pantau persetujuan booking Anda secara realtime, lakukan check-in saat acara dimulai,
            dan wajib lakukan checkout setelah selesai menggunakan ruangan.
          </p>
        </div>
      </div>

      {/* Form Pencarian */}
      <div className="mt-8 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-soft dark:border-navy-800 dark:bg-navy-900 sm:p-6">
        <div className="mb-4 flex gap-2 rounded-2xl bg-slate-100 p-1 dark:bg-navy-950">
          <button
            type="button"
            onClick={() => setSearchMode('kode')}
            className={`flex-1 rounded-xl py-2 text-xs font-bold transition sm:text-sm ${
              searchMode === 'kode'
                ? 'bg-white text-navy-950 shadow-sm dark:bg-navy-800 dark:text-white'
                : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
            }`}
          >
            Cari dengan Kode Booking
          </button>
          <button
            type="button"
            onClick={() => setSearchMode('nama')}
            className={`flex-1 rounded-xl py-2 text-xs font-bold transition sm:text-sm ${
              searchMode === 'nama'
                ? 'bg-white text-navy-950 shadow-sm dark:bg-navy-800 dark:text-white'
                : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
            }`}
          >
            Cari dengan Nama + Tanggal
          </button>
        </div>

        <form onSubmit={handleSearch} className="flex flex-col gap-3 sm:flex-row">
          {searchMode === 'kode' ? (
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={kodeInput}
                onChange={(e) => setKodeInput(e.target.value.toUpperCase())}
                placeholder="Kode Booking (mis. RH-2612-AB12C)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 font-mono text-xs font-bold uppercase tracking-wider text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white sm:text-sm"
              />
            </div>
          ) : (
            <>
              <div className="relative flex-1">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={namaInput}
                  onChange={(e) => setNamaInput(e.target.value)}
                  placeholder="Nama Pemesan"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
                />
              </div>
              <div className="relative sm:w-48">
                <Calendar className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="date"
                  value={tanggalInput}
                  onChange={(e) => setTanggalInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-3 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
                />
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={statusQuery.isFetching}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-navy-900 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-navy-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            {statusQuery.isFetching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            Cek Status
          </button>
        </form>
      </div>

      {/* Halaman Terima Kasih Setelah Checkout Berhasil */}
      {thankYouBooking && (
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          className="mt-6 rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-6 text-center shadow-soft dark:border-emerald-500/30 dark:from-emerald-500/15 dark:to-navy-900 sm:p-8"
        >
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-emerald-500 text-white shadow-glow">
            <PartyPopper className="h-8 w-8" />
          </div>
          <h2 className="mt-4 text-2xl font-extrabold text-navy-950 dark:text-white">
            Terima Kasih Telah Melakukan Checkout!
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600 dark:text-slate-300">
            Penggunaan <strong>{thankYouBooking.room_name}</strong> ({thankYouBooking.kode_booking})
            telah selesai. Sisa masa toleransi telah dilepas dan ruangan kini{' '}
            <strong className="text-emerald-700 dark:text-emerald-400">
              langsung berstatus Tersedia
            </strong>{' '}
            di seluruh layar secara realtime.
          </p>
          <Link
            to="/"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
          >
            Kembali ke Beranda
          </Link>
        </motion.div>
      )}

      {/* Hasil Pencarian Status */}
      {activeQuery && (
        <div className="mt-6 space-y-5">
          {statusQuery.isLoading ? (
            <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white py-14 dark:border-navy-800 dark:bg-navy-900">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
              <span className="ml-2.5 text-sm font-semibold text-slate-600 dark:text-slate-300">
                Mencari data booking...
              </span>
            </div>
          ) : statusQuery.isError ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
              {statusQuery.error?.message || 'Gagal memuat status booking.'}
            </div>
          ) : bookings.length === 0 ? (
            <EmptyState
              title="Data Booking Tidak Ditemukan"
              description="Periksa kembali penulisan Kode Booking atau kombinasi Nama & Tanggal yang Anda masukkan."
            />
          ) : (
            bookings.map((b) => (
              <motion.div
                key={b.id}
                layout
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-soft dark:border-navy-800 dark:bg-navy-900"
              >
                {/* Banner Peringatan Pengingat Checkout (Mendekati Selesai / Melewati Estimasi) */}
                {b.status === 'berlangsung' && b.is_overdue && (
                  <div className="flex items-start gap-3 border-b border-rose-200 bg-rose-50 px-5 py-3.5 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
                    <div className="text-xs leading-relaxed">
                      <p className="font-extrabold">
                        Waktu Penggunaan Sudah Melewati Estimasi ({b.jam_selesai} WIB)!
                      </p>
                      <p className="mt-0.5">
                        Mohon segera tekan tombol <strong>Checkout / Selesai Menggunakan Ruangan</strong>{' '}
                        jika acara telah selesai agar pemesan berikutnya dapat menggunakan ruangan.
                      </p>
                    </div>
                  </div>
                )}

                {b.status === 'berlangsung' && !b.is_overdue && b.approaching_end && (
                  <div className="flex items-start gap-3 border-b border-amber-200 bg-amber-50 px-5 py-3.5 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                    <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <div className="text-xs leading-relaxed">
                      <p className="font-extrabold">
                        Jangan Lupa Checkout! Estimasi selesai dalam {b.minutes_remaining} menit lagi.
                      </p>
                      <p className="mt-0.5">
                        Segera lakukan checkout setelah meninggalkan ruangan agar sisa masa toleransi
                        dilepas otomatis.
                      </p>
                    </div>
                  </div>
                )}

                <div className="p-5 sm:p-6">
                  {/* Baris Atas */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-navy-800">
                    <div>
                      <span className="font-mono text-xs font-bold tracking-wider text-slate-400">
                        KODE: {b.kode_booking}
                      </span>
                      <h2 className="mt-1 flex items-center gap-2 text-xl font-extrabold text-navy-950 dark:text-white">
                        <Building2 className="h-5 w-5 text-emerald-500" />
                        {b.room_name}
                      </h2>
                    </div>
                    <StatusBadge status={b.status} isOverdue={b.is_overdue} />
                  </div>

                  {/* Detail Grid */}
                  <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2 md:grid-cols-3">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Pemesan &amp; Instansi</p>
                      <p className="mt-0.5 font-bold text-slate-900 dark:text-white">
                        {b.nama_pemesan}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{b.asal_instansi}</p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Jadwal Pemakaian</p>
                      <p className="mt-0.5 font-bold text-slate-900 dark:text-white">
                        {formatTanggalId(b.tanggal, true)}
                      </p>
                      <p className="tabular-nums text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {b.jam_mulai} – {b.jam_selesai} WIB (toleransi s/d {b.jam_blokir_sampai})
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Keperluan &amp; Peserta</p>
                      <p className="mt-0.5 font-bold text-slate-900 dark:text-white">
                        {b.keperluan}
                      </p>
                      <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <Users className="h-3.5 w-3.5" />{' '}
                        {Number(b.tambahan_orang || 0) > 0
                          ? `${Number(b.jumlah_orang) + Number(b.tambahan_orang)} orang (${b.jumlah_orang} standar + ${b.tambahan_orang} tambahan)`
                          : `${b.jumlah_orang} orang`}
                      </p>
                    </div>
                  </div>

                  {/* Timer Berjalan saat Berlangsung */}
                  {b.status === 'berlangsung' && b.checkin_at && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                      <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                        <Clock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        <span>Check-in pukul {formatIsoWib(b.checkin_at)}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                          Durasi Berjalan:{' '}
                        </span>
                        <span className="tabular-nums font-mono text-base font-extrabold text-emerald-700 dark:text-emerald-300">
                          {formatElapsedSince(b.checkin_at, nowMs)}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Info Selesai */}
                  {b.status === 'selesai' && (
                    <div className="mt-4 flex items-center gap-2.5 rounded-2xl bg-slate-100 px-4 py-3 text-xs text-slate-700 dark:bg-navy-800 dark:text-slate-300">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                      <span>
                        Selesai &amp; checkout pada <strong>{formatIsoWib(b.checkout_at)}</strong>{' '}
                        (oleh: {b.checkout_oleh || 'pemesan'}).
                      </span>
                    </div>
                  )}

                  {/* Pesan untuk TKC & Status Persiapan TKC */}
                  {(b.pesan_ob || ['approved', 'berlangsung', 'selesai'].includes(b.status)) && (
                    <div className="mt-4 rounded-2xl border border-amber-200/80 bg-amber-50/60 px-4 py-3 text-xs dark:border-amber-500/30 dark:bg-amber-500/10">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200">
                          <Coffee className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                          Persiapan Tim TKC
                        </span>
                        {['approved', 'berlangsung', 'selesai'].includes(b.status) && (() => {
                          const obCfg = OB_STATUS[b.status_ob] || OB_STATUS.belum;
                          return (
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${obCfg.badgeClass}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${obCfg.dotClass}`} />
                              {obCfg.label}
                            </span>
                          );
                        })()}
                      </div>
                      {b.pesan_ob && (
                        <p className="mt-1.5 whitespace-pre-line text-amber-950 dark:text-amber-100">
                          <strong>Pesan Anda:</strong> {b.pesan_ob}
                        </p>
                      )}
                      {b.catatan_ob && (
                        <p className="mt-1 text-emerald-800 dark:text-emerald-300">
                          <strong>Catatan TKC:</strong> {b.catatan_ob}
                        </p>
                      )}
                      {(b.foto_ob_list || []).length > 0 && (
                        <div className="mt-2">
                          <p className="mb-1 flex items-center gap-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                            <ImageIcon className="h-3.5 w-3.5" />
                            Foto Kesiapan Ruangan ({b.foto_ob_list.length})
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {b.foto_ob_list.map((url, idx) => (
                              <a
                                key={`${b.id}-pub-foto-${idx}`}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block h-14 w-18 overflow-hidden rounded-lg border border-emerald-300 bg-white shadow-xs transition hover:scale-105"
                              >
                                <img
                                  src={url}
                                  alt={`Foto Kesiapan TKC ${idx + 1}`}
                                  className="h-full w-full object-cover"
                                />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Barang Pinjaman Resepsionis */}
                  {parseBorrowedItems(b.barang_pinjam).length > 0 && (
                    <div className="mt-3 rounded-2xl border border-indigo-200/80 bg-indigo-50/60 px-4 py-3 text-xs dark:border-indigo-500/30 dark:bg-indigo-500/10">
                      <p className="flex items-center gap-1.5 font-bold text-indigo-900 dark:text-indigo-200">
                        <Package className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                        Barang Pinjaman Resepsionis
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {parseBorrowedItems(b.barang_pinjam).map((it) => (
                          <span
                            key={it.id}
                            className="rounded-lg bg-white px-2.5 py-0.5 text-[11px] font-bold text-indigo-800 ring-1 ring-indigo-200 dark:bg-navy-900 dark:text-indigo-200 dark:ring-indigo-500/40"
                          >
                            {it.nama}
                          </span>
                        ))}
                      </div>
                      <p className="mt-1.5 text-[11px] text-indigo-800/80 dark:text-indigo-300/80">
                        Mohon kembalikan barang pinjaman ke meja resepsionis saat checkout.
                      </p>
                    </div>
                  )}

                  {/* Catatan Admin bila ada */}
                  {b.catatan_admin && (
                    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700 dark:border-navy-700 dark:bg-navy-800/60 dark:text-slate-300">
                      <strong>Catatan Admin:</strong> {b.catatan_admin}
                    </div>
                  )}

                  {/* Tombol Besar Check-in & Checkout (Nyaman Disentuh di HP) */}
                  <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                    {b.status === 'approved' && (
                      <button
                        type="button"
                        disabled={!b.can_checkin}
                        onClick={() => openActionDialog('checkin', b)}
                        className="inline-flex flex-1 items-center justify-center gap-2.5 rounded-2xl bg-emerald-600 px-6 py-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 sm:text-base"
                      >
                        <LogIn className="h-5 w-5" />
                        {b.can_checkin
                          ? 'Check-in / Mulai Gunakan Ruangan'
                          : `Check-in Dibuka 15 Menit Sebelum ${b.jam_mulai} WIB`}
                      </button>
                    )}

                    {b.status === 'berlangsung' && (
                      <button
                        type="button"
                        onClick={() => openActionDialog('checkout', b)}
                        className="inline-flex flex-1 items-center justify-center gap-2.5 rounded-2xl bg-navy-900 px-6 py-4 text-sm font-extrabold text-white shadow-elevated ring-2 ring-gold-400/50 transition hover:bg-navy-800 dark:bg-gold-500 dark:text-navy-950 dark:hover:bg-gold-400 sm:text-base"
                      >
                        <LogOut className="h-5 w-5" />
                        Checkout / Selesai Menggunakan Ruangan
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            ))
          )}
        </div>
      )}

      {/* Dialog Konfirmasi + Verifikasi PIN Check-in / Checkout */}
      <ConfirmDialog
        open={Boolean(actionModal)}
        onClose={() => setActionModal(null)}
        onConfirm={handleConfirmAction}
        loading={actionLoading}
        variant={actionModal?.type === 'checkout' ? 'warning' : 'primary'}
        title={
          actionModal?.type === 'checkout'
            ? 'Konfirmasi Checkout Ruangan'
            : 'Konfirmasi Check-in Ruangan'
        }
        description={
          actionModal?.type === 'checkout'
            ? `Apakah Anda yakin sudah selesai menggunakan ${actionModal?.booking?.room_name}? Setelah checkout, ruangan akan langsung berstatus Tersedia untuk orang lain.`
            : `Masukkan PIN Checkout Anda untuk memulai penggunaan ${actionModal?.booking?.room_name}.`
        }
        confirmLabel={
          actionModal?.type === 'checkout' ? 'Ya, Checkout Sekarang' : 'Ya, Check-in Sekarang'
        }
      >
        <div className="space-y-2.5">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
            Masukkan PIN Checkout (4–6 digit)
          </label>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              maxLength={6}
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value.replace(/\D/g, ''));
                setActionError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleConfirmAction();
                }
              }}
              placeholder="Contoh: 482910"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-center font-mono text-lg font-extrabold tracking-[0.35em] text-navy-950 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          {actionError && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
              {actionError}
            </p>
          )}
        </div>
      </ConfirmDialog>
    </div>
  );
}
