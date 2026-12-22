export function Logo({ size = 'md', showTagline = false, customLogoUrl = '', appName = 'RuangHub' }) {
  const iconSize = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';
  const cleanName = String(appName || 'RuangHub').trim() || 'RuangHub';
  const isDefaultRuangHub = cleanName.toLowerCase() === 'ruanghub';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      {customLogoUrl ? (
        <img
          src={customLogoUrl}
          alt={`Logo ${cleanName}`}
          className={`${iconSize} shrink-0 rounded-xl object-cover ring-1 ring-slate-200 dark:ring-navy-700`}
        />
      ) : (
        <div
          className={`${iconSize} relative flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-navy-900 via-navy-800 to-navy-950 shadow-sm ring-1 ring-gold-400/40`}
        >
          <svg viewBox="0 0 64 64" className="h-6 w-6" fill="none" aria-hidden="true">
            <path
              d="M17 45V19h15c6 0 9.8 3.3 9.8 8.4 0 3.8-2.1 6.6-5.5 7.7L43 45h-6.8l-5.7-7.7H23.2V45H17zm6.2-12.8h8.3c2.6 0 4.2-1.4 4.2-3.6 0-2.3-1.6-3.6-4.2-3.6h-8.3v7.2z"
              fill="#10b981"
            />
            <circle cx="48" cy="19" r="5.5" fill="#e5ad2e" />
          </svg>
        </div>
      )}
      <div className="leading-tight">
        {isDefaultRuangHub ? (
          <span className={`${textSize} font-extrabold tracking-tight text-navy-950 dark:text-white`}>
            Ruang<span className="text-emerald-600 dark:text-emerald-400">Hub</span>
          </span>
        ) : (
          <span className={`${textSize} font-extrabold tracking-tight text-navy-950 dark:text-white`}>
            {cleanName}
          </span>
        )}
        {showTagline && (
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Booking Ruangan Realtime
          </p>
        )}
      </div>
    </div>
  );
}
