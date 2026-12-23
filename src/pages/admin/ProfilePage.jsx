import { useEffect, useState } from 'react';
import {
  UserCog,
  Upload,
  Trash2,
  Save,
  Lock,
  Loader2,
  ShieldCheck,
  Camera,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useLiveData } from '../../hooks/useLiveData';
import { useToast } from '../../contexts/ToastContext';

export function ProfilePage() {
  const { user, updateUserProfile } = useAuth();
  const { notifyLocalMutation } = useLiveData();
  const { toast } = useToast();

  const [nama, setNama] = useState(user?.nama || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar_url || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setNama(user.nama || '');
      setAvatarUrl(user.avatar_url || '');
    }
  }, [user?.id]);

  const handleUploadAvatar = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      toast.error('Ukuran file foto profil maksimal 4 MB.');
      e.target.value = '';
      return;
    }
    setUploading(true);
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
        user?.username || 'profil',
        'avatar'
      );
      setAvatarUrl(res.url);
      toast.success('Foto profil berhasil diunggah ke Google Drive! Klik Simpan Profil untuk menerapkan.');
    } catch (err) {
      toast.error(err.message || 'Gagal mengunggah foto profil ke Google Drive.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!nama.trim()) {
      toast.error('Nama lengkap wajib diisi.');
      return;
    }
    if (newPassword) {
      if (!currentPassword) {
        toast.error('Masukkan password saat ini untuk mengganti password.');
        return;
      }
      if (newPassword.length < 6) {
        toast.error('Password baru minimal 6 karakter.');
        return;
      }
      if (newPassword !== confirmPassword) {
        toast.error('Konfirmasi password baru tidak cocok.');
        return;
      }
    }

    setSaving(true);
    try {
      const res = await api.updateOwnProfile({
        nama: nama.trim(),
        avatar_url: avatarUrl,
        current_password: currentPassword,
        new_password: newPassword,
      });
      if (res.user) {
        updateUserProfile(res.user);
      }
      notifyLocalMutation(res.data_version);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Profil & pengaturan akun Anda berhasil diperbarui!');
    } catch (err) {
      toast.error(err.message || 'Gagal memperbarui profil.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Banner Header Berwarna */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-navy-950 via-cyan-950 to-emerald-900 p-5 text-white shadow-elevated sm:p-6">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-cyan-400/20 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-4">
          <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-white/15 ring-2 ring-emerald-400/60">
            {avatarUrl ? (
              <img src={avatarUrl} alt={nama} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-2xl font-extrabold text-gold-300">
                {(nama || 'A').slice(0, 1).toUpperCase()}
              </div>
            )}
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-400/20 px-3 py-0.5 text-[11px] font-bold uppercase text-cyan-200">
              <ShieldCheck className="h-3.5 w-3.5" />{' '}
              {user?.role === 'superadmin'
                ? 'Super Admin'
                : user?.role === 'tkc' || user?.role === 'ob'
                ? 'Tim TKC'
                : 'Admin'}
            </span>
            <h2 className="mt-1 text-xl font-extrabold text-white sm:text-2xl">
              Pengaturan Akun &amp; Profil Saya
            </h2>
            <p className="text-xs text-slate-200/85">
              Ubah nama tampilan, unggah foto profil ke Google Drive, atau perbarui password akun
              Anda.
            </p>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-6 rounded-3xl border border-slate-200/90 bg-white p-6 shadow-soft dark:border-navy-800 dark:bg-navy-900"
      >
        {/* Upload Foto Profil ke Google Drive */}
        <div className="flex flex-col items-start gap-4 rounded-2xl border border-cyan-200/70 bg-gradient-to-r from-cyan-50/60 via-white to-emerald-50/40 p-4 dark:border-navy-700 dark:from-cyan-500/10 dark:via-navy-900 dark:to-emerald-500/5 sm:flex-row sm:items-center">
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border-2 border-emerald-400/60 bg-navy-900 shadow-sm">
            {avatarUrl ? (
              <img src={avatarUrl} alt="Foto profil" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-3xl font-extrabold text-gold-300">
                {(nama || 'A').slice(0, 1).toUpperCase()}
              </div>
            )}
            <span className="absolute bottom-1 right-1 flex h-6 w-6 items-center justify-center rounded-lg bg-navy-950/80 text-white">
              <Camera className="h-3.5 w-3.5" />
            </span>
          </div>

          <div className="flex-1 space-y-2">
            <div>
              <p className="text-sm font-extrabold text-navy-950 dark:text-white">Foto Profil</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Unggah file JPG, PNG, atau WEBP (maks. 4 MB). Foto tersimpan otomatis ke folder
                Google Drive resmi.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-navy-800 dark:bg-emerald-600 dark:hover:bg-emerald-500">
                {uploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {uploading ? 'Mengunggah ke Drive...' : 'Upload Foto Profil'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleUploadAvatar}
                  disabled={uploading}
                  className="hidden"
                />
              </label>
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => setAvatarUrl('')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-600 transition hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus Foto
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Informasi Akun */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Nama Lengkap *
            </label>
            <input
              type="text"
              required
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Username &amp; Hak Akses
            </label>
            <input
              type="text"
              disabled
              value={`@${user?.username || ''} (${
                user?.role === 'superadmin'
                  ? 'Super Admin'
                  : user?.role === 'tkc' || user?.role === 'ob'
                  ? 'Tim TKC'
                  : 'Admin'
              })`}
              className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-sm font-semibold text-slate-500 dark:border-navy-800 dark:bg-navy-950/60 dark:text-slate-400"
            />
          </div>
        </div>

        {/* Ganti Password (Opsional) */}
        <div className="space-y-3.5 border-t border-slate-100 pt-5 dark:border-navy-800">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-950 dark:text-white">
            <Lock className="h-4 w-4 text-emerald-500" />
            Ubah Password <span className="text-xs font-normal text-slate-400">(opsional — kosongkan jika tidak ingin mengganti)</span>
          </h3>
          <div className="grid gap-3.5 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Password Saat Ini
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Password sekarang"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Password Baru (min. 6)
              </label>
              <input
                type="password"
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Password baru"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Konfirmasi Password Baru
              </label>
              <input
                type="password"
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ulangi password baru"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving || uploading}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Simpan Perubahan Profil
          </button>
        </div>
      </form>
    </div>
  );
}
