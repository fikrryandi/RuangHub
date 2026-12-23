export const APP_NAME = 'RuangHub';

export const BOOKING_STATUS = {
  pending: {
    label: 'Menunggu Persetujuan',
    shortLabel: 'Pending',
    badgeClass:
      'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
    dotClass: 'bg-amber-500',
  },
  approved: {
    label: 'Disetujui',
    shortLabel: 'Disetujui',
    badgeClass:
      'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
    dotClass: 'bg-sky-500',
  },
  berlangsung: {
    label: 'Sedang Berlangsung',
    shortLabel: 'Berlangsung',
    badgeClass:
      'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
    dotClass: 'bg-emerald-500',
  },
  selesai: {
    label: 'Selesai',
    shortLabel: 'Selesai',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-700/40 dark:text-slate-300 dark:border-slate-600',
    dotClass: 'bg-slate-400',
  },
  rejected: {
    label: 'Ditolak',
    shortLabel: 'Ditolak',
    badgeClass:
      'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
    dotClass: 'bg-rose-500',
  },
  cancelled: {
    label: 'Dibatalkan',
    shortLabel: 'Batal',
    badgeClass:
      'bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-700/40 dark:text-zinc-300 dark:border-zinc-600',
    dotClass: 'bg-zinc-400',
  },
  tidak_hadir: {
    label: 'Tidak Hadir',
    shortLabel: 'Tidak Hadir',
    badgeClass:
      'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30',
    dotClass: 'bg-orange-500',
  },
};

export const BLOCKING_STATUSES = ['pending', 'approved', 'berlangsung'];

export const OB_STATUS = {
  belum: {
    label: 'Menunggu Disiapkan TKC',
    shortLabel: 'Belum Disiapkan',
    badgeClass:
      'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
    dotClass: 'bg-amber-500',
  },
  proses: {
    label: 'Sedang Disiapkan TKC',
    shortLabel: 'Sedang Disiapkan',
    badgeClass:
      'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
    dotClass: 'bg-sky-500',
  },
  siap: {
    label: 'Ruangan Sudah Siap',
    shortLabel: 'Sudah Siap',
    badgeClass:
      'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
    dotClass: 'bg-emerald-500',
  },
};

export const KEPERLUAN_OPTIONS = [
  'Rapat',
  'Seminar',
  'Pelatihan',
  'Workshop',
  'Acara Komunitas',
  'Lainnya',
];

export const LAYOUT_TYPES = [
  'Teater',
  'Kelas',
  'U-Shape',
  'Meja Bundar',
  'Boardroom',
];

export const DEFAULT_SETTINGS_FALLBACK = {
  nama_web: 'Booking Room',
  nama_instansi: 'PT. Handal Indonesia Motor',
  jam_buka: '07:00',
  jam_tutup: '21:00',
  max_durasi_jam: 8,
  durasi_toleransi_menit: 30,
  batas_tidak_hadir_menit: 30,
  interval_refresh_detik: 5,
  logo_url: '',
  zona_waktu: 'Asia/Jakarta',
};

export const DAYS_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

export const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const MONTHS_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];
