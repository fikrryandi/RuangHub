import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { useLiveData } from '../../hooks/useLiveData';
import { formatClockDesktop, formatClockMobile } from '../../utils/time';

/**
 * Komponen reusable <RealtimeClock />
 * - Menampilkan tanggal & jam realtime dalam Bahasa Indonesia zona waktu Asia/Jakarta (WIB)
 * - Disinkronkan dengan waktu server Google Apps Script (anti-manipulasi jam perangkat)
 * - Tampilan ringkas di HP dan lengkap di desktop dengan tabular-nums (tanpa kedipan)
 */
export function RealtimeClock({ className = '' }) {
  const { serverOffsetMs } = useLiveData();
  const [nowMs, setNowMs] = useState(() => Date.now() + serverOffsetMs);

  useEffect(() => {
    setNowMs(Date.now() + serverOffsetMs);
    const timer = setInterval(() => {
      setNowMs(Date.now() + serverOffsetMs);
    }, 1000);
    return () => clearInterval(timer);
  }, [serverOffsetMs]);

  const syncedDate = new Date(nowMs);
  const desktopText = formatClockDesktop(syncedDate);
  const mobileText = formatClockMobile(syncedDate);

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-100/80 px-2.5 py-1.5 text-xs font-semibold text-navy-900 dark:border-navy-700/80 dark:bg-navy-900/90 dark:text-slate-100 ${className}`}
      title={`Waktu server tersinkronisasi: ${desktopText}`}
      aria-label={`Waktu saat ini ${desktopText}`}
    >
      <Clock className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
      <span className="tabular-nums hidden lg:inline whitespace-nowrap">{desktopText}</span>
      <span className="tabular-nums inline lg:hidden whitespace-nowrap">{mobileText}</span>
    </div>
  );
}
