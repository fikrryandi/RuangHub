import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, User, Loader2, Eye, EyeOff, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { usePublicLiveData } from '../../hooks/useLiveData';
import { prefersReducedMotion } from '../../hooks/useScrollReveal';
import { unlockNotificationAudio } from '../../utils/sound';

/**
 * Popup Login Admin dengan animasi GPU-only (transform & opacity):
 * - Buka: backdrop fade-in + kotak scale(0.9 -> 1) & fade-in 300ms sedikit memantul
 * - Tutup (tombol X, klik luar, atau Escape): animasi kebalikan 200ms, baru disembunyikan
 * - Kolom input muncul bergantian
 * - Jika login gagal, kotak popup bergetar halus
 */
export function LoginModal({ open, onClose }) {
  const { login } = useAuth();
  const { toast } = useToast();
  const { settings } = usePublicLiveData();
  const navigate = useNavigate();

  const webName = settings.nama_web || 'Booking Room';

  const [mounted, setMounted] = useState(false);
  const [closing, setClosing] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [shaking, setShaking] = useState(false);

  const closeTimerRef = useRef(null);
  const shakeTimerRef = useRef(null);
  const usernameInputRef = useRef(null);

  // Buka popup saat prop open menjadi true
  useEffect(() => {
    if (open) {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setClosing(false);
      setMounted(true);
      setError('');
      setShaking(false);
      setTimeout(() => {
        usernameInputRef.current?.focus();
      }, 120);
    } else if (mounted && !closing) {
      // Jika parent menutup lewat prop open=false, mainkan animasi keluar 200ms dulu
      const duration = prefersReducedMotion() ? 0 : 200;
      setClosing(true);
      closeTimerRef.current = setTimeout(() => {
        setMounted(false);
        setClosing(false);
      }, duration);
    }
  }, [open]);

  const requestClose = useCallback(() => {
    if (loading || closing) return;
    const duration = prefersReducedMotion() ? 0 : 200;
    setClosing(true);
    closeTimerRef.current = setTimeout(() => {
      setMounted(false);
      setClosing(false);
      onClose?.();
    }, duration);
  }, [loading, closing, onClose]);

  // Tutup dengan tombol Escape & kunci scroll body saat modal terbuka
  useEffect(() => {
    if (!mounted) return;
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        requestClose();
      }
    };
    document.addEventListener('keydown', handleEsc);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleEsc);
      document.body.style.overflow = prevOverflow;
    };
  }, [mounted, requestClose]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    };
  }, []);

  const triggerShake = () => {
    if (prefersReducedMotion()) return;
    setShaking(false);
    if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    requestAnimationFrame(() => {
      setShaking(true);
      shakeTimerRef.current = setTimeout(() => {
        setShaking(false);
      }, 420);
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    unlockNotificationAudio();
    if (!username.trim() || !password) {
      setError('Username dan password wajib diisi.');
      triggerShake();
      return;
    }
    setLoading(true);
    setError('');
    try {
      const user = await login(username.trim(), password);
      toast.success(`Selamat datang kembali, ${user.nama}!`);
      setMounted(false);
      setClosing(false);
      onClose?.();
      navigate(user.role === 'tkc' || user.role === 'ob' ? '/admin/tkc' : '/admin', { replace: true });
    } catch (err) {
      setError(err.message || 'Gagal masuk ke panel admin.');
      triggerShake();
    } finally {
      setLoading(false);
    }
  };

  if (!mounted) return null;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-modal-title"
    >
      {/* Latar belakang gelap: fade-in 300ms / fade-out 200ms */}
      <div
        onClick={requestClose}
        aria-hidden="true"
        className={`fixed inset-0 bg-navy-950/65 backdrop-blur-sm ${
          closing ? 'rh-login-backdrop-exit' : 'rh-login-backdrop-enter'
        }`}
      />

      {/* Wrapper getar halus saat login gagal (terpisah dari animasi scale agar tidak bentrok) */}
      <div className={`relative z-10 w-full max-w-md ${shaking ? 'rh-login-shake' : ''}`}>
        {/* Kotak popup: scale 0.9 -> 1 + fade-in 300ms memantul / kebalikannya 200ms */}
        <div
          className={`relative w-full rounded-3xl border border-slate-200/90 bg-white p-6 shadow-elevated dark:border-navy-800 dark:bg-navy-900 sm:p-8 ${
            closing ? 'rh-login-card-exit' : 'rh-login-card-enter'
          }`}
        >
          <button
            type="button"
            onClick={requestClose}
            disabled={loading}
            aria-label="Tutup popup login"
            className="absolute right-4 top-4 rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 dark:hover:bg-navy-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>

          <div
            className="rh-login-field text-center"
            style={{ animationDelay: '40ms' }}
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-navy-900 text-gold-400 shadow-sm dark:bg-emerald-500/15 dark:text-emerald-400">
              <ShieldCheck className="h-7 w-7" />
            </div>
            <h2
              id="login-modal-title"
              className="mt-4 text-2xl font-extrabold text-navy-950 dark:text-white"
            >
              Portal Admin {webName}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Masuk dengan akun Super Admin, Admin, atau TKC untuk mengelola ruangan &amp; persiapan.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="rh-login-field" style={{ animationDelay: '110ms' }}>
              <label
                htmlFor="popup-login-username"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                Username
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="popup-login-username"
                  ref={usernameInputRef}
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="superadmin, admin, atau tkc"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
                />
              </div>
            </div>

            <div className="rh-login-field" style={{ animationDelay: '190ms' }}>
              <label
                htmlFor="popup-login-password"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="popup-login-password"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-11 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Sembunyikan password' : 'Tampilkan password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="rh-login-field" style={{ animationDelay: '270ms' }}>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-navy-900 py-3.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-navy-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {loading ? 'Memverifikasi...' : 'Masuk ke Panel Admin'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
