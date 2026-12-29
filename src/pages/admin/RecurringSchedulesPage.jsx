import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Repeat,
  Plus,
  Edit3,
  Power,
  Trash2,
  Clock,
  Coffee,
  Building2,
  User,
  Loader2,
  CalendarClock,
} from 'lucide-react';
import { api } from '../../services/api';
import { useLiveData } from '../../hooks/useLiveData';
import { useToast } from '../../contexts/ToastContext';
import { Modal } from '../../components/common/Modal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState } from '../../components/common/EmptyState';
import { Skeleton } from '../../components/common/Skeleton';
import { DAYS_ID } from '../../config/constants';
import { computeBlockUntil } from '../../utils/time';

// Urutan hari kerja (Senin -> Minggu) untuk tampilan rapi
const DAY_OPTIONS = [
  { value: 1, label: 'Senin', badge: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300' },
  { value: 2, label: 'Selasa', badge: 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-300' },
  { value: 3, label: 'Rabu', badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300' },
  { value: 4, label: 'Kamis', badge: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300' },
  { value: 5, label: 'Jumat', badge: 'bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-300' },
  { value: 6, label: 'Sabtu', badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300' },
  { value: 0, label: 'Minggu', badge: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300' },
];

const EMPTY_FORM = {
  id: '',
  room_id: '',
  hari: 2, // Default Selasa sesuai contoh umum
  jam_mulai: '09:00',
  jam_selesai: '11:00',
  judul_kegiatan: '',
  asal_instansi: '',
  penanggung_jawab: '',
  pesan_ob: '',
  status: 'aktif',
};

export function RecurringSchedulesPage() {
  const { apiConfigured, notifyLocalMutation } = useLiveData();
  const { toast } = useToast();

  const [dayFilter, setDayFilter] = useState('');
  const [roomFilter, setRoomFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const query = useQuery({
    queryKey: ['admin-recurring'],
    queryFn: () => api.getRecurringSchedules(),
    enabled: apiConfigured,
    staleTime: 1000 * 60 * 5,
    placeholderData: (prev) => prev,
  });

  const schedules = query.data?.schedules || [];
  const rooms = (query.data?.rooms || []).filter((r) => r.status === 'aktif');
  const settings = query.data?.settings || {};
  const toleransi = Number(settings.durasi_toleransi_menit || 30);
  const jamTutup = settings.jam_tutup || '21:00';

  const filtered = useMemo(() => {
    return schedules.filter((s) => {
      if (dayFilter !== '' && Number(s.hari) !== Number(dayFilter)) return false;
      if (roomFilter && s.room_id !== roomFilter) return false;
      return true;
    });
  }, [schedules, dayFilter, roomFilter]);

  const openCreate = () => {
    setForm({
      ...EMPTY_FORM,
      room_id: rooms[0]?.id || '',
    });
    setModalOpen(true);
  };

  const openEdit = (item) => {
    setForm({
      id: item.id,
      room_id: item.room_id,
      hari: Number(item.hari),
      jam_mulai: item.jam_mulai,
      jam_selesai: item.jam_selesai,
      judul_kegiatan: item.judul_kegiatan || '',
      asal_instansi: item.asal_instansi || '',
      penanggung_jawab: item.penanggung_jawab || '',
      pesan_ob: item.pesan_ob || '',
      status: item.status || 'aktif',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.room_id) {
      toast.error('Pilih ruangan terlebih dahulu.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.saveRecurringSchedule({
        ...form,
        hari: Number(form.hari),
      });
      notifyLocalMutation(res.data_version);
      toast.success(
        form.id
          ? 'Jadwal tetap berhasil diperbarui.'
          : `Jadwal tetap setiap hari ${DAYS_ID[Number(form.hari)]} berhasil ditambahkan!`
      );
      setModalOpen(false);
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan jadwal tetap.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (item) => {
    try {
      const res = await api.toggleRecurringSchedule(item.id);
      notifyLocalMutation(res.data_version);
      toast.info(`Jadwal "${item.judul_kegiatan}" kini ${res.status}.`);
    } catch (err) {
      toast.error(err.message || 'Gagal mengubah status jadwal tetap.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const res = await api.deleteRecurringSchedule(deleteTarget.id);
      notifyLocalMutation(res.data_version);
      toast.success(`Jadwal tetap "${deleteTarget.judul_kegiatan}" dihapus.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.message || 'Gagal menghapus jadwal tetap.');
    } finally {
      setSaving(false);
    }
  };

  const blockUntilPreview = computeBlockUntil(form.jam_selesai, toleransi, jamTutup);
  const getDayBadge = (dayNum) =>
    DAY_OPTIONS.find((d) => d.value === Number(dayNum))?.badge ||
    'bg-violet-100 text-violet-800';

  return (
    <div className="space-y-6">
      {/* Banner Header Berwarna */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-violet-950 via-indigo-900 to-navy-950 p-5 text-white shadow-elevated sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-violet-400/25 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-400/20 px-3 py-1 text-[11px] font-bold text-violet-200">
              <Repeat className="h-3.5 w-3.5" /> Khusus Super Admin • Blokir Otomatis Mingguan
            </span>
            <h2 className="mt-1.5 text-xl font-extrabold text-white sm:text-2xl">
              Jadwal Tetap / Rutin Ruangan
            </h2>
            <p className="mt-0.5 max-w-2xl text-xs text-slate-200/85">
              Atur jadwal rutin berulang setiap minggu (misal setiap hari Selasa di jam tertentu).
              Slot yang aktif otomatis memblokir pemesanan publik &amp; muncul di kalender ketersediaan.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 px-4 py-2.5 text-xs font-extrabold text-navy-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-105"
          >
            <Plus className="h-4 w-4" />
            Tambah Jadwal Tetap
          </button>
        </div>
      </div>

      {/* Filter Hari & Ruangan */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-violet-200/70 bg-white/95 p-3.5 shadow-soft dark:border-navy-800 dark:bg-navy-900">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setDayFilter('')}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              dayFilter === ''
                ? 'bg-violet-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-navy-800 dark:text-slate-300'
            }`}
          >
            Semua Hari
          </button>
          {DAY_OPTIONS.map((d) => (
            <button
              key={d.value}
              type="button"
              onClick={() => setDayFilter(String(d.value))}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                dayFilter === String(d.value)
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-navy-800 dark:text-slate-300'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        <select
          value={roomFilter}
          onChange={(e) => setRoomFilter(e.target.value)}
          className="ml-auto rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-navy-700 dark:bg-navy-950 dark:text-slate-200"
        >
          <option value="">Semua Ruangan</option>
          {(query.data?.rooms || []).map((r) => (
            <option key={r.id} value={r.id}>
              {r.nama}
            </option>
          ))}
        </select>
      </div>

      {/* Daftar Kartu Jadwal Tetap */}
      {query.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-48 rounded-3xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="Belum Ada Jadwal Tetap"
          description="Klik 'Tambah Jadwal Tetap' untuk menjadwalkan pemakaian rutin mingguan (contoh: setiap hari Selasa pukul 09:00–11:00 WIB)."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-violet-700"
            >
              <Plus className="h-4 w-4" /> Tambah Jadwal Tetap Pertama
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <div
              key={item.id}
              className={`flex flex-col overflow-hidden rounded-3xl border bg-white shadow-soft transition hover:-translate-y-0.5 dark:bg-navy-900 ${
                item.status === 'aktif'
                  ? 'border-violet-200/80 dark:border-violet-500/30'
                  : 'border-slate-200 opacity-70 dark:border-navy-800'
              }`}
            >
              <div className="flex items-center justify-between border-b border-violet-100 bg-gradient-to-r from-violet-50 via-indigo-50/60 to-white px-5 py-3.5 dark:border-navy-800 dark:from-violet-500/15 dark:via-indigo-500/10 dark:to-navy-900">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold ${getDayBadge(
                    item.hari
                  )}`}
                >
                  <Repeat className="h-3 w-3" />
                  Setiap {DAYS_ID[Number(item.hari)]}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                    item.status === 'aktif'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                      : 'bg-slate-200 text-slate-600 dark:bg-navy-800 dark:text-slate-400'
                  }`}
                >
                  {item.status}
                </span>
              </div>

              <div className="flex flex-1 flex-col p-5">
                <h3 className="text-base font-extrabold text-navy-950 dark:text-white">
                  {item.judul_kegiatan}
                </h3>
                <p className="mt-1 flex items-center gap-1.5 text-xs font-bold text-violet-700 dark:text-violet-300">
                  <Building2 className="h-3.5 w-3.5 shrink-0" />
                  {item.room_name}
                </p>

                <div className="mt-3 rounded-2xl bg-slate-50 p-3 text-xs dark:bg-navy-950/70">
                  <p className="tabular-nums flex items-center gap-1.5 font-extrabold text-navy-950 dark:text-white">
                    <Clock className="h-3.5 w-3.5 text-emerald-500" />
                    {item.jam_mulai} – {item.jam_selesai} WIB
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Blokir otomatis + toleransi hingga <strong>{item.jam_blokir_sampai} WIB</strong>
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <User className="h-3 w-3" /> {item.penanggung_jawab || '-'}
                  </span>
                  <span>• {item.asal_instansi || 'Internal'}</span>
                </div>

                {item.pesan_ob && (
                  <div className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                    <p className="flex items-center gap-1 font-extrabold text-amber-800 dark:text-amber-300">
                      <Coffee className="h-3 w-3" />
                      Pesan untuk TKC:
                    </p>
                    <p className="mt-0.5 line-clamp-2 whitespace-pre-line">{item.pesan_ob}</p>
                  </div>
                )}

                <div className="mt-auto flex items-center gap-2 border-t border-slate-100 pt-3.5 mt-4 dark:border-navy-800">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-navy-700 dark:text-slate-200 dark:hover:bg-navy-800"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggle(item)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-amber-700 hover:bg-amber-50 dark:border-navy-700 dark:text-amber-400 dark:hover:bg-amber-500/10"
                  >
                    <Power className="h-3.5 w-3.5" />
                    {item.status === 'aktif' ? 'Nonaktif' : 'Aktifkan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    title="Hapus Jadwal Tetap"
                    className="rounded-xl border border-rose-200 p-2 text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Tambah / Edit Jadwal Tetap */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Edit Jadwal Tetap Mingguan' : 'Tambah Jadwal Tetap Mingguan'}
        subtitle="Otomatis memblokir slot ruangan di hari & jam yang dipilih setiap minggu."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                Ruangan *
              </label>
              <select
                required
                value={form.room_id}
                onChange={(e) => setForm({ ...form, room_id: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              >
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nama}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                Setiap Hari *
              </label>
              <select
                required
                value={form.hari}
                onChange={(e) => setForm({ ...form, hari: Number(e.target.value) })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              >
                {DAY_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    Setiap {d.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                Jam Mulai (WIB) *
              </label>
              <input
                type="time"
                required
                value={form.jam_mulai}
                onChange={(e) => setForm({ ...form, jam_mulai: e.target.value })}
                className="tabular-nums w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white dark:[color-scheme:dark]"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                Jam Selesai (WIB) *
              </label>
              <input
                type="time"
                required
                value={form.jam_selesai}
                onChange={(e) => setForm({ ...form, jam_selesai: e.target.value })}
                className="tabular-nums w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white dark:[color-scheme:dark]"
              />
            </div>
          </div>

          <p className="rounded-xl bg-violet-50 px-3.5 py-2.5 text-xs text-violet-900 dark:bg-violet-500/15 dark:text-violet-200">
            Setiap hari <strong>{DAYS_ID[Number(form.hari)]}</strong>, ruangan akan otomatis
            diblokir pukul <strong>{form.jam_mulai} – {form.jam_selesai} WIB</strong> (termasuk
            masa toleransi {toleransi} menit hingga <strong>{blockUntilPreview} WIB</strong>).
          </p>

          <div>
            <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
              Judul Kegiatan / Keperluan *
            </label>
            <input
              type="text"
              required
              value={form.judul_kegiatan}
              onChange={(e) => setForm({ ...form, judul_kegiatan: e.target.value })}
              placeholder="Contoh: Rapat Rutin Mingguan Manajemen"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                Asal / Divisi / Instansi
              </label>
              <input
                type="text"
                value={form.asal_instansi}
                onChange={(e) => setForm({ ...form, asal_instansi: e.target.value })}
                placeholder="Contoh: General Affair / Direksi"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                Penanggung Jawab (PIC)
              </label>
              <input
                type="text"
                value={form.penanggung_jawab}
                onChange={(e) => setForm({ ...form, penanggung_jawab: e.target.value })}
                placeholder="Nama PIC / Koordinator"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3.5 dark:border-amber-500/25 dark:bg-amber-500/10">
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200">
              <Coffee className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              Pesan untuk TKC / Kebutuhan Ruangan{' '}
              <span className="font-normal text-amber-700/80 dark:text-amber-300/75">
                (opsional)
              </span>
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={form.pesan_ob}
              onChange={(e) => setForm({ ...form, pesan_ob: e.target.value })}
              placeholder="Contoh: Siapkan 15 air mineral, kopi & teh, nyalakan AC & TV 15 menit sebelum mulai"
              className="w-full rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
            <p className="mt-1 text-[11px] text-amber-800/85 dark:text-amber-300/80">
              Otomatis diteruskan ke panel <strong>Persiapan TKC</strong> setiap hari jadwal ini berlangsung.
            </p>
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
              className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-violet-700 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Simpan Jadwal Tetap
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
        title="Hapus Jadwal Tetap?"
        description={`Jadwal rutin "${deleteTarget?.judul_kegiatan}" (setiap ${
          DAYS_ID[Number(deleteTarget?.hari)]
        } ${deleteTarget?.jam_mulai}–${deleteTarget?.jam_selesai} WIB) akan dihapus dan slot kembali terbuka untuk pemesanan.`}
        confirmLabel="Ya, Hapus Jadwal"
      />
    </div>
  );
}
