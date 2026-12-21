# RuangHub — Platform Booking Ruangan Modern & Realtime

**RuangHub** adalah aplikasi web pemesanan ruangan siap deploy yang dibangun dengan arsitektur **React + Vite + Tailwind CSS + Framer Motion + TanStack Query** di sisi frontend (deploy ke **Vercel**) serta **Google Apps Script + Google Spreadsheet** sebagai backend REST API & database tanpa biaya server bulanan.

---

## Fitur Utama RuangHub

- **Header Sticky Realtime di Semua Halaman**:
  - `<RealtimeClock />`: Jam & tanggal Bahasa Indonesia zona waktu `Asia/Jakarta` (WIB) yang disinkronkan dengan waktu server Apps Script (anti-manipulasi jam perangkat), format lengkap di desktop dan ringkas di HP.
  - `<LiveIndicator />`: Indikator koneksi live otomatis (`LIVE`, `Menyinkronkan...`, `Terputus`) berbasis smart polling `data_version` (hemat kuota, otomatis berhenti saat tab tidak aktif via Page Visibility API, auto-reconnect + exponential backoff, tanpa tombol refresh manual).
- **Sistem Check-in & Checkout Mandiri**:
  - Ruangan **tetap berstatus Terisi** selama pemesan belum checkout—walaupun jam estimasi dan masa toleransi sudah lewat.
  - Begitu pemesan (atau admin) menekan Checkout, sisa masa toleransi langsung dilepas dan status ruangan seketika berubah menjadi **Tersedia** di seluruh layar lewat sistem live.
  - Verifikasi aman menggunakan **Kode Booking + PIN Checkout (di-hash SHA-256 + salt)** dengan rate limiting.
- **Anti-Bentrok & Masa Toleransi Otomatis**:
  - Validasi ganda di frontend dan backend dengan `LockService` Apps Script (bebas race condition).
  - Masa toleransi otomatis (default 30 menit, dapat diatur Super Admin 20–30 menit) yang terlihat jelas dengan pola arsir di timeline & kalender.
  - Saran slot kosong terdekat otomatis jika jadwal bentrok.
- **Panel Admin & Super Admin Lengkap**:
  - Sidebar responsif dengan tombol hamburger (collapse/hide total di desktop + mode ikon dengan tooltip + drawer di HP/tablet, diingat di `localStorage`).
  - Dashboard live, Manajemen Booking, Monitoring **Ruangan Sedang Dipakai** (dengan durasi berjalan & peringatan booking berikutnya), Kalender (Bulan/Minggu/Hari), Manajemen Ruangan + upload foto ke Google Drive, Booking Manual (dengan mode Override untuk Super Admin).
  - Khusus Super Admin: Kelola Akun Admin, Laporan & Grafik Penggunaan (ekspor CSV & Excel), Log Aktivitas Live, dan Pengaturan Sistem.

---

## Struktur Folder Project

