import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Search,
  Calendar,
  Clock,
  Users,
  Sparkles,
  SlidersHorizontal,
  CheckCircle2,
  DoorOpen,
  ShieldCheck,
  SearchCheck,
  X,
} from 'lucide-react';
import { useLiveData, usePublicLiveData } from '../../hooks/useLiveData';
import { RoomCard } from '../../components/booking/RoomCard';
import { BookingFormModal } from '../../components/booking/BookingFormModal';
import { RoomCardSkeleton } from '../../components/common/Skeleton';
import { EmptyState } from '../../components/common/EmptyState';
import { ScrollReveal } from '../../components/common/ScrollReveal';
import { prefersReducedMotion, useScrollReveal } from '../../hooks/useScrollReveal';
import { LAYOUT_TYPES } from '../../config/constants';
import { isAdminOnlyRoom } from '../../utils/roomAccess';
import {
  getRoomLiveStatus,
  getWibParts,
  minutesToTime,
  timeToMinutes,
} from '../../utils/time';

/**
 * Grid kartu ruangan dengan animasi muncul bergantian (stagger 100 ms) via IntersectionObserver.
 * Dipisah ke sub-komponen agar observer selalu terpasang tepat saat data ruangan selesai dimuat.
 */
function AnimatedRoomGrid({ enrichedRooms, filterParams, onQuickBook }) {
  const { ref, isVisible, canAnimate } = useScrollReveal({ threshold: 0.04 });

  return (
    <div ref={ref} className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {enrichedRooms.map(({ room, liveStatus }, idx) => (
        <div
          key={room.id}
          className={
            canAnimate
              ? `rh-reveal h-full ${isVisible ? 'rh-reveal-visible' : 'rh-reveal-pending'}`
              : 'h-full'
          }
          style={canAnimate ? { transitionDelay: isVisible ? `${idx * 100}ms` : '0ms' } : undefined}
        >
          <RoomCard
            room={room}
            liveStatus={liveStatus}
            filterParams={filterParams}
            onQuickBook={onQuickBook}
          />
        </div>
      ))}
    </div>
  );
}

