import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Menu,
  Bell,
  BellRing,
  Sun,
  Moon,
  LogOut,
  ChevronDown,
  Volume2,
  VolumeX,
  AlertTriangle,
  Clock,
  Coffee,
  ExternalLink,
  CheckCircle2,
  MessageCircle,
  Repeat,
  Smartphone,
  UserCog,
  X,
} from 'lucide-react';
import { Sidebar } from './Sidebar';
import { RealtimeClock } from '../common/RealtimeClock';
import { LiveIndicator } from '../common/LiveIndicator';
import { InstallPwaButton } from '../common/InstallPwaButton';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { useLiveData } from '../../hooks/useLiveData';
import { api } from '../../services/api';
import {
  initAudioAutoUnlock,
  isNotificationSoundEnabled,
  isVoiceAnnouncementEnabled,
  playNotificationChime,
  setNotificationSoundEnabled,
  setVoiceAnnouncementEnabled,
  unlockNotificationAudio,
} from '../../utils/sound';
import {
  getBrowserNotificationPermission,
  isBrowserNotificationSupported,
  requestBrowserNotificationPermission,
  showBrowserNotification,
} from '../../utils/notifications';
import {
  isWebPushSupported,
  sendTestBackgroundPush,
  subscribeBackgroundPush,
  syncExistingPushSubscriptionSilently,
  unsubscribeBackgroundPush,
} from '../../utils/pwaPush';
import { formatTanggalId, getWibParts, timeToMinutes } from '../../utils/time';

const SIDEBAR_OPEN_KEY = 'ruanghub_sidebar_desktop_open';
const SIDEBAR_COMPACT_KEY = 'ruanghub_sidebar_compact';
const NOTIF_SETUP_DONE_KEY = 'ruanghub_notif_setup_done';

const PAGE_TITLES = {
  '/admin': 'Dashboard',
  '/admin/bookings': 'Manajemen Booking',
  '/admin/sedang-dipakai': 'Ruangan Sedang Dipakai',
  '/admin/live-chat': 'Live Chat Resepsionis',
  '/admin/tkc': 'Tugas Persiapan TKC',
  '/admin/ob': 'Tugas Persiapan TKC',
  '/admin/kalender': 'Kalender Jadwal',
  '/admin/ruangan': 'Kelola Ruangan',
  '/admin/buat-booking': 'Buat Booking Manual',
  '/admin/profil': 'Pengaturan Akun & Profil',
  '/admin/jadwal-tetap': 'Jadwal Tetap Mingguan',
  '/admin/barang': 'Barang Resepsionis',
  '/admin/kelola-admin': 'Kelola Akun Admin',
  '/admin/laporan': 'Statistik & Laporan',
  '/admin/log': 'Log Aktivitas Live',
  '/admin/pengaturan': 'Pengaturan Web & Sistem',
};

