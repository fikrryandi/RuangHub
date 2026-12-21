import { BOOKING_STATUS } from '../../config/constants';

export function StatusBadge({ status, isOverdue = false, compact = false }) {
  if (status === 'berlangsung' && isOverdue) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
        {compact ? 'Lewat Estimasi' : 'Melewati Estimasi — Menunggu Checkout'}
      </span>
    );
  }

  const info = BOOKING_STATUS[status] || {
    label: status || '-',
    shortLabel: status || '-',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${info.badgeClass}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${info.dotClass} ${
          status === 'berlangsung' ? 'animate-pulse' : ''
        }`}
      />
      {compact ? info.shortLabel : info.label}
    </span>
  );
}
