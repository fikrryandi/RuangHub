import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Lock, User, Loader2, ArrowLeft, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { Logo } from '../../components/common/Logo';
import { RealtimeClock } from '../../components/common/RealtimeClock';
import { LiveIndicator } from '../../components/common/LiveIndicator';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { usePublicLiveData } from '../../hooks/useLiveData';
import { prefersReducedMotion } from '../../hooks/useScrollReveal';
import { unlockNotificationAudio } from '../../utils/sound';

export function LoginPage() {
  const { isAuthenticated, isOb, login } = useAuth();
  const { toast } = useToast();
  const { settings } = usePublicLiveData();
  const navigate = useNavigate();
  const webName = settings.nama_web || 'Booking Room';
  const companyName = settings.nama_instansi || '';

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [shaking, setShaking] = useState(false);
  const shakeTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    };
  }, []);

  if (isAuthenticated) {
    return <Navigate to={isOb ? '/admin/tkc' : '/admin'} replace />;
  }

  const triggerShake = () => {
    if (prefersReducedMotion()) return;
    setShaking(false);
    if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    requestAnimationFrame(() => {
      setShaking(true);
      shakeTimerRef.current = setTimeout(() => setShaking(false), 420);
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
      navigate(user.role === 'tkc' || user.role === 'ob' ? '/admin/tkc' : '/admin', { replace: true });
    } catch (err) {
      setError(err.message || 'Gagal masuk ke panel admin.');
      triggerShake();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-navy-950 via-[#102442] to-emerald-950">
      {/* Sticky Header di Login juga menampilkan RealtimeClock & LiveIndicator */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-navy-950/80 backdrop-blur-md">
        <div className="h-1 w-full bg-gradient-to-r from-emerald-400 via-sky-400 to-gold-400" />
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:px-6">
          <Link to="/">
            <Logo
              size="sm"
              customLogoUrl={settings.logo_url}
              appName={webName}
              companyName={companyName}
              inverted
            />
          </Link>
          <div className="flex items-center gap-2">
            <RealtimeClock />
            <LiveIndicator />
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className={`w-full max-w-md ${shaking ? 'rh-login-shake' : ''}`}>
          <div className="rh-login-card-enter w-full rounded-3xl border border-slate-200/90 bg-white p-6 shadow-elevated dark:border-navy-800 dark:bg-navy-900 sm:p-8">
            <div className="rh-login-field text-center" style={{ animationDelay: '40ms' }}>
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-navy-900 text-gold-400 shadow-sm dark:bg-emerald-500/15 dark:text-emerald-400">
                <ShieldCheck className="h-7 w-7" />
              </div>
              <h1 className="mt-4 text-2xl font-extrabold text-navy-950 dark:text-white">
                Portal Admin {webName}
              </h1>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Masuk dengan akun Super Admin, Admin, atau TKC untuk mengelola ruangan &amp; persiapan.
              </p>
            </div>

            {error && (
              <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div className="rh-login-field" style={{ animationDelay: '110ms' }}>
                <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Username
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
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
                <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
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

            <div className="mt-6 border-t border-slate-100 pt-4 text-center dark:border-navy-800">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 transition hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Kembali ke Halaman Pemesan RuangHub
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
