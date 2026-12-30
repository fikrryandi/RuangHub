import { useState } from 'react';
import { BellRing, CheckCircle2, Download, Laptop, Share, Smartphone } from 'lucide-react';
import { usePwaInstall } from '../../hooks/usePwaInstall';
import { Modal } from './Modal';
import { useToast } from '../../contexts/ToastContext';

/**
 * Tombol 1-klik "Install App" untuk memasang web Booking Room sebagai aplikasi
 * di Android, iPhone/iPad (Safari), Windows, maupun macOS.
 * Otomatis tersembunyi jika sudah dijalankan dalam mode aplikasi (standalone).
 */
export function InstallPwaButton({ variant = 'public', className = '', onAfterClick }) {
  const { isStandalone, isIos, canNativeInstall, promptNativeInstall } = usePwaInstall();
  const { toast } = useToast();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isStandalone) return null;

  const handleClick = async () => {
    if (canNativeInstall) {
      const res = await promptNativeInstall();
      if (res.outcome === 'accepted') {
        toast.success('Aplikasi Booking Room sedang diinstal ke perangkat Anda!');
        if (onAfterClick) onAfterClick();
      }
      return;
    }
    setGuideOpen(true);
  };

  const buttonClasses =
    variant === 'mobile-menu'
      ? 'inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200'
      : variant === 'admin'
      ? 'inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
      : 'inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Install Booking Room sebagai aplikasi di HP / Laptop"
        className={`${buttonClasses} ${className}`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span className={variant === 'admin' ? 'hidden md:inline' : ''}>Install App</span>
      </button>

      <Modal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        title="Install Aplikasi Booking Room"
        subtitle="Pasang ke layar utama HP atau Desktop agar akses lebih cepat & notifikasi tetap masuk"
        maxWidth="max-w-lg"
      >
        <div className="space-y-4 text-xs text-slate-700 dark:text-slate-200">
          <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100">
            <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <p className="leading-relaxed">
              Setelah diinstal sebagai aplikasi, <strong>Admin GA &amp; Tim TKC</strong> dapat
              mengaktifkan <strong>Notifikasi Latar Belakang</strong> dari ikon lonceng di panel
              admin agar pemberitahuan tetap masuk walaupun aplikasi sedang ditutup.
            </p>
          </div>

          {isIos ? (
            <div className="space-y-2 rounded-2xl border border-sky-200 bg-sky-50/70 p-4 dark:border-sky-500/30 dark:bg-sky-500/10">
              <p className="flex items-center gap-1.5 text-sm font-extrabold text-sky-950 dark:text-sky-100">
                <Share className="h-4 w-4 text-sky-600" /> Cara Install di iPhone / iPad (Safari)
              </p>
              <ol className="list-decimal space-y-1.5 pl-4 leading-relaxed">
                <li>
                  Buka halaman ini menggunakan browser <strong>Safari</strong>.
                </li>
                <li>
                  Ketuk tombol <strong>Bagikan (ikon kotak dengan panah ke atas)</strong> di bagian
                  bawah layar.
                </li>
                <li>
                  Pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>, lalu ketuk{' '}
                  <strong>Tambah</strong>.
                </li>
                <li>
                  Buka aplikasi <strong>Booking Room</strong> dari ikon Layar Utama, login, lalu
                  aktifkan notifikasi di ikon lonceng (iOS 16.4+).
                </li>
              </ol>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-navy-700 dark:bg-navy-800/70">
                <p className="flex items-center gap-1.5 font-extrabold text-navy-950 dark:text-white">
                  <Smartphone className="h-4 w-4 text-emerald-600" /> HP Android (Chrome)
                </p>
                <ol className="list-decimal space-y-1 pl-4 leading-relaxed text-[11px]">
                  <li>
                    Ketuk menu <strong>titik tiga (⋮)</strong> di pojok kanan atas Chrome.
                  </li>
                  <li>
                    Pilih <strong>Install aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.
                  </li>
                  <li>
                    Ketuk <strong>Install</strong> — ikon <strong>Booking Room</strong> akan muncul di
                    menu HP Anda.
                  </li>
                </ol>
              </div>

              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-navy-700 dark:bg-navy-800/70">
                <p className="flex items-center gap-1.5 font-extrabold text-navy-950 dark:text-white">
                  <Laptop className="h-4 w-4 text-sky-600" /> Laptop / PC (Chrome / Edge)
                </p>
                <ol className="list-decimal space-y-1 pl-4 leading-relaxed text-[11px]">
                  <li>
                    Klik ikon <strong>Install (layar dengan panah bawah)</strong> di sisi kanan address
                    bar browser.
                  </li>
                  <li>
                    Atau buka menu <strong>⋮ → Cast, save, and share → Install Booking Room</strong>.
                  </li>
                  <li>
                    Klik <strong>Install</strong> agar tampil seperti aplikasi desktop mandiri.
                  </li>
                </ol>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" /> Gratis, ringan, tanpa Play Store / App Store
            </span>
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="rounded-xl bg-navy-900 px-4 py-2 text-xs font-bold text-white hover:bg-navy-800 dark:bg-emerald-600"
            >
              Mengerti
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
