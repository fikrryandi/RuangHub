import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Sun, Moon, Menu, X, SearchCheck, Building2, ShieldCheck, AlertCircle } from 'lucide-react';
import { Logo } from '../common/Logo';
import { RealtimeClock } from '../common/RealtimeClock';
import { LiveIndicator } from '../common/LiveIndicator';
import { InstallPwaButton } from '../common/InstallPwaButton';
import { ScrollReveal } from '../common/ScrollReveal';
import { LoginModal } from '../auth/LoginModal';
import { LiveChatWidget } from '../chat/LiveChatWidget';
import { useTheme } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { useLiveData, usePublicLiveData } from '../../hooks/useLiveData';
import { prefersReducedMotion } from '../../hooks/useScrollReveal';

export function PublicLayout() {
  const { isDark, toggleTheme } = useTheme();
  const { isAuthenticated } = useAuth();
  const { apiConfigured } = useLiveData();
  const { settings } = usePublicLiveData();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const webName = settings.nama_web || 'Booking Room';
  const companyName = settings.nama_instansi || '';

  useEffect(() => {
    document.title = companyName ? `${webName} — ${companyName}` : `${webName} — Booking Ruangan Realtime`;
  }, [webName, companyName]);

  // Navbar diberi bayangan setelah halaman di-scroll
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 12);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const smoothBehavior = () => (prefersReducedMotion() ? 'auto' : 'smooth');

  const handleLogoClick = (e) => {
    if (location.pathname === '/') {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: smoothBehavior() });
    }
  };

  const handleExploreClick = (e) => {
    setMobileMenuOpen(false);
    if (location.pathname === '/') {
      e.preventDefault();
      const target = document.getElementById('katalog-ruangan');
      if (target) {
        target.scrollIntoView({ behavior: smoothBehavior(), block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: smoothBehavior() });
      }
    }
  };

  const handleStatusClick = () => {
    setMobileMenuOpen(false);
    if (location.pathname === '/cek-status') {
      window.scrollTo({ top: 0, behavior: smoothBehavior() });
    }
  };

  const handleOpenAdminLogin = (e) => {
    e.preventDefault();
    setMobileMenuOpen(false);
    if (isAuthenticated) {
      navigate('/admin');
    } else {
      setLoginModalOpen(true);
    }
  };

  const navLinkClass = ({ isActive }) =>
    `inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
      isActive
        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
        : 'text-slate-600 hover:bg-slate-100 hover:text-navy-900 dark:text-slate-300 dark:hover:bg-navy-800 dark:hover:text-white'
    }`;

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-gradient-to-b from-slate-50 via-emerald-50/25 to-sky-50/35 dark:from-navy-950 dark:via-[#0d1c33] dark:to-navy-950">
      {/* Sticky Topbar dengan aksen garis gradien + bayangan halus setelah di-scroll */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-navy-800/90 dark:bg-navy-950/95">
        <div
          aria-hidden="true"
          className={`rh-navbar-shadow ${isScrolled ? 'rh-navbar-shadow-visible' : ''}`}
        />
        <div className="relative h-1 w-full bg-gradient-to-r from-emerald-500 via-sky-500 to-gold-400" />

        {/* Baris Utama Header */}
        <div className="relative mx-auto flex h-14 w-full items-center justify-between gap-2 px-3 sm:h-16 sm:px-6 lg:px-8 xl:px-10">
          <div className="flex min-w-0 items-center gap-3 md:gap-6">
            <Link
              to="/"
              onClick={handleLogoClick}
              className="min-w-0 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <Logo
                size="sm"
                customLogoUrl={settings.logo_url}
                appName={webName}
                companyName={companyName}
              />
            </Link>

            <nav className="hidden md:flex items-center gap-1 shrink-0" aria-label="Navigasi utama">
              <NavLink to="/" end onClick={handleExploreClick} className={navLinkClass}>
                <Building2 className="h-4 w-4" />
                Jelajahi Ruangan
              </NavLink>
              <NavLink to="/cek-status" onClick={handleStatusClick} className={navLinkClass}>
                <SearchCheck className="h-4 w-4" />
                Cek Status &amp; Checkout
              </NavLink>
            </nav>
          </div>

          {/* Kanan: Realtime Clock (desktop/tablet) + LIVE Indicator + Install App + Dark Mode + Admin + Menu HP */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <RealtimeClock className="hidden md:inline-flex" />
            <LiveIndicator />
            <InstallPwaButton variant="public" className="hidden sm:inline-flex" />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-navy-900 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-300 dark:hover:bg-navy-800"
            >
              {isDark ? <Sun className="h-4 w-4 text-gold-400" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={handleOpenAdminLogin}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-navy-200 bg-navy-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-navy-800 dark:border-navy-700 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Buka menu navigasi"
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200 dark:hover:bg-navy-800 md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Sub-bar Khusus Mobile: Jam Realtime + Pintasan Cek Status agar Header HP Rapi & Tidak Terpotong */}
        <div className="relative flex items-center justify-between gap-2 border-t border-slate-100/90 bg-slate-50/90 px-3 py-1.5 dark:border-navy-800/80 dark:bg-navy-900/80 md:hidden">
          <RealtimeClock className="border-transparent bg-transparent px-0 py-0 text-[11px] dark:border-transparent dark:bg-transparent" />
          <Link
            to="/cek-status"
            onClick={handleStatusClick}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200/80 transition active:scale-95 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30"
          >
            <SearchCheck className="h-3 w-3" />
            Cek Status
          </Link>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="relative border-t border-slate-200 bg-white px-4 py-3 shadow-lg dark:border-navy-800 dark:bg-navy-900 md:hidden">
            <nav className="flex flex-col gap-1.5" aria-label="Navigasi mobile">
              <NavLink to="/" end className={navLinkClass} onClick={handleExploreClick}>
                <Building2 className="h-4 w-4" />
                Jelajahi Ruangan
              </NavLink>
              <NavLink to="/cek-status" className={navLinkClass} onClick={handleStatusClick}>
                <SearchCheck className="h-4 w-4" />
                Cek Status &amp; Check-in / Checkout
              </NavLink>
              <InstallPwaButton
                variant="mobile-menu"
                onAfterClick={() => setMobileMenuOpen(false)}
              />
              <button
                type="button"
                onClick={handleOpenAdminLogin}
                className="mt-1 inline-flex items-center justify-center gap-2 rounded-xl bg-navy-900 px-3.5 py-2.5 text-sm font-semibold text-white dark:bg-emerald-600"
              >
                <ShieldCheck className="h-4 w-4" />
                Masuk Panel Admin
              </button>
            </nav>
          </div>
        )}
      </header>

      {/* Peringatan jika VITE_API_URL belum diatur */}
      {!apiConfigured && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <div className="mx-auto flex max-w-7xl items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <p>
              <strong>Konfigurasi Backend Diperlukan:</strong> Variabel{' '}
              <code className="rounded bg-amber-200/70 px-1.5 py-0.5 font-mono dark:bg-amber-500/20">
                VITE_API_URL
              </code>{' '}
              belum diarahkan ke URL Web App Google Apps Script Anda. Lihat panduan lengkap di{' '}
              <strong>README.md</strong>.
            </p>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Footer RuangHub */}
      <ScrollReveal as="footer" className="mt-14 border-t border-slate-200/80 bg-white dark:border-navy-800 dark:bg-navy-900/70">
        <div className="mx-auto w-full px-4 py-10 sm:px-6 lg:px-8 xl:px-10">
          <div className="grid gap-8 md:grid-cols-3">
            <div className="space-y-3">
              <Logo
                size="md"
                showTagline
                customLogoUrl={settings.logo_url}
                appName={webName}
                companyName={companyName}
              />
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {companyName || webName} — Platform pemesanan ruangan modern dengan
                ketersediaan realtime, sistem anti-bentrok otomatis, serta check-in &amp; checkout mandiri.
              </p>
            </div>
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Menu Cepat
              </h4>
              <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
                <li>
                  <Link
                    to="/"
                    onClick={handleExploreClick}
                    className="transition hover:text-emerald-600 dark:hover:text-emerald-400"
                  >
                    Daftar &amp; Ketersediaan Ruangan
                  </Link>
                </li>
                <li>
                  <Link to="/cek-status" className="transition hover:text-emerald-600 dark:hover:text-emerald-400">
                    Cek Status Booking / Check-in &amp; Checkout
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={handleOpenAdminLogin}
                    className="transition hover:text-emerald-600 dark:hover:text-emerald-400"
                  >
                    Portal Admin &amp; Super Admin
                  </button>
                </li>
              </ul>
            </div>
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Jam Operasional &amp; Aturan
              </h4>
              <ul className="mt-3 space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
                <li>
                  Jam Operasional:{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {settings.jam_buka} – {settings.jam_tutup} WIB
                  </strong>
                </li>
                <li>
                  Masa Toleransi Persiapan:{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {settings.durasi_toleransi_menit} menit
                  </strong>
                </li>
                <li className="text-xs text-slate-500 dark:text-slate-400">
                  Ruangan tetap berstatus terisi hingga pemesan melakukan checkout.
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-slate-100 pt-6 text-xs text-slate-500 dark:border-navy-800 dark:text-slate-400 sm:flex-row">
            <p>&copy; {new Date().getFullYear()} GA-EHS Purwakarta. Seluruh hak cipta dilindungi.</p>
            <p>Sistem Booking Ruangan Realtime • Zona Waktu Asia/Jakarta (WIB)</p>
          </div>
        </div>
      </ScrollReveal>

      {/* Popup Login Admin beranimasi */}
      <LoginModal open={loginModalOpen} onClose={() => setLoginModalOpen(false)} />

      {/* Live Chat Realtime Pegawai <-> Admin Resepsionis */}
      <LiveChatWidget />
    </div>
  );
}
