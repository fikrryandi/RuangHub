import { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  LayoutDashboard,
  ClipboardList,
  DoorOpen,
  MessageCircle,
  Coffee,
  CalendarDays,
  Building2,
  CalendarPlus,
  Users,
  UserCog,
  BarChart3,
  ScrollText,
  Settings,
  Repeat,
  Package,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { Logo } from '../common/Logo';

export function Sidebar({
  isSuperAdmin,
  userRole = 'admin',
  desktopOpen,
  compactMode,
  onToggleCompact,
  mobileOpen,
  onCloseMobile,
  pendingCount = 0,
  activeRoomsCount = 0,
  overdueCount = 0,
  obPendingCount = 0,
  chatUnreadCount = 0,
  logoUrl = '',
  appName = 'Booking Room',
  companyName = '',
}) {
  useEffect(() => {
    if (!mobileOpen) return;
    const handleEsc = (e) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [mobileOpen, onCloseMobile]);

  const isOb = userRole === 'tkc' || userRole === 'ob';

  const obMenu = [
    {
      to: '/admin/tkc',
      label: 'Tugas Persiapan TKC',
      icon: Coffee,
      iconColor: 'text-amber-400',
      badge: obPendingCount > 0 ? obPendingCount : null,
      badgeVariant: 'amber',
    },
    {
      to: '/admin/kalender',
      label: 'Kalender Jadwal',
      icon: CalendarDays,
      iconColor: 'text-sky-400',
    },
    {
      to: '/admin/profil',
      label: 'Pengaturan Akun',
      icon: UserCog,
      iconColor: 'text-cyan-300',
    },
  ];

  const baseMenu = [
    {
      to: '/admin',
      end: true,
      label: 'Dashboard',
      icon: LayoutDashboard,
      iconColor: 'text-emerald-400',
    },
    {
      to: '/admin/bookings',
      label: 'Booking',
      icon: ClipboardList,
      iconColor: 'text-amber-400',
      badge: pendingCount > 0 ? pendingCount : null,
      badgeVariant: 'amber',
    },
    {
      to: '/admin/sedang-dipakai',
      label: 'Ruangan Sedang Dipakai',
      icon: DoorOpen,
      iconColor: 'text-teal-400',
      badge: activeRoomsCount > 0 ? activeRoomsCount : null,
      badgeVariant: overdueCount > 0 ? 'rose' : 'emerald',
    },
    {
      to: '/admin/live-chat',
      label: 'Live Chat',
      icon: MessageCircle,
      iconColor: 'text-emerald-400',
      badge: chatUnreadCount > 0 ? chatUnreadCount : null,
      badgeVariant: 'rose',
    },
    {
      to: '/admin/tkc',
      label: 'Persiapan TKC',
      icon: Coffee,
      iconColor: 'text-orange-400',
      badge: obPendingCount > 0 ? obPendingCount : null,
      badgeVariant: 'amber',
    },
    {
      to: '/admin/kalender',
      label: 'Kalender',
      icon: CalendarDays,
      iconColor: 'text-sky-400',
    },
    {
      to: '/admin/ruangan',
      label: 'Ruangan',
      icon: Building2,
      iconColor: 'text-violet-400',
    },
    {
      to: '/admin/buat-booking',
      label: 'Buat Booking',
      icon: CalendarPlus,
      iconColor: 'text-pink-400',
    },
    {
      to: '/admin/laporan',
      label: 'Laporan',
      icon: BarChart3,
      iconColor: 'text-gold-400',
    },
    {
      to: '/admin/profil',
      label: 'Pengaturan Akun',
      icon: UserCog,
      iconColor: 'text-cyan-300',
    },
  ];

  const superAdminMenu = [
    { to: '/admin/jadwal-tetap', label: 'Jadwal Tetap', icon: Repeat, iconColor: 'text-violet-400' },
    { to: '/admin/barang', label: 'Barang Resepsionis', icon: Package, iconColor: 'text-sky-400' },
    { to: '/admin/kelola-admin', label: 'Kelola Admin', icon: Users, iconColor: 'text-cyan-400' },
    { to: '/admin/log', label: 'Log Aktivitas', icon: ScrollText, iconColor: 'text-indigo-400' },
    { to: '/admin/pengaturan', label: 'Pengaturan Web', icon: Settings, iconColor: 'text-emerald-400' },
  ];

  const renderNavItem = (item, isCompact = false, closeOnClick = false) => {
    const Icon = item.icon;
    const badgeColors =
      item.badgeVariant === 'rose'
        ? 'bg-rose-500 text-white shadow-sm shadow-rose-500/40'
        : item.badgeVariant === 'emerald'
        ? 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/40'
        : 'bg-amber-400 text-navy-950 shadow-sm shadow-amber-400/40';

    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        onClick={closeOnClick ? onCloseMobile : undefined}
        title={isCompact ? item.label : undefined}
        className={({ isActive }) =>
          `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
            isCompact ? 'justify-center px-2' : ''
          } ${
            isActive
              ? 'bg-gradient-to-r from-emerald-500/25 via-teal-500/15 to-transparent text-white shadow-sm ring-1 ring-emerald-400/40'
              : 'text-slate-300 hover:bg-white/10 hover:text-white'
          }`
        }
      >
        {({ isActive }) => (
          <>
            {isActive && !isCompact && (
              <span className="absolute bottom-2 left-0 top-2 w-1 rounded-r-full bg-gradient-to-b from-emerald-400 to-gold-400" />
            )}
            <Icon
              className={`h-5 w-5 shrink-0 transition-transform group-hover:scale-105 ${
                isActive ? 'text-emerald-300' : item.iconColor
              }`}
              aria-hidden="true"
            />
            {!isCompact && <span className="flex-1 truncate">{item.label}</span>}

            {item.badge !== null && item.badge !== undefined && (
              <span
                className={`tabular-nums inline-flex items-center justify-center rounded-full px-1.5 text-[11px] font-bold leading-5 ${badgeColors} ${
                  isCompact
                    ? 'absolute -right-1 -top-1 h-[18px] min-w-[18px] px-1 text-[10px]'
                    : 'min-w-[22px]'
                }`}
              >
                {item.badge > 99 ? '99+' : item.badge}
              </span>
            )}

            {/* Tooltip saat sidebar diciutkan ke mode ikon */}
            {isCompact && (
              <span className="pointer-events-none absolute left-full z-50 ml-3 whitespace-nowrap rounded-lg bg-navy-900 px-2.5 py-1.5 text-xs font-semibold text-white opacity-0 shadow-elevated ring-1 ring-emerald-400/30 transition-opacity group-hover:opacity-100">
                {item.label}
              </span>
            )}
          </>
        )}
      </NavLink>
    );
  };

  const renderContent = (isCompact, isMobile) => (
    <div className="flex h-full w-full flex-col bg-gradient-to-b from-navy-950 via-[#102442] to-[#081326] text-white">
      {/* Header sidebar */}
      <div
        className={`flex h-16 shrink-0 items-center border-b border-white/10 px-4 ${
          isCompact ? 'justify-center' : 'justify-between'
        }`}
      >
        {isCompact ? (
          <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl bg-white p-0.5 ring-1 ring-gold-400/50">
            <img
              src={logoUrl || '/favicon.png'}
              alt={appName}
              className="h-full w-full rounded-lg object-contain"
            />
          </div>
        ) : (
          <Logo
            size="sm"
            customLogoUrl={logoUrl}
            appName={appName}
            companyName={companyName}
            inverted
          />
        )}
        {isMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup sidebar"
            className="rounded-xl p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Daftar Menu */}
      <nav
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
        aria-label="Navigasi panel admin"
      >
        <div className="space-y-1">
          {!isCompact && (
            <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-emerald-400/80">
              {isOb ? 'Tim TKC' : 'Operasional'}
            </p>
          )}
          {(isOb ? obMenu : baseMenu).map((item) => renderNavItem(item, isCompact, isMobile))}
        </div>

        {isSuperAdmin && !isOb && (
          <div className="space-y-1 border-t border-white/10 pt-4">
            {!isCompact && (
              <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-gold-400">
                Super Admin
              </p>
            )}
            {superAdminMenu.map((item) => renderNavItem(item, isCompact, isMobile))}
          </div>
        )}
      </nav>

      {/* Footer Sidebar: tombol ciutkan ikon di desktop */}
      {!isMobile && (
        <div className="shrink-0 border-t border-white/10 bg-navy-950/60 p-3">
          <button
            type="button"
            onClick={onToggleCompact}
            aria-label={isCompact ? 'Perluas label sidebar' : 'Ciutkan sidebar ke ikon'}
            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white ${
              isCompact ? 'justify-center px-0' : ''
            }`}
          >
            {isCompact ? (
              <PanelLeftOpen className="h-4 w-4 text-emerald-400" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4 text-emerald-400" />
                <span>Ciutkan ke Ikon</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar: sticky top-0 h-screen langsung pada <aside> agar selalu penuh setinggi layar tanpa celah putih saat scroll */}
      <aside
        aria-label="Sidebar Admin"
        className={`sticky top-0 hidden h-screen shrink-0 transition-all duration-300 ease-in-out lg:block ${
          !desktopOpen
            ? 'w-0 overflow-hidden border-r-0'
            : compactMode
            ? 'w-20 border-r border-navy-800/80'
            : 'w-64 overflow-hidden border-r border-navy-800/80'
        }`}
      >
        <div className={`h-full ${compactMode ? 'w-20' : 'w-64'}`}>
          {renderContent(compactMode, false)}
        </div>
      </aside>

      {/* Mobile & Tablet Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div
            className="fixed inset-0 z-50 flex lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Menu Sidebar"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onCloseMobile}
              className="fixed inset-0 bg-navy-950/70 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              className="relative z-10 h-full w-72 max-w-[85vw] shadow-2xl"
            >
              {renderContent(false, true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
