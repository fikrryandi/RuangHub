import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Coffee,
  ExternalLink,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  MessageSquareText,
  Package,
  Phone,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { api } from '../../services/api';
import { useLiveData } from '../../hooks/useLiveData';
import { useToast } from '../../contexts/ToastContext';
import { OB_STATUS } from '../../config/constants';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';
import { EmptyState } from '../../components/common/EmptyState';
import { formatIsoWib, formatTanggalId, getWibParts } from '../../utils/time';
import { parseBorrowedItems } from '../../utils/items';

const TKC_DRIVE_FOLDER_URL =
  'https://drive.google.com/drive/folders/1McPiw7TGnDzXNiB9sRyPvOrvCYPX6any?usp=sharing';

/**
 * Kompresi ringan di sisi klien (maks. lebar/tinggi 1600px, JPEG 0.82)
 * agar foto kamera HP tetap tajam, cepat diunggah, dan selalu di bawah batas 4 MB.
 */
function prepareTkcImageForUpload(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new window.Image();
      img.onerror = () => {
        resolve({
          base64: dataUrl,
          mimeType: file.type || 'image/jpeg',
          fileName: file.name || 'dokumentasi_tkc.jpg',
        });
      };
      img.onload = () => {
        const MAX_DIM = 1600;
        let { width, height } = img;
        if (width <= MAX_DIM && height <= MAX_DIM && file.size <= 1.8 * 1024 * 1024) {
          resolve({
            base64: dataUrl,
            mimeType: file.type || 'image/jpeg',
            fileName: file.name || 'dokumentasi_tkc.jpg',
          });
          return;
        }
        const ratio = Math.min(MAX_DIM / width, MAX_DIM / height, 1);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.82);
        const baseName = (file.name || 'dokumentasi_tkc').replace(/\.[^.]+$/, '');
        resolve({
          base64: compressed,
          mimeType: 'image/jpeg',
          fileName: `${baseName}.jpg`,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

const QUICK_OB_NOTES = [
  'Ruangan bersih, rapi, & siap pakai',
  'AC & proyektor sudah dinyalakan',
  'Air mineral, kopi & teh sudah disiapkan',
  'Layout kursi & mic wireless siap',
];

export function ObTasksPage() {
  const { apiConfigured, getSyncedNow, notifyLocalMutation } = useLiveData();
  const { toast } = useToast();

  const todayStr = getWibParts(getSyncedNow()).dateStr;

  const [tab, setTab] = useState('active'); // active | belum | proses | siap | selesai
  const [search, setSearch] = useState('');
  const [roomFilter, setRoomFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');

  const [busyId, setBusyId] = useState('');
  const [noteModal, setNoteModal] = useState(null); // { task, targetStatus }
  const [catatanOb, setCatatanOb] = useState('');
  const [fotoObList, setFotoObList] = useState([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingModal, setSavingModal] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState('');
  const photoInputRef = useRef(null);

  const query = useQuery({
    queryKey: ['ob-tasks'],
    queryFn: () => api.getObTasks(),
    enabled: apiConfigured,
    staleTime: 1000 * 60 * 5,
    placeholderData: (prev) => prev,
  });

  const tasks = query.data?.tasks || [];
  const rooms = query.data?.rooms || [];
  const stats = query.data?.stats || {
    belum: 0,
    proses: 0,
    siap: 0,
    today: 0,
    total_active: 0,
  };

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      const isFinished = t.status === 'selesai';
      if (tab === 'active' && isFinished) return false;
      if (tab === 'selesai' && !isFinished) return false;
      if (tab === 'belum' && (isFinished || t.status_ob !== 'belum')) return false;
      if (tab === 'proses' && (isFinished || t.status_ob !== 'proses')) return false;
      if (tab === 'siap' && (isFinished || t.status_ob !== 'siap')) return false;

      if (roomFilter !== 'all' && t.room_id !== roomFilter) return false;
      if (dateFilter && t.tanggal !== dateFilter) return false;
      if (q) {
        const hay = `${t.kode_booking} ${t.room_name} ${t.nama_pemesan} ${t.asal_instansi} ${t.keperluan} ${t.pesan_ob || ''} ${t.catatan_ob || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, tab, roomFilter, dateFilter, search]);

  const handleQuickStatus = async (task, nextStatus) => {
    setBusyId(task.id);
    try {
      const res = await api.updateObStatus(task.id, nextStatus, task.catatan_ob || '');
      notifyLocalMutation(res.data_version);
      toast.success(res.message || 'Status persiapan TKC diperbarui.');
    } catch (err) {
      toast.error(err.message || 'Gagal memperbarui status TKC.');
    } finally {
      setBusyId('');
    }
  };

  const openNoteModal = (task, targetStatus) => {
    setCatatanOb(task.catatan_ob || '');
    const existingPhotos = Array.isArray(task.foto_ob_list)
      ? task.foto_ob_list
      : String(task.foto_ob || '')
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s.startsWith('http'));
    setFotoObList(existingPhotos);
    setNoteModal({ task, targetStatus });
  };

  const handleUploadTkcPhotos = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length || !noteModal) return;

    setUploadingPhoto(true);
    let uploadedCount = 0;
    try {
      for (const file of files) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
          toast.error(`File "${file.name}" bukan gambar JPG/PNG/WEBP.`);
          continue;
        }
        const prepared = await prepareTkcImageForUpload(file);
        const label = `${noteModal.task.room_name || 'Ruangan'}_${noteModal.task.kode_booking || ''}`;
        const res = await api.uploadTkcImage(
          prepared.base64,
          prepared.fileName,
          prepared.mimeType,
          label
        );
        if (res.url) {
          setFotoObList((prev) => [...prev, res.url]);
          uploadedCount += 1;
        }
      }
      if (uploadedCount > 0) {
        toast.success(`${uploadedCount} foto dokumentasi TKC berhasil diunggah ke Google Drive!`);
      }
    } catch (err) {
      toast.error(err.message || 'Gagal mengunggah foto dokumentasi TKC ke Google Drive.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = (idx) => {
    setFotoObList((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmitNoteModal = async (e) => {
    e.preventDefault();
    if (!noteModal || uploadingPhoto) return;
    setSavingModal(true);
    try {
      const res = await api.updateObStatus(
        noteModal.task.id,
        noteModal.targetStatus,
        catatanOb.trim(),
        fotoObList.join(', ')
      );
      notifyLocalMutation(res.data_version);
      toast.success(res.message || 'Status persiapan & dokumentasi TKC tersimpan!');
      setNoteModal(null);
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan status persiapan TKC.');
    } finally {
      setSavingModal(false);
    }
  };

  const appendQuickNote = (snippet) => {
    setCatatanOb((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return snippet;
      if (trimmed.toLowerCase().includes(snippet.toLowerCase())) return prev;
      return `${trimmed}; ${snippet}`;
    });
  };

  const kpiCards = [
    {
      key: 'belum',
      label: 'Belum Disiapkan',
      value: stats.belum,
      hint: 'Baru di-ACC admin',
      gradient: 'from-amber-500 via-orange-500 to-amber-600',
      icon: Coffee,
      onClick: () => setTab('belum'),
    },
    {
      key: 'proses',
      label: 'Sedang Disiapkan',
      value: stats.proses,
      hint: 'Sedang dikerjakan TKC',
      gradient: 'from-sky-500 via-blue-600 to-indigo-600',
      icon: Wrench,
      onClick: () => setTab('proses'),
    },
    {
      key: 'siap',
      label: 'Sudah Siap Pakai',
      value: stats.siap,
      hint: 'Siap digunakan pemesan',
      gradient: 'from-emerald-500 via-teal-600 to-emerald-700',
      icon: CheckCircle2,
      onClick: () => setTab('siap'),
    },
    {
      key: 'today',
      label: 'Jadwal Hari Ini',
      value: stats.today,
      hint: 'Booking ACC hari ini',
      gradient: 'from-violet-600 via-purple-600 to-fuchsia-600',
      icon: Calendar,
      onClick: () => {
        setTab('active');
        setDateFilter((prev) => (prev === todayStr ? '' : todayStr));
      },
    },
  ];

  return (
    <div className="space-y-6">
      {/* Banner Header Berwarna */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-navy-950 via-teal-950 to-emerald-900 p-5 text-white shadow-elevated sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-emerald-400/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-10 left-1/3 h-40 w-40 rounded-full bg-gold-400/20 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/20 px-3 py-1 text-[11px] font-bold text-emerald-200">
              <Sparkles className="h-3.5 w-3.5" />
              Panel Tim TKC • Update Otomatis Realtime
            </span>
            <h2 className="mt-2 text-2xl font-extrabold text-white sm:text-3xl">
              Tugas Persiapan Ruangan
            </h2>
            <p className="mt-1 max-w-2xl text-xs text-slate-200/90 sm:text-sm">
              Setiap booking yang sudah disetujui (ACC) oleh Admin langsung masuk otomatis ke daftar
              ini lengkap dengan pesan kebutuhan dari pemesan.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={TKC_DRIVE_FOLDER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-xs font-bold text-white backdrop-blur transition hover:bg-white/20"
            >
              <FolderOpen className="h-4 w-4 text-gold-300" />
              Folder Drive Dokumentasi TKC
              <ExternalLink className="h-3.5 w-3.5 opacity-80" />
            </a>
            <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-right backdrop-blur">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
                Total Tugas Aktif
              </p>
              <p className="tabular-nums text-3xl font-extrabold text-white">
                {stats.total_active}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 4 KPI Cards Berwarna */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.key}
              type="button"
              onClick={card.onClick}
              className={`group relative overflow-hidden rounded-3xl bg-gradient-to-br ${card.gradient} p-5 text-left text-white shadow-soft transition hover:-translate-y-0.5 hover:shadow-elevated`}
            >
              <div className="pointer-events-none absolute -right-4 -top-4 h-24 w-24 rounded-full bg-white/15 blur-xl transition group-hover:scale-125" />
              <div className="relative flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-white/85">
                    {card.label}
                  </p>
                  <p className="tabular-nums mt-2 text-3xl font-extrabold">{card.value}</p>
                  <p className="mt-1 text-[11px] text-white/85">{card.hint}</p>
                </div>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur">
                  <Icon className="h-5 w-5 text-white" />
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filter & Pencarian */}
      <div className="space-y-3 rounded-3xl border border-slate-200/90 bg-white p-4 shadow-soft dark:border-navy-800 dark:bg-navy-900 sm:p-5">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'active', label: `Semua Aktif (${stats.total_active})` },
            { id: 'belum', label: `Belum Disiapkan (${stats.belum})` },
            { id: 'proses', label: `Sedang Disiapkan (${stats.proses})` },
            { id: 'siap', label: `Sudah Siap (${stats.siap})` },
            { id: 'selesai', label: 'Riwayat Selesai' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                tab === item.id
                  ? 'bg-navy-900 text-white shadow-sm dark:bg-emerald-600'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-navy-800 dark:text-slate-300 dark:hover:bg-navy-700'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari ruangan, nama pemesan, instansi, atau isi pesan TKC..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
          </div>
          <select
            value={roomFilter}
            onChange={(e) => setRoomFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
          >
            <option value="all">Semua Ruangan</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nama}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
          />
        </div>
      </div>

      {/* Daftar Kartu Tugas OB */}
      {query.isLoading ? (
        <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white py-16 dark:border-navy-800 dark:bg-navy-900">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
          <span className="ml-2.5 text-sm font-semibold text-slate-500">
            Memuat daftar tugas persiapan ruangan...
          </span>
        </div>
      ) : filteredTasks.length === 0 ? (
        <EmptyState
          title="Belum Ada Tugas di Filter Ini"
          description="Saat Admin menyetujui (ACC) booking baru, tugas persiapan akan otomatis muncul di sini secara realtime."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filteredTasks.map((task) => {
            const obCfg = OB_STATUS[task.status_ob] || OB_STATUS.belum;
            const isToday = task.tanggal === todayStr;
            const isBusy = busyId === task.id;
            const isFinished = task.status === 'selesai';

            const borderAccent =
              task.status_ob === 'siap'
                ? 'border-l-emerald-500'
                : task.status_ob === 'proses'
                ? 'border-l-sky-500'
                : 'border-l-amber-500';

            return (
              <article
                key={task.id}
                className={`flex flex-col justify-between rounded-3xl border border-l-4 border-slate-200/90 ${borderAccent} bg-white p-5 shadow-soft transition hover:shadow-elevated dark:border-navy-800 dark:bg-navy-900`}
              >
                <div className="space-y-4">
                  {/* Baris Status */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-400">
                        {task.kode_booking}
                      </span>
                      {isToday && (
                        <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                          Hari Ini
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={task.status} isOverdue={task.is_overdue} />
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${obCfg.badgeClass}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${obCfg.dotClass}`} />
                        {obCfg.shortLabel}
                      </span>
                    </div>
                  </div>

                  {/* Info Ruangan & Jadwal */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-navy-800">
                    <div>
                      <h3 className="flex items-center gap-2 text-lg font-extrabold text-navy-950 dark:text-white">
                        <Building2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                        {task.room_name}
                      </h3>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                          {formatTanggalId(task.tanggal, true)}
                        </span>
                        <span className="tabular-nums inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400">
                          <Clock className="h-3.5 w-3.5" />
                          {task.jam_mulai} – {task.jam_selesai} WIB
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Detail Pemesan */}
                  <div className="grid gap-2 text-xs sm:grid-cols-2">
                    <div className="rounded-2xl bg-slate-50 p-3 dark:bg-navy-950/60">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Pemesan &amp; Instansi
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-navy-950 dark:text-white">
                        {task.nama_pemesan}
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">{task.asal_instansi}</p>
                      {task.no_hp && (
                        <p className="mt-1 inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                          <Phone className="h-3 w-3" /> {task.no_hp}
                        </p>
                      )}
                    </div>
                    <div className="rounded-2xl bg-slate-50 p-3 dark:bg-navy-950/60">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Acara &amp; Jumlah Peserta
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-navy-950 dark:text-white">
                        {task.keperluan}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5 text-slate-400" />
                          {Number(task.tambahan_orang || 0) > 0
                            ? `${Number(task.jumlah_orang) + Number(task.tambahan_orang)} orang (${task.jumlah_orang} standar)`
                            : `${task.jumlah_orang} orang`}
                        </span>
                        {Number(task.tambahan_orang || 0) > 0 && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                            +{Number(task.tambahan_orang)} tambahan kursi/org
                          </span>
                        )}
                      </p>
                      {task.keterangan && (
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                          {task.keterangan}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Kotak Pesan untuk OB (Paling Menonjol) */}
                  {task.pesan_ob ? (
                    <div className="rounded-2xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 to-orange-50/70 p-4 dark:border-amber-500/40 dark:from-amber-500/15 dark:to-orange-500/10">
                      <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                        <Coffee className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                        Pesan / Kebutuhan dari Pemesan
                      </p>
                      <p className="mt-1.5 whitespace-pre-line text-sm font-semibold leading-relaxed text-amber-950 dark:text-amber-100">
                        {task.pesan_ob}
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-500 dark:border-navy-700 dark:bg-navy-950/40 dark:text-slate-400">
                      Tidak ada pesan khusus — siapkan standar ruangan (kebersihan, AC, meja &amp;
                      kursi untuk {task.jumlah_orang} orang).
                    </div>
                  )}

                  {/* Barang Resepsionis yang Dipinjam */}
                  {parseBorrowedItems(task.barang_pinjam).length > 0 && (
                    <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/70 px-3.5 py-2.5 text-xs dark:border-indigo-500/30 dark:bg-indigo-500/10">
                      <p className="flex items-center gap-1.5 font-extrabold text-indigo-800 dark:text-indigo-300">
                        <Package className="h-3.5 w-3.5" />
                        Barang Pinjaman Resepsionis:
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {parseBorrowedItems(task.barang_pinjam).map((it) => (
                          <span
                            key={it.id}
                            className="rounded-lg bg-white px-2 py-0.5 text-[11px] font-bold text-indigo-800 ring-1 ring-indigo-200 dark:bg-navy-900 dark:text-indigo-200 dark:ring-indigo-500/40"
                          >
                            {it.nama}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Catatan & Foto Dokumentasi OB bila sudah diisi */}
                  {(task.catatan_ob || task.ob_updated_by || (task.foto_ob_list || []).length > 0) && (
                    <div className="space-y-2.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-3 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                      {task.catatan_ob && (
                        <p className="font-semibold">
                          <span className="font-extrabold">Catatan TKC:</span> {task.catatan_ob}
                        </p>
                      )}
                      {(task.foto_ob_list || []).length > 0 && (
                        <div>
                          <p className="mb-1.5 flex items-center gap-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                            <ImageIcon className="h-3.5 w-3.5" />
                            Foto Dokumentasi Persiapan ({task.foto_ob_list.length})
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {task.foto_ob_list.map((url, idx) => (
                              <button
                                key={`${task.id}-foto-${idx}`}
                                type="button"
                                onClick={() => setLightboxUrl(url)}
                                className="group relative h-16 w-20 overflow-hidden rounded-xl border border-emerald-300 bg-white shadow-xs transition hover:scale-105 dark:border-emerald-500/40"
                                title="Klik untuk perbesar foto dokumentasi"
                              >
                                <img
                                  src={url}
                                  alt={`Dokumentasi TKC ${idx + 1}`}
                                  className="h-full w-full object-cover"
                                  loading="lazy"
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {task.ob_updated_by && (
                        <p className="text-[11px] text-emerald-700/85 dark:text-emerald-300/80">
                          Diperbarui oleh {task.ob_updated_by}
                          {task.ob_updated_at ? ` • ${formatIsoWib(task.ob_updated_at)}` : ''}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Tombol Aksi Besar untuk OB */}
                {!isFinished && (
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-navy-800">
                    {task.status_ob === 'belum' && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleQuickStatus(task, 'proses')}
                          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-50 sm:text-sm"
                        >
                          {isBusy ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Play className="h-4 w-4" />
                          )}
                          Mulai Siapkan
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openNoteModal(task, 'siap')}
                          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50 sm:text-sm"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Tandai Sudah Siap
                        </button>
                      </>
                    )}

                    {task.status_ob === 'proses' && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openNoteModal(task, 'siap')}
                          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50 sm:text-sm"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Tandai Sudah Siap ✓
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleQuickStatus(task, 'belum')}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-3 text-xs font-bold text-slate-600 transition hover:bg-slate-50 dark:border-navy-700 dark:text-slate-300 dark:hover:bg-navy-800"
                          title="Kembalikan ke Belum Disiapkan"
                        >
                          <RotateCcw className="h-4 w-4" />
                          Reset
                        </button>
                      </>
                    )}

                    {task.status_ob === 'siap' && (
                      <>
                        <div className="flex flex-1 items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-extrabold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          Ruangan Sudah Siap Digunakan
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openNoteModal(task, 'siap')}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-navy-700 dark:text-slate-200 dark:hover:bg-navy-800"
                        >
                          <Camera className="h-4 w-4 text-emerald-600" />
                          Ubah Catatan / Foto
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleQuickStatus(task, 'proses')}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-navy-700 dark:text-slate-300 dark:hover:bg-navy-800"
                          title="Ubah kembali ke Sedang Disiapkan"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Konfirmasi, Catatan & Upload Foto Dokumentasi TKC */}
      <Modal
        open={Boolean(noteModal)}
        onClose={savingModal || uploadingPhoto ? undefined : () => setNoteModal(null)}
        title="Konfirmasi Ruangan Sudah Siap"
        subtitle={
          noteModal
            ? `${noteModal.task.room_name} • ${noteModal.task.nama_pemesan} (${noteModal.task.jam_mulai}–${noteModal.task.jam_selesai} WIB)`
            : ''
        }
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSubmitNoteModal} className="space-y-4">
          {noteModal?.task?.pesan_ob && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
              <p className="font-bold text-amber-800 dark:text-amber-300">Permintaan Pemesan:</p>
              <p className="mt-1 whitespace-pre-line">{noteModal.task.pesan_ob}</p>
            </div>
          )}

          {/* Upload Foto Dokumentasi Persiapan ke Google Drive TKC */}
          <div className="rounded-2xl border border-emerald-200/90 bg-emerald-50/40 p-3.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-emerald-950 dark:text-emerald-200">
                <Camera className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Foto Dokumentasi Persiapan TKC
              </label>
              <a
                href={TKC_DRIVE_FOLDER_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline dark:text-emerald-300"
              >
                Folder Drive TKC
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
              Unggah foto hasil persiapan ruangan / hidangan. Foto otomatis tersimpan di folder
              Google Drive dokumentasi TKC.
            </p>

            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={handleUploadTkcPhotos}
              className="hidden"
            />

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={uploadingPhoto || savingModal}
                onClick={() => photoInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-navy-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {uploadingPhoto ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Mengunggah ke Drive...
                  </>
                ) : (
                  <>
                    <Upload className="h-3.5 w-3.5" />
                    Pilih / Ambil Foto Dokumentasi
                  </>
                )}
              </button>
              {fotoObList.length > 0 && (
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  {fotoObList.length} foto terunggah
                </span>
              )}
            </div>

            {fotoObList.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {fotoObList.map((url, idx) => (
                  <div
                    key={`${url}-${idx}`}
                    className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-emerald-200 bg-white dark:border-navy-700"
                  >
                    <img
                      src={url}
                      alt={`Foto TKC ${idx + 1}`}
                      className="h-full w-full cursor-pointer object-cover"
                      onClick={() => setLightboxUrl(url)}
                    />
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(idx)}
                      aria-label="Hapus foto"
                      className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-navy-950/80 text-white transition hover:bg-rose-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                    <span className="absolute bottom-1 left-1 rounded bg-navy-950/75 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      #{idx + 1}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Catatan Persiapan TKC (opsional)
            </label>
            <textarea
              rows={3}
              maxLength={400}
              value={catatanOb}
              onChange={(e) => setCatatanOb(e.target.value)}
              placeholder="Contoh: Air mineral, kopi/teh, AC, proyektor, dan 2 mic sudah siap di ruangan."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_OB_NOTES.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => appendQuickNote(chip)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-300"
                >
                  + {chip}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={savingModal || uploadingPhoto}
              onClick={() => setNoteModal(null)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 dark:border-navy-700 dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingModal || uploadingPhoto}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              {savingModal ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              Simpan &amp; Tandai Siap
            </button>
          </div>
        </form>
      </Modal>

      {/* Lightbox Preview Foto Dokumentasi TKC */}
      <Modal
        open={Boolean(lightboxUrl)}
        onClose={() => setLightboxUrl('')}
        title="Foto Dokumentasi Persiapan TKC"
        maxWidth="max-w-3xl"
      >
        {lightboxUrl && (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-2xl bg-slate-100 dark:bg-navy-950">
              <img
                src={lightboxUrl}
                alt="Dokumentasi Persiapan TKC"
                className="max-h-[70vh] w-full object-contain"
              />
            </div>
            <div className="flex justify-end">
              <a
                href={lightboxUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-bold text-white hover:bg-navy-800 dark:bg-emerald-600"
              >
                Buka Ukuran Penuh
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
