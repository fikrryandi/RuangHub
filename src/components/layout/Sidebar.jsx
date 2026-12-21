import { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  LayoutDashboard,
  ClipboardList,
  DoorOpen,
  CalendarDays,
  Building2,
  CalendarPlus,
  Users,
  BarChart3,
  ScrollText,
  Settings,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { Logo } from '../common/Logo';

export function Sidebar({
  isSuperAdmin,
  desktopOpen,
  compactMode,
  onToggleCompact,
  mobileOpen,
  onCloseMobile,
  pendingCount = 0,
  activeRoomsCount = 0,
  overdueCount = 0,
  logoUrl = '',
}) {
  useEffect(() => {
    if (!mobileOpen) return;
    const handleEsc = (e) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [mobileOpen, onCloseMobile]);

  const baseMenu = [
    { to: '/admin', end: true, label: 'Dashboard', icon: LayoutDashboard },
    {
      to: '/admin/bookings',
      label: 'Booking',
      icon: ClipboardList,
      badge: pendingCount > 0 ? pendingCount : null,
      badgeVariant: 'amber',
    },
    {
      to: '/admin/sedang-dipakai',
      label: 'Ruangan Sedang Dipakai',
      icon: DoorOpen,
      badge: activeRoomsCount > 0 ? activeRoomsCount : null,
      badgeVariant: overdueCount > 0 ? 'rose' : 'emerald',
    },
    { to: '/admin/kalender', label: 'Kalender', icon: CalendarDays },
    { to: '/admin/ruangan', label: 'Ruangan', icon: Building2 },
    { to: '/admin/buat-booking', label: 'Buat Booking', icon: CalendarPlus },
  ];

  const superAdminMenu = [
    { to: '/admin/kelola-admin', label: 'Kelola Admin', icon: Users },
    { to: '/admin/laporan', label: 'Laporan', icon: BarChart3 },
    { to: '/admin/log', label: 'Log Aktivitas', icon: ScrollText },
    { to: '/admin/pengaturan', label: 'Pengaturan', icon: Settings },
  ];

  const renderNavItem = (item, isCompact = false, closeOnClick = false) => {
    const Icon = item.icon;
    const badgeColors =
      item.badgeVariant === 'rose'
        ? 'bg-rose-500 text-white'
        : item.badgeVariant === 'emerald'
        ? 'bg-emerald-500 text-white'
        : 'bg-amber-400 text-navy-950';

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
              ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30'
              : 'text-slate-300 hover:bg-white/5 hover:text-white'
          }`
        }
      >
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        {!isCompact && <span className="flex-1 truncate">{item.label}</span>}

        {item.badge !== null && item.badge !== undefined && (
          <span
            className={`tabular-nums inline-flex items-center justify-center rounded-full px-1.5 text-[11px] font-bold leading-5 ${badgeColors} ${
              isCompact ? 'absolute -right-1 -top-1 min-w-[18px] h-[18px] px-1 text-[10px]' : 'min-w-[22px]'
            }`}
          >
            {item.badge > 99 ? '99+' : item.badge}
          </span>
        )}

        {/* Tooltip saat sidebar diciutkan ke mode ikon */}
        {isCompact && (
          <span className="pointer-events-none absolute left-full z-50 ml-3 whitespace-nowrap rounded-lg bg-navy-900 px-2.5 py-1.5 text-xs font-semibold text-white opacity-0 shadow-elevated ring-1 ring-white/10 transition-opacity group-hover:opacity-100">
            {item.label}
          </span>
        )}
      </NavLink>
    );
  };

  const renderContent = (isCompact, isMobile) => (
    <div className="flex h-full flex-col bg-navy-950 text-white">
      {/* Header sidebar */}
      <div
        className={`flex h-16 items-center border-b border-white/10 px-4 ${
          isCompact ? 'justify-center' : 'justify-between'
        }`}
      >
        {isCompact ? (
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy-900 ring-1 ring-gold-400/40">
            <span className="text-sm font-black text-emerald-400">RH</span>
          </div>
        ) : (
          <div className="[&_span]:!text-white">
            <Logo size="sm" customLogoUrl={logoUrl} />
          </div>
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
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4" aria-label="Navigasi panel admin">
        <div className="space-y-1">
          {!isCompact && (
            <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Operasional
            </p>
          )}
          {baseMenu.map((item) => renderNavItem(item, isCompact, isMobile))}
        </div>

        {isSuperAdmin && (
          <div className="space-y-1 border-t border-white/10 pt-4">
            {!isCompact && (
              <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-gold-400/90">
                Super Admin
              </p>
            )}
            {superAdminMenu.map((item) => renderNavItem(item, isCompact, isMobile))}
          </div>
        )}
      </nav>

      {/* Footer Sidebar: tombol ciutkan ikon di desktop */}
      {!isMobile && (
        <div className="border-t border-white/10 p-3">
          <button
            type="button"
            onClick={onToggleCompact}
            aria-label={isCompact ? 'Perluas label sidebar' : 'Ciutkan sidebar ke ikon'}
            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-400 transition hover:bg-white/5 hover:text-white ${
              isCompact ? 'justify-center px-0' : ''
            }`}
          >
            {isCompact ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4" />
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
      {/* Desktop Sidebar (animasi halus collapse / hide total / icon rail) */}
      <aside
        aria-label="Sidebar Admin"
        className={`hidden lg:block shrink-0 overflow-hidden border-r border-navy-800/80 transition-all duration-300 ease-in-out ${
          !desktopOpen ? 'w-0 border-r-0' : compactMode ? 'w-20' : 'w-64'
        }`}
      >
        <div className={`h-screen sticky top-0 ${compactMode ? 'w-20' : 'w-64'}`}>
          {renderContent(compactMode, false)}
        </div>
      </aside>

      {/* Mobile & Tablet Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Menu Sidebar">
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
