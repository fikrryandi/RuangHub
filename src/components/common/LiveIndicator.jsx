import { useEffect, useRef, useState } from 'react';
import { Loader2, WifiOff, Radio } from 'lucide-react';
import { useLiveData } from '../../hooks/useLiveData';
import { formatIsoTimeOnly } from '../../utils/time';

/**
 * Komponen reusable <LiveIndicator />
 * - 3 status otomatis berbasis koneksi polling nyata: LIVE, Menyinkronkan..., Terputus
 * - TIDAK ADA tombol segarkan/refresh/coba lagi manual di mana pun
 * - Hover / tap menampilkan popover informatif waktu pembaruan terakhir & interval
 * - Aksesibel dengan aria-live="polite" serta kombinasi ikon + teks + warna
 */
export function LiveIndicator({ className = '' }) {
  const { liveStatus, lastUpdated, intervalSeconds } = useLiveData();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const config = {
    live: {
      label: 'LIVE',
      mobileLabel: 'LIVE',
      badgeClass:
        'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300',
      description: 'Koneksi data aktif dan selalu terbarui otomatis.',
    },
    syncing: {
      label: 'Menyinkronkan...',
      mobileLabel: 'Sync',
      badgeClass:
        'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300',
      description: 'Sedang mengambil pembaruan data terbaru dari server.',
    },
    disconnected: {
      label: 'Terputus',
      mobileLabel: 'Terputus',
      badgeClass:
        'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300',
      description: 'Mencoba menyambung kembali secara otomatis...',
    },
  };

  const current = config[liveStatus] || config.live;
  const lastTimeText = lastUpdated ? formatIsoTimeOnly(lastUpdated.toISOString()) : 'Belum tersinkronisasi';

  return (
    <div
      ref={wrapperRef}
      className={`relative inline-flex ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-live="polite"
        aria-expanded={open}
        aria-label={`Status koneksi data: ${current.label}. ${current.description}`}
        className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold tracking-wide transition focus:outline-none focus:ring-2 focus:ring-emerald-500/50 ${current.badgeClass}`}
      >
        {liveStatus === 'live' && (
          <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
          </span>
        )}
        {liveStatus === 'syncing' && (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-600 dark:text-amber-400" aria-hidden="true" />
        )}
        {liveStatus === 'disconnected' && (
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
        )}

        <span className="hidden sm:inline whitespace-nowrap">{current.label}</span>
        <span className="inline sm:hidden text-[11px] whitespace-nowrap">{current.mobileLabel}</span>
      </button>

      {open && (
        <div
          role="tooltip"
          className="absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-elevated dark:border-navy-700 dark:bg-navy-900"
        >
          <div className="flex items-center gap-2">
            <Radio
              className={`h-4 w-4 ${
                liveStatus === 'live'
                  ? 'text-emerald-500'
                  : liveStatus === 'syncing'
                  ? 'text-amber-500'
                  : 'text-rose-500'
              }`}
              aria-hidden="true"
            />
            <span className="text-xs font-bold text-slate-900 dark:text-white">
              Status Pembaruan: {current.label}
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {current.description}
          </p>
          <div className="mt-2.5 space-y-1 border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-navy-800 dark:text-slate-400">
            <p className="tabular-nums">
              Terakhir diperbarui: <strong className="text-slate-700 dark:text-slate-200">{lastTimeText}</strong>
            </p>
            <p>
              Interval otomatis: <strong className="text-slate-700 dark:text-slate-200">Setiap {intervalSeconds} detik</strong>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
