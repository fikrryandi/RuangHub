import { Link } from 'react-router-dom';
import {
  Users,
  Wifi,
  Projector,
  Wind,
  Mic,
  Tv,
  Coffee,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Sparkles,
  ArrowRight,
  Lock,
} from 'lucide-react';
import { parseLayoutCapacities } from '../../utils/time';
import { isAdminOnlyRoom } from '../../utils/roomAccess';

function getFacilityIcon(name = '') {
  const lower = name.toLowerCase();
  if (lower.includes('wifi')) return Wifi;
  if (lower.includes('proyektor') || lower.includes('layar')) return Projector;
  if (lower.includes('ac')) return Wind;
  if (lower.includes('mic') || lower.includes('sound')) return Mic;
  if (lower.includes('tv') || lower.includes('board') || lower.includes('video')) return Tv;
  if (lower.includes('coffee') || lower.includes('tea')) return Coffee;
  return Sparkles;
}

export function RoomCard({ room, liveStatus, onQuickBook, filterParams = {} }) {
  const coverImage =
    room.gambar_list?.[0] ||
    'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1200&q=80';
  const facilities = room.fasilitas_list || [];
  const layouts = parseLayoutCapacities(room.tipe_layout, room.kapasitas);
  const adminOnly = isAdminOnlyRoom(room);

  const badgeStyles = {
    available: {
      wrap: 'bg-emerald-500/95 text-white shadow-sm',
      icon: CheckCircle2,
    },
    occupied: {
      wrap: 'bg-rose-600/95 text-white shadow-sm',
      icon: Clock,
    },
    in_use: {
      wrap: 'bg-navy-900/95 text-gold-300 ring-1 ring-gold-400/50 shadow-sm',
      icon: Clock,
    },
    overdue: {
      wrap: 'bg-amber-500/95 text-navy-950 shadow-sm',
      icon: AlertTriangle,
    },
  };

  const st = badgeStyles[liveStatus?.state || 'available'] || badgeStyles.available;
  const BadgeIcon = st.icon;

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-soft transition-transform duration-300 hover:-translate-y-1 hover:shadow-elevated dark:border-navy-800 dark:bg-navy-900">
      {/* Cover Image + Live Status Overlay */}
      <Link to={`/ruangan/${room.id}`} className="relative block aspect-[16/10] overflow-hidden bg-slate-200 dark:bg-navy-800">
        <img
          src={coverImage}
          alt={room.nama}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-navy-950/75 via-navy-950/15 to-transparent" />

        {/* Live Availability Badge */}
        <div className="absolute left-3.5 top-3.5 right-3.5 flex flex-wrap items-start justify-between gap-2">
          <div className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold backdrop-blur-md ${st.wrap}`}>
            <BadgeIcon className="h-3.5 w-3.5 shrink-0" />
            <span>{liveStatus?.label || 'Tersedia'}</span>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full bg-navy-950/75 px-2.5 py-1 text-xs font-bold text-white backdrop-blur-md">
            <Users className="h-3.5 w-3.5 text-gold-400" />
            Maks. {room.kapasitas} org
          </span>
        </div>

        {/* Sublabel status live di bagian bawah gambar */}
        {liveStatus?.sublabel && liveStatus.state !== 'available' && (
          <div className="absolute bottom-3 left-3.5 right-3.5">
            <div className="inline-flex max-w-full items-center gap-1.5 rounded-xl bg-navy-950/80 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur-md">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  liveStatus.state === 'overdue'
                    ? 'animate-pulse bg-amber-400'
                    : liveStatus.state === 'in_use'
                    ? 'animate-pulse bg-gold-400'
                    : 'bg-rose-400'
                }`}
              />
              <span className="truncate">{liveStatus.sublabel}</span>
            </div>
          </div>
        )}
        {/* Badge Khusus Internal jika ruangan hanya bisa dipesan Admin GA */}
        {adminOnly && (!liveStatus?.sublabel || liveStatus.state === 'available') && (
          <div className="absolute bottom-3 left-3.5 right-3.5">
            <div className="inline-flex max-w-full items-center gap-1.5 rounded-xl bg-navy-950/85 px-3 py-1.5 text-[11px] font-bold text-gold-300 ring-1 ring-gold-400/40 backdrop-blur-md">
              <Lock className="h-3 w-3 shrink-0 text-gold-400" />
              <span className="truncate">Khusus Internal • Pemesanan oleh Admin GA</span>
            </div>
          </div>
        )}
      </Link>

      {/* Detail Ruangan */}
      <div className="flex min-w-0 flex-1 flex-col p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <Link to={`/ruangan/${room.id}`} className="group/title min-w-0">
            <h3 className="truncate text-base font-extrabold text-navy-950 transition group-hover/title:text-emerald-600 dark:text-white dark:group-hover/title:text-emerald-400 sm:text-lg">
              {room.nama}
            </h3>
          </Link>
          {adminOnly && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
              <Lock className="h-2.5 w-2.5" />
              Internal
            </span>
          )}
        </div>

        <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-slate-600 dark:text-slate-300 sm:text-sm">
          {room.deskripsi}
        </p>

        {/* Layout Chips */}
        {layouts.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {layouts.slice(0, 3).map((l) => (
              <span
                key={l.name}
                className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-navy-800 dark:text-slate-300"
              >
                {l.name} ({l.capacity})
              </span>
            ))}
          </div>
        )}

        {/* Fasilitas Ikon */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {facilities.slice(0, 4).map((fac) => {
            const Icon = getFacilityIcon(fac);
            return (
              <span
                key={fac}
                className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-200/80 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:border-navy-700 dark:bg-navy-800/70 dark:text-slate-300"
              >
                <Icon className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="truncate">{fac}</span>
              </span>
            );
          })}
          {facilities.length > 4 && (
            <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-500 dark:bg-navy-800 dark:text-slate-400">
              +{facilities.length - 4} lainnya
            </span>
          )}
        </div>

        {/* Footer Aksi */}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3.5 dark:border-navy-800 sm:gap-3 sm:pt-4">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium text-slate-400">Biaya / Keterangan</p>
            <p className="truncate text-sm font-bold text-navy-900 dark:text-gold-300">
              {room.harga || 'Gratis'}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              to={`/ruangan/${room.id}`}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-navy-700 dark:text-slate-200 dark:hover:bg-navy-800"
            >
              Detail
            </Link>
            {adminOnly ? (
              <span
                title="Ruangan khusus internal — pemesanan hanya dapat dilakukan oleh Admin GA atau Super Admin."
                className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
              >
                <Lock className="h-3.5 w-3.5 shrink-0" />
                Khusus Admin GA
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onQuickBook?.(room, filterParams)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                Pesan
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
