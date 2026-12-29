import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CalendarRange,
  CheckCircle2,
  Clock,
  Coffee,
  Info,
  Loader2,
  Lock,
  Package,
  Send,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { BookingSuccessCard } from './BookingSuccessCard';
import { api } from '../../services/api';
import { useLiveData } from '../../hooks/useLiveData';
import { useToast } from '../../contexts/ToastContext';
import { isAdminOnlyRoom } from '../../utils/roomAccess';
import { evaluateItemAvailability } from '../../utils/items';
import {
  addDaysWib,
  buildConsecutiveDateList,
  computeBlockUntil,
  evaluateRoomConflict,
  findNearestAvailableSlots,
  formatDuration,
  formatTanggalId,
  generateTimeOptions,
  getWibParts,
  minutesToTime,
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

export function BookingFormModal({
  open,
  onClose,
  room,
  bookings = [],
  items = [],
  recurringSchedules = [],
  settings = {},
  initialDate = '',
  initialStart = '',
  initialEnd = '',
}) {
  const { getSyncedNow, notifyLocalMutation } = useLiveData();
  const { toast } = useToast();

  const syncedNow = getSyncedNow();
  const nowParts = getWibParts(syncedNow);
  const jamBuka = settings.jam_buka || '07:00';
  const jamTutup = settings.jam_tutup || '21:00';
  const toleransiMin = Number(settings.durasi_toleransi_menit || 30);
  const maxDurasiJam = Number(settings.max_durasi_jam || 8);

  const [step, setStep] = useState('form'); // form | summary | success
  const [submitting, setSubmitting] = useState(false);
  const [serverSuggestions, setServerSuggestions] = useState([]);
  const [submitError, setSubmitError] = useState('');
  const [successResult, setSuccessResult] = useState(null);

  const [form, setForm] = useState({
    nama_pemesan: '',
    asal_instansi: '',
    keperluan: '',
    keterangan: '',
    pesan_ob: '',
    barang_pinjam: [],
    mode_tanggal: 'single', // 'single' | 'multi'
    tanggal: initialDate || nowParts.dateStr,
    tanggal_selesai: addDaysWib(initialDate || nowParts.dateStr, 2),
    skip_weekend: false,
    skip_conflicts: false,
    jam_mulai: initialStart || '09:00',
    jam_selesai: initialEnd || '11:00',
    jumlah_orang: 5,
    tambahan_orang: '',
    no_hp: '',
    setuju_aturan: false,
    bersedia_checkout: false,
  });

  // Inisialisasi nilai tanggal & jam saat modal dibuka (tidak ter-reset saat polling live)
  useEffect(() => {
    if (!open || !room) return;
    const nowP = getWibParts(getSyncedNow());
    const openMin = timeToMinutes(jamBuka);
    const closeMin = timeToMinutes(jamTutup);
    const startDateDef = initialDate || nowP.dateStr;
    const defaultStartMin =
      startDateDef === nowP.dateStr
        ? Math.min(closeMin - 60, Math.max(openMin, Math.ceil(nowP.totalMinutes / 30) * 30))
        : Math.max(openMin, 9 * 60);
    const defStart = initialStart || minutesToTime(defaultStartMin);
    const defEnd = initialEnd || minutesToTime(Math.min(closeMin, timeToMinutes(defStart) + 120));

    setStep('form');
    setSubmitError('');
    setServerSuggestions([]);
    setSuccessResult(null);
    setForm((prev) => ({
      ...prev,
      barang_pinjam: [],
      mode_tanggal: 'single',
      tanggal: startDateDef,
      tanggal_selesai: addDaysWib(startDateDef, 2),
      skip_weekend: false,
      skip_conflicts: false,
      jam_mulai: defStart,
      jam_selesai: timeToMinutes(defEnd) > timeToMinutes(defStart) ? defEnd : minutesToTime(Math.min(closeMin, timeToMinutes(defStart) + 60)),
      jumlah_orang: Math.min(prev.jumlah_orang || 5, room.kapasitas || 10),
      tambahan_orang: '',
    }));
  }, [open, room?.id, initialDate, initialStart, initialEnd]);

  const timeOptions = useMemo(
    () => generateTimeOptions(jamBuka, jamTutup, 30),
    [jamBuka, jamTutup]
  );

  // Filter jam mulai agar tidak menampilkan jam yang sudah lewat hari ini
  const availableStartTimes = useMemo(() => {
    const isToday = form.tanggal === nowParts.dateStr;
    return timeOptions.slice(0, -1).filter((t) => {
      if (!isToday) return true;
      return timeToMinutes(t) >= nowParts.totalMinutes - 5;
    });
  }, [timeOptions, form.tanggal, nowParts.dateStr, nowParts.totalMinutes]);

  const availableEndTimes = useMemo(() => {
    const startMin = timeToMinutes(form.jam_mulai);
    const maxEndMin = startMin + maxDurasiJam * 60;
    return timeOptions.filter((t) => {
      const m = timeToMinutes(t);
      return m > startMin && m <= maxEndMin;
    });
  }, [timeOptions, form.jam_mulai, maxDurasiJam]);

  const isMultiDay = form.mode_tanggal === 'multi';

  // Bangun daftar tanggal target (1 hari atau berturut-turut hingga 31 hari kalender)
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

  // Validasi live konflik slot secara otomatis di seluruh tanggal yang dipilih
  const multiDayCheck = useMemo(() => {
    if (!room || !form.jam_mulai || !form.jam_selesai || dateRangeInfo.dates.length === 0) {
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
        roomId: room.id,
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
  }, [room, dateRangeInfo.dates, form.jam_mulai, form.jam_selesai, bookings, recurringSchedules, settings, syncedNow]);

  const effectiveDatesToBook = useMemo(() => {
    if (!isMultiDay) return dateRangeInfo.dates;
    return form.skip_conflicts ? multiDayCheck.availableDates : dateRangeInfo.dates;
  }, [isMultiDay, form.skip_conflicts, multiDayCheck.availableDates, dateRangeInfo.dates]);

  const liveConflict = useMemo(() => {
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
        reason: 'Tidak ada tanggal aktif pada rentang ini (seluruh tanggal yang dipilih adalah akhir pekan).',
      };
    }
    if (multiDayCheck.conflicts.length > 0) {
      if (form.skip_conflicts && multiDayCheck.availableDates.length > 0) {
        return { conflict: false };
      }
      if (multiDayCheck.availableDates.length === 0) {
        return {
          conflict: true,
          reason: `Seluruh ${multiDayCheck.conflicts.length} tanggal dalam rentang ini bentrok dengan jadwal lain. Ubah jam atau pilih tanggal lain.`,
        };
      }
      return {
        conflict: true,
        reason: `${multiDayCheck.conflicts.length} dari ${dateRangeInfo.dates.length} tanggal bentrok dengan jadwal lain. Centang opsi "Lewati tanggal yang bentrok" atau ubah jam pemakaian.`,
      };
    }
    return { conflict: false };
  }, [isMultiDay, dateRangeInfo, multiDayCheck, form.skip_conflicts]);

  const liveSuggestions = useMemo(() => {
    if (!room || !liveConflict.conflict || isMultiDay) return [];
    const dur = Math.max(30, timeToMinutes(form.jam_selesai) - timeToMinutes(form.jam_mulai));
    return findNearestAvailableSlots({
      roomId: room.id,
      tanggal: form.tanggal,
      durationMin: dur,
      bookings,
      recurringSchedules,
      settings,
      syncedNow,
    });
  }, [room, liveConflict.conflict, isMultiDay, form.tanggal, form.jam_mulai, form.jam_selesai, bookings, recurringSchedules, settings, syncedNow]);

  const blockUntil = useMemo(
    () => computeBlockUntil(form.jam_selesai, toleransiMin, jamTutup),
    [form.jam_selesai, toleransiMin, jamTutup]
  );

  const durationLabel = formatDuration(form.jam_mulai, form.jam_selesai);

  // Evaluasi ketersediaan live setiap barang resepsionis di seluruh tanggal yang akan dibooking
  const evaluatedItems = useMemo(() => {
    const activeItems = (items || []).filter(
      (it) => String(it.status || 'aktif').toLowerCase() === 'aktif'
    );
    const datesToCheck = effectiveDatesToBook.length > 0 ? effectiveDatesToBook : [form.tanggal];
    return activeItems.map((item) => {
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
      let sampleStatus = '';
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
        if (!av.available) {
          busyDates.push(tgl);
          if (!sampleStatus) sampleStatus = av.statusText;
        }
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
                detail: sampleStatus,
              },
      };
    });
  }, [items, effectiveDatesToBook, form.tanggal, form.jam_mulai, form.jam_selesai, bookings, settings, syncedNow]);

  const unavailableSelectedItems = useMemo(() => {
    return evaluatedItems
      .filter((entry) => form.barang_pinjam.includes(entry.item.id) && !entry.availability.available)
      .map((entry) => entry.item.nama);
  }, [evaluatedItems, form.barang_pinjam]);

  const selectedItemObjects = useMemo(() => {
    return evaluatedItems
      .filter((entry) => form.barang_pinjam.includes(entry.item.id))
      .map((entry) => entry.item);
  }, [evaluatedItems, form.barang_pinjam]);

  const toggleBorrowItem = (itemId, isAvailable) => {
    setSubmitError('');
    setForm((prev) => {
      const exists = prev.barang_pinjam.includes(itemId);
      if (exists) {
        return { ...prev, barang_pinjam: prev.barang_pinjam.filter((id) => id !== itemId) };
      }
      if (!isAvailable) return prev;
      return { ...prev, barang_pinjam: [...prev.barang_pinjam, itemId] };
    });
  };

  const updateField = (key, value) => {
    setSubmitError('');
    setServerSuggestions([]);
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'tanggal' && prev.mode_tanggal === 'multi') {
        if (!prev.tanggal_selesai || prev.tanggal_selesai < value) {
          next.tanggal_selesai = addDaysWib(value, 2);
        }
      }
      if (key === 'mode_tanggal' && value === 'multi') {
        if (!prev.tanggal_selesai || prev.tanggal_selesai <= prev.tanggal) {
          next.tanggal_selesai = addDaysWib(prev.tanggal, 2);
        }
      }
      if (key === 'jam_mulai') {
        const sMin = timeToMinutes(value);
        const eMin = timeToMinutes(prev.jam_selesai);
        const closeMin = timeToMinutes(jamTutup);
        if (eMin <= sMin || eMin - sMin > maxDurasiJam * 60) {
          next.jam_selesai = minutesToTime(Math.min(closeMin, sMin + 60));
        }
      }
      return next;
    });
  };

  const validateBeforeSummary = () => {
    if (isAdminOnlyRoom(room)) {
      return `${room.nama} merupakan ruangan khusus internal dan hanya dapat dipesan melalui Admin GA atau Super Admin.`;
    }
    if (!form.nama_pemesan.trim()) return 'Nama lengkap wajib diisi.';
    if (!form.asal_instansi.trim()) return 'Asal / instansi wajib diisi.';
    if (!form.keperluan.trim()) return 'Keperluan / kepentingan wajib diisi.';
    if (!form.pesan_ob.trim()) {
      return 'Pesan untuk TKC wajib diisi (khusus internal perusahaan; jika Anda dari APM cukup isi tanda "-").';
    }
    const hpDigits = form.no_hp.replace(/[^0-9]/g, '');
    if (!form.no_hp.trim()) return 'No. HP / WhatsApp wajib diisi.';
    if (hpDigits.length < 8 || hpDigits.length > 15) {
      return 'No. HP / WhatsApp tidak valid (masukkan 8–15 digit nomor aktif, contoh: 08xxxxxxxxxx).';
    }
    if (!form.tanggal) return 'Tanggal booking wajib diisi.';
    if (form.tanggal < nowParts.dateStr) return 'Tanggal tidak boleh di masa lalu.';
    if (isMultiDay) {
      if (!form.tanggal_selesai) return 'Tanggal selesai booking berturut-turut wajib diisi.';
      if (dateRangeInfo.invalidRange) return 'Tanggal selesai harus sama atau setelah tanggal mulai.';
      if (dateRangeInfo.exceedsMax) {
        return 'Rentang booking berturut-turut maksimal 31 hari kalender (1 bulan) per pengajuan.';
      }
      if (effectiveDatesToBook.length === 0) {
        return 'Tidak ada tanggal tersedia untuk dibooking pada rentang yang dipilih.';
      }
    }
    if (!form.jam_mulai || !form.jam_selesai) return 'Jam mulai dan estimasi selesai wajib diisi.';
    const startMin = timeToMinutes(form.jam_mulai);
    const endMin = timeToMinutes(form.jam_selesai);
    const openMin = timeToMinutes(jamBuka);
    const closeMin = timeToMinutes(jamTutup);
    if (startMin < openMin || endMin > closeMin) {
      return `Jam booking harus berada dalam jam operasional (${jamBuka} – ${jamTutup} WIB).`;
    }
    const includesToday = effectiveDatesToBook.includes(nowParts.dateStr);
    if (includesToday && startMin < nowParts.totalMinutes - 5) {
      return 'Jam mulai yang dipilih sudah terlewat untuk hari ini berdasarkan waktu server saat ini.';
    }
    if (endMin <= startMin) {
      return 'Estimasi jam selesai harus lebih besar dari jam mulai.';
    }
    if (endMin - startMin < 15) {
      return 'Durasi booking minimal 15 menit.';
    }
    if (endMin - startMin > maxDurasiJam * 60) {
      return `Durasi melebihi batas maksimal ${maxDurasiJam} jam per booking.`;
    }
    if (Number(form.jumlah_orang) < 1 || Number(form.jumlah_orang) > Number(room.kapasitas)) {
      return `Jumlah orang standar harus antara 1 hingga ${room.kapasitas} orang. Jika butuh lebih, isi kolom "Tambahan Orang".`;
    }
    const extraNum =
      form.tambahan_orang === '' || form.tambahan_orang === null
        ? 0
        : Number(form.tambahan_orang);
    if (Number.isNaN(extraNum) || extraNum < 0 || extraNum > 200) {
      return 'Tambahan orang harus berupa angka 0 hingga 200 (kosongkan atau isi 0 jika tidak ada penambahan).';
    }
    if (liveConflict.conflict) {
      return liveConflict.reason;
    }
    if (unavailableSelectedItems.length > 0) {
      return `Barang "${unavailableSelectedItems.join(', ')}" sedang dipakai/dipinjam pada jadwal ini. Silakan lepas pilihan barang tersebut terlebih dahulu.`;
    }
    if (!form.setuju_aturan) {
      return 'Anda harus menyetujui aturan penggunaan ruangan terlebih dahulu.';
    }
    if (!form.bersedia_checkout) {
      return 'Centang kesediaan untuk melakukan checkout setelah selesai menggunakan ruangan.';
    }
    return '';
  };

  const handleReviewClick = (e) => {
    e.preventDefault();
    const err = validateBeforeSummary();
    if (err) {
      setSubmitError(err);
      return;
    }
    setSubmitError('');
    setStep('summary');
  };

  const handleSubmitBooking = async () => {
    if (liveConflict.conflict) {
      setSubmitError(liveConflict.reason);
      setStep('form');
      return;
    }
    if (unavailableSelectedItems.length > 0) {
      setSubmitError(
        `Barang "${unavailableSelectedItems.join(', ')}" baru saja dipinjam orang lain. Silakan lepas pilihan barang tersebut.`
      );
      setStep('form');
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const payload = {
        room_id: room.id,
        nama_pemesan: form.nama_pemesan.trim(),
        asal_instansi: form.asal_instansi.trim(),
        keperluan: form.keperluan,
        keterangan: form.keterangan.trim(),
        pesan_ob: form.pesan_ob.trim(),
        barang_pinjam: form.barang_pinjam,
        no_hp: form.no_hp.trim(),
        tanggal: effectiveDatesToBook[0] || form.tanggal,
        jam_mulai: form.jam_mulai,
        jam_selesai: form.jam_selesai,
        jumlah_orang: Number(form.jumlah_orang),
        tambahan_orang: Math.max(0, Math.floor(Number(form.tambahan_orang || 0))),
      };
      if (isMultiDay && effectiveDatesToBook.length > 1) {
        payload.tanggal_selesai = effectiveDatesToBook[effectiveDatesToBook.length - 1];
        payload.tanggal_list = effectiveDatesToBook;
        payload.skip_weekend = form.skip_weekend;
        payload.skip_conflicts = form.skip_conflicts;
      }

      const res = await api.createBooking(payload);
      notifyLocalMutation(res.data_version);
      setSuccessResult(res);
      setStep('success');
      if (res.bookings && res.bookings.length > 1) {
        toast.success(`${res.bookings.length} hari booking berturut-turut berhasil dibuat!`);
      } else if (isMultiDay && effectiveDatesToBook.length > 1) {
        toast.warning(
          'Hari pertama tersimpan, namun server Apps Script belum diperbarui untuk mode multi-hari. Mohon update & deploy ulang Apps Script terlebih dahulu.'
        );
      } else {
        toast.success(`Kode Booking ${res.kode_booking} berhasil dibuat!`);
      }
    } catch (err) {
      setSubmitError(err.message || 'Gagal mengirim permintaan booking.');
      if (err.suggestions?.length) {
        setServerSuggestions(err.suggestions);
      }
      setStep('form');
    } finally {
      setSubmitting(false);
    }
  };

  const allSuggestions = serverSuggestions.length > 0 ? serverSuggestions : liveSuggestions;

  if (!room) return null;

  return (
    <Modal
      open={open}
      onClose={submitting ? undefined : onClose}
      title={
        step === 'success'
          ? ''
          : step === 'summary'
          ? 'Konfirmasi Ringkasan Booking'
          : `Pesan ${room.nama}`
      }
      subtitle={
        step === 'success'
          ? ''
          : `Kapasitas maks. ${room.kapasitas} orang • Jam operasional ${jamBuka}–${jamTutup} WIB`
      }
      maxWidth="max-w-2xl"
    >
      {step === 'success' && successResult ? (
        <BookingSuccessCard result={successResult} onClose={onClose} />
      ) : step === 'summary' ? (
        <div className="space-y-5">
          {/* Peringatan live jika slot tiba-tiba diambil orang lain saat berada di halaman ringkasan */}
          {liveConflict.conflict && (
            <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200">
              <p className="font-bold">Slot Baru Saja Diambil Orang Lain!</p>
              <p className="mt-1 text-xs">{liveConflict.reason}</p>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-5 dark:border-navy-700 dark:bg-navy-800/60">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Detail Permintaan Booking
            </h4>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Ruangan</dt>
                <dd className="font-bold text-navy-950 dark:text-white">{room.nama}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  {effectiveDatesToBook.length > 1 ? 'Tanggal (Berturut-turut)' : 'Tanggal'}
                </dt>
                <dd className="font-bold text-navy-950 dark:text-white">
                  {effectiveDatesToBook.length > 1 ? (
                    <>
                      {formatTanggalId(effectiveDatesToBook[0], true)} –{' '}
                      {formatTanggalId(effectiveDatesToBook[effectiveDatesToBook.length - 1], true)}
                      <span className="ml-1.5 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                        {effectiveDatesToBook.length} Hari
                      </span>
                    </>
                  ) : (
                    formatTanggalId(effectiveDatesToBook[0] || form.tanggal)
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Jam &amp; Estimasi Selesai</dt>
                <dd className="tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                  {form.jam_mulai} – {form.jam_selesai} WIB ({durationLabel})
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Blokir + Masa Toleransi</dt>
                <dd className="tabular-nums font-bold text-amber-700 dark:text-gold-300">
                  Hingga {blockUntil} WIB (+{toleransiMin} menit)
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Nama Pemesan</dt>
                <dd className="font-bold text-navy-950 dark:text-white">{form.nama_pemesan}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Asal / Instansi</dt>
                <dd className="font-bold text-navy-950 dark:text-white">{form.asal_instansi}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Keperluan &amp; Peserta</dt>
                <dd className="font-bold text-navy-950 dark:text-white">
                  {form.keperluan} (
                  {Number(form.tambahan_orang || 0) > 0
                    ? `${Number(form.jumlah_orang) + Number(form.tambahan_orang)} orang: ${form.jumlah_orang} standar + ${Number(form.tambahan_orang)} tambahan`
                    : `${form.jumlah_orang} orang`}
                  )
                </dd>
              </div>
              {form.no_hp && (
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">No. HP / WhatsApp</dt>
                  <dd className="font-bold text-navy-950 dark:text-white">{form.no_hp}</dd>
                </div>
              )}
              {form.keterangan && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Keterangan Singkat</dt>
                  <dd className="font-medium text-slate-700 dark:text-slate-200">{form.keterangan}</dd>
                </div>
              )}
              {form.pesan_ob && (
                <div className="rounded-xl border border-amber-200/80 bg-amber-50/80 p-3 sm:col-span-2 dark:border-amber-500/30 dark:bg-amber-500/10">
                  <dt className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                    <Coffee className="h-3.5 w-3.5" />
                    Pesan untuk TKC (Persiapan Ruangan)
                  </dt>
                  <dd className="mt-1 whitespace-pre-line text-sm font-medium text-amber-950 dark:text-amber-100">
                    {form.pesan_ob}
                  </dd>
                </div>
              )}
              {selectedItemObjects.length > 0 && (
                <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/80 p-3 sm:col-span-2 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                  <dt className="flex items-center gap-1.5 text-xs font-bold text-indigo-800 dark:text-indigo-300">
                    <Package className="h-3.5 w-3.5" />
                    Pinjam Barang Resepsionis ({selectedItemObjects.length} item)
                  </dt>
                  <dd className="mt-1.5 flex flex-wrap gap-1.5">
                    {selectedItemObjects.map((it) => (
                      <span
                        key={it.id}
                        className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-indigo-800 shadow-xs ring-1 ring-indigo-200 dark:bg-navy-900 dark:text-indigo-200 dark:ring-indigo-500/40"
                      >
                        {it.nama}
                      </span>
                    ))}
                  </dd>
                </div>
              )}
              {effectiveDatesToBook.length > 1 && (
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3 sm:col-span-2 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                  <dt className="flex items-center justify-between gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    <span className="flex items-center gap-1.5">
                      <CalendarRange className="h-3.5 w-3.5" />
                      Daftar {effectiveDatesToBook.length} Tanggal yang Dipesan
                    </span>
                    <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                      1 PIN Checkout Bersama
                    </span>
                  </dt>
                  <dd className="mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                    {effectiveDatesToBook.map((tgl, idx) => (
                      <span
                        key={tgl}
                        className="rounded-lg bg-white px-2 py-0.5 text-[11px] font-bold text-emerald-900 ring-1 ring-emerald-200 dark:bg-navy-900 dark:text-emerald-200 dark:ring-emerald-500/30"
                      >
                        #{idx + 1} {formatTanggalId(tgl, true)}
                      </span>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <p>
              Setelah dikirim, Anda akan mendapatkan <strong>Kode Booking</strong> dan{' '}
              <strong>PIN Checkout</strong> rahasia. Wajib melakukan check-in saat mulai dan checkout
              segera setelah acara selesai.
            </p>
          </div>

          <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-between">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setStep('form')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 dark:border-navy-700 dark:text-slate-200 dark:hover:bg-navy-800"
            >
              <ArrowLeft className="h-4 w-4" />
              Ubah Isian
            </button>
            <button
              type="button"
              disabled={submitting || liveConflict.conflict}
              onClick={handleSubmitBooking}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Mengirim Permintaan...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Kirim Permintaan Booking
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleReviewClick} className="space-y-4">
          {/* Peringatan Konflik Live + Saran Slot */}
          {(liveConflict.conflict || submitError) && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                <div>
                  <p className="font-bold">Jadwal Tidak Tersedia / Perhatian</p>
                  <p className="mt-0.5 leading-relaxed">{submitError || liveConflict.reason}</p>
                </div>
              </div>
              {allSuggestions.length > 0 && (
                <div className="mt-3 border-t border-rose-200/80 pt-2.5 dark:border-rose-500/20">
                  <p className="font-semibold text-rose-800 dark:text-rose-200">
                    Saran slot kosong terdekat di tanggal ini (klik untuk pilih):
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {allSuggestions.map((s) => (
                      <button
                        key={`${s.jam_mulai}-${s.jam_selesai}`}
                        type="button"
                        onClick={() => {
                          setForm((prev) => ({
                            ...prev,
                            jam_mulai: s.jam_mulai,
                            jam_selesai: s.jam_selesai,
                          }));
                          setSubmitError('');
                          setServerSuggestions([]);
                        }}
                        className="tabular-nums rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-emerald-700 shadow-sm ring-1 ring-emerald-300 transition hover:bg-emerald-50 dark:bg-navy-900 dark:text-emerald-300 dark:ring-emerald-500/40"
                      >
                        {s.jam_mulai} – {s.jam_selesai} WIB
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Identitas Pemesan */}
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Nama Lengkap <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.nama_pemesan}
                onChange={(e) => updateField('nama_pemesan', e.target.value)}
                placeholder="Contoh: Budi Santoso"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Asal / Instansi <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.asal_instansi}
                onChange={(e) => updateField('asal_instansi', e.target.value)}
                placeholder="Divisi, Perusahaan, Sekolah, Organisasi"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
          </div>

          {/* Keperluan & Kontak */}
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Keperluan <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.keperluan}
                onChange={(e) => updateField('keperluan', e.target.value)}
                placeholder="Contoh: Rapat Koordinasi, Training, Audit..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                No. HP / WhatsApp <span className="text-rose-500">*</span>
              </label>
              <input
                type="tel"
                required
                minLength={8}
                maxLength={20}
                value={form.no_hp}
                onChange={(e) => updateField('no_hp', e.target.value)}
                placeholder="08xxxxxxxxxx"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
          </div>

          {/* Jumlah Orang Standar & Tambahan Orang (Opsional) */}
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Jumlah Orang (Standar maks. {room.kapasitas}) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Users className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="number"
                  min={1}
                  max={room.kapasitas}
                  required
                  value={form.jumlah_orang}
                  onChange={(e) => updateField('jumlah_orang', e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Tambahan Orang{' '}
                <span className="font-normal text-slate-400 dark:text-slate-400">(opsional)</span>
              </label>
              <div className="relative">
                <UserPlus className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600 dark:text-emerald-400" />
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={form.tambahan_orang}
                  onChange={(e) => updateField('tambahan_orang', e.target.value)}
                  placeholder="0 (kosongkan jika tidak ada)"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {Number(form.tambahan_orang || 0) > 0 ? (
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Total peserta: {Number(form.jumlah_orang || 0) + Number(form.tambahan_orang || 0)}{' '}
                    orang ({form.jumlah_orang || 0} standar + {Number(form.tambahan_orang)} tambahan)
                  </span>
                ) : (
                  'Isi jika butuh tambahan kursi/kapasitas di luar standar ruangan.'
                )}
              </p>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Keterangan Singkat Acara
            </label>
            <input
              type="text"
              value={form.keterangan}
              onChange={(e) => updateField('keterangan', e.target.value)}
              placeholder="Contoh: Rapat evaluasi Q4 bersama tim pemasaran"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>

          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3.5 dark:border-amber-500/25 dark:bg-amber-500/10">
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200">
              <Coffee className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              Pesan untuk TKC / Kebutuhan Ruangan <span className="text-rose-500">*</span>
            </label>
            <div className="mb-2 flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-100/70 px-3 py-2 text-[11px] font-medium text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-100">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
              <span>
                Pesan untuk TKC ini <strong>khusus untuk internal perusahaan</strong> (snack, minuman,
                tata kursi, dll.). Jika Anda dari <strong>APM</strong>, cukup isi tanda{' '}
                <strong className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-amber-950 dark:bg-navy-900 dark:text-amber-200">
                  -
                </strong>{' '}
                saja.
              </span>
            </div>
            <textarea
              rows={2}
              required
              maxLength={500}
              value={form.pesan_ob}
              onChange={(e) => updateField('pesan_ob', e.target.value)}
              placeholder='Internal: mis. 15 air mineral, kopi & teh, tata kursi U-Shape | Untuk APM: isi "-"'
              className="w-full rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
            <p className="mt-1 text-[11px] text-amber-800/85 dark:text-amber-300/80">
              Wajib diisi. Setelah booking disetujui (ACC) oleh admin, pesan ini langsung masuk ke tim TKC untuk disiapkan.
            </p>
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
                  onClick={() => updateField('mode_tanggal', 'single')}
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
                  onClick={() => updateField('mode_tanggal', 'multi')}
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
                {/* Pilihan Cepat Durasi Hari */}
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold text-emerald-900/80 dark:text-emerald-300/80">
                    Pilih cepat lama pemesanan (hingga 1 bulan):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {MULTI_DAY_PRESETS.map((preset) => {
                      const targetEnd = addDaysWib(form.tanggal, preset.days - 1);
                      const isActive = form.tanggal_selesai === targetEnd;
                      return (
                        <button
                          key={preset.days}
                          type="button"
                          onClick={() => updateField('tanggal_selesai', targetEnd)}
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

                {/* Opsi Lewati Akhir Pekan */}
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-emerald-950 dark:text-emerald-100">
                  <input
                    type="checkbox"
                    checked={form.skip_weekend}
                    onChange={(e) => updateField('skip_weekend', e.target.checked)}
                    className="h-4 w-4 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Lewati akhir pekan (Sabtu &amp; Minggu) — cocok untuk training/proyek hari kerja</span>
                </label>

                {/* Status Cek Ketersediaan Seluruh Rentang */}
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
                          {formatTanggalId(dateRangeInfo.dates[dateRangeInfo.dates.length - 1], true)})
                          {dateRangeInfo.skippedWeekends > 0
                            ? ` • ${dateRangeInfo.skippedWeekends} hari akhir pekan dilewati`
                            : ''}
                          .
                        </span>
                      </p>
                    ) : (
                      <div className="space-y-2">
                        <p className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                          <span>
                            {multiDayCheck.conflicts.length} dari {dateRangeInfo.dates.length} tanggal bentrok,{' '}
                            <strong>{multiDayCheck.availableDates.length} tanggal tersedia</strong>:
                          </span>
                        </p>
                        <ul className="max-h-24 space-y-1 overflow-y-auto pl-5 text-[11px] list-disc">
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
                              onChange={(e) => updateField('skip_conflicts', e.target.checked)}
                              className="h-4 w-4 rounded border-emerald-400 text-emerald-600"
                            />
                            <span>
                              Otomatis lewati {multiDayCheck.conflicts.length} tanggal yang bentrok (tetap pesan{' '}
                              {multiDayCheck.availableDates.length} tanggal yang kosong)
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

          {/* Tanggal & Jam */}
          <div className={`grid grid-cols-2 gap-3 sm:gap-3.5 ${isMultiDay ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
            <div className={`${isMultiDay ? 'col-span-1' : 'col-span-2 sm:col-span-1'} min-w-0`}>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                {isMultiDay ? 'Tanggal Mulai' : 'Tanggal'} <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="date"
                  required
                  min={nowParts.dateStr}
                  value={form.tanggal}
                  onChange={(e) => updateField('tanggal', e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white dark:[color-scheme:dark]"
                />
              </div>
            </div>

            {isMultiDay && (
              <div className="col-span-1 min-w-0">
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Tanggal Selesai <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600 dark:text-emerald-400" />
                  <input
                    type="date"
                    required
                    min={form.tanggal || nowParts.dateStr}
                    max={addDaysWib(form.tanggal || nowParts.dateStr, 30)}
                    value={form.tanggal_selesai}
                    onChange={(e) => updateField('tanggal_selesai', e.target.value)}
                    className="w-full rounded-xl border border-emerald-300 bg-white py-2.5 pl-9 pr-3 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-emerald-500/40 dark:bg-navy-950 dark:text-white dark:[color-scheme:dark]"
                  />
                </div>
              </div>
            )}

            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Jam Mulai (WIB) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Clock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600 dark:text-emerald-400" />
                <input
                  type="time"
                  required
                  min={jamBuka}
                  max={jamTutup}
                  value={form.jam_mulai}
                  onChange={(e) => updateField('jam_mulai', e.target.value)}
                  className="tabular-nums w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-2.5 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white dark:[color-scheme:dark]"
                />
              </div>
            </div>

            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Estimasi Selesai <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Clock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600 dark:text-emerald-400" />
                <input
                  type="time"
                  required
                  min={form.jam_mulai || jamBuka}
                  max={jamTutup}
                  value={form.jam_selesai}
                  onChange={(e) => updateField('jam_selesai', e.target.value)}
                  className="tabular-nums w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-2.5 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white dark:[color-scheme:dark]"
                />
              </div>
            </div>
          </div>

          {/* Info Durasi & Masa Toleransi Otomatis */}
          {durationLabel !== '-' && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-sky-200/80 bg-sky-50/70 p-3.5 text-xs text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
              <p className="leading-relaxed">
                {effectiveDatesToBook.length > 1 ? (
                  <>
                    Booking berturut-turut <strong>{effectiveDatesToBook.length} hari</strong> (
                    <strong>{formatTanggalId(effectiveDatesToBook[0], true)}</strong> –{' '}
                    <strong>
                      {formatTanggalId(effectiveDatesToBook[effectiveDatesToBook.length - 1], true)}
                    </strong>
                    ), setiap hari pukul{' '}
                    <strong>
                      {form.jam_mulai} – {form.jam_selesai} WIB
                    </strong>{' '}
                    ({durationLabel}). Ruangan ditahan hingga <strong>{blockUntil} WIB</strong> per
                    hari (toleransi <strong>{toleransiMin} menit</strong>) dengan{' '}
                    <strong>1 PIN Checkout bersama</strong>.
                  </>
                ) : (
                  <>
                    Estimasi <strong>{form.jam_mulai} – {form.jam_selesai} WIB</strong> ({durationLabel}).
                    Ruangan ditahan hingga <strong>{blockUntil} WIB</strong> karena ada masa toleransi{' '}
                    <strong>{toleransiMin} menit</strong> untuk persiapan &amp; pembersihan. Jika Anda checkout lebih awal, sisa masa toleransi langsung dilepas.
                  </>
                )}
              </p>
            </div>
          )}

          {/* Peminjaman Barang Resepsionis (Live Anti-Bentrok) */}
          {evaluatedItems.length > 0 && (
            <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 dark:border-indigo-500/25 dark:bg-indigo-500/10">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <label className="flex items-center gap-1.5 text-xs font-bold text-indigo-950 dark:text-indigo-200">
                  <Package className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  Pinjam Barang di Resepsionis{' '}
                  <span className="font-normal text-indigo-700/80 dark:text-indigo-300/75">
                    (opsional)
                  </span>
                </label>
                {form.barang_pinjam.length > 0 && (
                  <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white">
                    {form.barang_pinjam.length} dipilih
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-indigo-900/75 dark:text-indigo-300/80">
                Pilih perlengkapan tambahan yang tersedia di resepsionis. Barang yang sedang dipakai
                atau dipinjam orang lain otomatis terkunci hingga dikembalikan / checkout.
              </p>

              {unavailableSelectedItems.length > 0 && (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200">
                  <span>
                    Barang <strong>{unavailableSelectedItems.join(', ')}</strong> baru saja dipakai
                    orang lain pada jam ini.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        barang_pinjam: prev.barang_pinjam.filter((id) =>
                          evaluatedItems.some((e) => e.item.id === id && e.availability.available)
                        ),
                      }))
                    }
                    className="shrink-0 rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-rose-700"
                  >
                    Lepas
                  </button>
                </div>
              )}

              <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                {evaluatedItems.map(({ item, availability }) => {
                  const selected = form.barang_pinjam.includes(item.id);
                  const disabled = !availability.available && !selected;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => toggleBorrowItem(item.id, availability.available)}
                      className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                        selected
                          ? availability.available
                            ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-500/20 dark:border-indigo-400 dark:bg-indigo-500/20'
                            : 'border-rose-400 bg-rose-50 dark:border-rose-500/50 dark:bg-rose-500/15'
                          : disabled
                          ? 'cursor-not-allowed border-slate-200 bg-slate-100/90 opacity-70 dark:border-navy-700 dark:bg-navy-900/70'
                          : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-navy-700 dark:bg-navy-950 dark:hover:border-indigo-500/40'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          selected
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : disabled
                            ? 'border-slate-300 bg-slate-200 text-slate-500 dark:border-navy-600 dark:bg-navy-800'
                            : 'border-slate-300 bg-white dark:border-navy-600 dark:bg-navy-900'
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
                        {item.deskripsi && (
                          <p className="line-clamp-1 text-[10px] text-slate-500 dark:text-slate-400">
                            {item.deskripsi}
                          </p>
                        )}
                        <span
                          className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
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

          {/* Persetujuan */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-navy-700 dark:bg-navy-800/50">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.setuju_aturan}
                onChange={(e) => updateField('setuju_aturan', e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>
                Saya telah membaca dan menyetujui seluruh aturan serta tata tertib penggunaan{' '}
                <strong>{room.nama}</strong>.
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.bersedia_checkout}
                onChange={(e) => updateField('bersedia_checkout', e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>
                <strong>Saya bersedia checkout setelah selesai menggunakan ruangan</strong> agar ruangan
                dapat segera digunakan oleh pemesan berikutnya.
              </span>
            </label>
          </div>

          <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 dark:border-navy-700 dark:text-slate-200 dark:hover:bg-navy-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={liveConflict.conflict}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              Lanjut ke Ringkasan
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
