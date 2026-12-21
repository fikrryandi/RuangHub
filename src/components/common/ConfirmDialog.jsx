import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { Modal } from './Modal';

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title = 'Konfirmasi Tindakan',
  description = '',
  confirmLabel = 'Ya, Lanjutkan',
  cancelLabel = 'Batal',
  variant = 'primary', // primary | danger | warning
  loading = false,
  children,
}) {
  const btnClass =
    variant === 'danger'
      ? 'bg-rose-600 hover:bg-rose-700 text-white focus:ring-rose-500'
      : variant === 'warning'
      ? 'bg-amber-500 hover:bg-amber-600 text-navy-950 focus:ring-amber-400'
      : 'bg-emerald-600 hover:bg-emerald-700 text-white focus:ring-emerald-500';

  const Icon = variant === 'primary' ? CheckCircle2 : AlertTriangle;
  const iconWrap =
    variant === 'danger'
      ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
      : variant === 'warning'
      ? 'bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400'
      : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400';

  return (
    <Modal open={open} onClose={loading ? undefined : onClose} maxWidth="max-w-md">
      <div className="flex flex-col items-center text-center">
        <div className={`mb-3 flex h-12 w-12 items-center justify-center rounded-2xl ${iconWrap}`}>
          <Icon className="h-6 w-6" />
        </div>
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">{title}</h3>
        {description && (
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {description}
          </p>
        )}
      </div>

      {children && <div className="mt-4">{children}</div>}

      <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
        <button
          type="button"
          disabled={loading}
          onClick={onClose}
          className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-navy-700 dark:text-slate-200 dark:hover:bg-navy-800 sm:w-auto"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={onConfirm}
          className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold shadow-sm transition focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-60 sm:w-auto ${btnClass}`}
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
