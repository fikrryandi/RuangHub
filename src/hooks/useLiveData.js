import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';
import { useLiveDataContext } from '../contexts/LiveDataContext';
import { DEFAULT_SETTINGS_FALLBACK } from '../config/constants';

/**
 * Custom hook utama RuangHub untuk mengakses status koneksi LIVE, waktu server tersinkron,
 * serta data publik (ruangan, jadwal aktif, dan pengaturan) yang selalu terbarui otomatis.
 */
export function useLiveData() {
  return useLiveDataContext();
}

export function usePublicLiveData() {
  const { apiConfigured, markConnected } = useLiveDataContext();

  const query = useQuery({
    queryKey: ['public-data'],
    queryFn: async () => {
      const start = Date.now();
      const data = await api.getPublicData();
      markConnected(data.server_timestamp_ms, Date.now() - start, data.data_version);
      return data;
    },
    enabled: apiConfigured,
    staleTime: 1000 * 60 * 5, // Hanya di-refetch otomatis ketika data_version berubah
    placeholderData: (prev) => prev, // Mencegah kedipan/layout shift saat update live
    retry: 3,
    retryDelay: (attempt) => Math.min(4000, 1000 * attempt),
  });

  return {
    ...query,
    rooms: query.data?.rooms || [],
    bookings: query.data?.bookings || [],
    items: query.data?.items || [],
    recurringSchedules: query.data?.recurring_schedules || [],
    settings: { ...DEFAULT_SETTINGS_FALLBACK, ...(query.data?.settings || {}) },
  };
}
