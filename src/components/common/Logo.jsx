export function Logo({
  size = 'md',
  showTagline = false,
  customLogoUrl = '',
  appName = 'Booking Room',
  companyName = '',
  inverted = false,
}) {
  const iconSize = size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-12 w-12' : 'h-10 w-10';
  const textSize = size === 'sm' ? 'text-sm sm:text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';
  const cleanName = String(appName || 'Booking Room').trim() || 'Booking Room';
  const subText = String(companyName || '').trim() || (showTagline ? 'Booking Ruangan Realtime' : '');
  const logoSrc = customLogoUrl || '/favicon.png';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${iconSize} relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-0.5 shadow-sm ring-1 ring-slate-200/90 dark:ring-white/20`}
      >
        <img
          src={logoSrc}
          alt={`Logo ${cleanName}`}
          className="h-full w-full rounded-lg object-contain"
        />
      </div>
      <div className="min-w-0 leading-tight">
        <span
          className={`${textSize} block truncate font-extrabold tracking-tight ${
            inverted ? 'text-white' : 'text-navy-950 dark:text-white'
          }`}
        >
          {cleanName}
        </span>
        {subText && (
          <p
            className={`max-w-[180px] truncate text-[11px] font-semibold sm:max-w-[230px] ${
              inverted
                ? 'text-emerald-300/95'
                : 'text-slate-500 dark:text-slate-400'
            }`}
            title={subText}
          >
            {subText}
          </p>
        )}
      </div>
    </div>
  );
}
