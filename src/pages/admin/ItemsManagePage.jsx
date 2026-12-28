import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  Edit3,
  Loader2,
  Lock,
  Package,
  PackagePlus,
  Power,
  Search,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../../services/api';
import { useLiveData } from '../../hooks/useLiveData';
import { useToast } from '../../contexts/ToastContext';
import { Modal } from '../../components/common/Modal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState } from '../../components/common/EmptyState';
import { formatTanggalId } from '../../utils/time';

const CATEGORY_SUGGESTIONS = [
  'Kabel & Adapter',
  'Charger & Daya',
  'Presentasi',
  'Audio & Mic',
  'Perlengkapan Rapat',
];

const EMPTY_FORM = {
  id: '',
  nama: '',
  kategori: 'Perlengkapan Rapat',
  deskripsi: '',
  stok: 1,
  status: 'aktif',
};

export function ItemsManagePage() {
  const { apiConfigured, notifyLocalMutation } = useLiveData();
  const { toast } = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all | aktif | nonaktif | dipakai
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const query = useQuery({
    queryKey: ['admin-items'],
    queryFn: () => api.getItems(),
    enabled: apiConfigured,
    staleTime: 1000 * 60 * 5,
    placeholderData: (prev) => prev,
  });

  const items = query.data?.items || [];

  const stats = useMemo(() => {
    const total = items.length;
    const active = items.filter((i) => i.status === 'aktif').length;
    const borrowedNow = items.filter((i) => Number(i.borrowed_now_count || 0) > 0).length;
    const inactive = total - active;
    return { total, active, borrowedNow, inactive };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (statusFilter === 'aktif' && it.status !== 'aktif') return false;
      if (statusFilter === 'nonaktif' && it.status !== 'nonaktif') return false;
      if (statusFilter === 'dipakai' && Number(it.borrowed_now_count || 0) <= 0) return false;
      if (q) {
        const hay = `${it.id} ${it.nama} ${it.kategori || ''} ${it.deskripsi || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, search, statusFilter]);

  const openCreateModal = () => {
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setForm({
      id: item.id,
      nama: item.nama || '',
      kategori: item.kategori || 'Perlengkapan Rapat',
      deskripsi: item.deskripsi || '',
      stok: Number(item.stok || 1),
      status: item.status || 'aktif',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.nama.trim()) {
      toast.error('Nama barang wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.saveItem({
        ...form,
        nama: form.nama.trim(),
        kategori: form.kategori.trim() || 'Perlengkapan Rapat',
        deskripsi: form.deskripsi.trim(),
        stok: Math.max(1, Number(form.stok || 1)),
      });
      notifyLocalMutation(res.data_version);
      toast.success(
        form.id
          ? `Barang "${form.nama}" berhasil diperbarui.`
          : `Barang "${form.nama}" berhasil ditambahkan ke daftar resepsionis.`
      );
      setModalOpen(false);
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan data barang.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (item) => {
    setBusyId(item.id);
    try {
      const res = await api.toggleItemStatus(item.id);
      notifyLocalMutation(res.data_version);
      toast.success(
        `"${item.nama}" kini berstatus ${res.status === 'aktif' ? 'Aktif' : 'Nonaktif'}.`
      );
    } catch (err) {
      toast.error(err.message || 'Gagal mengubah status barang.');
    } finally {
      setBusyId('');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await api.deleteItem(deleteTarget.id);
      notifyLocalMutation(res.data_version);
      toast.success(`Barang "${deleteTarget.nama}" telah dihapus.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.message || 'Gagal menghapus barang.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Banner Header */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-navy-950 via-indigo-950 to-emerald-900 p-5 text-white shadow-elevated sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-indigo-400/25 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/20 px-3 py-1 text-[11px] font-bold text-indigo-200">
              <Sparkles className="h-3.5 w-3.5" />
              Khusus Super Admin • Inventaris Peminjaman Live
            </span>
            <h2 className="mt-2 text-2xl font-extrabold text-white sm:text-3xl">
              Barang Pinjaman Resepsionis
            </h2>
            <p className="mt-1 max-w-2xl text-xs text-slate-200/90 sm:text-sm">
              Kelola daftar perlengkapan yang dapat dipinjam pemesan saat booking ruangan (kabel
              HDMI, charger, pointer, dll.). Barang yang sedang dipakai otomatis terkunci dan tidak
              bisa dipinjam orang lain hingga peminjam checkout.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-2xl bg-emerald-500 px-5 py-3 text-sm font-extrabold text-navy-950 shadow-glow transition hover:bg-emerald-400"
          >
            <PackagePlus className="h-4 w-4" />
            Tambah Barang Baru
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: 'Total Jenis Barang',
            value: stats.total,
            hint: 'Terdaftar di resepsionis',
            gradient: 'from-indigo-600 via-blue-600 to-sky-600',
            onClick: () => setStatusFilter('all'),
          },
          {
            label: 'Aktif Dipinjamkan',
            value: stats.active,
            hint: 'Muncul di form booking',
            gradient: 'from-emerald-500 via-teal-600 to-emerald-700',
            onClick: () => setStatusFilter('aktif'),
          },
          {
            label: 'Sedang Dipakai Live',
            value: stats.borrowedNow,
            hint: 'Terkunci hingga checkout',
            gradient: 'from-amber-500 via-orange-500 to-rose-500',
            onClick: () => setStatusFilter('dipakai'),
          },
          {
            label: 'Nonaktif',
            value: stats.inactive,
            hint: 'Disembunyikan dari pemesan',
            gradient: 'from-slate-600 via-slate-700 to-navy-800',
            onClick: () => setStatusFilter('nonaktif'),
          },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={card.onClick}
            className={`group relative overflow-hidden rounded-3xl bg-gradient-to-br ${card.gradient} p-5 text-left text-white shadow-soft transition hover:-translate-y-0.5 hover:shadow-elevated`}
          >
            <div className="pointer-events-none absolute -right-4 -top-4 h-20 w-20 rounded-full bg-white/15 blur-xl" />
            <p className="text-xs font-bold uppercase tracking-wider text-white/85">{card.label}</p>
            <p className="tabular-nums mt-2 text-3xl font-extrabold">{card.value}</p>
            <p className="mt-1 text-[11px] text-white/85">{card.hint}</p>
          </button>
        ))}
      </div>

      {/* Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200/90 bg-white p-4 shadow-soft dark:border-navy-800 dark:bg-navy-900">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: `Semua (${stats.total})` },
            { id: 'aktif', label: `Aktif (${stats.active})` },
            { id: 'dipakai', label: `Sedang Dipakai (${stats.borrowedNow})` },
            { id: 'nonaktif', label: `Nonaktif (${stats.inactive})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                statusFilter === tab.id
                  ? 'bg-navy-900 text-white dark:bg-emerald-600'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-navy-800 dark:text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama barang atau kategori..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
          />
        </div>
      </div>

      {/* Daftar Barang */}
      {query.isLoading ? (
        <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white py-16 dark:border-navy-800 dark:bg-navy-900">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
          <span className="ml-2.5 text-sm font-semibold text-slate-500">
            Memuat inventaris barang resepsionis...
          </span>
        </div>
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={Package}
          title="Belum Ada Barang di Daftar Ini"
          description="Tambahkan barang pinjaman resepsionis (seperti Kabel HDMI, Charger Laptop, Pointer Presentasi) agar pemesan dapat memilihnya saat booking."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((item) => {
            const isBusy = busyId === item.id;
            const isActive = item.status === 'aktif';
            const borrowedNow = Number(item.borrowed_now_count || 0);
            const availableNow = Number(item.available_now_count ?? item.stok);
            const allInUse = isActive && availableNow <= 0;

            return (
              <div
                key={item.id}
                className={`flex flex-col justify-between rounded-3xl border bg-white p-5 shadow-soft transition hover:shadow-elevated dark:bg-navy-900 ${
                  !isActive
                    ? 'border-slate-200 opacity-75 dark:border-navy-800'
                    : allInUse
                    ? 'border-amber-300 ring-1 ring-amber-300/50 dark:border-amber-500/40'
                    : 'border-slate-200/90 dark:border-navy-800'
                }`}
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-slate-400">
                          {item.id}
                        </span>
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                          {item.kategori || 'Umum'}
                        </span>
                      </div>
                      <h3 className="mt-1 truncate text-base font-extrabold text-navy-950 dark:text-white">
                        {item.nama}
                      </h3>
                    </div>

                    {!isActive ? (
                      <span className="shrink-0 rounded-full bg-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:bg-navy-800 dark:text-slate-400">
                        Nonaktif
                      </span>
                    ) : allInUse ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                        <Lock className="h-3 w-3" /> Sedang Dipakai
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" /> Tersedia
                      </span>
                    )}
                  </div>

                  {item.deskripsi && (
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {item.deskripsi}
                    </p>
                  )}

                  {/* Ringkasan Stok */}
                  <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-50 p-3 text-xs dark:bg-navy-950/60">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-400">Total Stok</p>
                      <p className="tabular-nums mt-0.5 text-sm font-extrabold text-navy-950 dark:text-white">
                        {item.stok} unit
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-400">
                        Tersedia Saat Ini
                      </p>
                      <p
                        className={`tabular-nums mt-0.5 text-sm font-extrabold ${
                          availableNow > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {availableNow} / {item.stok} unit
                      </p>
                    </div>
                  </div>

                  {/* Pemakai Aktif Live */}
                  {borrowedNow > 0 && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3 text-xs dark:border-amber-500/30 dark:bg-amber-500/10">
                      <p className="flex items-center gap-1.5 font-extrabold text-amber-800 dark:text-amber-300">
                        <Users className="h-3.5 w-3.5" />
                        Sedang Dipakai Sekarang ({borrowedNow}):
                      </p>
                      <ul className="mt-1.5 space-y-1">
                        {(item.active_holders || []).map((h) => (
                          <li
                            key={h.booking_id}
                            className="text-[11px] font-semibold text-amber-950 dark:text-amber-100"
                          >
                            • {h.nama_pemesan} ({h.asal_instansi}) — {h.room_name} ({h.jam_mulai}–
                            {h.jam_selesai} WIB)
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Reservasi Mendatang */}
                  {(item.upcoming_reservations || []).length > 0 && (
                    <div className="rounded-2xl border border-sky-200/80 bg-sky-50/60 p-3 text-xs dark:border-sky-500/30 dark:bg-sky-500/10">
                      <p className="flex items-center gap-1.5 font-bold text-sky-800 dark:text-sky-300">
                        <Clock className="h-3.5 w-3.5" />
                        Jadwal Peminjaman Terdaftar:
                      </p>
                      <ul className="mt-1 space-y-0.5 text-[11px] text-sky-950 dark:text-sky-100">
                        {item.upcoming_reservations.slice(0, 3).map((u) => (
                          <li key={u.booking_id}>
                            • {formatTanggalId(u.tanggal, true)} {u.jam_mulai}–{u.jam_selesai} •{' '}
                            {u.nama_pemesan} ({u.room_name})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Tombol Aksi */}
                <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3.5 dark:border-navy-800">
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-navy-700 dark:text-slate-200 dark:hover:bg-navy-800"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleToggleStatus(item)}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition disabled:opacity-50 ${
                      isActive
                        ? 'bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300'
                        : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300'
                    }`}
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Power className="h-3.5 w-3.5" />
                    )}
                    {isActive ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    aria-label={`Hapus ${item.nama}`}
                    className="inline-flex items-center justify-center rounded-xl border border-rose-200 p-2 text-rose-600 transition hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400 dark:hover:bg-rose-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Tambah / Edit Barang */}
      <Modal
        open={modalOpen}
        onClose={saving ? undefined : () => setModalOpen(false)}
        title={form.id ? 'Edit Barang Resepsionis' : 'Tambah Barang Resepsionis Baru'}
        subtitle="Barang aktif otomatis tampil sebagai opsi peminjaman pada form booking."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Nama Barang <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={form.nama}
              onChange={(e) => setForm({ ...form, nama: e.target.value })}
              placeholder="Contoh: Kabel HDMI 5 Meter, Charger Type-C, Pointer Laser"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Kategori
              </label>
              <input
                type="text"
                list="item-category-suggestions"
                value={form.kategori}
                onChange={(e) => setForm({ ...form, kategori: e.target.value })}
                placeholder="Mis. Kabel & Adapter"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
              <datalist id="item-category-suggestions">
                {CATEGORY_SUGGESTIONS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Jumlah Unit / Stok <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min={1}
                max={99}
                required
                value={form.stok}
                onChange={(e) => setForm({ ...form, stok: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Set <strong>1</strong> agar tidak bisa dipinjam bersamaan oleh 2 orang.
              </p>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Deskripsi Singkat / Keterangan
            </label>
            <textarea
              rows={2}
              maxLength={300}
              value={form.deskripsi}
              onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
              placeholder="Contoh: Kabel HDMI untuk menghubungkan laptop ke Smart TV ruangan"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Status
            </label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            >
              <option value="aktif">Aktif (Tersedia untuk dipinjam)</option>
              <option value="nonaktif">Nonaktif (Disembunyikan)</option>
            </select>
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 dark:border-navy-700 dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {form.id ? 'Simpan Perubahan' : 'Tambahkan Barang'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Dialog Konfirmasi Hapus */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        variant="danger"
        title="Hapus Barang Resepsionis?"
        description={`Apakah Anda yakin ingin menghapus "${deleteTarget?.nama}" secara permanen dari daftar inventaris resepsionis?`}
        confirmLabel="Ya, Hapus Permanen"
      />
    </div>
  );
}
