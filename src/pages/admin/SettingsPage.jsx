import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Settings, Save, Loader2 } from 'lucide-react';
import { api } from '../../services/api';
import { useLiveData } from '../../hooks/useLiveData';
import { useToast } from '../../contexts/ToastContext';

export function SettingsPage() {
  const { dashboardQuery } = useOutletContext();
  const { notifyLocalMutation } = useLiveData();
  const { toast } = useToast();

  const [form, setForm] = useState({
    nama_instansi: 'RuangHub Space & Convention',
    jam_buka: '07:00',
    jam_tutup: '21:00',
    max_durasi_jam: '8',
    durasi_toleransi_menit: '30',
    batas_tidak_hadir_menit: '30',
    interval_refresh_detik: '5',
    logo_url: '',
    email_admin: '',
    zona_waktu: 'Asia/Jakarta',
  });
  const [saving, setSaving] = useState(false);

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
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Nama Instansi / Gedung
            </label>
            <input
              type="text"
              required
              value={form.nama_instansi}
              onChange={(e) => setForm({ ...form, nama_instansi: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Email Admin (opsional)
            </label>
            <input
              type="email"
              value={form.email_admin}
              onChange={(e) => setForm({ ...form, email_admin: e.target.value })}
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

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              URL Logo Kustom (opsional)
            </label>
            <input
              type="url"
              value={form.logo_url}
              onChange={(e) => setForm({ ...form, logo_url: e.target.value })}
              placeholder="https://... (kosongkan untuk logo default RuangHub)"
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