```text
RUANGHUB/
├── backend/                          # Backend Google Apps Script modular (semua file dibuat di project Apps Script)
│   ├── appsscript.json               # Manifest timezone Asia/Jakarta & izin OAuth (Sheets + Drive)
│   ├── Config.gs                     # Konstanta 6 sheet, struktur kolom HEADERS, status, & pengaturan awal
│   ├── Setup.gs                      # setupRuangHub(), menu Spreadsheet, seed 5 ruangan, seed booking demo, diagnosa
│   ├── Utils.gs                      # Akses Spreadsheet, caching, data_version, SHA-256+salt, rate limit, waktu WIB
│   ├── AuthService.gs                # Login, logout, verifikasi sesi token, & CRUD akun admin/superadmin
│   ├── BookingService.gs             # Booking publik/manual, anti-bentrok, toleransi, check-in, checkout, tidak hadir
│   ├── RoomService.gs                # CRUD katalog ruangan & upload gambar ke Google Drive
│   ├── AdminService.gs               # getVersion, getPublicData, dashboard live, laporan, log, pengaturan
│   └── Code.gs                       # Entry point router REST API (doGet & doPost)
├── public/
│   └── favicon.svg                   # Ikon brand RuangHub
├── src/
│   ├── config/constants.js           # Konstanta status, keperluan, layout, nama hari/bulan ID
│   ├── services/api.js               # Klien REST API (CORS-safe untuk Google Apps Script)
│   ├── utils/
│   │   ├── time.js                   # Format WIB, sinkron waktu server, kalkulasi bentrok & toleransi
│   │   ├── sound.js                  # Bunyi notifikasi Web Audio API (opsional)
│   │   └── export.js                 # Utilitas ekspor CSV & Excel
│   ├── contexts/
│   │   ├── ThemeContext.jsx          # Mode terang / gelap
│   │   ├── ToastContext.jsx          # Notifikasi toast animasi
│   │   ├── AuthContext.jsx           # Sesi token & proteksi role Admin / Super Admin
│   │   └── LiveDataContext.jsx       # Mesin smart polling live + sinkronisasi waktu server
│   ├── hooks/useLiveData.js          # Custom hook useLiveData & usePublicLiveData
│   ├── components/
│   │   ├── common/                   # Logo, RealtimeClock, LiveIndicator, StatusBadge, Modal, ConfirmDialog, Skeleton, EmptyState
│   │   ├── layout/                   # PublicLayout, AdminLayout, Sidebar
│   │   └── booking/                  # RoomCard, ImageGallery, AvailabilityTimeline, BookingFormModal, BookingSuccessCard
│   ├── pages/
│   │   ├── public/                   # HomePage, RoomDetailPage, CheckStatusPage
│   │   └── admin/                    # LoginPage, DashboardPage, ActiveRoomsPage, BookingsPage, CalendarPage, RoomsManagePage, ManualBookingPage, AdminsManagePage, ReportsPage, LogsPage, SettingsPage
│   ├── App.jsx
│   ├── main.jsx
│   └── index.css
├── .env.example
├── vercel.json
├── package.json
└── README.md
```

---

## Panduan Setup & Deploy Langkah demi Langkah

### Tahap 1 — Setup Google Spreadsheet & Apps Script (Modular `.gs`)