export function HomePage() {
  const location = useLocation();
  const { getSyncedNow } = useLiveData();
  const { rooms, bookings, items, recurringSchedules, settings, isLoading, isError } = usePublicLiveData();

  useEffect(() => {
    if (location.hash === '#katalog-ruangan') {
      const target = document.getElementById('katalog-ruangan');
      if (target) {
        requestAnimationFrame(() => {
          target.scrollIntoView({
            behavior: prefersReducedMotion() ? 'auto' : 'smooth',
            block: 'start',
          });
        });
      }
    }
  }, [location.hash]);

  const handleSmoothScrollToCatalog = (e) => {
    e.preventDefault();
    const target = document.getElementById('katalog-ruangan');
    if (target) {
      target.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  };

  const syncedNow = getSyncedNow();
  const todayStr = getWibParts(syncedNow).dateStr;

  const [searchText, setSearchText] = useState('');
  const [tanggal, setTanggal] = useState(todayStr);
  const [jamMulai, setJamMulai] = useState('');
  const [jamSelesai, setJamSelesai] = useState('');
  const [minKapasitas, setMinKapasitas] = useState('');
  const [selectedLayout, setSelectedLayout] = useState('');
  const [selectedFacility, setSelectedFacility] = useState('');
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  const [bookingRoom, setBookingRoom] = useState(null);

  // Kumpulkan seluruh fasilitas unik untuk dropdown filter
  const allFacilities = useMemo(() => {
    const set = new Set();
    rooms.forEach((r) => (r.fasilitas_list || []).forEach((f) => set.add(f)));
    return Array.from(set).sort();
  }, [rooms]);

  // Hitung status live dan filter ruangan
  const enrichedRooms = useMemo(() => {
    return rooms
      .map((room) => {
        const liveStatus = getRoomLiveStatus({
          roomId: room.id,
          tanggal,
          jamMulai,
          jamSelesai,
          bookings,
          recurringSchedules,
          settings,
          syncedNow,
        });
        return { room, liveStatus };
      })
      .filter(({ room, liveStatus }) => {
        if (searchText.trim()) {
          const q = searchText.trim().toLowerCase();
          const match =
            room.nama.toLowerCase().includes(q) ||
            room.deskripsi.toLowerCase().includes(q) ||
            (room.fasilitas || '').toLowerCase().includes(q);
          if (!match) return false;
        }
        if (minKapasitas && Number(room.kapasitas) < Number(minKapasitas)) {
          return false;
        }
        if (selectedLayout && !(room.tipe_layout || '').toLowerCase().includes(selectedLayout.toLowerCase())) {
          return false;
        }
        if (selectedFacility && !(room.fasilitas_list || []).includes(selectedFacility)) {
          return false;
        }
        if (onlyAvailable && liveStatus.state !== 'available') {
          return false;
        }
        return true;
      });
  }, [
    rooms,
    tanggal,
    jamMulai,
    jamSelesai,
    bookings,
    recurringSchedules,
    settings,
    syncedNow,
    searchText,
    minKapasitas,
    selectedLayout,
    selectedFacility,
    onlyAvailable,
  ]);

  const availableCount = enrichedRooms.filter((x) => x.liveStatus.state === 'available').length;
  const activeInUseCount = rooms.filter((r) =>
    bookings.some((b) => b.room_id === r.id && b.status === 'berlangsung')
  ).length;

  const hasActiveFilters = Boolean(
    searchText || jamMulai || jamSelesai || minKapasitas || selectedLayout || selectedFacility || onlyAvailable
  );

  const resetFilters = () => {
    setSearchText('');
    setTanggal(todayStr);
    setJamMulai('');
    setJamSelesai('');
    setMinKapasitas('');
    setSelectedLayout('');
    setSelectedFacility('');
    setOnlyAvailable(false);
  };

  return (
    <div>
      {/* Hero Section Premium */}
      <section className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-navy-950 text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-emerald-500/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-gold-500/15 blur-3xl"
        />

        <div className="relative mx-auto w-full px-4 pb-14 pt-6 sm:px-6 sm:pb-20 sm:pt-10 lg:px-8 xl:px-10">
          <div className="grid items-center gap-6 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-7 xl:col-span-8">
              <div
                className="rh-hero-stagger inline-flex max-w-full items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-300 sm:px-3.5 sm:text-xs"
                style={{ animationDelay: '0ms' }}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-gold-400" />
                <span className="truncate">
                  {settings.nama_instansi || settings.nama_web || 'Booking Ruangan'} • Realtime
                </span>
              </div>

              <h1
                className="rh-hero-stagger mt-3 text-[26px] font-extrabold leading-[1.2] tracking-tight text-white sm:text-4xl lg:text-5xl"
                style={{ animationDelay: '100ms' }}
              >
                Pesan Ruangan Tanpa Ribet,{' '}
                <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-gold-300 bg-clip-text text-transparent">
                  Transparan &amp; Anti-Bentrok
                </span>
              </h1>

              <p
                className="rh-hero-stagger mt-3 max-w-2xl text-[13.5px] leading-relaxed text-slate-300 sm:text-base"
                style={{ animationDelay: '200ms' }}
              >
                Temukan ruang rapat, aula seminar, hingga ruang workshop dengan status ketersediaan
                langsung secara live. Tanpa perlu login—pesan dalam hitungan detik, check-in saat
                mulai, dan checkout saat selesai.
              </p>

              <div
                className="rh-hero-stagger mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3"
                style={{ animationDelay: '320ms' }}
              >
                <a
                  href="#katalog-ruangan"
                  onClick={handleSmoothScrollToCatalog}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-navy-950 shadow-glow transition hover:bg-emerald-400 sm:w-auto sm:py-2.5"
                >
                  Jelajahi Ruangan
                </a>
                <Link
                  to="/cek-status"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 px-5 py-3 text-sm font-bold text-white backdrop-blur-md transition hover:bg-white/10 sm:w-auto sm:py-2.5"
                >
                  <SearchCheck className="h-4 w-4 text-gold-400" />
                  Cek Status / Check-in &amp; Checkout
                </Link>
              </div>
            </div>

            {/* Ringkasan Live Mini Card */}
            <div
              className="rh-hero-stagger grid min-w-0 grid-cols-2 gap-2.5 sm:gap-3 lg:col-span-5 xl:col-span-4"
              style={{ animationDelay: '400ms' }}
            >
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-md sm:p-4">
                <p className="text-[11px] font-medium text-slate-300 sm:text-xs">Total Ruangan Aktif</p>
                <p className="tabular-nums mt-1 text-2xl font-extrabold text-white sm:text-3xl">{rooms.length}</p>
                <p className="mt-1 text-[11px] text-emerald-300">Siap dipesan publik</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-md sm:p-4">
                <p className="text-[11px] font-medium text-slate-300 sm:text-xs">Sedang Dipakai</p>
                <p className="tabular-nums mt-1 text-2xl font-extrabold text-gold-300 sm:text-3xl">
                  {activeInUseCount}
                </p>
                <p className="mt-1 text-[11px] text-slate-300">Update otomatis live</p>
              </div>
              <div className="col-span-2 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 p-3.5 backdrop-blur-md sm:p-4">
                <p className="text-xs font-bold text-emerald-300">
                  Jam Operasional &amp; Toleransi
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-200">
                  Buka pukul <strong>{settings.jam_buka} – {settings.jam_tutup} WIB</strong>. Setiap
                  jadwal mencakup masa toleransi{' '}
                  <strong>{settings.durasi_toleransi_menit} menit</strong> yang langsung dilepas
                  begitu pemakai checkout.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Filter & Search Bar Melayang — fluid & press pas layar HP maupun Desktop */}
      <ScrollReveal as="section" className="relative z-10 mx-auto -mt-8 w-full px-3.5 sm:-mt-10 sm:px-6 lg:px-8 xl:px-10">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-elevated dark:border-navy-700 dark:bg-navy-900 sm:rounded-3xl sm:p-5">
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-12">
            {/* Kata Kunci */}
            <div className="col-span-2 min-w-0 lg:col-span-4">
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Cari Ruangan / Fasilitas
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Nama aula, proyektor, boardroom..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
                />
              </div>
            </div>

            {/* Tanggal */}
            <div className="min-w-0 lg:col-span-2">
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Tanggal
              </label>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 sm:left-3" />
                <input
                  type="date"
                  min={todayStr}
                  value={tanggal}
                  onChange={(e) => setTanggal(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-8 pr-2 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white dark:[color-scheme:dark] sm:pl-9 sm:pr-2.5 sm:text-sm"
                />
              </div>
            </div>

            {/* Kapasitas (di mobile sejajar Tanggal agar ringkas 2 kolom) */}
            <div className="min-w-0 lg:order-5 lg:col-span-2">
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Jumlah Orang
              </label>
              <div className="relative">
                <Users className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 sm:left-3" />
                <input
                  type="number"
                  min={1}
                  placeholder="Min. org"
                  value={minKapasitas}
                  onChange={(e) => setMinKapasitas(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-8 pr-2.5 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white sm:pl-9 sm:pr-3 sm:text-sm"
                />
              </div>
            </div>

            {/* Jam Mulai (Pemilih Waktu Bebas) */}
            <div className="min-w-0 lg:order-3 lg:col-span-2">
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Jam Mulai (WIB)
              </label>
              <div className="relative">
                <Clock className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600 dark:text-emerald-400 sm:left-3" />
                <input
                  type="time"
                  min={settings.jam_buka || '07:00'}
                  max={settings.jam_tutup || '21:00'}
                  value={jamMulai}
                  onChange={(e) => {
                    const val = e.target.value;
                    setJamMulai(val);
                    if (val && (!jamSelesai || timeToMinutes(jamSelesai) <= timeToMinutes(val))) {
                      const closeMin = timeToMinutes(settings.jam_tutup || '21:00');
                      setJamSelesai(minutesToTime(Math.min(closeMin, timeToMinutes(val) + 60)));
                    }
                  }}
                  className="tabular-nums w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-8 pr-2 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white dark:[color-scheme:dark] sm:pl-9 sm:pr-2.5 sm:text-sm"
                />
              </div>
            </div>

            {/* Jam Selesai (Pemilih Waktu Bebas) */}
            <div className="min-w-0 lg:order-4 lg:col-span-2">
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Estimasi Selesai
              </label>
              <div className="relative">
                <Clock className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600 dark:text-emerald-400 sm:left-3" />
                <input
                  type="time"
                  min={jamMulai || settings.jam_buka || '07:00'}
                  max={settings.jam_tutup || '21:00'}
                  value={jamSelesai}
                  onChange={(e) => setJamSelesai(e.target.value)}
                  className="tabular-nums w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-8 pr-2 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white dark:[color-scheme:dark] sm:pl-9 sm:pr-2.5 sm:text-sm"
                />
              </div>
            </div>
          </div>

          {/* Bar Filter Sekunder */}
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 dark:border-navy-800 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
            <span className="col-span-2 inline-flex items-center gap-1 text-xs font-bold text-slate-500 dark:text-slate-400 sm:col-span-1">
              <SlidersHorizontal className="h-3.5 w-3.5" /> Filter:
            </span>

            <select
              value={selectedLayout}
              onChange={(e) => setSelectedLayout(e.target.value)}
              aria-label="Filter tipe layout ruangan"
              className="min-w-0 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-slate-200 sm:w-auto sm:px-3 sm:py-1.5"
            >
              <option value="">Semua Layout</option>
              {LAYOUT_TYPES.map((lt) => (
                <option key={lt} value={lt}>
                  Layout {lt}
                </option>
              ))}
            </select>

            <select
              value={selectedFacility}
              onChange={(e) => setSelectedFacility(e.target.value)}
              aria-label="Filter fasilitas ruangan"
              className="min-w-0 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-slate-200 sm:w-auto sm:px-3 sm:py-1.5"
            >
              <option value="">Semua Fasilitas</option>
              {allFacilities.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>

            <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 sm:col-span-1 sm:contents">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 dark:border-navy-700 dark:bg-navy-950 dark:text-slate-200 sm:py-1.5">
                <input
                  type="checkbox"
                  checked={onlyAvailable}
                  onChange={(e) => setOnlyAvailable(e.target.checked)}
                  className="h-3.5 w-3.5 rounded text-emerald-600 focus:ring-emerald-500"
                />
                Hanya yang Tersedia
              </label>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10 sm:ml-auto"
                >
                  <X className="h-3.5 w-3.5" />
                  Reset Filter
                </button>
              )}
            </div>
          </div>
        </div>
      </ScrollReveal>

      {/* Katalog Ruangan */}
      <section
        id="katalog-ruangan"
        className="mx-auto w-full scroll-mt-20 px-4 pt-8 sm:px-6 lg:px-8 xl:px-10"
      >
        <ScrollReveal className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight text-navy-950 dark:text-white">
              Pilihan Ruangan
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Menampilkan <strong>{enrichedRooms.length}</strong> ruangan ({availableCount} tersedia
              untuk filter yang dipilih). Status diperbarui otomatis secara realtime.
            </p>
          </div>
        </ScrollReveal>

        {isLoading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {[1, 2, 3].map((i) => (
              <RoomCardSkeleton key={i} />
            ))}
          </div>
        ) : isError && rooms.length === 0 ? (
          <EmptyState
            title="Sedang Menyambungkan ke Server..."
            description="Koneksi ke server sedang dipulihkan secara otomatis. Daftar ruangan akan tampil segera setelah jaringan stabil."
          />
        ) : enrichedRooms.length === 0 ? (
          <EmptyState
            title="Tidak ada ruangan yang cocok"
            description="Coba ubah tanggal, rentang jam, jumlah orang, atau reset filter pencarian Anda."
            action={
              hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700"
                >
                  Tampilkan Semua Ruangan
                </button>
              )
            }
          />
        ) : (
          <AnimatedRoomGrid
            enrichedRooms={enrichedRooms}
            filterParams={{ tanggal, jamMulai, jamSelesai }}
            onQuickBook={(selectedRoom) => {
              if (isAdminOnlyRoom(selectedRoom)) return;
              setBookingRoom(selectedRoom);
            }}
          />
        )}
      </section>

      {/* Cara Kerja RuangHub */}
      <ScrollReveal as="section" className="mx-auto mt-14 w-full px-4 sm:px-6 lg:px-8 xl:px-10">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-soft dark:border-navy-800 dark:bg-navy-900 sm:p-10">
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
              Alur Penggunaan
            </span>
            <h2 className="mt-1 text-2xl font-extrabold text-navy-950 dark:text-white">
              3 Langkah Mudah Memesan Ruangan
            </h2>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {[
              {
                icon: CheckCircle2,
                step: '01',
                title: 'Pilih Ruangan & Pesan Cepat',
                desc: 'Isi nama, instansi, keperluan, dan estimasi waktu tanpa perlu login. Dapatkan Kode Booking & PIN Checkout rahasia.',
                cardStyle:
                  'border-emerald-200/80 bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/60 dark:border-emerald-500/30 dark:from-emerald-500/15 dark:via-navy-900 dark:to-teal-500/10',
                iconStyle: 'bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-md shadow-emerald-500/25',
                stepColor: 'text-emerald-700 dark:text-emerald-300',
              },
              {
                icon: ShieldCheck,
                step: '02',
                title: 'Check-in Saat Acara Dimulai',
                desc: 'Setelah disetujui admin, buka halaman Cek Status (mulai 15 menit sebelum jadwal) lalu tekan Check-in menggunakan Kode & PIN.',
                cardStyle:
                  'border-sky-200/80 bg-gradient-to-br from-sky-50/90 via-white to-indigo-50/60 dark:border-sky-500/30 dark:from-sky-500/15 dark:via-navy-900 dark:to-indigo-500/10',
                iconStyle: 'bg-gradient-to-br from-sky-500 to-indigo-500 text-white shadow-md shadow-sky-500/25',
                stepColor: 'text-sky-700 dark:text-sky-300',
              },
              {
                icon: DoorOpen,
                step: '03',
                title: 'Checkout Setelah Selesai',
                desc: 'Tekan tombol Checkout saat selesai menggunakan ruangan. Ruangan langsung berubah menjadi Tersedia untuk pemesan berikutnya.',
                cardStyle:
                  'border-amber-200/80 bg-gradient-to-br from-amber-50/90 via-white to-orange-50/60 dark:border-amber-500/30 dark:from-amber-500/15 dark:via-navy-900 dark:to-orange-500/10',
                iconStyle: 'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-md shadow-amber-500/25',
                stepColor: 'text-amber-700 dark:text-gold-300',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className={`relative rounded-2xl border p-5 shadow-soft transition hover:-translate-y-0.5 ${item.cardStyle}`}
                >
                  <span className={`font-mono text-xs font-extrabold ${item.stepColor}`}>
                    LANGKAH {item.step}
                  </span>
                  <div
                    className={`mt-3 flex h-11 w-11 items-center justify-center rounded-2xl ${item.iconStyle}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-3 text-base font-extrabold text-navy-950 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </ScrollReveal>

      {/* Modal Booking Cepat */}
      <BookingFormModal
        open={Boolean(bookingRoom)}
        onClose={() => setBookingRoom(null)}
        room={bookingRoom}
        bookings={bookings}
        items={items}
        recurringSchedules={recurringSchedules}
        settings={settings}
        initialDate={tanggal}
        initialStart={jamMulai}
        initialEnd={jamSelesai}
      />
    </div>
  );
}
