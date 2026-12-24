import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Plus,
  Edit3,
  Power,
  Trash2,
  Upload,
  Users,
  Loader2,
  ExternalLink,
  HardDrive,
  CheckCircle2,
  AlertTriangle,
  X,
  Lock,
  ChevronLeft,
  ChevronRight,
  Star,
  GripVertical,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useLiveData } from '../../hooks/useLiveData';
import { useToast } from '../../contexts/ToastContext';
import { Modal } from '../../components/common/Modal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { Skeleton } from '../../components/common/Skeleton';
import { getRoomAccessMode, isAdminOnlyRoom } from '../../utils/roomAccess';

const EMPTY_FORM = {
  id: '',
  nama: '',
  deskripsi: '',
  kapasitas: 20,
  tipe_layout: 'Teater:30, Kelas:20, U-Shape:16',
  fasilitas: 'Proyektor HD, AC, WiFi Cepat, Whiteboard',
  gambar: '',
  aturan: 'Wajib menjaga kebersihan ruangan; Wajib melakukan checkout setelah selesai.',
  harga: 'Gratis',
  status: 'aktif',
  akses_booking: 'publik',
};

export function RoomsManagePage() {
  const { isSuperAdmin } = useAuth();
  const { apiConfigured, notifyLocalMutation } = useLiveData();
  const { toast } = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [dragIdx, setDragIdx] = useState(null);
  const [dragOverIdx, setDragOverIdx] = useState(null);

  const query = useQuery({
    queryKey: ['admin-bookings'],
    queryFn: () => api.getAdminBookings(),
    enabled: apiConfigured,
    staleTime: 1000 * 60 * 5,
    placeholderData: (prev) => prev,
  });

  const driveQuery = useQuery({
    queryKey: ['admin-drive-access'],
    queryFn: () => api.checkDriveAccess(),
    enabled: apiConfigured,
    staleTime: 1000 * 60 * 5,
    retry: 1,
  });

  const driveInfo = driveQuery.data;
  const driveFolderUrl =
    driveInfo?.folder_url ||
    'https://drive.google.com/drive/folders/1XGHrH5Eh6ZIpfBTDJwMrps10NduSJaxz?usp=drive_link';

  const rooms = query.data?.rooms || [];

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (room) => {
    setForm({
      id: room.id,
      nama: room.nama || '',
      deskripsi: room.deskripsi || '',
      kapasitas: room.kapasitas || 10,
      tipe_layout: room.tipe_layout || '',
      fasilitas: room.fasilitas || '',
      gambar: room.gambar || '',
      aturan: room.aturan || '',
      harga: room.harga || '',
      status: room.status || 'aktif',
      akses_booking: getRoomAccessMode(room),
    });
    setModalOpen(true);
  };

  const handleUploadDrive = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const oversized = files.find((f) => f.size > 4 * 1024 * 1024);
    if (oversized) {
      toast.error(`File "${oversized.name}" melebihi batas maksimal 4 MB.`);
      e.target.value = '';
      return;
    }

    setUploading(true);
    let uploadedCount = 0;
    try {
      const uploadedUrls = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setUploadProgress(`Mengunggah ${i + 1}/${files.length}: ${file.name}...`);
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
          form.nama || 'Ruangan'
        );
        uploadedUrls.push(res.url);
        uploadedCount++;
      }

      if (uploadedUrls.length > 0) {
        setForm((prev) => ({
          ...prev,
          gambar: prev.gambar
            ? `${prev.gambar}, ${uploadedUrls.join(', ')}`
            : uploadedUrls.join(', '),
        }));
        toast.success(
          `${uploadedCount} dokumentasi ruangan berhasil diunggah ke folder Google Drive resmi!`
        );
      }
    } catch (err) {
      toast.error(err.message || 'Gagal mengunggah gambar ke Google Drive.');
    } finally {
      setUploading(false);
      setUploadProgress('');
      e.target.value = '';
    }
  };

  const getImageList = (gambarStr = form.gambar) =>
    String(gambarStr || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const handleRemoveImageUrl = (idxToRemove) => {
    const list = getImageList();
    list.splice(idxToRemove, 1);
    setForm((prev) => ({ ...prev, gambar: list.join(', ') }));
  };

  const handleMoveImage = (fromIdx, toIdx) => {
    const list = getImageList();
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= list.length ||
      toIdx >= list.length
    ) {
      return;
    }
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    setForm((prev) => ({ ...prev, gambar: list.join(', ') }));
  };

  const handleSetCoverImage = (idx) => {
    if (idx <= 0) return;
    handleMoveImage(idx, 0);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.saveRoom({
        ...form,
        kapasitas: Number(form.kapasitas),
      });
      notifyLocalMutation(res.data_version);
      toast.success(form.id ? 'Data ruangan berhasil diperbarui.' : 'Ruangan baru berhasil ditambahkan.');
      setModalOpen(false);
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan ruangan.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (room) => {
    try {
      const res = await api.toggleRoomStatus(room.id);
      notifyLocalMutation(res.data_version);
      toast.info(`${room.nama} kini berstatus ${res.status}.`);
    } catch (err) {
      toast.error(err.message || 'Gagal mengubah status ruangan.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const res = await api.deleteRoom(deleteTarget.id);
      notifyLocalMutation(res.data_version);
      toast.success(`${deleteTarget.nama} dihapus permanen.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.message || 'Gagal menghapus ruangan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-violet-950 via-navy-900 to-emerald-900 p-5 text-white shadow-elevated sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-violet-400/25 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-400/20 px-3 py-1 text-[11px] font-bold text-violet-200">
              Katalog Ruangan &amp; Dokumentasi Drive
            </span>
            <h2 className="mt-1.5 text-xl font-extrabold text-white sm:text-2xl">
              Katalog &amp; Manajemen Ruangan
            </h2>
            <p className="mt-0.5 text-xs text-slate-200/85">
              Tambah, ubah detail fasilitas, unggah foto dokumentasi ke Google Drive, atau
              nonaktifkan ruangan.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 px-4 py-2.5 text-xs font-extrabold text-navy-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-105"
          >
            <Plus className="h-4 w-4" />
            Tambah Ruangan Baru
          </button>
        </div>
      </div>

      {/* Status Otorisasi Folder Google Drive Dokumentasi */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
          driveInfo && !driveInfo.authorized
            ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200'
            : 'border-emerald-200/80 bg-emerald-50/70 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div>
            <p className="flex items-center gap-1.5 font-bold">
              {driveQuery.isLoading ? (
                'Memeriksa otorisasi folder dokumentasi Google Drive...'
              ) : driveInfo?.authorized ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Google Drive Terotorisasi: Folder &ldquo;{driveInfo.folder_name}&rdquo;
                </>
              ) : driveInfo ? (
                <>
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  Otorisasi Google Drive Diperlukan
                </>
              ) : (
                'Penyimpanan Dokumentasi Ruangan Google Drive'
              )}
            </p>
            <p className="mt-0.5 text-[11px] opacity-85">
              {driveInfo && !driveInfo.authorized
                ? driveInfo.error
                : 'Setiap foto dokumentasi ruangan yang diunggah otomatis tersimpan ke folder Google Drive dokumentasi resmi RuangHub.'}
            </p>
          </div>
        </div>
        <a
          href={driveFolderUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-bold text-navy-900 shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-50 dark:bg-navy-900 dark:text-white dark:ring-navy-700"
        >
          Buka Folder Drive
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      {query.isLoading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-72 rounded-3xl" />
          ))}
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {rooms.map((room) => (
            <div
              key={room.id}
              className="flex flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-soft dark:border-navy-800 dark:bg-navy-900"
            >
              <div className="relative h-44 bg-slate-200 dark:bg-navy-800">
                <img
                  src={
                    room.gambar_list?.[0] ||
                    'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=900&q=80'
                  }
                  alt={room.nama}
                  className="h-full w-full object-cover"
                />
                <span
                  className={`absolute right-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${
                    room.status === 'aktif'
                      ? 'bg-emerald-500 text-white'
                      : 'bg-slate-800/90 text-slate-200'
                  }`}
                >
                  {room.status}
                </span>
                {isAdminOnlyRoom(room) && (
                  <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-amber-500/95 px-2.5 py-1 text-[11px] font-extrabold text-navy-950 shadow-sm">
                    <Lock className="h-3 w-3" />
                    Khusus Admin GA
                  </span>
                )}
              </div>

              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-extrabold text-navy-950 dark:text-white">
                    {room.nama}
                  </h3>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-navy-800 dark:text-slate-200">
                    <Users className="h-3.5 w-3.5 text-emerald-500" />
                    {room.kapasitas}
                  </span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                  {room.deskripsi}
                </p>
                <p className="mt-2 truncate text-[11px] font-medium text-slate-400">
                  Fasilitas: {room.fasilitas}
                </p>

                <div className="mt-auto flex items-center gap-2 border-t border-slate-100 pt-3.5 mt-4 dark:border-navy-800">
                  <button
                    type="button"
                    onClick={() => openEdit(room)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-navy-700 dark:text-slate-200 dark:hover:bg-navy-800"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(room)}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-amber-700 hover:bg-amber-50 dark:border-navy-700 dark:text-amber-400 dark:hover:bg-amber-500/10"
                    title={room.status === 'aktif' ? 'Nonaktifkan Ruangan' : 'Aktifkan Ruangan'}
                  >
                    <Power className="h-3.5 w-3.5" />
                    {room.status === 'aktif' ? 'Nonaktif' : 'Aktifkan'}
                  </button>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(room)}
                      title="Hapus Permanen"
                      className="rounded-xl border border-rose-200 p-2 text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Tambah / Edit Ruangan */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? `Edit ${form.nama}` : 'Tambah Ruangan Baru'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid gap-3.5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                Nama Ruangan *
              </label>
              <input
                type="text"
                required
                value={form.nama}
                onChange={(e) => setForm({ ...form, nama: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                Kapasitas Maks. *
              </label>
              <input
                type="number"
                min={1}
                required
                value={form.kapasitas}
                onChange={(e) => setForm({ ...form, kapasitas: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
              Deskripsi Ruangan
            </label>
            <textarea
              rows={3}
              value={form.deskripsi}
              onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                Susunan Layout &amp; Kapasitas (Format: Nama:Angka, pisah koma)
              </label>
              <input
                type="text"
                value={form.tipe_layout}
                onChange={(e) => setForm({ ...form, tipe_layout: e.target.value })}
                placeholder="Teater:100, Kelas:60, U-Shape:40"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                Biaya / Harga (opsional)
              </label>
              <input
                type="text"
                value={form.harga}
                onChange={(e) => setForm({ ...form, harga: e.target.value })}
                placeholder="Gratis / Rp 500.000 per sesi"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
              Fasilitas (pisahkan dengan koma)
            </label>
            <input
              type="text"
              value={form.fasilitas}
              onChange={(e) => setForm({ ...form, fasilitas: e.target.value })}
              placeholder="Proyektor 4K, AC Sentral, Sound System, WiFi Gigabit"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>

          {/* Upload File Dokumentasi / Foto Ruangan ke Google Drive (Tanpa Input Link Manual) */}
          <div className="space-y-3 rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/40 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-extrabold text-slate-800 dark:text-white">
                  Dokumentasi / Foto Ruangan (Upload File ke Google Drive)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pilih 1 atau banyak file JPG, PNG, atau WEBP (maks. 4 MB/foto). Otomatis masuk ke
                  folder Google Drive dokumentasi resmi.
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-navy-800 dark:bg-emerald-600 dark:hover:bg-emerald-500">
                {uploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {uploading ? uploadProgress || 'Mengunggah...' : 'Pilih & Upload Foto'}
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleUploadDrive}
                  disabled={uploading}
                  className="hidden"
                />
              </label>
            </div>

            {form.gambar ? (
              <div className="space-y-2.5">
                <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                  Seret (drag) foto atau gunakan tombol <strong>← / →</strong> untuk mengatur
                  urutan. Foto <strong>#1 Sampul</strong> otomatis tampil paling depan.
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {getImageList().map((url, idx, arr) => {
                    const isDragging = dragIdx === idx;
                    const isDragOver = dragOverIdx === idx && dragIdx !== null && dragIdx !== idx;
                    return (
                      <div
                        key={`${url}-${idx}`}
                        draggable
                        onDragStart={(e) => {
                          setDragIdx(idx);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', String(idx));
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverIdx !== idx) setDragOverIdx(idx);
                        }}
                        onDragLeave={() => {
                          if (dragOverIdx === idx) setDragOverIdx(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const from = dragIdx !== null ? dragIdx : Number(e.dataTransfer.getData('text/plain'));
                          if (!Number.isNaN(from)) {
                            handleMoveImage(from, idx);
                          }
                          setDragIdx(null);
                          setDragOverIdx(null);
                        }}
                        onDragEnd={() => {
                          setDragIdx(null);
                          setDragOverIdx(null);
                        }}
                        className={`group flex cursor-grab flex-col overflow-hidden rounded-xl border bg-white shadow-sm transition active:cursor-grabbing dark:bg-navy-900 ${
                          isDragOver
                            ? 'scale-[1.03] border-emerald-500 ring-2 ring-emerald-500/60'
                            : idx === 0
                            ? 'border-emerald-400 ring-1 ring-emerald-400/40 dark:border-emerald-500/60'
                            : 'border-slate-200 dark:border-navy-700'
                        } ${isDragging ? 'opacity-45' : 'opacity-100'}`}
                      >
                        <div className="relative aspect-[4/3] overflow-hidden bg-slate-100 dark:bg-navy-800">
                          <img
                            src={url}
                            alt={`Foto ${idx + 1}`}
                            draggable={false}
                            className="h-full w-full select-none object-cover"
                          />
                          <span
                            title="Seret untuk ubah urutan"
                            className="absolute left-1 top-1 inline-flex items-center gap-0.5 rounded-md bg-navy-950/75 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm"
                          >
                            <GripVertical className="h-3 w-3 opacity-80" />
                            {idx === 0 ? '#1 Sampul' : `#${idx + 1}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveImageUrl(idx)}
                            aria-label="Hapus foto dari daftar"
                            title="Hapus foto"
                            className="absolute right-1 top-1 rounded-full bg-navy-950/85 p-1 text-white opacity-95 transition hover:bg-rose-600"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>

                        {/* Kontrol Geser Urutan (Nyaman di HP & Desktop) */}
                        <div className="flex items-center justify-between gap-1 border-t border-slate-100 bg-slate-50/90 px-1.5 py-1 dark:border-navy-800 dark:bg-navy-950/80">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveImage(idx, idx - 1)}
                              title="Geser ke kiri"
                              aria-label="Geser foto ke kiri"
                              className="rounded-md border border-slate-200 bg-white p-1 text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-35 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200"
                            >
                              <ChevronLeft className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === arr.length - 1}
                              onClick={() => handleMoveImage(idx, idx + 1)}
                              title="Geser ke kanan"
                              aria-label="Geser foto ke kanan"
                              className="rounded-md border border-slate-200 bg-white p-1 text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-35 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200"
                            >
                              <ChevronRight className="h-3 w-3" />
                            </button>
                          </div>

                          {idx === 0 ? (
                            <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                              <Star className="h-2.5 w-2.5 fill-current" />
                              Utama
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSetCoverImage(idx)}
                              title="Jadikan foto sampul utama (#1)"
                              className="inline-flex items-center gap-0.5 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 transition hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                            >
                              <Star className="h-2.5 w-2.5" />
                              Sampul
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="rounded-xl bg-white/80 py-4 text-center text-[11px] font-medium text-slate-400 dark:bg-navy-900/60">
                Belum ada foto ruangan diunggah. Klik tombol &ldquo;Pilih &amp; Upload Foto&rdquo; di
                atas.
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
              Akses Pemesanan Ruangan
            </label>
            <select
              value={form.akses_booking || 'publik'}
              onChange={(e) => setForm({ ...form, akses_booking: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            >
              <option value="publik">Publik — Bisa dipesan semua pegawai &amp; Admin</option>
              <option value="admin_only">
                Khusus Internal — Terlihat di publik, hanya bisa dipesan Admin GA / Super Admin
              </option>
            </select>
          </div>

          <div>
            <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
              Aturan / Peringatan Ruangan (pisahkan tiap poin dengan titik koma ;)
            </label>
            <textarea
              rows={2}
              value={form.aturan}
              onChange={(e) => setForm({ ...form, aturan: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 dark:border-navy-700 dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Simpan Ruangan
            </button>
          </div>
        </form>
      </Modal>

      {/* Konfirmasi Hapus Permanen */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        variant="danger"
        title="Hapus Permanen Ruangan?"
        description={`Ruangan "${deleteTarget?.nama}" akan dihapus permanen dari Spreadsheet. Gunakan tombol Nonaktif jika hanya ingin menyembunyikannya sementara.`}
        confirmLabel="Hapus Permanen"
      />
    </div>
  );
}
