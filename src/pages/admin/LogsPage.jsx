import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, ScrollText } from 'lucide-react';
import { api } from '../../services/api';
import { useLiveData } from '../../hooks/useLiveData';
import { TableRowSkeleton } from '../../components/common/Skeleton';
import { formatIsoWib } from '../../utils/time';

export function LogsPage() {
  const { apiConfigured } = useLiveData();
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');

  const query = useQuery({
    queryKey: ['admin-logs'],
    queryFn: () => api.getLogs(),
    enabled: apiConfigured,
    staleTime: 1000 * 60 * 5,
    placeholderData: (prev) => prev,
  });

  const logs = query.data?.logs || [];

  const uniqueActions = useMemo(() => {
    const s = new Set();
    logs.forEach((l) => l.aksi && s.add(l.aksi));
    return Array.from(s).sort();
  }, [logs]);

  const filtered = useMemo(() => {
    return logs.filter((l) => {
      if (actionFilter && l.aksi !== actionFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          String(l.user).toLowerCase().includes(q) ||
          String(l.aksi).toLowerCase().includes(q) ||
          String(l.detail).toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [logs, actionFilter, search]);

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-navy-950 via-indigo-950 to-slate-900 p-5 text-white shadow-elevated sm:p-6">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-indigo-400/20 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-400/20 px-3 py-1 text-[11px] font-bold text-indigo-200">
              <ScrollText className="h-3.5 w-3.5" /> Audit Trail Realtime
            </span>
            <h2 className="mt-1.5 text-xl font-extrabold text-white sm:text-2xl">
              Log Aktivitas Sistem (Live)
            </h2>
            <p className="mt-0.5 text-xs text-slate-200/85">
              Mencatat seluruh aksi booking, check-in, checkout, override, login, dan perubahan data
              secara otomatis.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-300" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari user, kode, detail..."
                className="rounded-xl border border-white/20 bg-white/10 py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-300 backdrop-blur-md focus:border-emerald-400 focus:outline-none"
              />
            </div>
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="rounded-xl border border-white/20 bg-navy-900/85 px-3 py-2 text-xs font-semibold text-white"
            >
              <option value="">Semua Aksi</option>
              {uniqueActions.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-soft dark:border-navy-800 dark:bg-navy-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-gradient-to-r from-navy-950 via-navy-900 to-indigo-950 text-[11px] font-bold uppercase text-indigo-100">
                <th className="px-4 py-3.5">Waktu (WIB)</th>
                <th className="px-4 py-3.5">Aktor</th>
                <th className="px-4 py-3.5">Aksi</th>
                <th className="px-4 py-3.5">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {query.isLoading ? (
                [1, 2, 3, 4, 5].map((i) => <TableRowSkeleton key={i} cols={4} />)
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-slate-400">
                    Tidak ada catatan log yang sesuai.
                  </td>
                </tr>
              ) : (
                filtered.map((log, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-navy-800/40">
                    <td className="tabular-nums whitespace-nowrap px-4 py-3 text-slate-500 dark:text-slate-400">
                      {formatIsoWib(log.timestamp)}
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-800 dark:text-white">
                      {log.user}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-navy-800 dark:bg-navy-800 dark:text-emerald-300">
                        {log.aksi}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{log.detail}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
