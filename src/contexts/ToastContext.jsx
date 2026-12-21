import { createContext, useCallback, useContext, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

const ICONS = {
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
  info: Info,
};

const STYLES = {
  success:
    'border-emerald-200 bg-white text-slate-800 dark:border-emerald-500/30 dark:bg-navy-900 dark:text-slate-100',
  warning:
    'border-amber-200 bg-white text-slate-800 dark:border-amber-500/30 dark:bg-navy-900 dark:text-slate-100',
  error:
    'border-rose-200 bg-white text-slate-800 dark:border-rose-500/30 dark:bg-navy-900 dark:text-slate-100',
  info:
    'border-sky-200 bg-white text-slate-800 dark:border-sky-500/30 dark:bg-navy-900 dark:text-slate-100',
};

const ICON_COLORS = {
  success: 'text-emerald-500',
  warning: 'text-amber-500',
  error: 'text-rose-500',
  info: 'text-sky-500',
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    ({ title, message, type = 'info', duration = 4500 }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-4), { id, title, message, type }]);
      if (duration > 0) {
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, duration);
      }
      return id;
    },
    []
  );

  const toast = {
    success: (message, title = 'Berhasil') => addToast({ title, message, type: 'success' }),
    error: (message, title = 'Gagal') => addToast({ title, message, type: 'error', duration: 6000 }),
    warning: (message, title = 'Perhatian') => addToast({ title, message, type: 'warning', duration: 6500 }),
    info: (message, title = 'Informasi') => addToast({ title, message, type: 'info' }),
  };

  return (
    <ToastContext.Provider value={{ toast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 right-4 z-[90] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5 sm:bottom-6 sm:right-6"
      >
        <AnimatePresence mode="popLayout">
          {toasts.map((t) => {
            const Icon = ICONS[t.type] || Info;
            return (
              <motion.div
                key={t.id}
                layout
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, x: 40, scale: 0.95 }}
                transition={{ duration: 0.2 }}
                className={`pointer-events-auto flex items-start gap-3 rounded-2xl border p-4 shadow-elevated backdrop-blur-md ${STYLES[t.type]}`}
              >
                <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${ICON_COLORS[t.type]}`} />
                <div className="min-w-0 flex-1">
                  {t.title && <p className="text-sm font-semibold leading-snug">{t.title}</p>}
                  {t.message && (
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {t.message}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  aria-label="Tutup notifikasi"
                  className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-navy-800 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast harus digunakan di dalam ToastProvider');
  return ctx;
}
