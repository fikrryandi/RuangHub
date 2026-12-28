import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, getStoredToken, isApiConfigured } from '../services/api';

const LiveDataContext = createContext(null);

/**
 * Mesin Smart Polling Realtime RuangHub:
 * - Memeriksa endpoint ringan `getVersion` setiap N detik (min 3 detik, dari Settings).
 * - Hanya men-trigger refetch data (invalidateQueries) saat `data_version` berubah.
 * - Menyinkronkan jam perangkat dengan waktu server Apps Script secara berkala.
 * - Berhenti otomatis saat tab tidak aktif (Page Visibility API) dan langsung sync saat kembali aktif.
 * - Menangani offline/online serta exponential backoff otomatis tanpa tombol refresh manual.
 */
export function LiveDataProvider({ children }) {
  const queryClient = useQueryClient();

  const [liveStatus, setLiveStatus] = useState(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'disconnected' : 'syncing'
  );
  const [dataVersion, setDataVersion] = useState(0);
  const [intervalSeconds, setIntervalSeconds] = useState(5);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [apiConfigured] = useState(() => isApiConfigured());

  const versionRef = useRef(0);
  const failCountRef = useRef(0);
  const intervalRef = useRef(5);
  const timerRef = useRef(null);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  const syncServerTime = useCallback((serverTimestampMs, rttMs = 0) => {
    if (!serverTimestampMs || Number.isNaN(Number(serverTimestampMs))) return;
    const adjustedServerMs = Number(serverTimestampMs) + Math.round(rttMs / 2);
    const offset = adjustedServerMs - Date.now();
    setServerOffsetMs(offset);
  }, []);

  const getSyncedNow = useCallback(() => {
    return new Date(Date.now() + serverOffsetMs);
  }, [serverOffsetMs]);

  const invalidateLiveQueries = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['public-data'] });
    queryClient.invalidateQueries({ queryKey: ['room-availability'] });
    queryClient.invalidateQueries({ queryKey: ['check-status'] });
    queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
    queryClient.invalidateQueries({ queryKey: ['ob-tasks'] });
    queryClient.invalidateQueries({ queryKey: ['admin-logs'] });
    queryClient.invalidateQueries({ queryKey: ['admin-reports'] });
    queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    queryClient.invalidateQueries({ queryKey: ['admin-recurring'] });
    queryClient.invalidateQueries({ queryKey: ['admin-items'] });
  }, [queryClient]);

  const markConnected = useCallback(
    (serverTimestampMs, rttMs = 0, nextVer = null) => {
      failCountRef.current = 0;
      if (serverTimestampMs) {
        syncServerTime(serverTimestampMs, rttMs);
      }
      if (nextVer && Number(nextVer) > versionRef.current) {
        versionRef.current = Number(nextVer);
        setDataVersion(Number(nextVer));
      }
      const syncedMs = serverTimestampMs
        ? Number(serverTimestampMs) + Math.round(rttMs / 2)
        : Date.now() + serverOffsetMs;
      setLastUpdated(new Date(syncedMs));
      setLiveStatus('live');
    },
    [serverOffsetMs, syncServerTime]
  );

  const notifyLocalMutation = useCallback(
    (nextVersion) => {
      if (nextVersion && Number(nextVersion) > versionRef.current) {
        versionRef.current = Number(nextVersion);
        setDataVersion(Number(nextVersion));
      }
      setLastUpdated(new Date(Date.now() + serverOffsetMs));
      invalidateLiveQueries();
    },
    [invalidateLiveQueries, serverOffsetMs]
  );

  useEffect(() => {
    mountedRef.current = true;

    const clearTimer = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const isAdminSessionActive = () => {
      try {
        return Boolean(getStoredToken()) && window.location.pathname.startsWith('/admin');
      } catch {
        return false;
      }
    };

    const scheduleNext = (delayMs) => {
      clearTimer();
      if (!mountedRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) {
        // Untuk sisi publik, hentikan polling saat tab tidak aktif (hemat kuota).
        // Khusus panel admin & TKC yang sedang login, perlambat polling ke 10 detik agar
        // notifikasi suara & desktop tetap masuk secara realtime di latar belakang!
        if (!isAdminSessionActive()) return;
        const bgDelay = Math.max(10000, delayMs);
        timerRef.current = setTimeout(() => {
          pollVersion();
        }, bgDelay);
        return;
      }
      timerRef.current = setTimeout(() => {
        pollVersion();
      }, delayMs);
    };

    const pollVersion = async () => {
      if (!mountedRef.current) return;
      if (!apiConfigured) {
        setLiveStatus('disconnected');
        return;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setLiveStatus('disconnected');
        return;
      }
      if (inFlightRef.current) return;

      inFlightRef.current = true;
      // Tampilkan "Menyinkronkan..." saat pertama kali, saat pulih dari putus, atau saat akan ambil data baru
      if (failCountRef.current > 0 || versionRef.current === 0) {
        setLiveStatus('syncing');
      }

      const startedAt = Date.now();
      try {
        const res = await api.getVersion();
        const rtt = Date.now() - startedAt;

        if (!mountedRef.current) return;

        const wasDisconnected = failCountRef.current > 0;
        failCountRef.current = 0;

        if (res.server_timestamp_ms) {
          syncServerTime(res.server_timestamp_ms, rtt);
        }

        const nextInterval = Math.max(3, Number(res.interval_refresh_detik || 5));
        intervalRef.current = nextInterval;
        setIntervalSeconds(nextInterval);

        const serverVer = Number(res.data_version || 1);
        const hasVersionChanged = versionRef.current !== 0 && serverVer !== versionRef.current;

        if (hasVersionChanged || wasDisconnected) {
          setLiveStatus('syncing');
          versionRef.current = serverVer;
          setDataVersion(serverVer);
          invalidateLiveQueries();
          // Kembali ke LIVE setelah query aktif mulai/selesai menyinkronkan
          setTimeout(() => {
            if (mountedRef.current && failCountRef.current === 0) {
              setLiveStatus('live');
            }
          }, 550);
        } else {
          versionRef.current = serverVer;
          setDataVersion(serverVer);
          setLiveStatus('live');
        }

        const syncedMs = res.server_timestamp_ms
          ? Number(res.server_timestamp_ms) + Math.round(rtt / 2)
          : Date.now();
        setLastUpdated(new Date(syncedMs));

        scheduleNext(nextInterval * 1000);
      } catch {
        if (!mountedRef.current) return;
        failCountRef.current += 1;
        // Toleransi 1 kali gangguan jaringan sesaat agar tidak langsung berkedip merah "Terputus"
        if (failCountRef.current === 1 && navigator.onLine) {
          setLiveStatus('syncing');
          scheduleNext(1500);
        } else {
          setLiveStatus('disconnected');
          // Auto-reconnect cepat dengan exponential backoff ringan (2s, 4s, 6s, maks 10s)
          const backoffMs = Math.min(10000, 2000 * failCountRef.current);
          scheduleNext(backoffMs);
        }
      } finally {
        inFlightRef.current = false;
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (isAdminSessionActive()) {
          scheduleNext(10000);
        } else {
          clearTimer();
        }
      } else {
        pollVersion();
      }
    };

    const handleOnline = () => {
      failCountRef.current = 0;
      setLiveStatus('syncing');
      pollVersion();
    };

    const handleOffline = () => {
      clearTimer();
      setLiveStatus('disconnected');
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    pollVersion();

    return () => {
      mountedRef.current = false;
      clearTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [apiConfigured, invalidateLiveQueries, syncServerTime]);

  return (
    <LiveDataContext.Provider
      value={{
        liveStatus,
        dataVersion,
        intervalSeconds,
        serverOffsetMs,
        lastUpdated,
        apiConfigured,
        getSyncedNow,
        syncServerTime,
        markConnected,
        notifyLocalMutation,
        invalidateLiveQueries,
      }}
    >
      {children}
    </LiveDataContext.Provider>
  );
}

export function useLiveDataContext() {
  const ctx = useContext(LiveDataContext);
  if (!ctx) throw new Error('useLiveDataContext harus digunakan di dalam LiveDataProvider');
  return ctx;
}
