import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Settings,
  Save,
  Loader2,
  BellRing,
  Mail,
  Send,
  Upload,
  Trash2,
  Image as ImageIcon,
} from 'lucide-react';
import { api } from '../../services/api';
import { useLiveData } from '../../hooks/useLiveData';
import { useToast } from '../../contexts/ToastContext';

export function SettingsPage() {
  const { dashboardQuery } = useOutletContext();
  const { notifyLocalMutation } = useLiveData();
  const { toast } = useToast();

  const [form, setForm] = useState({
    nama_web: 'RuangHub',
    nama_instansi: 'RuangHub Space & Convention',
    jam_buka: '07:00',
    jam_tutup: '21:00',
    max_durasi_jam: '8',
    durasi_toleransi_menit: '30',
    batas_tidak_hadir_menit: '30',
    interval_refresh_detik: '5',
    logo_url: '',
    email_admin: '',
    notifikasi_email_aktif: 'true',
    app_url: 'https://ruanghub-himpwk.vercel.app',
    telegram_bot_token: '',
    telegram_chat_id: '',
    zona_waktu: 'Asia/Jakarta',
  });
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [testingNotif, setTestingNotif] = useState(false);

  useEffect(() => {
    const s = dashboardQuery.data?.settings;
    if (s) {
      setForm((prev) => ({ ...prev, ...s }));
    }
  }, [dashboardQuery.data?.settings]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const tol = Number(form.durasi_toleransi_menit);
    if (tol < 20 || tol > 30) {
      toast.error('Durasi toleransi harus antara 20 hingga 30 menit.');
      return;
    }
    const interval = Number(form.interval_refresh_detik);
    if (interval < 3) {
      toast.error('Interval refresh live minimal 3 detik agar aman terhadap kuota Apps Script.');
      return;
    }

    setSaving(true);
    try {
      const res = await api.updateSettings(form);
      notifyLocalMutation(res.data_version);
      toast.success('Pengaturan RuangHub berhasil disimpan dan langsung diterapkan!');
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan pengaturan.');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadLogo = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      toast.error('Ukuran file logo maksimal 4 MB.');
      e.target.value = '';
      return;
    }
    setUploadingLogo(true);
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const res = await api.uploadRoomImage(
        base64,
        file.name,
        file.type,
        form.nama_web || 'Logo',
        'logo'
      );
      setForm((prev) => ({ ...prev, logo_url: res.url }));
      toast.success('Logo web berhasil diunggah ke Google Drive! Klik Simpan Pengaturan untuk menerapkan.');
    } catch (err) {
      toast.error(err.message || 'Gagal mengunggah logo ke Google Drive.');
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleTestNotification = async () => {
    setTestingNotif(true);
    try {
      const res = await api.testAdminNotification();
      toast.success(res.message || 'Tes notifikasi berhasil dikirim!');
    } catch (err) {
      toast.error(err.message || 'Gagal mengirim tes notifikasi.');
    } finally {
      setTestingNotif(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-navy-950 via-emerald-950 to-teal-900 p-5 text-white shadow-elevated sm:p-6">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-gold-400/20 blur-3xl" />
        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-3 py-1 text-[11px] font-bold text-emerald-200">
            <Settings className="h-3.5 w-3.5" /> Konfigurasi Sistem
          </span>
          <h2 className="mt-1.5 text-xl font-extrabold text-white sm:text-2xl">
            Pengaturan Umum RuangHub
          </h2>
          <p className="mt-0.5 text-xs text-slate-200/85">
            Perubahan pengaturan langsung tersinkron ke seluruh pengguna melalui sistem live.
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-3xl border border-slate-200/90 bg-white p-6 shadow-soft dark:border-navy-800 dark:bg-navy-900"
      >
        {/* Identitas Brand: Nama Web & Upload Logo ke Google Drive */}
        <div className="space-y-4 rounded-2xl border border-indigo-200/70 bg-gradient-to-r from-indigo-50/60 via-white to-emerald-50/40 p-4 dark:border-navy-700 dark:from-indigo-500/10 dark:via-navy-900 dark:to-emerald-500/5">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-navy-950 shadow-sm dark:border-navy-700">
              {form.logo_url ? (
                <img
                  src={form.logo_url}
                  alt="Preview Logo Web"
                  className="h-full w-full object-cover"
                />
              ) : (
                <ImageIcon className="h-7 w-7 text-emerald-400" />
              )}
            </div>
            <div className="flex-1 space-y-2">
              <div>
                <p className="text-sm font-extrabold text-navy-950 dark:text-white">
                  Logo Website (Upload File ke Google Drive)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pilih file JPG, PNG, atau WEBP (maks. 4 MB). Logo otomatis tersimpan di folder
                  Google Drive dan tampil di navbar, sidebar, serta halaman login.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-navy-800 dark:bg-emerald-600 dark:hover:bg-emerald-500">
                  {uploadingLogo ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  {uploadingLogo ? 'Mengunggah Logo...' : 'Upload Logo Web'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleUploadLogo}
                    disabled={uploadingLogo}
                    className="hidden"
                  />
                </label>
                {form.logo_url && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, logo_url: '' }))}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Pakai Logo Default
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Nama Website / Aplikasi *
              </label>
              <input
                type="text"
                required
                value={form.nama_web}
                onChange={(e) => setForm({ ...form, nama_web: e.target.value })}
                placeholder="Contoh: RuangHub atau HIM Booking"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Nama Instansi / Gedung *
              </label>
              <input
                type="text"
                required
                value={form.nama_instansi}
                onChange={(e) => setForm({ ...form, nama_instansi: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Email Admin Penerima Notifikasi (bisa banyak, pisah koma)
            </label>
            <input
              type="text"
              value={form.email_admin}
              onChange={(e) => setForm({ ...form, email_admin: e.target.value })}
              placeholder="admin1@perusahaan.co.id, admin2@perusahaan.co.id"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Zona Waktu
            </label>
            <input
              type="text"
              value={form.zona_waktu}
              onChange={(e) => setForm({ ...form, zona_waktu: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Jam Buka (WIB)
            </label>
            <input
              type="time"
              required
              value={form.jam_buka}
              onChange={(e) => setForm({ ...form, jam_buka: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Jam Tutup (WIB)
            </label>
            <input
              type="time"
              required
              value={form.jam_tutup}
              onChange={(e) => setForm({ ...form, jam_tutup: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Maks. Durasi Booking (Jam)
            </label>
            <input
              type="number"
              min={1}
              max={16}
              required
              value={form.max_durasi_jam}
              onChange={(e) => setForm({ ...form, max_durasi_jam: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Durasi Toleransi (20–30 Menit)
            </label>
            <input
              type="number"
              min={20}
              max={30}
              required
              value={form.durasi_toleransi_menit}
              onChange={(e) => setForm({ ...form, durasi_toleransi_menit: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
            <p className="mt-1 text-[11px] text-slate-400">Default 30 mnt. Rentang izin 20–30 mnt.</p>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Batas Tidak Hadir (Menit)
            </label>
            <input
              type="number"
              min={10}
              max={120}
              required
              value={form.batas_tidak_hadir_menit}
              onChange={(e) => setForm({ ...form, batas_tidak_hadir_menit: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
            <p className="mt-1 text-[11px] text-slate-400">Default 30 mnt sejak jam mulai.</p>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Interval Refresh Live (Detik)
            </label>
            <input
              type="number"
              min={3}
              max={60}
              required
              value={form.interval_refresh_detik}
              onChange={(e) => setForm({ ...form, interval_refresh_detik: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
            <p className="mt-1 text-[11px] text-slate-400">Minimum 3 detik (default 5 detik).</p>
          </div>
        </div>

        {/* Bagian Notifikasi Admin Otomatis (Email & Opsional Telegram) */}
        <div className="space-y-4 rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 via-white to-sky-50/50 p-4 dark:border-emerald-500/30 dark:from-emerald-500/10 dark:via-navy-900 dark:to-sky-500/5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-950 dark:text-white">
                <BellRing className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Notifikasi Otomatis ke Admin Saat Booking Masuk
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Tetap menerima notifikasi meskipun browser/panel admin sedang ditutup (via Email
                &amp; opsional Telegram Bot).
              </p>
            </div>
            <button
              type="button"
              disabled={testingNotif}
              onClick={handleTestNotification}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-navy-800 disabled:opacity-60 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              {testingNotif ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Kirim Tes Notifikasi
            </button>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-bold text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={String(form.notifikasi_email_aktif) !== 'false'}
              onChange={(e) =>
                setForm({ ...form, notifikasi_email_aktif: e.target.checked ? 'true' : 'false' })
              }
              className="h-4 w-4 rounded text-emerald-600 focus:ring-emerald-500"
            />
            <Mail className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Kirim Email HTML otomatis ke Email Admin di atas setiap ada booking publik masuk
          </label>

          <div className="grid gap-3.5 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                URL Web App (Tautan di Email)
              </label>
              <input
                type="url"
                value={form.app_url}
                onChange={(e) => setForm({ ...form, app_url: e.target.value })}
                placeholder="https://ruanghub-himpwk.vercel.app"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Telegram Bot Token <span className="font-normal text-slate-400">(opsional)</span>
              </label>
              <input
                type="text"
                value={form.telegram_bot_token}
                onChange={(e) => setForm({ ...form, telegram_bot_token: e.target.value })}
                placeholder="123456:ABC-DEF..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Telegram Chat / Grup ID{' '}
                <span className="font-normal text-slate-400">(opsional)</span>
              </label>
              <input
                type="text"
                value={form.telegram_chat_id}
                onChange={(e) => setForm({ ...form, telegram_chat_id: e.target.value })}
                placeholder="-100xxxxxxxxxx"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Klik <strong>Simpan Pengaturan</strong> terlebih dahulu sebelum menekan{' '}
            <strong>Kirim Tes Notifikasi</strong>.
          </p>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Simpan Pengaturan
          </button>
        </div>
      </form>
    </div>
  );
}
