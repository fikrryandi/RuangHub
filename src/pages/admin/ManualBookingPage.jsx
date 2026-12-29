import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, CalendarRange, AlertTriangle, CheckCircle2, Coffee, Loader2, Lock, Package, ShieldAlert } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useLiveData } from '../../hooks/useLiveData';
import { useToast } from '../../contexts/ToastContext';
import { BookingSuccessCard } from '../../components/booking/BookingSuccessCard';
import { isAdminOnlyRoom } from '../../utils/roomAccess';
import { evaluateItemAvailability } from '../../utils/items';
import {
  addDaysWib,
  buildConsecutiveDateList,
  computeBlockUntil,
  evaluateRoomConflict,
  formatTanggalId,
  getWibParts,
  timeToMinutes,
} from '../../utils/time';

const MULTI_DAY_PRESETS = [
  { label: '2 Hari', days: 2 },
  { label: '3 Hari', days: 3 },
  { label: '5 Hari', days: 5 },
  { label: '1 Minggu', days: 7 },
  { label: '2 Minggu', days: 14 },
  { label: '1 Bulan (30 Hr)', days: 30 },
];

export function ManualBookingPage() {
  const { isSuperAdmin } = useAuth();
  const { apiConfigured, getSyncedNow, notifyLocalMutation } = useLiveData();
  const { toast } = useToast();

  const syncedNow = getSyncedNow();
  const todayStr = getWibParts(syncedNow).dateStr;

  const query = useQuery({
    queryKey: ['admin-bookings'],
    queryFn: () => api.getAdminBookings(),
    enabled: apiConfigured,
    staleTime: 1000 * 60 * 5,
    placeholderData: (prev) => prev,
  });

  const rooms = (query.data?.rooms || []).filter((r) => r.status === 'aktif');
  const bookings = query.data?.bookings || [];
  const items = (query.data?.items || []).filter((it) => it.status === 'aktif');
  const recurringSchedules = query.data?.recurring_schedules || [];
  const settings = query.data?.settings || {};
  const jamBuka = settings.jam_buka || '07:00';
  const jamTutup = settings.jam_tutup || '21:00';
  const toleransi = Number(settings.durasi_toleransi_menit || 30);

  const [form, setForm] = useState({
    room_id: '',
    nama_pemesan: '',
    asal_instansi: '',
    keperluan: '',
    keterangan: '',
    pesan_ob: '',
    barang_pinjam: [],
    no_hp: '',
    mode_tanggal: 'single', // 'single' | 'multi'
    tanggal: todayStr,
    tanggal_selesai: addDaysWib(todayStr, 2),
    skip_weekend: false,
    skip_conflicts: false,
    jam_mulai: '09:00',
    jam_selesai: '11:00',
    jumlah_orang: 10,
    tambahan_orang: '',
    status: 'approved',
    catatan_admin: '',
    override: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);

  const selectedRoom = rooms.find((r) => r.id === form.room_id) || rooms[0];
  const effectiveRoomId = form.room_id || selectedRoom?.id || '';
  const isMultiDay = form.mode_tanggal === 'multi';

  const dateRangeInfo = useMemo(() => {
    if (!isMultiDay) {
      return {
        dates: form.tanggal ? [form.tanggal] : [],
        totalCalendarDays: form.tanggal ? 1 : 0,
        skippedWeekends: 0,
        exceedsMax: false,
        invalidRange: false,
      };
    }
    return buildConsecutiveDateList(form.tanggal, form.tanggal_selesai, {
      skipWeekend: form.skip_weekend,
      maxDays: 31,
    });
  }, [isMultiDay, form.tanggal, form.tanggal_selesai, form.skip_weekend]);

  const multiDayCheck = useMemo(() => {
    if (!effectiveRoomId || !form.jam_mulai || !form.jam_selesai || dateRangeInfo.dates.length === 0) {
      return { conflicts: [], availableDates: dateRangeInfo.dates, singleResult: { conflict: false } };
    }
    if (timeToMinutes(form.jam_selesai) <= timeToMinutes(form.jam_mulai)) {
      return { conflicts: [], availableDates: dateRangeInfo.dates, singleResult: { conflict: false } };
    }
    const conflicts = [];
    const availableDates = [];
    let firstSingleResult = { conflict: false };

    dateRangeInfo.dates.forEach((tgl, idx) => {
      const res = evaluateRoomConflict({
        roomId: effectiveRoomId,
        tanggal: tgl,
        jamMulai: form.jam_mulai,
        jamSelesai: form.jam_selesai,
        bookings,
        recurringSchedules,
        settings,
        syncedNow,
      });
      if (idx === 0) firstSingleResult = res;
      if (res.conflict) {
        conflicts.push({ tanggal: tgl, reason: res.reason, type: res.type });
      } else {
        availableDates.push(tgl);
      }
    });

    return { conflicts, availableDates, singleResult: firstSingleResult };
  }, [effectiveRoomId, dateRangeInfo.dates, form.jam_mulai, form.jam_selesai, bookings, recurringSchedules, settings, syncedNow]);

  const effectiveDatesToBook = useMemo(() => {
    if (!isMultiDay) return dateRangeInfo.dates;
    if (isSuperAdmin && form.override) return dateRangeInfo.dates;
    return form.skip_conflicts ? multiDayCheck.availableDates : dateRangeInfo.dates;
  }, [isMultiDay, isSuperAdmin, form.override, form.skip_conflicts, multiDayCheck.availableDates, dateRangeInfo.dates]);

  const conflict = useMemo(() => {
    if (!isMultiDay) return multiDayCheck.singleResult;
    if (dateRangeInfo.invalidRange) {
      return { conflict: true, reason: 'Tanggal selesai harus sama atau setelah tanggal mulai.' };
    }
    if (dateRangeInfo.exceedsMax) {
      return {
        conflict: true,
        reason: 'Rentang booking berturut-turut maksimal 31 hari kalender (1 bulan) per pengajuan.',
      };
    }
    if (dateRangeInfo.dates.length === 0) {
      return {
        conflict: true,
        reason: 'Tidak ada tanggal aktif pada rentang ini (seluruh tanggal adalah akhir pekan).',
      };
    }
    if (multiDayCheck.conflicts.length > 0) {
      if (form.skip_conflicts && multiDayCheck.availableDates.length > 0) {
        return { conflict: false };
      }
      return {
        conflict: true,
        reason:
          multiDayCheck.availableDates.length === 0
            ? `Seluruh ${multiDayCheck.conflicts.length} tanggal dalam rentang ini bentrok dengan jadwal lain.`
            : `${multiDayCheck.conflicts.length} dari ${dateRangeInfo.dates.length} tanggal bentrok. Centang "Lewati tanggal bentrok" atau aktifkan Override Super Admin.`,
      };
    }
    return { conflict: false };
  }, [isMultiDay, dateRangeInfo, multiDayCheck, form.skip_conflicts]);

  const blockUntil = computeBlockUntil(form.jam_selesai, toleransi, jamTutup);

  const evaluatedItems = useMemo(() => {
    const datesToCheck = effectiveDatesToBook.length > 0 ? effectiveDatesToBook : [form.tanggal];
    return items.map((item) => {
      if (datesToCheck.length <= 1) {
        return {
          item,
          availability: evaluateItemAvailability({
            item,
            tanggal: datesToCheck[0] || form.tanggal,
            jamMulai: form.jam_mulai,
            jamSelesai: form.jam_selesai,
            bookings,
            settings,
            syncedNow,
          }),
        };
      }
      const busyDates = [];
      for (const tgl of datesToCheck) {
        const av = evaluateItemAvailability({
          item,
          tanggal: tgl,
          jamMulai: form.jam_mulai,
          jamSelesai: form.jam_selesai,
          bookings,
          settings,
          syncedNow,
        });
        if (!av.available) busyDates.push(tgl);
      }
      return {
        item,
        availability:
          busyDates.length === 0
            ? { available: true, statusText: `Tersedia (${datesToCheck.length} hr)` }
            : {
                available: false,
                statusText:
                  busyDates.length === 1
                    ? `Dipakai tgl ${formatTanggalId(busyDates[0], true)}`
                    : `Dipakai di ${busyDates.length} tanggal`,
              },
      };
    });
  }, [items, effectiveDatesToBook, form.tanggal, form.jam_mulai, form.jam_selesai, bookings, settings, syncedNow]);

  const toggleItem = (itemId, isAvailable) => {
    setForm((prev) => {
      const exists = prev.barang_pinjam.includes(itemId);
      if (exists) {
        return { ...prev, barang_pinjam: prev.barang_pinjam.filter((id) => id !== itemId) };
      }
      if (!isAvailable && !(isSuperAdmin && prev.override)) return prev;
      return { ...prev, barang_pinjam: [...prev.barang_pinjam, itemId] };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!effectiveRoomId) {
      toast.error('Pilih ruangan terlebih dahulu.');
      return;
    }
    if (conflict.conflict && !(isSuperAdmin && form.override)) {
      toast.error(conflict.reason);
      return;
    }
    if (isSuperAdmin && form.override && !form.catatan_admin.trim()) {
      toast.error('Catatan alasan wajib diisi jika menggunakan Override Super Admin.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        ...form,
        room_id: effectiveRoomId,
        tanggal: effectiveDatesToBook[0] || form.tanggal,
        jumlah_orang: Number(form.jumlah_orang),
        tambahan_orang: Math.max(0, Math.floor(Number(form.tambahan_orang || 0))),
        override: isSuperAdmin && form.override,
      };
      if (isMultiDay && effectiveDatesToBook.length > 1) {
        payload.tanggal_selesai = effectiveDatesToBook[effectiveDatesToBook.length - 1];
        payload.tanggal_list = effectiveDatesToBook;
        payload.skip_weekend = form.skip_weekend;
        payload.skip_conflicts = form.skip_conflicts;
      } else {
        delete payload.tanggal_selesai;
        delete payload.tanggal_list;
      }

      const res = await api.createManualBooking(payload);
      notifyLocalMutation(res.data_version);
      setResult(res);
      if (res.bookings && res.bookings.length > 1) {
        toast.success(`${res.bookings.length} hari booking manual berturut-turut berhasil dibuat!`);
      } else {
        toast.success(`Booking manual ${res.kode_booking} berhasil dibuat!`);
      }
    } catch (err) {
      toast.error(err.message || 'Gagal membuat booking manual.');
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 shadow-soft dark:border-navy-800 dark:bg-navy-900 sm:p-8">
        <BookingSuccessCard
          result={result}
          onClose={() => {
            setResult(null);
            setForm((p) => ({ ...p, nama_pemesan: '', asal_instansi: '', keterangan: '', pesan_ob: '', barang_pinjam: [], tambahan_orang: '', no_hp: '', catatan_admin: '', override: false }));
          }}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-navy-950 via-pink-950/90 to-emerald-900 p-5 text-white shadow-elevated sm:p-6">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-pink-400/20 blur-3xl" />
        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-pink-400/20 px-3 py-1 text-[11px] font-bold text-pink-200">
            <CalendarPlus className="h-3.5 w-3.5" /> Booking Manual Admin
          </span>
          <h2 className="mt-1.5 text-xl font-extrabold text-white sm:text-2xl">
            Buat Booking Manual Atas Nama Pemesan
          </h2>
          <p className="mt-0.5 text-xs text-slate-200/85">
            Tetap melewati validasi anti-bentrok &amp; masa toleransi ({toleransi} menit). Kode
            Booking &amp; PIN Checkout otomatis dibuat untuk diberikan ke pemesan.
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-3xl border border-slate-200/90 bg-white p-6 shadow-soft dark:border-navy-800 dark:bg-navy-900"
      >
        {conflict.conflict && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
            <div>
              <p className="font-bold">Jadwal Bentrok Terdeteksi!</p>
              <p className="mt-0.5">{conflict.reason}</p>
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Pilih Ruangan *
            </label>
            <select
              required
              value={effectiveRoomId}
              onChange={(e) => setForm({ ...form, room_id: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            >
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nama} (Maks. {r.kapasitas} org){isAdminOnlyRoom(r) ? ' — Khusus Admin GA' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Status Awal
            </label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            >
              <option value="approved">Langsung Disetujui (Approved)</option>
              <option value="pending">Pending</option>
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Nama Lengkap Pemesan *
            </label>
            <input
              type="text"
              required
              value={form.nama_pemesan}
              onChange={(e) => setForm({ ...form, nama_pemesan: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Asal / Instansi *
            </label>
            <input
              type="text"
              required
              value={form.asal_instansi}
              onChange={(e) => setForm({ ...form, asal_instansi: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Keperluan *
            </label>
            <input
              type="text"
              required
              value={form.keperluan}
              onChange={(e) => setForm({ ...form, keperluan: e.target.value })}
              placeholder="Contoh: Rapat Koordinasi, Training..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Jumlah Orang (Standar) *
            </label>
            <input
              type="number"
              min={1}
              max={form.override ? undefined : selectedRoom?.kapasitas || undefined}
              required
              value={form.jumlah_orang}
              onChange={(e) => setForm({ ...form, jumlah_orang: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Tambahan Orang <span className="font-normal text-slate-400">(opsional)</span>
            </label>
            <input
              type="number"
              min={0}
              max={200}
              value={form.tambahan_orang}
              onChange={(e) => setForm({ ...form, tambahan_orang: e.target.value })}
              placeholder="0"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              No. HP / WhatsApp
            </label>
            <input
              type="tel"
              value={form.no_hp}
              onChange={(e) => setForm({ ...form, no_hp: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
        </div>

        {/* Mode Booking: 1 Hari vs Berturut-turut (2–31 Hari / 1 Bulan) */}
        <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 dark:border-emerald-500/25 dark:bg-emerald-500/10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-950 dark:text-emerald-200">
              <CalendarRange className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Tipe Jadwal Booking
            </span>
            <div className="inline-flex rounded-xl bg-white p-1 shadow-2xs ring-1 ring-emerald-200/80 dark:bg-navy-950 dark:ring-navy-700">
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, mode_tanggal: 'single' }))}
                className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                  !isMultiDay
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-navy-950 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                1 Hari
              </button>
              <button
                type="button"
                onClick={() =>
                  setForm((p) => ({
                    ...p,
                    mode_tanggal: 'multi',
                    tanggal_selesai:
                      !p.tanggal_selesai || p.tanggal_selesai <= p.tanggal
                        ? addDaysWib(p.tanggal, 2)
                        : p.tanggal_selesai,
                  }))
                }
                className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                  isMultiDay
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-navy-950 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Berturut-turut (2–31 Hari)
              </button>
            </div>
          </div>

          {isMultiDay && (
            <div className="mt-3 space-y-3 border-t border-emerald-200/70 pt-3 dark:border-emerald-500/20">
              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-emerald-900/80 dark:text-emerald-300/80">
                  Pilih cepat durasi berturut-turut (hingga 1 bulan):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {MULTI_DAY_PRESETS.map((preset) => {
                    const targetEnd = addDaysWib(form.tanggal, preset.days - 1);
                    const isActive = form.tanggal_selesai === targetEnd;
                    return (
                      <button
                        key={preset.days}
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, tanggal_selesai: targetEnd }))}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                          isActive
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'bg-white text-emerald-900 ring-1 ring-emerald-200 hover:bg-emerald-100/70 dark:bg-navy-900 dark:text-emerald-200 dark:ring-emerald-500/30'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-emerald-950 dark:text-emerald-100">
                <input
                  type="checkbox"
                  checked={form.skip_weekend}
                  onChange={(e) => setForm((p) => ({ ...p, skip_weekend: e.target.checked }))}
                  className="h-4 w-4 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Lewati akhir pekan (Sabtu &amp; Minggu)</span>
              </label>

              {!dateRangeInfo.invalidRange && !dateRangeInfo.exceedsMax && dateRangeInfo.dates.length > 0 && (
                <div
                  className={`rounded-xl border p-2.5 text-xs ${
                    multiDayCheck.conflicts.length === 0
                      ? 'border-emerald-300 bg-white/90 text-emerald-900 dark:border-emerald-500/40 dark:bg-navy-950/60 dark:text-emerald-200'
                      : 'border-amber-300 bg-amber-50/90 text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-100'
                  }`}
                >
                  {multiDayCheck.conflicts.length === 0 ? (
                    <p className="flex items-center gap-1.5 font-bold">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>
                        Semua <strong>{dateRangeInfo.dates.length} hari</strong> tersedia bebas bentrok (
                        {formatTanggalId(dateRangeInfo.dates[0], true)} –{' '}
                        {formatTanggalId(dateRangeInfo.dates[dateRangeInfo.dates.length - 1], true)}).
                      </span>
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <p className="font-bold text-amber-900 dark:text-amber-200">
                        {multiDayCheck.conflicts.length} dari {dateRangeInfo.dates.length} tanggal bentrok,{' '}
                        <strong>{multiDayCheck.availableDates.length} tanggal tersedia</strong>:
                      </p>
                      <ul className="max-h-24 list-disc space-y-1 overflow-y-auto pl-5 text-[11px]">
                        {multiDayCheck.conflicts.map((c) => (
                          <li key={c.tanggal}>
                            <strong>{formatTanggalId(c.tanggal, true)}</strong>: {c.reason}
                          </li>
                        ))}
                      </ul>
                      {multiDayCheck.availableDates.length > 0 && (
                        <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-white/90 px-2.5 py-2 text-xs font-bold text-emerald-900 ring-1 ring-emerald-300 dark:bg-navy-900 dark:text-emerald-200 dark:ring-emerald-500/40">
                          <input
                            type="checkbox"
                            checked={form.skip_conflicts}
                            onChange={(e) => setForm((p) => ({ ...p, skip_conflicts: e.target.checked }))}
                            className="h-4 w-4 rounded border-emerald-400 text-emerald-600"
                          />
                          <span>
                            Otomatis lewati {multiDayCheck.conflicts.length} tanggal yang bentrok (pesan{' '}
                            {multiDayCheck.availableDates.length} tanggal kosong)
                          </span>
                        </label>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className={`grid gap-4 ${isMultiDay ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}`}>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              {isMultiDay ? 'Tanggal Mulai *' : 'Tanggal *'}
            </label>
            <input
              type="date"
              required
              value={form.tanggal}
              onChange={(e) => {
                const nextStart = e.target.value;
                setForm((p) => ({
                  ...p,
                  tanggal: nextStart,
                  tanggal_selesai:
                    p.mode_tanggal === 'multi' && (!p.tanggal_selesai || p.tanggal_selesai < nextStart)
                      ? addDaysWib(nextStart, 2)
                      : p.tanggal_selesai,
                }));
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          {isMultiDay && (
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Tanggal Selesai *
              </label>
              <input
                type="date"
                required
                min={form.tanggal}
                max={addDaysWib(form.tanggal, 30)}
                value={form.tanggal_selesai}
                onChange={(e) => setForm({ ...form, tanggal_selesai: e.target.value })}
                className="w-full rounded-xl border border-emerald-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 dark:border-emerald-500/40 dark:bg-navy-950 dark:text-white"
              />
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Jam Mulai (WIB) *
            </label>
            <input
              type="time"
              required
              min={form.override ? undefined : jamBuka}
              max={form.override ? undefined : jamTutup}
              value={form.jam_mulai}
              onChange={(e) => setForm({ ...form, jam_mulai: e.target.value })}
              className="tabular-nums w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white dark:[color-scheme:dark]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Estimasi Selesai (WIB) *
            </label>
            <input
              type="time"
              required
              min={form.override ? undefined : form.jam_mulai || jamBuka}
              max={form.override ? undefined : jamTutup}
              value={form.jam_selesai}
              onChange={(e) => setForm({ ...form, jam_selesai: e.target.value })}
              className="tabular-nums w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white dark:[color-scheme:dark]"
            />
          </div>
        </div>

        <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:bg-navy-950/60 dark:text-slate-300">
          {effectiveDatesToBook.length > 1 ? (
            <>
              Ruangan akan diblokir selama <strong>{effectiveDatesToBook.length} hari</strong> (
              <strong>{formatTanggalId(effectiveDatesToBook[0], true)}</strong> s/d{' '}
              <strong>
                {formatTanggalId(effectiveDatesToBook[effectiveDatesToBook.length - 1], true)}
              </strong>
              ) pukul <strong>{form.jam_mulai}</strong> hingga <strong>{blockUntil} WIB</strong>{' '}
              setiap hari (termasuk toleransi {toleransi} menit) dengan 1 PIN Checkout bersama.
            </>
          ) : (
            <>
              Ruangan akan diblokir dari <strong>{form.jam_mulai}</strong> hingga{' '}
              <strong>{blockUntil} WIB</strong> (termasuk toleransi {toleransi} menit).
            </>
          )}
        </p>

        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
            Keterangan Acara
          </label>
          <input
            type="text"
            value={form.keterangan}
            onChange={(e) => setForm({ ...form, keterangan: e.target.value })}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
          />
        </div>

        <div className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3.5 dark:border-amber-500/25 dark:bg-amber-500/10">
          <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200">
            <Coffee className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            Pesan untuk TKC / Kebutuhan Ruangan (opsional untuk booking manual)
          </label>
          <textarea
            rows={2}
            maxLength={500}
            value={form.pesan_ob}
            onChange={(e) => setForm({ ...form, pesan_ob: e.target.value })}
            placeholder='Internal: mis. air mineral, kopi/teh, tata kursi | APM: isi "-"'
            className="w-full rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
          />
        </div>

        {evaluatedItems.length > 0 && (
          <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 dark:border-indigo-500/25 dark:bg-indigo-500/10">
            <label className="mb-2 flex items-center gap-1.5 text-xs font-bold text-indigo-950 dark:text-indigo-200">
              <Package className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Pinjam Barang Resepsionis (opsional)
            </label>
            <div className="grid gap-2 sm:grid-cols-2">
              {evaluatedItems.map(({ item, availability }) => {
                const selected = form.barang_pinjam.includes(item.id);
                const disabled = !availability.available && !selected && !(isSuperAdmin && form.override);
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => toggleItem(item.id, availability.available)}
                    className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                      selected
                        ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-500/20 dark:border-indigo-400 dark:bg-indigo-500/20'
                        : disabled
                        ? 'cursor-not-allowed border-slate-200 bg-slate-100 opacity-70 dark:border-navy-700 dark:bg-navy-900/70'
                        : 'border-slate-200 bg-white hover:border-indigo-300 dark:border-navy-700 dark:bg-navy-950'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        selected
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : disabled
                          ? 'border-slate-300 bg-slate-200 text-slate-500'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {disabled ? (
                        <Lock className="h-2.5 w-2.5" />
                      ) : selected ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : null}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {item.nama}
                      </p>
                      <span
                        className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          availability.available
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                        }`}
                      >
                        {availability.statusText}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
            Catatan Admin {form.override && <span className="text-rose-500">(Wajib untuk Override)</span>}
          </label>
          <input
            type="text"
            required={form.override}
            value={form.catatan_admin}
            onChange={(e) => setForm({ ...form, catatan_admin: e.target.value })}
            placeholder="Catatan internal atau alasan override..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
          />
        </div>

        {isSuperAdmin && (
          <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-semibold text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <input
              type="checkbox"
              checked={form.override}
              onChange={(e) => setForm({ ...form, override: e.target.checked })}
              className="mt-0.5 h-4 w-4 rounded text-amber-600"
            />
            <span className="flex items-start gap-1.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                <strong>Mode Override (Booking Paksa — Khusus Super Admin):</strong> Melewati
                pengecekan bentrok/kapasitas untuk keperluan darurat dan dicatat penuh di Log
                Aktivitas.
              </span>
            </span>
          </label>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={submitting || (conflict.conflict && !(isSuperAdmin && form.override))}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Simpan &amp; Buat Booking
          </button>
        </div>
      </form>
    </div>
  );
}
