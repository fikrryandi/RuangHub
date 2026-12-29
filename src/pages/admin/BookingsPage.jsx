import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Search,
  Check,
  X,
  LogIn,
  LogOut,
  UserX,
  Clock,
  Coffee,
  Trash2,
  Eye,
  Ban,
  AlertTriangle,
  Package,
  Image as ImageIcon,
  Repeat,
} from 'lucide-react';
import { api } from '../../services/api';
import { parseBorrowedItems } from '../../utils/items';
import { useAuth } from '../../contexts/AuthContext';
import { useLiveData } from '../../hooks/useLiveData';
import { useToast } from '../../contexts/ToastContext';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { TableRowSkeleton } from '../../components/common/Skeleton';
import { BLOCKING_STATUSES, BOOKING_STATUS, OB_STATUS } from '../../config/constants';
import {
  formatIsoWib,
  formatTanggalId,
  minutesToTime,
  timeToMinutes,
} from '../../utils/time';

export function BookingsPage() {
  const [searchParams] = useSearchParams();
  const { isSuperAdmin } = useAuth();
  const { apiConfigured, notifyLocalMutation } = useLiveData();
  const { toast } = useToast();

  // Filter state
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [roomFilter, setRoomFilter] = useState('');
  const [keperluanFilter, setKeperluanFilter] = useState('');
  const [tanggalFilter, setTanggalFilter] = useState('');

  // Highlight animasi untuk booking baru yang masuk via sistem LIVE
  const [highlightedIds, setHighlightedIds] = useState(new Set());
  const prevIdsRef = useRef(null);

  // Modal states
  const [detailBooking, setDetailBooking] = useState(null);
  const [statusDialog, setStatusDialog] = useState(null); // { booking, actionType, title, desc, variant }
  const [noteInput, setNoteInput] = useState('');
  const [extendModal, setExtendModal] = useState(null);
  const [extendTime, setExtendTime] = useState('');
  const [extendNote, setExtendNote] = useState('');
  const [extendOverride, setExtendOverride] = useState(false);
  const [extendAutoShift, setExtendAutoShift] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  const bookingsQuery = useQuery({
    queryKey: ['admin-bookings'],
    queryFn: () => api.getAdminBookings(),
    enabled: apiConfigured,
    staleTime: 1000 * 60 * 5,
    placeholderData: (prev) => prev,
  });

  const bookings = bookingsQuery.data?.bookings || [];
  const rooms = bookingsQuery.data?.rooms || [];
  const settings = bookingsQuery.data?.settings || {};

  // Deteksi baris baru masuk untuk animasi highlight sesaat
  useEffect(() => {
    if (!bookings.length) return;
    if (prevIdsRef.current === null) {
      prevIdsRef.current = new Set(bookings.map((b) => b.id));
      return;
    }
    const fresh = bookings.filter((b) => !prevIdsRef.current.has(b.id));
    if (fresh.length > 0) {
      const nextHi = new Set(highlightedIds);
      fresh.forEach((b) => {
        prevIdsRef.current.add(b.id);
        nextHi.add(b.id);
      });
      setHighlightedIds(nextHi);
      setTimeout(() => {
        setHighlightedIds((curr) => {
          const copy = new Set(curr);
          fresh.forEach((b) => copy.delete(b.id));
          return copy;
        });
      }, 4000);
    }
  }, [bookings]);

  const uniqueKeperluanList = useMemo(() => {
    const s = new Set();
    bookings.forEach((b) => b.keperluan && s.add(b.keperluan));
    return Array.from(s).sort();
  }, [bookings]);

  const filtered = useMemo(() => {
    return bookings.filter((b) => {
      if (statusFilter && b.status !== statusFilter) return false;
      if (roomFilter && b.room_id !== roomFilter) return false;
      if (keperluanFilter && b.keperluan !== keperluanFilter) return false;
      if (tanggalFilter && b.tanggal !== tanggalFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const match =
          b.nama_pemesan.toLowerCase().includes(q) ||
          b.asal_instansi.toLowerCase().includes(q) ||
          b.kode_booking.toLowerCase().includes(q) ||
          b.keperluan.toLowerCase().includes(q) ||
          (b.room_name || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [bookings, statusFilter, roomFilter, keperluanFilter, tanggalFilter, search]);

  // Preview live jadwal pemesan berikutnya yang akan mundur otomatis akibat perpanjangan
  const autoShiftPreview = useMemo(() => {
    if (!extendModal || !extendTime || !extendAutoShift) return [];
    const startMin = timeToMinutes(extendModal.jam_mulai);
    const newEndMin = timeToMinutes(extendTime);
    if (newEndMin <= startMin) return [];
    const closeMin = timeToMinutes(settings.jam_tutup || '21:00');
    const tol = Math.max(20, Math.min(30, Number(settings.durasi_toleransi_menit || 30)));
    let cursorBlockEnd = Math.min(newEndMin + tol, closeMin);

    const subsequent = bookings
      .filter(
        (other) =>
          other.id !== extendModal.id &&
          other.room_id === extendModal.room_id &&
          other.tanggal === extendModal.tanggal &&
          BLOCKING_STATUSES.includes(other.status) &&
          other.status !== 'berlangsung' &&
          timeToMinutes(other.jam_mulai) >= startMin
      )
      .sort((a, b) => timeToMinutes(a.jam_mulai) - timeToMinutes(b.jam_mulai));

    const shifted = [];
    for (const nextB of subsequent) {
      const origStart = timeToMinutes(nextB.jam_mulai);
      const origEnd = timeToMinutes(nextB.jam_selesai);
      const origDur = Math.max(15, origEnd - origStart);
      if (origStart < cursorBlockEnd) {
        const sStart = cursorBlockEnd;
        const sEnd = sStart + origDur;
        shifted.push({
          id: nextB.id,
          kode_booking: nextB.kode_booking,
          nama_pemesan: nextB.nama_pemesan,
          old_range: `${nextB.jam_mulai}–${nextB.jam_selesai}`,
          new_range: `${minutesToTime(sStart)}–${minutesToTime(sEnd)}`,
          exceedsClose: sEnd > closeMin,
        });
        cursorBlockEnd = Math.min(sEnd + tol, closeMin);
      } else {
        const origBlock = Math.min(
          timeToMinutes(nextB.jam_blokir_sampai || nextB.jam_selesai),
          closeMin
        );
        if (origBlock > cursorBlockEnd) cursorBlockEnd = origBlock;
      }
    }
    return shifted;
  }, [extendModal, extendTime, extendAutoShift, bookings, settings]);

  const openAction = (booking, actionType) => {
    setNoteInput('');
    const map = {
      approve: {
        title: 'Setujui Permintaan Booking?',
        desc: `Setujui jadwal ${booking.room_name} untuk ${booking.nama_pemesan} (${booking.asal_instansi}) pada ${booking.tanggal} pukul ${booking.jam_mulai}–${booking.jam_selesai} WIB.`,
        confirmLabel: 'Setujui Booking',
        variant: 'primary',
      },
      reject: {
        title: 'Tolak Permintaan Booking?',
        desc: `Tolak booking ${booking.kode_booking} oleh ${booking.nama_pemesan}. Slot akan otomatis dilepas kembali.`,
        confirmLabel: 'Tolak Booking',
        variant: 'danger',
      },
      cancel: {
        title: 'Batalkan Booking?',
        desc: `Batalkan booking ${booking.kode_booking}. Slot ruangan akan langsung terbuka kembali.`,
        confirmLabel: 'Batalkan Booking',
        variant: 'danger',
      },
      checkin: {
        title: 'Check-in Atas Nama Pemesan?',
        desc: `Tandai ${booking.room_name} sedang digunakan oleh ${booking.nama_pemesan} mulai sekarang.`,
        confirmLabel: 'Check-in Sekarang',
        variant: 'primary',
      },
      checkout: {
        title: 'Checkout Paksa Atas Nama Pemesan?',
        desc: `Akhiri penggunaan ${booking.room_name} oleh ${booking.nama_pemesan}. Sisa toleransi dilepas dan ruangan langsung tersedia.`,
        confirmLabel: 'Checkout Sekarang',
        variant: 'warning',
      },
      noshow: {
        title: 'Tandai Pemesan Tidak Hadir?',
        desc: `Booking ${booking.kode_booking} akan ditandai Tidak Hadir dan slot ruangan langsung dibuka kembali.`,
        confirmLabel: 'Tandai Tidak Hadir',
        variant: 'warning',
      },
      delete: {
        title: 'Hapus Permanen Data Booking?',
        desc: `Data booking ${booking.kode_booking} akan dihapus permanen dari Google Sheet. Tindakan ini tidak dapat dibatalkan.`,
        confirmLabel: 'Hapus Permanen',
        variant: 'danger',
      },
    };
    setStatusDialog({ booking, actionType, ...map[actionType] });
  };

  const executeAction = async () => {
    if (!statusDialog) return;
    setActionLoading(true);
    try {
      const { booking, actionType } = statusDialog;
      let res;
      if (actionType === 'approve') {
        res = await api.updateBookingStatus(booking.id, 'approved', noteInput.trim());
        toast.success(`Booking ${booking.kode_booking} disetujui.`);
      } else if (actionType === 'reject') {
        res = await api.updateBookingStatus(booking.id, 'rejected', noteInput.trim());
        toast.info(`Booking ${booking.kode_booking} ditolak.`);
      } else if (actionType === 'cancel') {
        res = await api.updateBookingStatus(booking.id, 'cancelled', noteInput.trim());
        toast.info(`Booking ${booking.kode_booking} dibatalkan.`);
      } else if (actionType === 'checkin') {
        res = await api.adminCheckin(booking.id);
        toast.success(`Check-in berhasil untuk ${booking.kode_booking}.`);
      } else if (actionType === 'checkout') {
        res = await api.adminCheckout(booking.id, noteInput.trim() || 'Checkout oleh admin');
        toast.success(`Checkout berhasil. ${booking.room_name} kini tersedia kembali.`);
      } else if (actionType === 'noshow') {
        res = await api.markNoShow(booking.id, noteInput.trim() || 'Pemesan tidak hadir');
        toast.info(`Booking ${booking.kode_booking} ditandai tidak hadir.`);
      } else if (actionType === 'delete') {
        res = await api.deleteBooking(booking.id);
        toast.success(`Booking ${booking.kode_booking} dihapus permanen.`);
      }
      notifyLocalMutation(res?.data_version);
      setStatusDialog(null);
      setDetailBooking(null);
    } catch (err) {
      toast.error(err.message || 'Gagal memproses tindakan.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleExtendSubmit = async (e) => {
    e.preventDefault();
    if (!extendModal || !extendTime) return;
    setActionLoading(true);
    try {
      const res = await api.extendBooking(
        extendModal.id,
        extendTime,
        extendNote.trim(),
        isSuperAdmin && extendOverride,
        extendAutoShift
      );
      notifyLocalMutation(res.data_version);
      const shiftedList = res.shifted_bookings || [];
      if (shiftedList.length > 0) {
        const summary = shiftedList
          .map((s) => `${s.nama_pemesan} (${s.new_mulai}–${s.new_selesai} WIB)`)
          .join(', ');
        toast.success(
          `Estimasi ${extendModal.nama_pemesan} diperpanjang s/d ${res.jam_selesai} WIB. Jadwal berikutnya otomatis mundur: ${summary}`
        );
      } else {
        toast.success(
          `Estimasi selesai ${extendModal.kode_booking} diperbarui hingga ${res.jam_selesai} WIB.`
        );
      }
      setExtendModal(null);
    } catch (err) {
      toast.error(err.message || 'Gagal memperpanjang jadwal.');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner Berwarna */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-navy-950 via-[#183563] to-amber-900/90 p-5 text-white shadow-elevated sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-amber-400/20 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-[11px] font-bold text-amber-200">
              Manajemen Booking Live
            </span>
            <h2 className="mt-1.5 text-xl font-extrabold text-white sm:text-2xl">
              Daftar &amp; Persetujuan Booking Ruangan
            </h2>
            <p className="mt-0.5 text-xs text-slate-200/85">
              Setujui, tolak, check-in, checkout paksa, atau perpanjang estimasi waktu secara
              realtime.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="tabular-nums rounded-2xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold backdrop-blur-md">
              Total: {filtered.length} Booking
            </span>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-3xl border border-sky-200/70 bg-white/95 p-4 shadow-soft dark:border-navy-800 dark:bg-navy-900">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, asal instansi, kode, keperluan..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-slate-200"
          >
            <option value="">Semua Status</option>
            {Object.entries(BOOKING_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>

          <select
            value={roomFilter}
            onChange={(e) => setRoomFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-slate-200"
          >
            <option value="">Semua Ruangan</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nama}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <input
              type="date"
              value={tanggalFilter}
              onChange={(e) => setTanggalFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-slate-200"
            />
            <select
              value={keperluanFilter}
              onChange={(e) => setKeperluanFilter(e.target.value)}
              aria-label="Filter keperluan"
              className="w-36 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2.5 text-xs font-semibold text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-slate-200"
            >
              <option value="">Keperluan</option>
              {uniqueKeperluanList.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Tabel Booking Live */}
      <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-soft dark:border-navy-800 dark:bg-navy-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-gradient-to-r from-navy-950 via-navy-900 to-navy-800 text-[11px] font-bold uppercase tracking-wider text-slate-100">
                <th className="px-4 py-3.5">Pemesan &amp; Instansi</th>
                <th className="px-4 py-3.5">Keperluan</th>
                <th className="px-4 py-3.5">Ruangan</th>
                <th className="px-4 py-3.5">Jadwal &amp; Toleransi</th>
                <th className="px-4 py-3.5">Check-in / Out</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {bookingsQuery.isLoading ? (
                [1, 2, 3, 4, 5].map((i) => <TableRowSkeleton key={i} cols={7} />)
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500 dark:text-slate-400">
                    Tidak ada data booking yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                filtered.map((b) => (
                  <tr
                    key={b.id}
                    className={`transition hover:bg-slate-50/80 dark:hover:bg-navy-800/40 ${
                      highlightedIds.has(b.id) ? 'animate-new-row' : ''
                    }`}
                  >
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-mono text-[10px] font-bold text-slate-400">
                          {b.kode_booking}
                        </p>
                        {b.dibuat_oleh === 'jadwal_tetap' && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-violet-100 px-1.5 py-0.5 text-[9px] font-extrabold text-violet-800 dark:bg-violet-500/20 dark:text-violet-300">
                            <Repeat className="h-2.5 w-2.5" />
                            Jadwal Tetap
                          </span>
                        )}
                      </div>
                      <p className="font-bold text-slate-900 dark:text-white">{b.nama_pemesan}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {b.asal_instansi}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">{b.keperluan}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {Number(b.tambahan_orang || 0) > 0
                          ? `${Number(b.jumlah_orang) + Number(b.tambahan_orang)} org (${b.jumlah_orang} + ${b.tambahan_orang} tambahan)`
                          : `${b.jumlah_orang} org`}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 font-bold text-navy-900 dark:text-slate-100">
                      {b.room_name}
                    </td>
                    <td className="tabular-nums px-4 py-3.5">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {formatTanggalId(b.tanggal, true)}
                      </p>
                      <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        {b.jam_mulai} – {b.jam_selesai} WIB
                      </p>
                      <p className="text-[10px] text-slate-400">
                        Blokir s/d {b.jam_blokir_sampai} WIB
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <p>In: {b.checkin_at ? formatIsoWib(b.checkin_at) : '-'}</p>
                      <p>Out: {b.checkout_at ? formatIsoWib(b.checkout_at) : '-'}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge status={b.status} isOverdue={b.is_overdue} compact />
                        {['approved', 'berlangsung'].includes(b.status) && (() => {
                          const obCfg = OB_STATUS[b.status_ob] || OB_STATUS.belum;
                          return (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${obCfg.badgeClass}`}
                            >
                              <Coffee className="h-2.5 w-2.5" />
                              TKC: {obCfg.shortLabel}
                            </span>
                          );
                        })()}
                        {b.needs_no_show_action && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-800 dark:bg-orange-500/20 dark:text-orange-300">
                            <AlertTriangle className="h-3 w-3" /> Perlu Tindakan
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailBooking(b)}
                          title="Detail Booking"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-navy-700 dark:text-slate-300 dark:hover:bg-navy-800"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>

                        {b.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openAction(b, 'approve')}
                              title="Setujui"
                              className="rounded-lg bg-emerald-600 p-1.5 text-white hover:bg-emerald-700"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openAction(b, 'reject')}
                              title="Tolak"
                              className="rounded-lg bg-rose-600 p-1.5 text-white hover:bg-rose-700"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}

                        {b.status === 'approved' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openAction(b, 'checkin')}
                              title="Check-in Atas Nama Pemesan"
                              className="rounded-lg bg-emerald-600 p-1.5 text-white hover:bg-emerald-700"
                            >
                              <LogIn className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openAction(b, 'noshow')}
                              title="Tandai Tidak Hadir"
                              className="rounded-lg bg-orange-500 p-1.5 text-white hover:bg-orange-600"
                            >
                              <UserX className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openAction(b, 'cancel')}
                              title="Batalkan"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-rose-50 hover:text-rose-600 dark:border-navy-700 dark:text-slate-300"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}

                        {b.status === 'berlangsung' && (
                          <button
                            type="button"
                            onClick={() => openAction(b, 'checkout')}
                            title="Checkout Paksa"
                            className="rounded-lg bg-amber-500 p-1.5 text-navy-950 hover:bg-amber-600"
                          >
                            <LogOut className="h-3.5 w-3.5" />
                          </button>
                        )}

                        {['pending', 'approved', 'berlangsung'].includes(b.status) && (
                          <button
                            type="button"
                            onClick={() => {
                              setExtendModal(b);
                              setExtendTime(b.jam_selesai);
                              setExtendNote('');
                              setExtendOverride(false);
                              setExtendAutoShift(true);
                            }}
                            title="Ubah / Perpanjang Estimasi Selesai"
                            className="rounded-lg border border-slate-200 p-1.5 text-sky-600 hover:bg-sky-50 dark:border-navy-700 dark:text-sky-400 dark:hover:bg-sky-500/10"
                          >
                            <Clock className="h-3.5 w-3.5" />
                          </button>
                        )}

                        {isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() => openAction(b, 'delete')}
                            title="Hapus Permanen (Super Admin)"
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Detail Booking */}
      <Modal
        open={Boolean(detailBooking)}
        onClose={() => setDetailBooking(null)}
        title={`Detail Booking ${detailBooking?.kode_booking || ''}`}
        subtitle={detailBooking?.room_name}
      >
        {detailBooking && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between">
              <StatusBadge status={detailBooking.status} isOverdue={detailBooking.is_overdue} />
              <span className="text-xs text-slate-400">
                Dibuat via: <strong>{detailBooking.dibuat_oleh}</strong>
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-navy-700 dark:bg-navy-800/50">
              <div>
                <dt className="text-slate-400">Pemesan</dt>
                <dd className="font-bold text-slate-900 dark:text-white">
                  {detailBooking.nama_pemesan}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Asal / Instansi</dt>
                <dd className="font-bold text-slate-900 dark:text-white">
                  {detailBooking.asal_instansi}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Keperluan &amp; Peserta</dt>
                <dd className="font-bold text-slate-900 dark:text-white">
                  {detailBooking.keperluan} (
                  {Number(detailBooking.tambahan_orang || 0) > 0
                    ? `${Number(detailBooking.jumlah_orang) + Number(detailBooking.tambahan_orang)} org: ${detailBooking.jumlah_orang} standar + ${detailBooking.tambahan_orang} tambahan`
                    : `${detailBooking.jumlah_orang} org`}
                  )
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">No. HP / WhatsApp</dt>
                <dd className="font-bold text-slate-900 dark:text-white">
                  {detailBooking.no_hp || '-'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Tanggal</dt>
                <dd className="font-bold text-slate-900 dark:text-white">
                  {formatTanggalId(detailBooking.tanggal)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Jam &amp; Blokir Toleransi</dt>
                <dd className="tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                  {detailBooking.jam_mulai}–{detailBooking.jam_selesai} WIB (blokir s/d{' '}
                  {detailBooking.jam_blokir_sampai})
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Waktu Check-in</dt>
                <dd className="font-semibold text-slate-700 dark:text-slate-200">
                  {formatIsoWib(detailBooking.checkin_at)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Waktu Checkout</dt>
                <dd className="font-semibold text-slate-700 dark:text-slate-200">
                  {formatIsoWib(detailBooking.checkout_at)}{' '}
                  {detailBooking.checkout_oleh ? `(${detailBooking.checkout_oleh})` : ''}
                </dd>
              </div>
              {detailBooking.keterangan && (
                <div className="col-span-2">
                  <dt className="text-slate-400">Keterangan Acara</dt>
                  <dd className="font-medium text-slate-700 dark:text-slate-200">
                    {detailBooking.keterangan}
                  </dd>
                </div>
              )}
              {(detailBooking.pesan_ob || ['approved', 'berlangsung', 'selesai'].includes(detailBooking.status)) && (
                <div className="col-span-2 rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <dt className="flex items-center gap-1.5 font-bold text-amber-800 dark:text-amber-300">
                      <Coffee className="h-3.5 w-3.5" />
                      Pesan &amp; Persiapan TKC
                    </dt>
                    {['approved', 'berlangsung', 'selesai'].includes(detailBooking.status) && (() => {
                      const obCfg = OB_STATUS[detailBooking.status_ob] || OB_STATUS.belum;
                      return (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${obCfg.badgeClass}`}
                        >
                          {obCfg.shortLabel}
                        </span>
                      );
                    })()}
                  </div>
                  <dd className="mt-1 whitespace-pre-line font-medium text-amber-950 dark:text-amber-100">
                    {detailBooking.pesan_ob || 'Tidak ada pesan khusus untuk TKC.'}
                  </dd>
                  {detailBooking.catatan_ob && (
                    <p className="mt-1 text-emerald-800 dark:text-emerald-300">
                      <strong>Catatan TKC:</strong> {detailBooking.catatan_ob}
                      {detailBooking.ob_updated_by ? ` (${detailBooking.ob_updated_by})` : ''}
                    </p>
                  )}
                  {(detailBooking.foto_ob_list || []).length > 0 && (
                    <div className="mt-2">
                      <p className="mb-1 flex items-center gap-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                        <ImageIcon className="h-3.5 w-3.5" />
                        Foto Dokumentasi TKC ({detailBooking.foto_ob_list.length})
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {detailBooking.foto_ob_list.map((url, idx) => (
                          <a
                            key={`admin-tkc-foto-${idx}`}
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block h-14 w-18 overflow-hidden rounded-lg border border-emerald-300 bg-white shadow-xs transition hover:scale-105"
                          >
                            <img
                              src={url}
                              alt={`Dokumentasi TKC ${idx + 1}`}
                              className="h-full w-full object-cover"
                            />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
              {parseBorrowedItems(detailBooking.barang_pinjam).length > 0 && (
                <div className="col-span-2 rounded-xl border border-indigo-200/80 bg-indigo-50/70 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                  <dt className="flex items-center gap-1.5 font-bold text-indigo-800 dark:text-indigo-300">
                    <Package className="h-3.5 w-3.5" />
                    Barang Pinjaman Resepsionis
                  </dt>
                  <dd className="mt-1.5 flex flex-wrap gap-1.5">
                    {parseBorrowedItems(detailBooking.barang_pinjam).map((it) => (
                      <span
                        key={it.id}
                        className="rounded-lg bg-white px-2.5 py-0.5 text-[11px] font-bold text-indigo-800 ring-1 ring-indigo-200 dark:bg-navy-900 dark:text-indigo-200 dark:ring-indigo-500/40"
                      >
                        {it.nama}
                      </span>
                    ))}
                  </dd>
                </div>
              )}
              {detailBooking.catatan_admin && (
                <div className="col-span-2">
                  <dt className="text-slate-400">Catatan Admin</dt>
                  <dd className="font-medium text-amber-800 dark:text-amber-300">
                    {detailBooking.catatan_admin}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        )}
      </Modal>

      {/* Dialog Konfirmasi Aksi Status / Check-in / Checkout / Hapus */}
      <ConfirmDialog
        open={Boolean(statusDialog)}
        onClose={() => setStatusDialog(null)}
        onConfirm={executeAction}
        loading={actionLoading}
        variant={statusDialog?.variant || 'primary'}
        title={statusDialog?.title}
        description={statusDialog?.desc}
        confirmLabel={statusDialog?.confirmLabel}
      >
        {statusDialog &&
          ['approve', 'reject', 'cancel', 'checkout', 'noshow'].includes(
            statusDialog.actionType
          ) && (
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Catatan / Alasan {statusDialog.actionType === 'reject' ? '(disarankan)' : '(opsional)'}
              </label>
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Tulis catatan yang akan tercatat di sistem & log..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
          )}
      </ConfirmDialog>

      {/* Modal Perpanjang Estimasi Jam Selesai */}
      <Modal
        open={Boolean(extendModal)}
        onClose={() => setExtendModal(null)}
        title="Ubah / Perpanjang Estimasi Selesai"
        subtitle={
          extendModal
            ? `${extendModal.room_name} • ${extendModal.nama_pemesan} (Mulai ${extendModal.jam_mulai} WIB)`
            : ''
        }
        maxWidth="max-w-md"
      >
        {extendModal && (
          <form onSubmit={handleExtendSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Estimasi Jam Selesai Baru (WIB)
              </label>
              <input
                type="time"
                required
                min={extendModal.jam_mulai}
                max={extendOverride ? undefined : settings.jam_tutup || '21:00'}
                value={extendTime}
                onChange={(e) => setExtendTime(e.target.value)}
                className="tabular-nums w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white dark:[color-scheme:dark]"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Jam operasional hingga {settings.jam_tutup || '21:00'} WIB.
              </p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Alasan Perubahan
              </label>
              <input
                type="text"
                value={extendNote}
                onChange={(e) => setExtendNote(e.target.value)}
                placeholder="Contoh: Acara rapat diperpanjang 1 jam"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs font-semibold text-sky-950 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-100">
              <input
                type="checkbox"
                checked={extendAutoShift}
                onChange={(e) => setExtendAutoShift(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded text-sky-600"
              />
              <span>
                <strong>Mundurkan otomatis jadwal pemesan berikutnya</strong> di ruangan yang sama
                jika terdampak perpanjangan ini (termasuk masa toleransi).
              </span>
            </label>

            {autoShiftPreview.length > 0 && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-100">
                <p className="font-extrabold">
                  {autoShiftPreview.length} Jadwal Berikutnya Akan Mundur Otomatis:
                </p>
                <ul className="mt-1.5 space-y-1">
                  {autoShiftPreview.map((item) => (
                    <li key={item.id} className="tabular-nums">
                      • <strong>{item.nama_pemesan}</strong> ({item.kode_booking}):{' '}
                      <span className="line-through opacity-70">{item.old_range}</span> →{' '}
                      <strong className="text-emerald-700 dark:text-emerald-300">
                        {item.new_range} WIB
                      </strong>
                      {item.exceedsClose && (
                        <span className="ml-1 font-bold text-rose-600">
                          (melewati jam tutup!)
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {isSuperAdmin && (
              <label className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                <input
                  type="checkbox"
                  checked={extendOverride}
                  onChange={(e) => setExtendOverride(e.target.checked)}
                  className="h-4 w-4 rounded text-amber-600"
                />
                Override Super Admin (abaikan cek bentrok &amp; catat di Log)
              </label>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setExtendModal(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 dark:border-navy-700 dark:text-slate-200"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={actionLoading}
                className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {actionLoading ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
