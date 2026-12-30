/**
 * ============================================================================
 * RUANGHUB — Config.gs
 * Konfigurasi global, struktur kolom sheet, status booking, dan pengaturan awal.
 * ============================================================================
 */

/**
 * OPSIONAL:
 * Jika Anda membuat project Apps Script dari Extensions > Apps Script di dalam
 * Google Spreadsheet (Container-Bound), biarkan SPREADSHEET_ID kosong ('').
 * Jika Anda membuat Standalone Apps Script di script.google.com, tempel ID
 * Google Spreadsheet Anda di sini (bagian antara /d/ dan /edit di URL Sheet).
 */
var SPREADSHEET_ID = '';

var SHEET_NAMES = {
  ROOMS: 'Rooms',
  BOOKINGS: 'Bookings',
  USERS: 'Users',
  SESSIONS: 'Sessions',
  LOGS: 'Logs',
  SETTINGS: 'Settings',
  RECURRING: 'RecurringSchedules',
  ITEMS: 'Items',
  CHAT_SESSIONS: 'CHAT_SESSIONS',
  CHAT_MESSAGES: 'CHAT_MESSAGES',
  CHAT_ADMINS: 'CHAT_ADMINS',
  PUSH_SUBSCRIPTIONS: 'PushSubscriptions',
};

var HEADERS = {
  Rooms: [
    'id',
    'nama',
    'deskripsi',
    'kapasitas',
    'tipe_layout',
    'fasilitas',
    'gambar',
    'aturan',
    'harga',
    'status',
    'akses_booking',
  ],
  Bookings: [
    'id',
    'kode_booking',
    'pin_checkout',
    'room_id',
    'nama_pemesan',
    'asal_instansi',
    'keperluan',
    'keterangan',
    'no_hp',
    'tanggal',
    'jam_mulai',
    'jam_selesai',
    'jam_blokir_sampai',
    'jumlah_orang',
    'status',
    'checkin_at',
    'checkout_at',
    'checkout_oleh',
    'catatan_admin',
    'dibuat_oleh',
    'created_at',
    'updated_at',
    'pesan_ob',
    'status_ob',
    'catatan_ob',
    'ob_updated_by',
    'ob_updated_at',
    'foto_ob',
    'barang_pinjam',
    'tambahan_orang',
  ],
  Users: ['id', 'nama', 'username', 'password_hash', 'role', 'status', 'avatar_url'],
  Sessions: ['token', 'user_id', 'expired_at'],
  Logs: ['timestamp', 'user', 'aksi', 'detail'],
  Settings: ['key', 'value'],
  RecurringSchedules: [
    'id',
    'room_id',
    'hari',
    'jam_mulai',
    'jam_selesai',
    'jam_blokir_sampai',
    'judul_kegiatan',
    'penanggung_jawab',
    'asal_instansi',
    'status',
    'created_by',
    'created_at',
    'pesan_ob',
  ],
  Items: [
    'id',
    'nama',
    'kategori',
    'deskripsi',
    'stok',
    'status',
    'created_at',
    'updated_at',
  ],
  CHAT_SESSIONS: [
    'Chat_ID',
    'Session_Token_Hash',
    'Nama',
    'Departemen',
    'Booking_ID',
    'Created_At',
    'Last_Message',
    'Last_Message_At',
    'Status',
    'Assigned_Admin',
    'Closed_At',
  ],
  CHAT_MESSAGES: [
    'Message_ID',
    'Chat_ID',
    'Sender',
    'Sender_ID',
    'Message',
    'Timestamp',
    'Read_Status',
    'Client_Message_ID',
  ],
  CHAT_ADMINS: [
    'Admin_ID',
    'Username',
    'Nama',
    'Role',
    'Online_Status',
    'Last_Seen',
    'Typing_Chat_ID',
    'Typing_At',
  ],
  PushSubscriptions: [
    'id',
    'user_id',
    'username',
    'nama',
    'role',
    'endpoint',
    'p256dh',
    'auth',
    'user_agent',
    'created_at',
    'updated_at',
  ],
};

var DAYS_ID_BACKEND = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

var BLOCKING_STATUSES = ['pending', 'approved', 'berlangsung'];
var VALID_ROLES = ['superadmin', 'admin', 'tkc', 'ob'];
var VALID_OB_STATUSES = ['belum', 'proses', 'siap'];
var VALID_CHAT_STATUSES = ['baru', 'sedang_dilayani', 'selesai'];

var VALID_STATUSES = [
  'pending',
  'approved',
  'berlangsung',
  'selesai',
  'rejected',
  'cancelled',
  'tidak_hadir',
];

var DEFAULT_SETTINGS = {
  nama_web: 'Booking Room',
  nama_instansi: 'PT. Handal Indonesia Motor',
  jam_buka: '07:00',
  jam_tutup: '21:00',
  max_durasi_jam: '8',
  durasi_toleransi_menit: '30',
  batas_tidak_hadir_menit: '30',
  interval_refresh_detik: '5',
  logo_url: '',
  email_admin: 'admin@ruanghub.id',
  notifikasi_email_aktif: 'true',
  app_url: 'https://ruanghub-himpwk.vercel.app',
  telegram_bot_token: '',
  telegram_chat_id: '',
  zona_waktu: 'Asia/Jakarta',
};

var SESSION_DURATION_HOURS = 24;
var UPLOAD_FOLDER_NAME = 'RuangHub_Uploads';

/**
 * Folder Google Drive resmi untuk seluruh dokumentasi / foto ruangan RuangHub.
 * Link: https://drive.google.com/drive/folders/1XGHrH5Eh6ZIpfBTDJwMrps10NduSJaxz?usp=drive_link
 * Pastikan akun Google yang men-deploy Web App memiliki akses EDITOR pada folder ini.
 */
var DRIVE_DOCUMENTATION_FOLDER_ID = '1XGHrH5Eh6ZIpfBTDJwMrps10NduSJaxz';
var DRIVE_DOCUMENTATION_FOLDER_URL =
  'https://drive.google.com/drive/folders/1XGHrH5Eh6ZIpfBTDJwMrps10NduSJaxz?usp=drive_link';

/**
 * Folder Google Drive resmi untuk seluruh foto dokumentasi persiapan TKC.
 * Link: https://drive.google.com/drive/folders/1McPiw7TGnDzXNiB9sRyPvOrvCYPX6any?usp=sharing
 * Pastikan akun Google pemilik Web App memiliki akses EDITOR pada folder ini.
 */
var DRIVE_TKC_FOLDER_ID = '1McPiw7TGnDzXNiB9sRyPvOrvCYPX6any';
var DRIVE_TKC_FOLDER_URL =
  'https://drive.google.com/drive/folders/1McPiw7TGnDzXNiB9sRyPvOrvCYPX6any?usp=sharing';
