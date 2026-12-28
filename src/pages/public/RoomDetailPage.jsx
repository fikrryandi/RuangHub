import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Users,
  AlertTriangle,
  Sparkles,
  LayoutGrid,
  Clock,
  Lock,
} from 'lucide-react';
import { useLiveData, usePublicLiveData } from '../../hooks/useLiveData';
import { isAdminOnlyRoom } from '../../utils/roomAccess';
import { ImageGallery } from '../../components/booking/ImageGallery';
import { AvailabilityTimeline } from '../../components/booking/AvailabilityTimeline';
import { BookingFormModal } from '../../components/booking/BookingFormModal';
import { Skeleton } from '../../components/common/Skeleton';
import {
  formatTanggalId,
  getRoomLiveStatus,
  getWibParts,
  minutesToTime,
  parseLayoutCapacities,
  timeToMinutes,
} from '../../utils/time';

export function RoomDetailPage() {
  const { id } = useParams();
  const { getSyncedNow } = useLiveData();
  const { rooms, bookings, items, recurringSchedules, settings, isLoading } = usePublicLiveData();

  const syncedNow = getSyncedNow();
  const todayStr = getWibParts(syncedNow).dateStr;

  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [modalOpen, setModalOpen] = useState(false);
  const [preselectedStart, setPreselectedStart] = useState('');
  const [preselectedEnd, setPreselectedEnd] = useState('');

  const room = useMemo(() => rooms.find((r) => r.id === id), [rooms, id]);
  const adminOnly = useMemo(() => isAdminOnlyRoom(room), [room]);

  const liveStatus = useMemo(() => {
    if (!room) return null;
    return getRoomLiveStatus({
      roomId: room.id,
      tanggal: selectedDate,
      bookings,
      recurringSchedules,
      settings,
      syncedNow,
    });
  }, [room, selectedDate, bookings, recurringSchedules, settings, syncedNow]);

  const layouts = useMemo(
    () => (room ? parseLayoutCapacities(room.tipe_layout, room.kapasitas) : []),
    [room]
  );

  const rulesList = useMemo(() => {
    if (!room?.aturan) return [];
    return room.aturan
      .split(/[;\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [room]);

  const handleSelectAvailableSlot = (startStr) => {
    if (adminOnly) return;
    const closeMin = timeToMinutes(settings.jam_tutup || '21:00');
    const endStr = minutesToTime(Math.min(closeMin, timeToMinutes(startStr) + 60));
    setPreselectedStart(startStr);
    setPreselectedEnd(endStr);
    setModalOpen(true);
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-96 w-full rounded-3xl" />
        <div className="grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-64 lg:col-span-2" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <h1 className="text-2xl font-extrabold text-navy-950 dark:text-white">
          Ruangan Tidak Ditemukan
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Ruangan yang Anda cari mungkin telah dinonaktifkan atau tautan tidak valid.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Daftar Ruangan
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl overflow-x-clip px-3.5 py-5 sm:px-6 sm:py-8 lg:px-8">
      {/* Breadcrumb & Status Live */}
      <div className="mb-4 flex flex-col gap-2.5 sm:mb-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <Link
          to="/"
          className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200 dark:hover:bg-navy-800"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          Kembali ke Semua Ruangan
        </Link>

        {liveStatus && (
          <div
            className={`inline-flex max-w-full items-center gap-2 self-start rounded-full px-3.5 py-1.5 text-xs font-bold sm:self-auto ${
              liveStatus.state === 'available'
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                : liveStatus.state === 'overdue'
                ? 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200'
                : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200'
            }`}
          >
            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-current" />
            <span className="truncate">
              Status Live ({formatTanggalId(selectedDate, true)}): {liveStatus.label}
            </span>
          </div>
        )}
      </div>

      {/* Layout Utama 2 Kolom — min-w-0 wajib agar CSS Grid tidak melar mengikuti thumbnail */}
      <div className="grid min-w-0 gap-6 lg:grid-cols-12 lg:gap-8">
        {/* Kiri: Galeri + Informasi Lengkap */}
        <div className="min-w-0 space-y-5 sm:space-y-6 lg:col-span-7">
          <ImageGallery images={room.gambar_list} roomName={room.nama} />

          <div className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-soft dark:border-navy-800 dark:bg-navy-900 sm:rounded-3xl sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-extrabold text-navy-950 dark:text-white sm:text-3xl">
                    {room.nama}
                  </h1>
                  {adminOnly && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-extrabold text-amber-900 dark:bg-amber-500/20 dark:text-amber-300 sm:px-3 sm:text-xs">
                      <Lock className="h-3.5 w-3.5 shrink-0" />
                      Khusus Internal (Admin GA)
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 sm:text-sm">
                  {room.harga || 'Gratis'} • Kapasitas hingga {room.kapasitas} orang
                </p>
              </div>
              {adminOnly ? (
                <div className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-extrabold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200 sm:w-auto">
                  <Lock className="h-4 w-4 shrink-0" />
                  Pemesanan Khusus Admin GA
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPreselectedStart('');
                    setPreselectedEnd('');
                    setModalOpen(true);
                  }}
                  className="w-full rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 sm:w-auto"
                >
                  Pesan Ruangan Ini
                </button>
              )}
            </div>

            {adminOnly && (
              <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <p className="min-w-0 leading-relaxed">
                  <strong>Ruangan Khusus Internal:</strong> Ruangan ini tidak tersedia untuk pemesanan
                  eksternal/publik. Jadwal ketersediaan tetap dapat dipantau secara live, namun pemesanan
                  hanya dapat dilakukan oleh <strong>Admin GA</strong> atau <strong>Super Admin</strong>.
                </p>
              </div>
            )}

            <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {room.deskripsi}
            </p>

            {/* Kapasitas per Susunan Layout */}
            {layouts.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-5 dark:border-navy-800 sm:mt-6">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-950 dark:text-white">
                  <LayoutGrid className="h-4 w-4 shrink-0 text-emerald-500" />
                  Kapasitas per Susunan Ruangan
                </h2>
                <div
                  className={`mt-3 grid gap-2.5 sm:gap-3 ${
                    layouts.length === 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'
                  }`}
                >
                  {layouts.map((l) => (
                    <div
                      key={l.name}
                      className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 text-center dark:border-navy-700 dark:bg-navy-950/60"
                    >
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {l.name}
                      </p>
                      <p className="mt-1 flex items-center justify-center gap-1 text-lg font-extrabold text-navy-950 dark:text-white">
                        <Users className="h-4 w-4 text-gold-500" />
                        {l.capacity}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Daftar Fasilitas */}
            <div className="mt-5 border-t border-slate-100 pt-5 dark:border-navy-800 sm:mt-6">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-950 dark:text-white">
                <Sparkles className="h-4 w-4 shrink-0 text-emerald-500" />
                Fasilitas Tersedia
              </h2>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-2.5 md:grid-cols-3">
                {(room.fasilitas_list || []).map((f) => (
                  <div
                    key={f}
                    className="flex min-w-0 items-center gap-2 rounded-xl border border-slate-200/70 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-navy-700 dark:bg-navy-800/70 dark:text-slate-200"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                    <span className="min-w-0 break-words">{f}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Kotak Aturan & Peringatan */}
            {rulesList.length > 0 && (
              <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 dark:border-amber-500/30 dark:bg-amber-500/10 sm:mt-6">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  Aturan &amp; Peringatan Penggunaan
                </h2>
                <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-amber-950/90 dark:text-amber-100/90">
                  {rulesList.map((rule, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                      <span className="min-w-0 break-words">{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* Kanan: Kalender Ketersediaan Live & CTA Sticky */}
        <div className="min-w-0 lg:col-span-5">
          <div className="min-w-0 space-y-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-soft dark:border-navy-800 dark:bg-navy-900 sm:space-y-5 sm:rounded-3xl sm:p-6 lg:sticky lg:top-20">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 text-base font-extrabold text-navy-950 dark:text-white">
                  <Clock className="h-5 w-5 shrink-0 text-emerald-500" />
                  Ketersediaan Jadwal Live
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {adminOnly
                    ? 'Pantau ketersediaan secara live. Pemesanan hanya oleh Admin GA / Super Admin.'
                    : 'Klik slot hijau untuk langsung memilih jam booking.'}
                </p>
              </div>
            </div>

            {/* Pemilih Tanggal */}
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                Pilih Tanggal Jadwal
              </label>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600" />
                <input
                  type="date"
                  min={todayStr}
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white dark:[color-scheme:dark]"
                />
              </div>
              <p className="mt-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                {formatTanggalId(selectedDate)}
              </p>
            </div>

            {/* Timeline Live */}
            <AvailabilityTimeline
              roomId={room.id}
              tanggal={selectedDate}
              bookings={bookings}
              recurringSchedules={recurringSchedules}
              settings={settings}
              syncedNow={syncedNow}
              onSelectSlot={adminOnly ? undefined : handleSelectAvailableSlot}
            />

            {adminOnly ? (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-100">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="min-w-0">
                  <p className="font-extrabold">Pemesanan Khusus Internal (Admin GA)</p>
                  <p className="mt-0.5 leading-relaxed opacity-90">
                    Untuk menggunakan {room.nama}, silakan hubungi <strong>Admin GA</strong> agar
                    dijadwalkan melalui panel internal.
                  </p>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setPreselectedStart('');
                  setPreselectedEnd('');
                  setModalOpen(true);
                }}
                className="w-full rounded-2xl bg-emerald-600 px-4 py-3.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-700"
              >
                Buat Permintaan Booking Sekarang
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Modal Booking */}
      <BookingFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        room={room}
        bookings={bookings}
        items={items}
        recurringSchedules={recurringSchedules}
        settings={settings}
        initialDate={selectedDate}
        initialStart={preselectedStart}
        initialEnd={preselectedEnd}
      />
    </div>
  );
}
