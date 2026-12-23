import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { UserPlus, Edit3, KeyRound, Power, Trash2, Shield, Loader2 } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useLiveData } from '../../hooks/useLiveData';
import { useToast } from '../../contexts/ToastContext';
import { Modal } from '../../components/common/Modal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { TableRowSkeleton } from '../../components/common/Skeleton';

const EMPTY_USER = {
  id: '',
  nama: '',
  username: '',
  password: '',
  role: 'admin',
  status: 'aktif',
};

export function AdminsManagePage() {
  const { user: currentUser } = useAuth();
  const { apiConfigured, notifyLocalMutation } = useLiveData();
  const { toast } = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_USER);
  const [resetTarget, setResetTarget] = useState(null);
  const [newPass, setNewPass] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [saving, setSaving] = useState(false);

  const query = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => api.getUsers(),
    enabled: apiConfigured,
    staleTime: 1000 * 60 * 5,
    placeholderData: (prev) => prev,
  });

  const users = query.data?.users || [];

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.saveUser(form);
      notifyLocalMutation(res.data_version);
      toast.success(form.id ? 'Akun admin diperbarui.' : 'Akun admin baru berhasil dibuat.');
      setModalOpen(false);
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan akun.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget || newPass.length < 6) {
      toast.error('Password baru minimal 6 karakter.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.resetUserPassword(resetTarget.id, newPass);
      notifyLocalMutation(res.data_version);
      toast.success(`Password untuk @${resetTarget.username} berhasil direset.`);
      setResetTarget(null);
      setNewPass('');
    } catch (err) {
      toast.error(err.message || 'Gagal mereset password.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (u) => {
    try {
      const res = await api.toggleUserStatus(u.id);
      notifyLocalMutation(res.data_version);
      toast.info(`Akun @${u.username} kini ${res.status}.`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const res = await api.deleteUser(deleteTarget.id);
      notifyLocalMutation(res.data_version);
      toast.success(`Akun @${deleteTarget.username} telah dihapus.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-navy-950 via-cyan-950 to-indigo-900 p-5 text-white shadow-elevated sm:p-6">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-cyan-400/20 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-400/20 px-3 py-1 text-[11px] font-bold text-cyan-200">
              Manajemen Akses Super Admin
            </span>
            <h2 className="mt-1.5 text-xl font-extrabold text-white sm:text-2xl">
              Kelola Akun Admin, Super Admin, &amp; TKC
            </h2>
            <p className="mt-0.5 text-xs text-slate-200/85">
              Buat akun Super Admin, Admin Operasional, maupun TKC (Tim Persiapan Ruangan). Password
              dienkripsi SHA-256 + salt.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setForm(EMPTY_USER);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 px-4 py-2.5 text-xs font-extrabold text-navy-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-105"
          >
            <UserPlus className="h-4 w-4" />
            Tambah Akun Admin
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-soft dark:border-navy-800 dark:bg-navy-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-gradient-to-r from-navy-950 via-navy-900 to-cyan-950 text-[11px] font-bold uppercase text-cyan-100">
                <th className="px-4 py-3.5">Nama</th>
                <th className="px-4 py-3.5">Username</th>
                <th className="px-4 py-3.5">Role</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {query.isLoading ? (
                [1, 2, 3].map((i) => <TableRowSkeleton key={i} cols={5} />)
              ) : (
                users.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-navy-800/40">
                      <td className="px-4 py-3.5 font-bold text-slate-900 dark:text-white">
                        {u.nama}{' '}
                        {isSelf && (
                          <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                            Anda
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-slate-600 dark:text-slate-300">
                        @{u.username}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                            u.role === 'superadmin'
                              ? 'bg-gold-100 text-amber-900 dark:bg-gold-500/20 dark:text-gold-300'
                              : u.role === 'tkc' || u.role === 'ob'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                              : 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300'
                          }`}
                        >
                          <Shield className="h-3 w-3" />
                          {u.role === 'tkc' || u.role === 'ob' ? 'TKC (Persiapan)' : u.role}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            u.status === 'aktif'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                              : 'bg-slate-200 text-slate-600 dark:bg-navy-800 dark:text-slate-400'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setForm({
                                ...u,
                                role: u.role === 'ob' ? 'tkc' : u.role,
                                password: '',
                              });
                              setModalOpen(true);
                            }}
                            title="Edit Akun"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-navy-700 dark:text-slate-300"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(u);
                              setNewPass('');
                            }}
                            title="Reset Password"
                            className="rounded-lg border border-slate-200 p-1.5 text-amber-600 hover:bg-amber-50 dark:border-navy-700 dark:text-amber-400"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>
                          {!isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggle(u)}
                                title={u.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-navy-700 dark:text-slate-300"
                              >
                                <Power className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(u)}
                                title="Hapus Akun"
                                className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tambah / Edit User */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? `Edit Akun @${form.username}` : 'Tambah Akun Admin Baru'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
              Nama Lengkap *
            </label>
            <input
              type="text"
              required
              value={form.nama}
              onChange={(e) => setForm({ ...form, nama: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
              Username *
            </label>
            <input
              type="text"
              required
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          {!form.id && (
            <div>
              <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                Password Awal (min. 6 karakter) *
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
          )}
          <div>
            <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">Role</label>
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            >
              <option value="admin">Admin</option>
              <option value="tkc">TKC (Tim Persiapan Ruangan)</option>
              <option value="superadmin">Super Admin</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-bold text-slate-700 dark:border-navy-700 dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 font-bold text-white hover:bg-emerald-700"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Simpan
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Reset Password */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset Password @${resetTarget?.username || ''}`}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleResetPassword} className="space-y-4 text-xs">
          <div>
            <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
              Password Baru (min. 6 karakter)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-bold"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-amber-500 px-5 py-2 font-bold text-navy-950 hover:bg-amber-600"
            >
              Reset Password
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        variant="danger"
        title="Hapus Akun Admin?"
        description={`Akun @${deleteTarget?.username} akan dihapus permanen dan semua sesinya akan diakhiri.`}
        confirmLabel="Hapus Akun"
      />
    </div>
  );
}