export function AdminLayout() {
  const { user, isSuperAdmin, isOb, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { toast } = useToast();
  const { apiConfigured, syncServerTime, getSyncedNow } = useLiveData();
  const location = useLocation();
  const navigate = useNavigate();

  const roleLabel =
    user?.role === 'superadmin'
      ? 'Super Admin'
      : user?.role === 'tkc' || user?.role === 'ob'
      ? 'Tim TKC'
      : 'Admin';

  const [desktopOpen, setDesktopOpen] = useState(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_OPEN_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [compactMode, setCompactMode] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_COMPACT_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => isNotificationSoundEnabled());
  const [voiceEnabled, setVoiceEnabled] = useState(() => isVoiceAnnouncementEnabled());
  const [browserNotifPerm, setBrowserNotifPerm] = useState(() =>
    getBrowserNotificationPermission()
  );
  const [pushState, setPushState] = useState({
    supported: isWebPushSupported(),
    configured: true,
    active: false,
    busy: false,
    testing: false,
  });
  const [notifSetupDone, setNotifSetupDone] = useState(() => {
    try {
      if (getBrowserNotificationPermission() === 'granted') {
        localStorage.setItem(NOTIF_SETUP_DONE_KEY, '1');
        return true;
      }
      return localStorage.getItem(NOTIF_SETUP_DONE_KEY) === '1';
    } catch {
      return false;
    }
  });

  // Auto-unlock audio di latar belakang (langsung aktif tanpa banner berulang)
  useEffect(() => {
    initAudioAutoUnlock();
  }, []);

  // Sinkronisasi diam-diam Background Web Push saat Admin / Super Admin / TKC login
  useEffect(() => {
    let mounted = true;
    if (!user?.id || !isWebPushSupported()) return undefined;
    syncExistingPushSubscriptionSilently().then((res) => {
      if (!mounted) return;
      setPushState((prev) => ({
        ...prev,
        configured: res.configured,
        active: res.active,
      }));
      setBrowserNotifPerm(getBrowserNotificationPermission());
    });
    return () => {
      mounted = false;
    };
  }, [user?.id]);

  const notifRef = useRef(null);
  const profileRef = useRef(null);
  const knownBookingIdsRef = useRef(null);
  const knownObTaskIdsRef = useRef(null);
  const alertedWarningsRef = useRef(new Set());
  const alertedOverdueRef = useRef(new Map());
  const alertedRecurringRef = useRef(new Set());
  const knownChatIdsRef = useRef(null);
  const prevChatUnreadMapRef = useRef(null);
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const [unreadChatSessions, setUnreadChatSessions] = useState([]);
  const [overdueTick, setOverdueTick] = useState(0);

  // Pantau Live Chat masuk & pesan pegawai belum dibaca secara realtime (5 dtk aktif / 12 dtk background)
  // Memicu: Badge Lonceng Header, Badge Sidebar, Judul Tab, Toast, Popup Desktop/HP, & Suara!
  useEffect(() => {
    if (isOb || !apiConfigured) return undefined;
    let active = true;
    let timer = null;

    const checkUnreadChats = async () => {
      if (!active || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
      try {
        const res = await api.getChatSessions();
        if (!active) return;

        const allSessions = res.sessions || [];
        const needAttention = allSessions.filter(
          (s) => s.status !== 'selesai' && (s.unread_count > 0 || s.status === 'baru')
        );
        const unreadOnlyCount = allSessions.filter(
          (s) => s.status !== 'selesai' && s.unread_count > 0
        ).length;
        const badgeCount = Math.max(unreadOnlyCount, Number(res.summary?.baru || 0));

        setUnreadChatSessions(needAttention);
        setChatUnreadCount(badgeCount);

        if (knownChatIdsRef.current === null || prevChatUnreadMapRef.current === null) {
          knownChatIdsRef.current = new Set(allSessions.map((s) => s.chat_id));
          prevChatUnreadMapRef.current = new Map(
            allSessions.map((s) => [s.chat_id, Number(s.unread_count || 0)])
          );
        } else {
          const newlyCreated = allSessions.filter(
            (s) => !knownChatIdsRef.current.has(s.chat_id) && s.status !== 'selesai'
          );
          const newlyMessaged = allSessions.filter((s) => {
            if (s.status === 'selesai') return false;
            const prevCount = prevChatUnreadMapRef.current.get(s.chat_id) || 0;
            return Number(s.unread_count || 0) > prevCount;
          });

          // Gabungkan sesi yang memicu notifikasi (hindari duplikasi untuk chat yang sama)
          const alertTargetsMap = new Map();
          newlyMessaged.forEach((s) => alertTargetsMap.set(s.chat_id, { session: s, type: 'message' }));
          newlyCreated.forEach((s) => {
            if (!alertTargetsMap.has(s.chat_id)) {
              alertTargetsMap.set(s.chat_id, { session: s, type: 'new_session' });
            }
          });

          const alertList = Array.from(alertTargetsMap.values());
          const onLiveChatPage = location.pathname === '/admin/live-chat';
          const shouldAlert = alertList.length > 0 && (!onLiveChatPage || document.hidden);

          if (shouldAlert) {
            alertList.forEach(({ session: s, type }) => {
              const titleText =
                type === 'new_session' ? 'Live Chat Baru Masuk!' : 'Pesan Live Chat Baru!';
              const bodyText =
                type === 'new_session'
                  ? `${s.nama} (${s.departemen}) memulai percakapan Live Chat${s.booking_id ? ` • Kode: ${s.booking_id}` : ''}.`
                  : `${s.nama} (${s.departemen}): "${s.last_message}"`;

              toast.info(bodyText, titleText);
              showBrowserNotification({
                title: `${titleText} — ${s.nama}`,
                body: bodyText,
                tag: `livechat-${s.chat_id}`,
                onClick: () => navigate(`/admin/live-chat?chat=${encodeURIComponent(s.chat_id)}`),
              });
            });

            const first = alertList[0];
            const speech =
              alertList.length === 1
                ? first.type === 'new_session'
                  ? `Live chat baru masuk dari ${first.session.nama}, departemen ${first.session.departemen}.`
                  : `Pesan live chat baru dari ${first.session.nama}, departemen ${first.session.departemen}.`
                : `Ada ${alertList.length} pesan live chat baru dari pegawai. Silakan periksa menu Live Chat.`;
            playNotificationChime('chat_message', speech);
          }

          allSessions.forEach((s) => {
            knownChatIdsRef.current.add(s.chat_id);
            prevChatUnreadMapRef.current.set(s.chat_id, Number(s.unread_count || 0));
          });
        }
      } catch {
        // Abaikan error sementara saat polling background
      } finally {
        if (active) {
          const delay = document.hidden ? 12000 : 5000;
          timer = setTimeout(checkUnreadChats, delay);
        }
      }
    };

    checkUnreadChats();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [isOb, apiConfigured, location.pathname, navigate, toast]);

  // Tick tiap 15 detik untuk mendeteksi booking melewati estimasi selesai secara realtime
  // bahkan ketika data_version di server belum berubah
  useEffect(() => {
    if (isOb) return undefined;
    const timer = setInterval(() => setOverdueTick((t) => t + 1), 15000);
    return () => clearInterval(timer);
  }, [isOb]);

  // Query ringkasan dashboard live (khusus Admin & Super Admin)
  const dashboardQuery = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: async () => {
      const start = Date.now();
      const data = await api.getAdminDashboard();
      if (data.server_timestamp_ms) {
        syncServerTime(data.server_timestamp_ms, Date.now() - start);
      }
      return data;
    },
    enabled: apiConfigured && !isOb,
    staleTime: 1000 * 60 * 5,
    placeholderData: (prev) => prev,
  });

  // Query tugas persiapan OB (live untuk OB, Admin, & Super Admin)
  const obQuery = useQuery({
    queryKey: ['ob-tasks'],
    queryFn: async () => {
      const start = Date.now();
      const data = await api.getObTasks();
      if (data.server_timestamp_ms) {
        syncServerTime(data.server_timestamp_ms, Date.now() - start);
      }
      return data;
    },
    enabled: apiConfigured,
    staleTime: 1000 * 60 * 5,
    placeholderData: (prev) => prev,
  });

  const stats = dashboardQuery.data?.stats || {};
  const recentBookings = dashboardQuery.data?.recent_bookings || [];
  const pendingRecentBookings = useMemo(
    () => recentBookings.filter((b) => b.status === 'pending'),
    [recentBookings]
  );
  const serverOverdueBookings = dashboardQuery.data?.overdue_bookings || [];
  const activeBookings = dashboardQuery.data?.active_bookings || [];
  const nextWarnings = dashboardQuery.data?.next_booking_warnings || [];
  const serverRecurringToday = dashboardQuery.data?.recurring_today || [];

  // Hitung status realtime Jadwal Tetap hari ini (akan mulai <=15 mnt / sedang berlangsung)
  const liveRecurringToday = useMemo(() => {
    const nowParts = getWibParts(getSyncedNow());
    return serverRecurringToday
      .filter((r) => r.status !== 'selesai' && r.status !== 'cancelled' && r.status !== 'tidak_hadir')
      .map((r) => {
        const startMin = timeToMinutes(r.jam_mulai);
        const endMin = timeToMinutes(r.jam_selesai);
        const minsUntil = startMin - nowParts.totalMinutes;
        const isStartingSoon = r.status === 'approved' && minsUntil > 0 && minsUntil <= 15;
        const isRunningNow =
          r.status === 'berlangsung' ||
          (r.status === 'approved' && nowParts.totalMinutes >= startMin && nowParts.totalMinutes < endMin);
        return {
          ...r,
          minutes_until_start: minsUntil,
          is_starting_soon: isStartingSoon,
          is_running_now: isRunningNow,
        };
      });
  }, [serverRecurringToday, getSyncedNow, overdueTick]);

  const urgentRecurringToday = useMemo(
    () => liveRecurringToday.filter((r) => r.is_starting_soon || r.is_running_now),
    [liveRecurringToday]
  );

  // Gabungkan data overdue dari server + kalkulasi realtime jam sekarang terhadap sesi berlangsung
  const overdueBookings = useMemo(() => {
    const nowParts = getWibParts(getSyncedNow());
    const map = new Map();
    serverOverdueBookings.forEach((b) => {
      if (b?.id) map.set(b.id, b);
    });
    activeBookings.forEach((b) => {
      if (!b || b.status !== 'berlangsung') return;
      const endMin = timeToMinutes(b.jam_selesai);
      const isPast =
        b.tanggal < nowParts.dateStr ||
        (b.tanggal === nowParts.dateStr && nowParts.totalMinutes > endMin);
      if (isPast) {
        const overdueMins =
          b.tanggal === nowParts.dateStr ? Math.max(1, nowParts.totalMinutes - endMin) : 60;
        map.set(b.id, { ...b, is_overdue: true, overdue_minutes: overdueMins });
      }
    });
    return Array.from(map.values());
  }, [serverOverdueBookings, activeBookings, getSyncedNow, overdueTick]);

  const obTasks = obQuery.data?.tasks || [];
  const obPendingTasks = useMemo(
    () => obTasks.filter((t) => t.status !== 'selesai' && t.status_ob === 'belum'),
    [obTasks]
  );
  const obPendingCount = Number(obQuery.data?.stats?.belum || 0);

  const settings = isOb
    ? obQuery.data?.settings || {}
    : dashboardQuery.data?.settings || obQuery.data?.settings || {};
  const webName = settings.nama_web || 'Booking Room';
  const companyName = settings.nama_instansi || '';

  // Perbarui judul tab browser secara realtime jika ada booking pending / Live Chat baru / tugas TKC baru
  useEffect(() => {
    if (isOb) {
      if (obPendingCount > 0) {
        document.title = `(${obPendingCount}) Tugas TKC Baru — ${webName}`;
      } else {
        document.title = `${webName} — Panel Tim TKC Realtime`;
      }
    } else {
      const pendingCount = Number(stats.pending || 0);
      if (chatUnreadCount > 0 && pendingCount > 0) {
        document.title = `(${chatUnreadCount + pendingCount}) Chat & Booking Baru — ${webName} Admin`;
      } else if (chatUnreadCount > 0) {
        document.title = `(${chatUnreadCount}) Live Chat Baru — ${webName} Admin`;
      } else if (pendingCount > 0) {
        document.title = `(${pendingCount}) Booking Baru — ${webName} Admin`;
      } else {
        document.title = `${webName} — Panel Admin Realtime`;
      }
    }
    return () => {
      document.title = `${webName} — Booking Ruangan Realtime`;
    };
  }, [isOb, obPendingCount, stats.pending, chatUnreadCount, webName]);

  // Khusus Role TKC: Deteksi booking baru di-ACC admin -> Toast + Suara Penuh + Notifikasi Desktop!
  useEffect(() => {
    if (!isOb || !obQuery.isSuccess) return;
    if (knownObTaskIdsRef.current === null) {
      knownObTaskIdsRef.current = new Set(obTasks.map((t) => t.id));
      return;
    }
    const newlyApproved = obTasks.filter(
      (t) => !knownObTaskIdsRef.current.has(t.id) && t.status !== 'selesai' && t.status_ob === 'belum'
    );
    if (newlyApproved.length > 0) {
      newlyApproved.forEach((t) => {
        knownObTaskIdsRef.current.add(t.id);
        const pesanInfo = t.pesan_ob ? ` • Pesan: ${t.pesan_ob}` : '';
        toast.info(
          `${t.room_name} (${t.jam_mulai}–${t.jam_selesai} WIB) — ${t.nama_pemesan}${pesanInfo}`,
          'Tugas Persiapan TKC Baru!'
        );
        showBrowserNotification({
          title: `Siapkan Ruangan: ${t.room_name}`,
          body: `${t.nama_pemesan} (${t.asal_instansi}) | ${formatTanggalId(t.tanggal, true)} ${t.jam_mulai}–${t.jam_selesai} WIB${pesanInfo}`,
          tag: `tkc-task-${t.id}`,
          onClick: () => navigate('/admin/tkc'),
        });
      });
      const first = newlyApproved[0];
      const pesanSpeech = first.pesan_ob ? ` Kebutuhan: ${first.pesan_ob}.` : '';
      const speech =
        newlyApproved.length === 1
          ? `Tugas persiapan ruangan baru untuk tim TKC. ${first.room_name}, atas nama ${first.nama_pemesan}.${pesanSpeech}`
          : `Ada ${newlyApproved.length} tugas persiapan ruangan baru untuk tim TKC. Silakan periksa panel TKC.`;
      playNotificationChime('ob_task', speech);
    } else {
      obTasks.forEach((t) => knownObTaskIdsRef.current.add(t.id));
    }
  }, [isOb, obQuery.isSuccess, obTasks, toast, navigate]);

  // Deteksi booking baru masuk -> Toast + Suara Penuh + Notifikasi Desktop/OS!
  useEffect(() => {
    if (isOb || !dashboardQuery.isSuccess) return;
    if (knownBookingIdsRef.current === null) {
      knownBookingIdsRef.current = new Set(recentBookings.map((b) => b.id));
      return;
    }
    const newlyArrived = recentBookings.filter(
      (b) => !knownBookingIdsRef.current.has(b.id) && b.status === 'pending'
    );
    if (newlyArrived.length > 0) {
      newlyArrived.forEach((b) => {
        knownBookingIdsRef.current.add(b.id);
        const detailMsg = `${b.nama_pemesan} (${b.asal_instansi}) • ${b.room_name} • ${formatTanggalId(
          b.tanggal,
          true
        )} ${b.jam_mulai}–${b.jam_selesai} WIB`;
        toast.info(detailMsg, 'Booking Baru Masuk!');
        showBrowserNotification({
          title: `Booking Baru: ${b.room_name}`,
          body: `${b.nama_pemesan} (${b.asal_instansi}) — ${b.keperluan} | ${formatTanggalId(
            b.tanggal,
            true
          )} ${b.jam_mulai}–${b.jam_selesai} WIB`,
          tag: `booking-${b.id}`,
          onClick: () => navigate('/admin/bookings?status=pending'),
        });
      });
      const first = newlyArrived[0];
      const speech =
        newlyArrived.length === 1
          ? `Booking ruangan baru masuk untuk ${first.room_name}, atas nama ${first.nama_pemesan} dari ${first.asal_instansi}.`
          : `Ada ${newlyArrived.length} permintaan booking ruangan baru masuk. Silakan periksa panel admin.`;
      playNotificationChime('new_booking', speech);
    } else {
      recentBookings.forEach((b) => knownBookingIdsRef.current.add(b.id));
    }
  }, [isOb, dashboardQuery.isSuccess, recentBookings, toast, navigate]);

  const markNotifSetupPermanent = () => {
    setNotifSetupDone(true);
    try {
      localStorage.setItem(NOTIF_SETUP_DONE_KEY, '1');
    } catch {
      // Abaikan
    }
  };

  const handleEnableBrowserNotif = async () => {
    await unlockNotificationAudio();
    if (!soundEnabled) {
      setSoundEnabled(true);
      setNotificationSoundEnabled(true);
    }
    const perm = await requestBrowserNotificationPermission();
    setBrowserNotifPerm(perm);
    markNotifSetupPermanent();

    if (perm === 'granted') {
      // Sekaligus daftarkan Background Web Push agar notifikasi tetap masuk walau aplikasi ditutup
      let pushActivated = false;
      if (isWebPushSupported()) {
        setPushState((p) => ({ ...p, busy: true }));
        try {
          await subscribeBackgroundPush();
          pushActivated = true;
          setPushState((p) => ({ ...p, active: true, configured: true, busy: false }));
        } catch (err) {
          setPushState((p) => ({
            ...p,
            busy: false,
            configured: !String(err?.message || '').includes('VAPID'),
          }));
        }
      }

      playNotificationChime(
        isOb ? 'ob_task' : 'new_booking',
        isOb
          ? 'Notifikasi suara tim TKC sudah aktif permanen.'
          : 'Notifikasi suara booking ruangan sudah aktif permanen.'
      );
      showBrowserNotification({
        title: `Notifikasi ${webName} Aktif!`,
        body: pushActivated
          ? 'Notifikasi latar belakang aktif! Anda tetap akan menerima pemberitahuan walaupun aplikasi sedang ditutup.'
          : isOb
          ? 'Izin tersimpan. Anda akan langsung mendengar suara notifikasi setiap ada tugas persiapan ruangan baru.'
          : 'Izin tersimpan. Anda akan langsung mendengar suara notifikasi setiap ada booking ruangan baru masuk.',
        tag: 'ruanghub-notif-enabled',
        url: isOb ? '/admin/tkc' : '/admin',
      });
      toast.success(
        pushActivated
          ? 'Notifikasi suara & latar belakang (walau aplikasi ditutup) aktif!'
          : 'Izin notifikasi suara & popup tersimpan! Tidak perlu diaktifkan ulang.'
      );
    } else if (perm === 'denied') {
      playNotificationChime(isOb ? 'ob_task' : 'new_booking');
      toast.info(
        'Notifikasi suara tetap aktif! Untuk popup desktop, Anda bisa mengizinkannya lewat ikon gembok di bilah alamat browser.'
      );
    } else {
      playNotificationChime(isOb ? 'ob_task' : 'new_booking');
      toast.success('Notifikasi suara aktif! Volume otomatis mengikuti perangkat Anda.');
    }
  };

  const handleToggleBackgroundPush = async () => {
    setPushState((p) => ({ ...p, busy: true }));
    try {
      if (pushState.active) {
        await unsubscribeBackgroundPush();
        setPushState((p) => ({ ...p, active: false, busy: false }));
        toast.info('Notifikasi latar belakang untuk perangkat ini dimatikan.');
      } else {
        await subscribeBackgroundPush();
        setBrowserNotifPerm(getBrowserNotificationPermission());
        markNotifSetupPermanent();
        setPushState((p) => ({ ...p, active: true, configured: true, busy: false }));
        toast.success('Notifikasi latar belakang aktif! Tetap masuk walaupun aplikasi ditutup.');
      }
    } catch (err) {
      const msg = err?.message || 'Gagal mengatur notifikasi latar belakang.';
      setPushState((p) => ({
        ...p,
        busy: false,
        configured: !msg.includes('VAPID'),
      }));
      toast.error(msg);
    }
  };

  const handleSendTestBackgroundPush = async () => {
    setPushState((p) => ({ ...p, testing: true }));
    try {
      const res = await sendTestBackgroundPush(isOb ? '/admin/tkc' : '/admin');
      if (res.sent > 0) {
        toast.success(`Tes Web Push latar belakang terkirim ke ${res.sent} perangkat Anda!`);
      } else {
        toast.info('Perangkat belum terdaftar. Klik "Aktifkan" terlebih dahulu.');
      }
    } catch (err) {
      toast.error(err?.message || 'Gagal mengirim tes Web Push.');
    } finally {
      setPushState((p) => ({ ...p, testing: false }));
    }
  };

  const handleTestLocalNotif = async () => {
    await unlockNotificationAudio();
    if (!soundEnabled) {
      setSoundEnabled(true);
      setNotificationSoundEnabled(true);
    }
    const sampleSpeech = isOb
      ? 'Tes suara tim TKC. Tugas persiapan baru di Ruang Kalimantan, atas nama Budi Santoso.'
      : 'Tes suara admin. Booking baru masuk untuk Ruang Kalimantan, atas nama Budi Santoso dari General Affair.';
    playNotificationChime(isOb ? 'ob_task' : 'new_booking', sampleSpeech);
    toast.info(
      isOb
        ? 'Contoh tugas TKC baru: Ruang Kalimantan — Budi Santoso (volume mengikuti perangkat)'
        : 'Contoh notifikasi booking baru dari Budi Santoso - General Affair (volume mengikuti perangkat)',
      'Tes Notifikasi Suara Live'
    );
    if (browserNotifPerm === 'granted') {
      showBrowserNotification({
        title: `Tes Notifikasi Suara — ${webName}`,
        body: 'Suara notifikasi dan volume mengikuti perangkat Anda berfungsi dengan baik!',
        tag: 'ruanghub-test',
      });
    }
  };

  // Deteksi booking melewati batas waktu estimasi (overdue) -> Toast + Suara + Notifikasi Desktop ke Admin GA!
  useEffect(() => {
    if (isOb || !dashboardQuery.isSuccess) return;
    const nowMs = Date.now();
    const REMINDER_COOLDOWN_MS = 10 * 60 * 1000; // Ingatkan ulang setiap 10 menit bila belum checkout

    const activeOverdueIds = new Set(overdueBookings.map((b) => b.id));
    for (const key of alertedOverdueRef.current.keys()) {
      if (!activeOverdueIds.has(key)) {
        alertedOverdueRef.current.delete(key);
      }
    }

    const toAlert = overdueBookings.filter((item) => {
      const lastMs = alertedOverdueRef.current.get(item.id) || 0;
      return nowMs - lastMs >= REMINDER_COOLDOWN_MS;
    });

    if (toAlert.length > 0) {
      toAlert.forEach((item) => {
        alertedOverdueRef.current.set(item.id, nowMs);
        const minsInfo =
          item.overdue_minutes > 0 ? ` (+${item.overdue_minutes} menit)` : '';
        toast.warning(
          `${item.room_name} dipakai oleh ${item.nama_pemesan} (${item.asal_instansi}) sudah melewati estimasi ${item.jam_selesai} WIB${minsInfo} dan belum checkout.`,
          'Booking Melewati Batas Waktu!'
        );
        showBrowserNotification({
          title: `Melewati Batas: ${item.room_name}`,
          body: `${item.nama_pemesan} (${item.asal_instansi}) melewati estimasi selesai ${item.jam_selesai} WIB dan belum checkout.`,
          tag: `overdue-${item.id}`,
          onClick: () => navigate('/admin/sedang-dipakai'),
        });
      });

      const first = toAlert[0];
      const speech =
        toAlert.length === 1
          ? `Perhatian Admin GA. ${first.room_name} yang digunakan oleh ${first.nama_pemesan} telah melewati batas waktu estimasi pukul ${first.jam_selesai} WIB dan belum checkout.`
          : `Perhatian Admin GA. Ada ${toAlert.length} ruangan yang telah melewati batas waktu estimasi dan belum checkout. Silakan periksa menu Ruangan Sedang Dipakai.`;
      playNotificationChime('warning', speech);
    }
  }, [isOb, dashboardQuery.isSuccess, overdueBookings, toast, navigate]);

  // Deteksi Jadwal Tetap akan mulai (<=15 menit) atau baru mulai berlangsung -> Toast + Popup + Suara ke Admin GA!
  useEffect(() => {
    if (isOb || !dashboardQuery.isSuccess || liveRecurringToday.length === 0) return;

    liveRecurringToday.forEach((rec) => {
      if (rec.is_starting_soon) {
        const key = `soon:${rec.booking_id}`;
        if (!alertedRecurringRef.current.has(key)) {
          alertedRecurringRef.current.add(key);
          const msg = `${rec.judul_kegiatan} di ${rec.room_name} akan dimulai dalam ${rec.minutes_until_start} menit (${rec.jam_mulai}–${rec.jam_selesai} WIB).`;
          toast.info(msg, 'Pengingat Jadwal Tetap!');
          showBrowserNotification({
            title: `Jadwal Tetap Akan Mulai: ${rec.room_name}`,
            body: msg,
            tag: `rec-soon-${rec.booking_id}`,
            onClick: () => navigate('/admin/sedang-dipakai'),
          });
          playNotificationChime(
            'new_booking',
            `Pengingat Admin GA. Jadwal tetap ${rec.judul_kegiatan} di ${rec.room_name} akan dimulai dalam ${rec.minutes_until_start} menit, pukul ${rec.jam_mulai} WIB.`
          );
        }
      } else if (rec.is_running_now) {
        const key = `started:${rec.booking_id}`;
        if (!alertedRecurringRef.current.has(key)) {
          alertedRecurringRef.current.add(key);
          const msg = `${rec.judul_kegiatan} di ${rec.room_name} (${rec.jam_mulai}–${rec.jam_selesai} WIB) telah dimulai dan aktif di Ruangan Sedang Dipakai.`;
          toast.info(msg, 'Jadwal Tetap Sedang Berlangsung');
          showBrowserNotification({
            title: `Jadwal Tetap Dimulai: ${rec.room_name}`,
            body: msg,
            tag: `rec-start-${rec.booking_id}`,
            onClick: () => navigate('/admin/sedang-dipakai'),
          });
          playNotificationChime(
            'new_booking',
            `Pemberitahuan Admin GA. Jadwal tetap ${rec.judul_kegiatan} di ${rec.room_name} telah dimulai dan tercatat sedang berlangsung.`
          );
        }
      }
    });
  }, [isOb, dashboardQuery.isSuccess, liveRecurringToday, toast, navigate]);

  useEffect(() => {
    nextWarnings.forEach((w) => {
      const key = `${w.booking_id}:${w.message}`;
      if (!alertedWarningsRef.current.has(key)) {
        alertedWarningsRef.current.add(key);
        toast.warning(w.message, 'Peringatan Checkout Ruangan');
        playNotificationChime('warning', `Perhatian. ${w.message}`);
      }
    });
  }, [nextWarnings, toast]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target)) setProfileOpen(false);
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const handleToggleSidebar = () => {
    if (window.innerWidth < 1024) {
      setMobileOpen((v) => !v);
    } else {
      setDesktopOpen((prev) => {
        const next = !prev;
        try {
          localStorage.setItem(SIDEBAR_OPEN_KEY, String(next));
        } catch {
          // Abaikan
        }
        return next;
      });
    }
  };

  const handleToggleCompact = () => {
    setCompactMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COMPACT_KEY, String(next));
      } catch {
        // Abaikan
      }
      return next;
    });
  };

  const handleToggleSound = async () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setNotificationSoundEnabled(next);
    if (next) {
      await unlockNotificationAudio();
      markNotifSetupPermanent();
      playNotificationChime(isOb ? 'ob_task' : 'new_booking');
      toast.success('Suara notifikasi diaktifkan (volume mengikuti perangkat Anda).');
    } else {
      toast.info('Suara notifikasi dimatikan.');
    }
  };

  const handleToggleVoice = () => {
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    setVoiceAnnouncementEnabled(next);
    toast.info(
      next
        ? 'Pengumuman suara Bahasa Indonesia diaktifkan.'
        : 'Hanya bunyi bel notifikasi yang akan diputar.'
    );
  };

  const handleLogout = async () => {
    try {
      await unsubscribeBackgroundPush();
    } catch {
      // Abaikan jika gagal melepas push subscription
    }
    if (!isOb) {
      try {
        await api.updateAdminPresence({ online: false });
      } catch {
        // Abaikan jika gagal update status offline saat logout
      }
    }
    await logout();
    toast.info('Anda telah keluar dari panel admin RuangHub.');
    navigate('/admin/login', { replace: true });
  };

  const pageTitle = useMemo(() => {
    return PAGE_TITLES[location.pathname] || 'Panel Admin RuangHub';
  }, [location.pathname]);

  const liveOverdueCount = Math.max(Number(stats.overdue_rooms || 0), overdueBookings.length);

  const totalNotifCount = isOb
    ? obPendingCount
    : (stats.pending || 0) +
      liveOverdueCount +
      (stats.no_show_action || 0) +
      chatUnreadCount +
      urgentRecurringToday.length;

  return (
    <div className="flex min-h-screen items-stretch bg-gradient-to-br from-slate-50 via-sky-50/40 to-emerald-50/40 dark:from-navy-950 dark:via-[#0d1d35] dark:to-navy-950">
      <Sidebar
        isSuperAdmin={isSuperAdmin}
        userRole={user?.role || 'admin'}
        desktopOpen={desktopOpen}
        compactMode={compactMode}
        onToggleCompact={handleToggleCompact}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        pendingCount={stats.pending || 0}
        activeRoomsCount={stats.active_rooms || 0}
        overdueCount={liveOverdueCount}
        obPendingCount={obPendingCount}
        chatUnreadCount={chatUnreadCount}
        logoUrl={settings.logo_url}
        appName={webName}
        companyName={companyName}
      />

      <div className="flex min-w-0 flex-1 flex-col transition-all duration-300">
        {/* Sticky Admin Topbar dengan aksen garis gradien */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 shadow-sm backdrop-blur-md dark:border-navy-800 dark:bg-navy-950/90">
          <div className="h-1 w-full bg-gradient-to-r from-emerald-500 via-sky-500 to-gold-400" />
          <div className="flex h-16 items-center justify-between gap-2 px-3 sm:px-5 lg:px-6">
            {/* Kiri: Tombol Hamburger + Judul Halaman Aktif */}
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={handleToggleSidebar}
                aria-label="Tampilkan atau sembunyikan sidebar navigasi"
                aria-expanded={window.innerWidth < 1024 ? mobileOpen : desktopOpen}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 hover:text-navy-950 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200 dark:hover:bg-navy-800"
              >
                <Menu className="h-5 w-5" />
              </button>

              <div className="min-w-0">
                <h1 className="truncate text-sm font-extrabold text-navy-950 dark:text-white sm:text-base">
                  {pageTitle}
                </h1>
              </div>
            </div>

            {/* Kanan: Jam Realtime + LIVE + Install App + Suara + Notifikasi + Dark Mode + Profil */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <RealtimeClock className="hidden sm:inline-flex" />
              <LiveIndicator />
              <InstallPwaButton variant="admin" />

              {/* Tombol Cepat Suara Notifikasi (1-klik aktifkan / senyap, volume ikut perangkat) */}
              <button
                type="button"
                onClick={handleToggleSound}
                aria-label={soundEnabled ? 'Matikan suara notifikasi' : 'Aktifkan suara notifikasi'}
                title={
                  soundEnabled
                    ? 'Suara notifikasi aktif (volume mengikuti perangkat Anda)'
                    : 'Suara notifikasi dimatikan (klik untuk mengaktifkan)'
                }
                className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                  soundEnabled
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'border-slate-200 bg-white text-slate-400 hover:bg-slate-100 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-400 dark:hover:bg-navy-800'
                }`}
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>

              {/* Notifikasi Pending & Overdue */}
              <div ref={notifRef} className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  aria-label={`Notifikasi admin (${totalNotifCount} butuh perhatian)`}
                  aria-expanded={notifOpen}
                  className={`relative inline-flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                    totalNotifCount > 0
                      ? 'border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-300 dark:hover:bg-navy-800'
                  }`}
                >
                  {totalNotifCount > 0 ? (
                    <BellRing className="h-4 w-4 animate-pulse" />
                  ) : (
                    <Bell className="h-4 w-4" />
                  )}
                  {totalNotifCount > 0 && (
                    <span className="tabular-nums absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white shadow-sm">
                      {totalNotifCount > 99 ? '99+' : totalNotifCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[92vw] rounded-2xl border border-slate-200 bg-white p-4 shadow-elevated dark:border-navy-700 dark:bg-navy-900 sm:w-96">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-navy-800">
                      <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {isOb ? 'Notifikasi Tugas TKC' : 'Notifikasi Live Admin'}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={handleToggleSound}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-navy-800"
                          title="Atur bunyi notifikasi"
                        >
                          {soundEnabled ? (
                            <>
                              <Volume2 className="h-3.5 w-3.5 text-emerald-500" /> Bunyi
                            </>
                          ) : (
                            <>
                              <VolumeX className="h-3.5 w-3.5 text-slate-400" /> Senyap
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={handleTestLocalNotif}
                          className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-navy-900 hover:bg-slate-200 dark:bg-navy-800 dark:text-slate-200"
                        >
                          Tes
                        </button>
                      </div>
                    </div>

                    {/* Pengaturan Suara & Pengumuman Suara */}
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-[11px] dark:border-navy-700 dark:bg-navy-950/60">
                      <span className="text-slate-600 dark:text-slate-300">
                        Volume suara otomatis mengikuti volume perangkat (PC/Laptop/HP).
                      </span>
                      <button
                        type="button"
                        onClick={handleToggleVoice}
                        className={`shrink-0 rounded-lg px-2 py-0.5 font-bold transition ${
                          voiceEnabled
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                            : 'bg-slate-200 text-slate-600 dark:bg-navy-800 dark:text-slate-400'
                        }`}
                      >
                        {voiceEnabled ? 'Bel + Suara Bicara' : 'Bel Saja'}
                      </button>
                    </div>

                    {/* Status & Kontrol Notifikasi Latar Belakang (Walau Aplikasi Ditutup) */}
                    <div className="mt-2.5 rounded-xl border border-emerald-200/90 bg-emerald-50/75 p-2.5 text-[11px] dark:border-emerald-500/30 dark:bg-emerald-500/10">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 font-extrabold text-emerald-950 dark:text-emerald-200">
                            <Smartphone className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                            Notifikasi Latar Belakang (Aplikasi)
                          </p>
                          <p className="mt-0.5 text-[10px] leading-snug text-emerald-900/80 dark:text-emerald-300/85">
                            {!pushState.supported
                              ? 'Install aplikasi ke Layar Utama terlebih dahulu agar notifikasi background berjalan di HP.'
                              : !pushState.configured
                              ? 'Menunggu kunci VAPID di Vercel agar push saat aplikasi ditutup aktif.'
                              : pushState.active
                              ? 'Aktif! Notifikasi tetap masuk ke perangkat ini walau aplikasi/browser ditutup.'
                              : browserNotifPerm === 'denied'
                              ? 'Izin notifikasi diblokir browser. Izinkan lewat pengaturan situs/HP.'
                              : 'Aktifkan agar notif tetap masuk ke HP/PC walaupun tidak sedang membuka web.'}
                          </p>
                        </div>
                        {pushState.supported && browserNotifPerm !== 'denied' && (
                          <button
                            type="button"
                            disabled={pushState.busy}
                            onClick={handleToggleBackgroundPush}
                            className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[10px] font-extrabold transition disabled:opacity-50 ${
                              pushState.active
                                ? 'border border-emerald-300 bg-white text-emerald-800 hover:bg-rose-50 hover:text-rose-700 dark:border-emerald-500/40 dark:bg-navy-900 dark:text-emerald-300'
                                : 'bg-emerald-600 text-white shadow-xs hover:bg-emerald-700'
                            }`}
                          >
                            {pushState.busy
                              ? '...'
                              : pushState.active
                              ? 'Aktif ✓'
                              : 'Aktifkan'}
                          </button>
                        )}
                      </div>
                      {pushState.active && (
                        <div className="mt-2 flex items-center justify-between gap-2 border-t border-emerald-200/70 pt-2 dark:border-emerald-500/20">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" /> Terhubung ke perangkat ini
                          </span>
                          <button
                            type="button"
                            disabled={pushState.testing}
                            onClick={handleSendTestBackgroundPush}
                            className="rounded-md bg-emerald-600/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 hover:bg-emerald-600/25 disabled:opacity-50 dark:text-emerald-200"
                          >
                            {pushState.testing ? 'Mengirim...' : 'Tes Push'}
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="mt-3 max-h-80 space-y-2 overflow-y-auto">
                      {isOb && obPendingTasks.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                            <span>Perlu Disiapkan ({obPendingCount})</span>
                            <Link
                              to="/admin/tkc"
                              onClick={() => setNotifOpen(false)}
                              className="hover:underline"
                            >
                              Buka Daftar →
                            </Link>
                          </div>
                          {obPendingTasks.slice(0, 6).map((t) => (
                            <Link
                              key={t.id}
                              to="/admin/tkc"
                              onClick={() => setNotifOpen(false)}
                              className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/80 p-2.5 text-xs text-amber-950 transition hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
                            >
                              <Coffee className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-extrabold">
                                  {t.room_name} ({t.jam_mulai}–{t.jam_selesai} WIB)
                                </p>
                                <p className="truncate text-[11px] font-semibold opacity-90">
                                  {t.nama_pemesan} • {t.asal_instansi}
                                </p>
                                {t.pesan_ob && (
                                  <p className="mt-0.5 line-clamp-2 text-[10px] opacity-85">
                                    Pesan: {t.pesan_ob}
                                  </p>
                                )}
                              </div>
                            </Link>
                          ))}
                        </div>
                      )}

                      {!isOb && liveRecurringToday.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-violet-600 dark:text-violet-400">
                            <span>Jadwal Tetap Hari Ini ({liveRecurringToday.length})</span>
                            <Link
                              to="/admin/sedang-dipakai"
                              onClick={() => setNotifOpen(false)}
                              className="hover:underline"
                            >
                              Pantau →
                            </Link>
                          </div>
                          {liveRecurringToday.map((rec) => (
                            <Link
                              key={rec.booking_id}
                              to="/admin/sedang-dipakai"
                              onClick={() => setNotifOpen(false)}
                              className="flex items-start gap-2.5 rounded-xl border border-violet-200/80 bg-violet-50/80 p-2.5 text-xs text-violet-950 transition hover:bg-violet-100 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-100"
                            >
                              <Repeat className="mt-0.5 h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="truncate font-extrabold">
                                    {rec.room_name} ({rec.jam_mulai}–{rec.jam_selesai})
                                  </p>
                                  <span
                                    className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                                      rec.is_running_now
                                        ? 'bg-emerald-600 text-white'
                                        : rec.is_starting_soon
                                        ? 'bg-amber-500 text-white'
                                        : 'bg-violet-200 text-violet-900 dark:bg-violet-500/30 dark:text-violet-200'
                                    }`}
                                  >
                                    {rec.is_running_now
                                      ? 'Berlangsung'
                                      : rec.is_starting_soon
                                      ? `Mulai ${rec.minutes_until_start} mnt`
                                      : 'Hari Ini'}
                                  </span>
                                </div>
                                <p className="mt-0.5 truncate text-[11px] opacity-90">
                                  {rec.judul_kegiatan} • {rec.penanggung_jawab}
                                </p>
                              </div>
                            </Link>
                          ))}
                        </div>
                      )}

                      {!isOb && unreadChatSessions.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                            <span>Live Chat Masuk ({unreadChatSessions.length})</span>
                            <Link
                              to="/admin/live-chat"
                              onClick={() => setNotifOpen(false)}
                              className="hover:underline"
                            >
                              Buka Chat →
                            </Link>
                          </div>
                          {unreadChatSessions.slice(0, 5).map((c) => (
                            <Link
                              key={c.chat_id}
                              to={`/admin/live-chat?chat=${encodeURIComponent(c.chat_id)}`}
                              onClick={() => setNotifOpen(false)}
                              className="flex items-start gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/80 p-2.5 text-xs text-emerald-950 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100"
                            >
                              <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="truncate font-extrabold">
                                    {c.nama} • {c.departemen}
                                  </p>
                                  {c.unread_count > 0 ? (
                                    <span className="shrink-0 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                                      {c.unread_count} baru
                                    </span>
                                  ) : (
                                    <span className="shrink-0 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                                      Chat Baru
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 line-clamp-1 text-[11px] opacity-90">
                                  {c.last_message || 'Memulai percakapan baru'}
                                </p>
                              </div>
                            </Link>
                          ))}
                        </div>
                      )}

                      {!isOb && pendingRecentBookings.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                            <span>Booking Menunggu ({stats.pending})</span>
                            <Link
                              to="/admin/bookings?status=pending"
                              onClick={() => setNotifOpen(false)}
                              className="hover:underline"
                            >
                              Lihat Semua →
                            </Link>
                          </div>
                          {pendingRecentBookings.slice(0, 5).map((b) => (
                            <Link
                              key={b.id}
                              to="/admin/bookings?status=pending"
                              onClick={() => setNotifOpen(false)}
                              className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/80 p-2.5 text-xs text-amber-950 transition hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
                            >
                              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-extrabold">
                                  {b.nama_pemesan} • {b.asal_instansi}
                                </p>
                                <p className="truncate text-[11px] font-semibold opacity-90">
                                  {b.room_name} ({b.jam_mulai}–{b.jam_selesai} WIB)
                                </p>
                                <p className="truncate text-[10px] opacity-75">
                                  {formatTanggalId(b.tanggal, true)} • {b.keperluan}
                                </p>
                              </div>
                            </Link>
                          ))}
                        </div>
                      )}

                      {overdueBookings.map((item) => (
                        <Link
                          key={item.id}
                          to="/admin/sedang-dipakai"
                          onClick={() => setNotifOpen(false)}
                          className="flex items-start gap-2.5 rounded-xl bg-rose-50 p-2.5 text-xs text-rose-900 transition hover:bg-rose-100 dark:bg-rose-500/10 dark:text-rose-200"
                        >
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                          <div>
                            <p className="font-bold">{item.room_name} Melewati Estimasi</p>
                            <p className="text-[11px] opacity-85">
                              {item.nama_pemesan} belum checkout (estimasi {item.jam_selesai} WIB).
                            </p>
                          </div>
                        </Link>
                      ))}

                      {stats.no_show_action > 0 && (
                        <Link
                          to="/admin/bookings?status=approved"
                          onClick={() => setNotifOpen(false)}
                          className="flex items-start gap-2.5 rounded-xl bg-orange-50 p-2.5 text-xs text-orange-900 transition hover:bg-orange-100 dark:bg-orange-500/10 dark:text-orange-200"
                        >
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-500" />
                          <div>
                            <p className="font-bold">{stats.no_show_action} Booking Belum Check-in</p>
                            <p className="text-[11px] opacity-85">
                              Melewati batas waktu check-in. Perlu tindakan admin.
                            </p>
                          </div>
                        </Link>
                      )}

                      {totalNotifCount === 0 && (
                        <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                          Semua operasional ruangan berjalan lancar. Tidak ada peringatan aktif.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Dark Mode Toggle */}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Mode terang' : 'Mode gelap'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-300 dark:hover:bg-navy-800"
              >
                {isDark ? <Sun className="h-4 w-4 text-gold-400" /> : <Moon className="h-4 w-4" />}
              </button>

              {/* Profile Menu */}
              <div ref={profileRef} className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((v) => !v)}
                  aria-expanded={profileOpen}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-1 pl-1.5 pr-2.5 text-left transition hover:bg-slate-50 dark:border-navy-700 dark:bg-navy-900 dark:hover:bg-navy-800"
                >
                  {user?.avatar_url ? (
                    <img
                      src={user.avatar_url}
                      alt={user.nama}
                      className="h-7 w-7 rounded-lg object-cover ring-1 ring-emerald-400/50"
                    />
                  ) : (
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-navy-900 text-xs font-bold text-gold-300 dark:bg-emerald-600 dark:text-white">
                      {(user?.nama || 'A').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="hidden md:block leading-tight">
                    <p className="max-w-[110px] truncate text-xs font-bold text-slate-900 dark:text-white">
                      {user?.nama || 'Admin'}
                    </p>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                      {roleLabel}
                    </p>
                  </div>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                </button>

                {profileOpen && (
                  <div className="absolute right-0 top-full z-50 mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-2 shadow-elevated dark:border-navy-700 dark:bg-navy-900">
                    <div className="border-b border-slate-100 px-3 py-2 dark:border-navy-800">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{user?.nama}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">@{user?.username}</p>
                      <span className="mt-1 inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                        {roleLabel}
                      </span>
                    </div>
                    <div className="mt-1 space-y-0.5">
                      <Link
                        to="/admin/profil"
                        onClick={() => setProfileOpen(false)}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-navy-800"
                      >
                        <UserCog className="h-3.5 w-3.5 text-emerald-500" />
                        Pengaturan Akun &amp; Profil
                      </Link>
                      <Link
                        to="/"
                        onClick={() => setProfileOpen(false)}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-navy-800"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Lihat Sisi Publik
                      </Link>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Keluar (Logout)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Jam realtime mobile di bar tipis agar tetap terlihat di layar HP */}
          <div className="flex items-center justify-between border-t border-slate-100 px-3 py-1.5 dark:border-navy-800 sm:hidden">
            <RealtimeClock className="border-none bg-transparent px-0 py-0 text-[11px]" />
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {roleLabel}
            </span>
          </div>
        </header>

        {/* Konten Utama Halaman Admin */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          {/* Izin notifikasi suara & popup CUKUP SEKALI SAJA per perangkat (tersimpan permanen di localStorage) */}
          {!notifSetupDone && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-teal-50 to-sky-50 px-4 py-3 text-xs text-emerald-950 shadow-sm dark:border-emerald-500/30 dark:from-emerald-500/15 dark:via-teal-500/10 dark:to-navy-900 dark:text-emerald-100">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-sm">
                  <BellRing className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-extrabold">
                    Izinkan Notifikasi Suara &amp; Popup ({isOb ? 'Tugas TKC' : 'Booking Masuk'}) — Cukup Sekali Saja
                  </p>
                  <p className="text-[11px] opacity-85">
                    Klik sekali untuk mengizinkan suara &amp; popup di perangkat ini. Setelah itu
                    otomatis aktif seterusnya mengikuti volume perangkat (Laptop, PC, atau HP).
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleEnableBrowserNotif}
                  className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-700"
                >
                  Izinkan Sekali Saja
                </button>
                <button
                  type="button"
                  aria-label="Tutup banner izin notifikasi"
                  onClick={markNotifSetupPermanent}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white/60 hover:text-slate-700 dark:hover:bg-navy-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
          <Outlet context={{ dashboardQuery }} />
        </main>
      </div>
    </div>
  );
}