1. Buka [Google Sheets](https://sheets.google.com) dan buat Spreadsheet baru bernama **RuangHub Database**.
2. Di menu atas Spreadsheet, klik **Extensions > Apps Script**.
3. Di sidebar kiri editor Apps Script (bagian **Files**), klik ikon **`+` > Script** untuk menambahkan seluruh file backend berikut dari folder [`backend/`](backend/):
   - `Code.gs` *(timpa isi bawaannya dengan `backend/Code.gs`)*
   - `Config.gs` *(isi dari `backend/Config.gs`)*
   - `Setup.gs` *(isi dari `backend/Setup.gs`)*
   - `Utils.gs` *(isi dari `backend/Utils.gs`)*
   - `AuthService.gs` *(isi dari `backend/AuthService.gs`)*
   - `BookingService.gs` *(isi dari `backend/BookingService.gs`)*
   - `RoomService.gs` *(isi dari `backend/RoomService.gs`)*
   - `AdminService.gs` *(isi dari `backend/AdminService.gs`)*
   - *(Opsional tapi disarankan)* Aktifkan **Project Settings > Show "appsscript.json" manifest file in editor**, lalu salin isi `backend/appsscript.json` agar zona waktu otomatis `Asia/Jakarta` dan izin OAuth lengkap.
4. Simpan proyek (`Ctrl+S`) dengan nama **RuangHub API**.
5. Buka file **`Setup.gs`**, pilih fungsi **`setupRuangHub`** pada dropdown fungsi di toolbar atas, lalu klik **Run**.
6. Berikan izin akses (*Authorize Access*) saat diminta Google (Google Sheets & Google Drive).
   - **Otorisasi Folder Dokumentasi Google Drive**: Semua foto dokumentasi ruangan diarahkan ke folder resmi [`1XGHrH5Eh6ZIpfBTDJwMrps10NduSJaxz`](https://drive.google.com/drive/folders/1XGHrH5Eh6ZIpfBTDJwMrps10NduSJaxz?usp=drive_link) (`DRIVE_DOCUMENTATION_FOLDER_ID` di `Config.gs`). Pastikan akun Google yang menjalankan/men-deploy Apps Script memiliki izin **Editor** pada folder Drive tersebut, lalu jalankan fungsi **`authorizeDriveAccess`** (di `Setup.gs` atau lewat menu **RuangHub > 2. Otorisasi & Cek Folder Google Drive** di Spreadsheet) untuk memastikan koneksi Drive berstatus terotorisasi.
   - Fungsi `setupRuangHub` otomatis membuat 6 sheet (`Rooms`, `Bookings`, `Users`, `Sessions`, `Logs`, `Settings`) lengkap dengan format Plain Text (`@`) agar tanggal, jam, dan nomor HP (`08...`) tidak rusak, mengisi pengaturan awal, mengisi **5 ruangan contoh**, serta membuat akun awal:
     - **Super Admin**: `superadmin` / `RuangHub#2026`
     - **Admin**: `admin` / `AdminHub#2026`
   - Anda juga dapat menjalankan **`diagnoseRuangHub`** untuk memastikan 100% sheet & koneksi Google Drive siap, atau **`seedSampleBookings`** jika ingin langsung mengisi 2 contoh data booking hari ini (PIN demo: `123456`).
   - Setelah reload tab Google Spreadsheet, menu kustom **RuangHub** juga otomatis muncul di toolbar atas Spreadsheet.
   - *Segera ubah password akun bawaan melalui menu **Kelola Admin** setelah berhasil login.*

### Tahap 2 — Deploy Google Apps Script sebagai Web App

1. Di editor Apps Script, klik tombol **Deploy > New deployment**.
2. Klik ikon gir di samping *Select type*, lalu pilih **Web app**.
3. Isi konfigurasi berikut:
   - **Description**: `RuangHub API v1`
   - **Execute as**: **Me** (akun pemilik Spreadsheet)
   - **Who has access**: **Anyone** (agar frontend publik dapat mengakses API tanpa login Google)
4. Klik **Deploy**, lalu salin **Web app URL** yang berakhiran `/exec`.
5. **Uji cepat URL API**: Buka URL `.../exec` tersebut langsung di tab browser baru. Jika muncul JSON `{"ok":true,"app":"RuangHub REST API","status":"ready",...}`, berarti backend sudah aktif dan terhubung ke Spreadsheet!
   - *Catatan:* Setiap kali Anda mengubah salah satu file `.gs`, lakukan **Deploy > Manage deployments > Edit (ikon pensil) > Version: New version > Deploy** agar perubahan aktif pada URL yang sama.

### Tahap 3 — Jalankan & Uji Secara Lokal

```bash
# 1. Install dependencies
npm install

# 2. Salin contoh environment variable
cp .env.example .env

# 3. Edit file .env dan isi VITE_API_URL dengan URL Web App (.../exec) Anda
#    VITE_API_URL=https://script.google.com/macros/s/AKfycb.../exec

# 4. Jalankan server lokal
npm run dev
```

Buka `http://localhost:5173` di browser Anda.

### Tahap 4 — Push ke GitHub

```bash
git init
git add .
git commit -m "Initial commit: RuangHub Booking Ruangan Realtime"
git branch -M main
git remote add origin https://github.com/USERNAME_ANDA/ruanghub.git
git push -u origin main
```

### Tahap 5 — Deploy ke Vercel & Atur Environment Variable

1. Masuk ke [Vercel Dashboard](https://vercel.com), klik **Add New... > Project**.
2. Impor repository GitHub `ruanghub` yang baru Anda push.
3. Pastikan pengaturan build (terdeteksi otomatis):
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Buka bagian **Environment Variables**, lalu tambahkan:
   - **Key**: `VITE_API_URL`
   - **Value**: `https://script.google.com/macros/s/DEPLOYMENT_ID_ANDA/exec`
   - Pilih semua environment (*Production, Preview, Development*).
5. Klik **Deploy** dan tunggu hingga selesai. File `vercel.json` sudah disertakan agar seluruh route SPA (`/ruangan/:id`, `/cek-status`, `/admin/*`) berfungsi mulus tanpa 404 saat di-reload.

---

## Catatan Keamanan Penting

- Jangan pernah menyimpan file `.env` ke repository GitHub (sudah tercakup di `.gitignore`).
- Password admin dan PIN checkout disimpan dalam bentuk **hash SHA-256 + salt** di Google Sheet—tidak pernah plaintext.
- Endpoint publik (`getPublicData`, `checkStatus`, `getAvailability`) menyaring field sensitif sehingga `pin_checkout` dan `no_hp` tidak pernah dikirim ke sisi publik.
- Seluruh aksi penulisan booking, check-in, dan checkout dilindungi `LockService` untuk mencegah double booking dan double checkout.
