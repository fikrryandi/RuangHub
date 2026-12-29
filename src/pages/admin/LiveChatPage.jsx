import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Headphones,
  Loader2,
  MessageCircle,
  Radio,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import {
  isNotificationSoundEnabled,
  playNotificationChime,
  setNotificationSoundEnabled,
  unlockNotificationAudio,
} from '../../utils/sound';
import { getWibParts } from '../../utils/time';

const ADMIN_ONLINE_PREF_KEY = 'ruanghub_chat_admin_online_pref';
const ACTIVE_CHAT_POLL_MS = 4000; // 4 detik untuk pesan baru pada chat yang sedang dibuka
const SESSIONS_POLL_MS = 5000; // 5 detik untuk daftar percakapan & ringkasan
const PRESENCE_HEARTBEAT_MS = 35000; // 35 detik heartbeat kehadiran online

const QUICK_REPLIES = [
  'Halo, ada yang bisa kami bantu terkait pemesanan ruangan?',
  'Permintaan booking Anda sudah kami setujui (ACC). Silakan cek menu Cek Status.',
  'Perlengkapan pinjaman (HDMI/Charger) siap diambil di meja resepsionis.',
  'Terima kasih, silakan lakukan Checkout setelah selesai menggunakan ruangan.',
];

const CHAT_STATUS_STYLE = {
  baru: {
    label: 'Baru',
    badgeClass:
      'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30',
  },
  sedang_dilayani: {
    label: 'Sedang Dilayani',
    badgeClass:
      'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30',
  },
  selesai: {
    label: 'Selesai',
    badgeClass:
      'bg-slate-200 text-slate-700 border-slate-300 dark:bg-navy-800 dark:text-slate-300 dark:border-navy-700',
  },
};

function createClientMessageId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ADM-${crypto.randomUUID()}`;
  }
  return `ADM-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatWibTime(isoStr) {
  if (!isoStr) return '-';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '-';
  return getWibParts(dt).timeStr;
}

function formatWibDateTimeShort(isoStr) {
  if (!isoStr) return '-';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '-';
  const p = getWibParts(dt);
  return `${p.day} ${p.monthShort}, ${p.timeStr}`;
}

export function LiveChatPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { toast } = useToast();

  // State daftar percakapan & ringkasan
  const [summary, setSummary] = useState({
    total: 0,
    baru: 0,
    belum_dibaca: 0,
    total_unread_messages: 0,
    sedang_dilayani: 0,
    selesai: 0,
  });
  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all | baru | belum_dibaca | sedang_dilayani | selesai

  // State percakapan terpilih
  const [selectedChatId, setSelectedChatId] = useState('');
  const [activeSession, setActiveSession] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // State kehadiran multi-admin & notifikasi suara
  const [isOnline, setIsOnline] = useState(() => {
    try {
      const saved = localStorage.getItem(ADMIN_ONLINE_PREF_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [adminPresence, setAdminPresence] = useState({
    online: false,
    online_count: 0,
    online_admins: [],
  });
  const [soundEnabled, setSoundEnabled] = useState(() => isNotificationSoundEnabled());
  const [connectionLost, setConnectionLost] = useState(false);

  const messagesEndRef = useRef(null);
  const lastMessageIdRef = useRef('');
  const lastTimestampRef = useRef('');
  const sendingRef = useRef(false);
  const msgPollInFlightRef = useRef(false);
  const sessPollInFlightRef = useRef(false);
  const typingThrottleRef = useRef(0);
  const prevUnreadMapRef = useRef(null);
  const knownSessionIdsRef = useRef(null);
  const selectedChatIdRef = useRef('');

  useEffect(() => {
    selectedChatIdRef.current = selectedChatId;
  }, [selectedChatId]);

  const scrollToBottom = useCallback((smooth = true) => {
    requestAnimationFrame(() => {
      if (messagesEndRef.current) {
        messagesEndRef.current.scrollIntoView({
          behavior: smooth ? 'smooth' : 'auto',
          block: 'end',
        });
      }
    });
  }, []);

  // Kirim status online/offline + heartbeat berkala saat online
  const pushPresence = useCallback(
    async (onlineVal, typingChatId = '', typingOnly = false) => {
      try {
        const res = await api.updateAdminPresence({
          online: onlineVal,
          typing_chat_id: typingChatId,
          typing_only: typingOnly,
        });
        if (res.admin_presence) {
          setAdminPresence(res.admin_presence);
        }
      } catch {
        // Abaikan jika offline sementara
      }
    },
    []
  );

  useEffect(() => {
    pushPresence(isOnline, '', false);
    if (!isOnline) return undefined;

    const timer = setInterval(() => {
      if (!document.hidden && navigator.onLine) {
        pushPresence(true, '', false);
      }
    }, PRESENCE_HEARTBEAT_MS);

    return () => clearInterval(timer);
  }, [isOnline, pushPresence]);

  const handleToggleOnline = async () => {
    const next = !isOnline;
    setIsOnline(next);
    try {
      localStorage.setItem(ADMIN_ONLINE_PREF_KEY, String(next));
    } catch {
      // Abaikan
    }
    await pushPresence(next, '', false);
    toast.info(
      next
        ? 'Status Anda kini ONLINE — pegawai dapat melihat resepsionis aktif.'
        : 'Status Anda kini OFFLINE.'
    );
  };

  const handleToggleSound = async () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setNotificationSoundEnabled(next);
    if (next) {
      await unlockNotificationAudio();
      playNotificationChime('chat_message');
      toast.success('Notifikasi suara Live Chat diaktifkan.');
    } else {
      toast.info('Notifikasi suara Live Chat dimatikan.');
    }
  };

  // Ambil daftar percakapan + ringkasan (polling 5 detik saat tab aktif)
  const fetchSessions = useCallback(
    async (silent = false) => {
      if (sessPollInFlightRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setConnectionLost(true);
        return;
      }

      sessPollInFlightRef.current = true;
      if (!silent) setLoadingSessions(true);
      try {
        const res = await api.getChatSessions();
        setConnectionLost(false);
        if (res.summary) {
          setSummary(res.summary);
        }
        const incomingSessions = res.sessions || [];
        setSessions(incomingSessions);
        if (res.admin_presence) setAdminPresence(res.admin_presence);

        // Notifikasi langsung saat berada di halaman Live Chat:
        // berbunyi & muncul toast bila ada sesi baru atau pesan baru pada chat lain
        if (knownSessionIdsRef.current === null || prevUnreadMapRef.current === null) {
          knownSessionIdsRef.current = new Set(incomingSessions.map((s) => s.chat_id));
          prevUnreadMapRef.current = new Map(
            incomingSessions.map((s) => [s.chat_id, Number(s.unread_count || 0)])
          );
        } else {
          const newlyArrived = incomingSessions.filter((s) => {
            if (s.status === 'selesai') return false;
            const isNewSess = !knownSessionIdsRef.current.has(s.chat_id);
            const prevCount = prevUnreadMapRef.current.get(s.chat_id) || 0;
            const hasNewMsg = Number(s.unread_count || 0) > prevCount;
            return isNewSess || hasNewMsg;
          });

          if (newlyArrived.length > 0 && !document.hidden) {
            const first = newlyArrived[0];
            if (first.chat_id !== selectedChatIdRef.current) {
              toast.info(
                `${first.nama} (${first.departemen}): "${first.last_message}"`,
                'Pesan Live Chat Baru!'
              );
            }
            playNotificationChime(
              'chat_message',
              `Pesan live chat baru dari ${first.nama}, departemen ${first.departemen}.`
            );
          }

          incomingSessions.forEach((s) => {
            knownSessionIdsRef.current.add(s.chat_id);
            prevUnreadMapRef.current.set(s.chat_id, Number(s.unread_count || 0));
          });
        }
      } catch {
        setConnectionLost(true);
      } finally {
        sessPollInFlightRef.current = false;
        if (!silent) setLoadingSessions(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchSessions(false);
    let timer = null;
    let active = true;

    const schedule = () => {
      if (!active) return;
      if (document.hidden) return;
      timer = setTimeout(async () => {
        await fetchSessions(true);
        schedule();
      }, SESSIONS_POLL_MS);
    };

    const handleVis = () => {
      if (document.hidden) {
        if (timer) clearTimeout(timer);
      } else {
        fetchSessions(true).then(schedule);
      }
    };

    document.addEventListener('visibilitychange', handleVis);
    schedule();

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVis);
    };
  }, [fetchSessions]);

  // Sinkronkan pesan tanpa duplikasi
  const mergeMessages = useCallback((incoming, readMessageIds = []) => {
    const readSet = new Set(readMessageIds || []);
    setMessages((prev) => {
      let next = [...prev];
      for (const msg of incoming || []) {
        const idx = next.findIndex(
          (m) =>
            m.message_id === msg.message_id ||
            (msg.client_message_id && m.client_message_id === msg.client_message_id)
        );
        if (idx !== -1) {
          next[idx] = { ...next[idx], ...msg, pending: false };
        } else {
          next.push({ ...msg, pending: false });
        }
      }
      if (readSet.size > 0) {
        next = next.map((m) => (readSet.has(m.message_id) ? { ...m, read_status: 'dibaca' } : m));
      }
      next.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
      const confirmed = next.filter((m) => !m.pending && m.message_id);
      if (confirmed.length > 0) {
        const latest = confirmed[confirmed.length - 1];
        lastMessageIdRef.current = latest.message_id;
        lastTimestampRef.current = latest.timestamp;
      }
      return next;
    });
  }, []);

  const markEmployeeMessagesRead = useCallback(async (chatId) => {
    if (!chatId) return;
    try {
      const res = await api.markMessageAsRead({ chat_id: chatId }, true);
      if (res.updated_count > 0) {
        setSessions((prev) =>
          prev.map((s) => (s.chat_id === chatId ? { ...s, unread_count: 0 } : s))
        );
      }
    } catch {
      // Abaikan
    }
  }, []);

  // Muat percakapan penuh saat admin memilih chat
  const openConversation = useCallback(
    async (chatId) => {
      setSelectedChatId(chatId);
      setLoadingMessages(true);
      lastMessageIdRef.current = '';
      lastTimestampRef.current = '';
      try {
        const res = await api.getChatMessages({ chat_id: chatId, limit: 100 }, true);
        setConnectionLost(false);
        setActiveSession(res.session);
        setMessages(res.messages || []);
        if (res.messages?.length) {
          const latest = res.messages[res.messages.length - 1];
          lastMessageIdRef.current = latest.message_id;
          lastTimestampRef.current = latest.timestamp;
        }
        if (res.unread_count > 0) {
          markEmployeeMessagesRead(chatId);
        }
        scrollToBottom(false);
      } catch (err) {
        toast.error(err.message || 'Gagal memuat riwayat percakapan.');
      } finally {
        setLoadingMessages(false);
      }
    },
    [markEmployeeMessagesRead, scrollToBottom, toast]
  );

  const closeChatView = useCallback(() => {
    setSelectedChatId('');
    setActiveSession(null);
    setMessages([]);
    setReplyText('');
    lastMessageIdRef.current = '';
    lastTimestampRef.current = '';
  }, []);

  // Tekan Escape untuk menutup tampilan percakapan yang sedang dibuka
  useEffect(() => {
    if (!selectedChatId || closeConfirmOpen || deleteTarget) return undefined;
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        closeChatView();
      }
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [selectedChatId, closeConfirmOpen, deleteTarget, closeChatView]);

  // Buka otomatis percakapan bila admin mengklik notifikasi (?chat=CHAT_ID)
  useEffect(() => {
    const targetId = searchParams.get('chat');
    if (targetId && targetId !== selectedChatId) {
      openConversation(targetId);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, selectedChatId, openConversation, setSearchParams]);

  // Incremental delta polling (4 detik) pada percakapan yang sedang dibuka
  useEffect(() => {
    if (!selectedChatId) return undefined;
    let active = true;
    let timer = null;

    const pollMessages = async () => {
      if (!active || msgPollInFlightRef.current) return;
      if (document.hidden || !navigator.onLine) return;

      msgPollInFlightRef.current = true;
      try {
        const res = await api.getChatMessages(
          {
            chat_id: selectedChatId,
            after_message_id: lastMessageIdRef.current || undefined,
            after_timestamp: lastTimestampRef.current || undefined,
            include_read_sync: true,
          },
          true
        );
        if (!active) return;
        setConnectionLost(false);
        if (res.session) setActiveSession(res.session);
        const newMsgs = res.messages || [];
        if (newMsgs.length > 0 || (res.read_message_ids || []).length > 0) {
          mergeMessages(newMsgs, res.read_message_ids);
        }
        if (newMsgs.length > 0) {
          scrollToBottom(true);
        }
        if (res.unread_count > 0) {
          markEmployeeMessagesRead(selectedChatId);
        }
      } catch {
        if (active) setConnectionLost(true);
      } finally {
        msgPollInFlightRef.current = false;
        if (active && !document.hidden) {
          timer = setTimeout(pollMessages, ACTIVE_CHAT_POLL_MS);
        }
      }
    };

    const handleVis = () => {
      if (document.hidden) {
        if (timer) clearTimeout(timer);
      } else {
        pollMessages();
      }
    };

    document.addEventListener('visibilitychange', handleVis);
    timer = setTimeout(pollMessages, ACTIVE_CHAT_POLL_MS);

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVis);
    };
  }, [selectedChatId, mergeMessages, markEmployeeMessagesRead, scrollToBottom]);

  // Indikator mengetik (throttled tiap 4 detik agar hemat kuota)
  const handleReplyInputChange = (val) => {
    setReplyText(val);
    if (!selectedChatId || !isOnline || !val.trim()) return;
    const now = Date.now();
    if (now - typingThrottleRef.current > 4000) {
      typingThrottleRef.current = now;
      pushPresence(true, selectedChatId, true);
    }
  };

  // Kirim balasan admin (idempotent via Client_Message_ID)
  const handleSendReply = async (e) => {
    if (e) e.preventDefault();
    if (!selectedChatId || sendingRef.current) return;
    if (activeSession?.status === 'selesai') return;

    const text = replyText.trim();
    if (!text) return;

    const clientMsgId = createClientMessageId();
    const optimistic = {
      message_id: `TMP-${clientMsgId}`,
      chat_id: selectedChatId,
      sender: 'admin',
      sender_id: user?.nama || 'Admin',
      message: text,
      timestamp: new Date().toISOString(),
      read_status: 'terkirim',
      client_message_id: clientMsgId,
      pending: true,
    };

    sendingRef.current = true;
    setSending(true);
    setReplyText('');
    setMessages((prev) => [...prev, optimistic]);
    scrollToBottom(true);

    try {
      const res = await api.sendChatMessage(
        {
          chat_id: selectedChatId,
          message: text,
          client_message_id: clientMsgId,
        },
        true
      );
      if (res.message) mergeMessages([res.message]);
      if (res.session) {
        setActiveSession(res.session);
        setSessions((prev) =>
          prev.map((s) =>
            s.chat_id === selectedChatId ? { ...s, ...res.session, unread_count: 0 } : s
          )
        );
      }
      fetchSessions(true);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.client_message_id !== clientMsgId));
      setReplyText(text);
      toast.error(err.message || 'Gagal mengirim balasan.');
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  // Ambil alih / ubah status ke Sedang Dilayani
  const handleTakeOverOrServe = async (takeOver = true) => {
    if (!selectedChatId || actionBusy) return;
    setActionBusy(true);
    try {
      const res = await api.updateChatStatus({
        chat_id: selectedChatId,
        status: 'sedang_dilayani',
        take_over: takeOver,
      });
      if (res.session) setActiveSession(res.session);
      toast.success(
        takeOver
          ? `Percakapan diambil alih oleh ${user?.nama || 'Anda'}.`
          : 'Status percakapan diubah menjadi Sedang Dilayani.'
      );
      await openConversation(selectedChatId);
      fetchSessions(true);
    } catch (err) {
      toast.error(err.message || 'Gagal memperbarui status percakapan.');
    } finally {
      setActionBusy(false);
    }
  };

  // Tutup percakapan
  const handleCloseChat = async () => {
    if (!selectedChatId) return;
    setActionBusy(true);
    try {
      const res = await api.closeChatSession({ chat_id: selectedChatId }, true);
      if (res.session) setActiveSession(res.session);
      toast.success('Percakapan telah ditutup dan ditandai Selesai.');
      setCloseConfirmOpen(false);
      await openConversation(selectedChatId);
      fetchSessions(true);
    } catch (err) {
      toast.error(err.message || 'Gagal menutup percakapan.');
    } finally {
      setActionBusy(false);
    }
  };

  // Hapus permanen percakapan beserta seluruh pesannya di Google Sheets
  const handleDeleteChat = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await api.deleteChatSession(deleteTarget.chat_id);
      const removedId = deleteTarget.chat_id;
      setSessions((prev) => prev.filter((s) => s.chat_id !== removedId));
      if (selectedChatId === removedId) {
        closeChatView();
      }
      setDeleteTarget(null);
      toast.success(
        `Percakapan ${deleteTarget.nama} beserta ${res.deleted_messages_count || 0} pesan telah dihapus permanen dari sistem & Spreadsheet.`
      );
      fetchSessions(true);
    } catch (err) {
      toast.error(err.message || 'Gagal menghapus percakapan.');
    } finally {
      setDeleting(false);
    }
  };

  // Filter daftar percakapan di sisi klien agar pencarian & filter instan
  const filteredSessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessions.filter((s) => {
      if (statusFilter === 'belum_dibaca') {
        if (s.unread_count <= 0 || s.status === 'selesai') return false;
      } else if (statusFilter !== 'all' && s.status !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = `${s.nama} ${s.departemen} ${s.booking_id || ''} ${s.chat_id} ${s.last_message || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sessions, search, statusFilter]);

  const isClosed = activeSession?.status === 'selesai';

  return (
    <div className="space-y-5">
      {/* Header Banner + Kontrol Status Online/Offline & Suara */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-navy-950 via-emerald-950 to-teal-900 p-5 text-white shadow-elevated sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-emerald-400/20 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/20 px-3 py-1 text-[11px] font-bold text-emerald-200">
              <Headphones className="h-3.5 w-3.5" />
              Admin Resepsionis • Multi-Admin Live Support
            </span>
            <h2 className="mt-1.5 text-xl font-extrabold text-white sm:text-2xl">
              Dashboard Live Chat Resepsionis
            </h2>
            <p className="mt-0.5 text-xs text-slate-200/85">
              Melayani sebagai <strong className="text-emerald-300">{user?.nama}</strong> •{' '}
              {adminPresence.online_count > 0
                ? `${adminPresence.online_count} admin resepsionis online (${(
                    adminPresence.online_admins || []
                  )
                    .map((a) => a.nama)
                    .join(', ')})`
                : 'Belum ada admin online'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Toggle Status Online/Offline Admin */}
            <button
              type="button"
              onClick={handleToggleOnline}
              className={`inline-flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-extrabold transition ${
                isOnline
                  ? 'border-emerald-300/50 bg-emerald-500 text-navy-950 shadow-glow hover:bg-emerald-400'
                  : 'border-white/20 bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <Radio className={`h-4 w-4 ${isOnline ? 'animate-pulse' : ''}`} />
              {isOnline ? 'Status: ONLINE' : 'Status: OFFLINE'}
            </button>

            {/* Toggle Notifikasi Suara */}
            <button
              type="button"
              onClick={handleToggleSound}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-white/20"
            >
              {soundEnabled ? (
                <>
                  <Volume2 className="h-4 w-4 text-emerald-300" />
                  Suara Aktif
                </>
              ) : (
                <>
                  <VolumeX className="h-4 w-4 text-slate-300" />
                  Suara Mati
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* 5 Kartu Ringkasan */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {[
          {
            id: 'all',
            label: 'Total Percakapan',
            value: summary.total,
            gradient: 'from-navy-900 to-slate-800',
          },
          {
            id: 'baru',
            label: 'Chat Baru',
            value: summary.baru,
            gradient: 'from-amber-500 to-orange-600',
          },
          {
            id: 'belum_dibaca',
            label: 'Belum Dibaca',
            value: summary.belum_dibaca,
            gradient: 'from-rose-500 to-pink-600',
          },
          {
            id: 'sedang_dilayani',
            label: 'Sedang Diproses',
            value: summary.sedang_dilayani,
            gradient: 'from-emerald-500 to-teal-600',
          },
          {
            id: 'selesai',
            label: 'Selesai',
            value: summary.selesai,
            gradient: 'from-sky-600 to-indigo-700',
          },
        ].map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => setStatusFilter(card.id)}
            className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${card.gradient} p-4 text-left text-white shadow-soft transition hover:-translate-y-0.5 ${
              statusFilter === card.id ? 'ring-2 ring-gold-400 ring-offset-2 dark:ring-offset-navy-950' : ''
            }`}
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-white/85">
              {card.label}
            </p>
            <p className="tabular-nums mt-1.5 text-2xl font-extrabold">{card.value}</p>
          </button>
        ))}
      </div>

      {/* Banner Koneksi */}
      {connectionLost && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
          <WifiOff className="h-4 w-4 shrink-0 text-amber-600" />
          Koneksi ke server terputus sementara. Sistem otomatis mencoba menyambung kembali...
        </div>
      )}

      {/* Split Workspace: Daftar Percakapan (Kiri) + Ruang Chat Aktif (Kanan) */}
      <div className="grid h-[min(74vh,680px)] overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-soft dark:border-navy-800 dark:bg-navy-900 lg:grid-cols-12">
        {/* PANEL KIRI: Daftar Percakapan */}
        <div
          className={`flex h-full min-h-0 flex-col border-r border-slate-200/80 dark:border-navy-800 lg:col-span-4 ${
            selectedChatId ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Pencarian & Filter */}
          <div className="space-y-2.5 border-b border-slate-100 p-3.5 dark:border-navy-800">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama pegawai, departemen, kode..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-navy-700 dark:bg-navy-950 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', label: 'Semua' },
                { id: 'baru', label: 'Baru' },
                { id: 'belum_dibaca', label: 'Belum Dibaca' },
                { id: 'sedang_dilayani', label: 'Dilayani' },
                { id: 'selesai', label: 'Selesai' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    statusFilter === f.id
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-navy-800 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* List Percakapan */}
          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-navy-800">
            {loadingSessions ? (
              <div className="flex items-center justify-center py-12 text-xs text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-500" />
                Memuat percakapan...
              </div>
            ) : filteredSessions.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <MessageCircle className="mx-auto h-9 w-9 text-slate-300 dark:text-navy-700" />
                <p className="mt-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                  Belum ada percakapan di filter ini
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Chat pegawai dari halaman publik akan muncul otomatis di sini secara realtime.
                </p>
              </div>
            ) : (
              filteredSessions.map((s) => {
                const isSelected = s.chat_id === selectedChatId;
                const stStyle = CHAT_STATUS_STYLE[s.status] || CHAT_STATUS_STYLE.baru;
                return (
                  <div
                    key={s.chat_id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openConversation(s.chat_id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openConversation(s.chat_id);
                      }
                    }}
                    className={`group w-full cursor-pointer px-4 py-3.5 text-left transition ${
                      isSelected
                        ? 'bg-emerald-50/90 dark:bg-emerald-500/15'
                        : s.unread_count > 0
                        ? 'bg-amber-50/40 hover:bg-slate-50 dark:bg-amber-500/5 dark:hover:bg-navy-800/60'
                        : 'hover:bg-slate-50 dark:hover:bg-navy-800/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold text-navy-950 dark:text-white">
                          {s.nama}
                        </p>
                        <p className="truncate text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {s.departemen}
                          {s.booking_id ? ` • ${s.booking_id}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="tabular-nums text-[10px] font-medium text-slate-400">
                          {formatWibDateTimeShort(s.last_message_at)}
                        </span>
                        {s.unread_count > 0 && (
                          <span className="tabular-nums flex h-5 min-w-[20px] items-center justify-center rounded-full bg-emerald-600 px-1.5 text-[10px] font-extrabold text-white shadow-xs">
                            {s.unread_count}
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="mt-1.5 line-clamp-1 text-xs text-slate-600 dark:text-slate-300">
                      {s.last_message || 'Belum ada pesan'}
                    </p>

                    <div className="mt-2 flex items-center justify-between gap-1.5">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${stStyle.badgeClass}`}
                        >
                          {stStyle.label}
                        </span>
                        {s.assigned_admin && (
                          <span className="truncate text-[10px] font-semibold text-slate-400">
                            Admin: {s.assigned_admin}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        title={`Hapus permanen chat ${s.nama}`}
                        aria-label={`Hapus permanen chat ${s.nama}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(s);
                        }}
                        className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* PANEL KANAN: Detail & Balas Percakapan Realtime */}
        <div
          className={`flex h-full min-h-0 flex-col lg:col-span-8 ${
            selectedChatId ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!selectedChatId || !activeSession ? (
            <div className="flex flex-1 flex-col items-center justify-center bg-slate-50/70 p-8 text-center dark:bg-navy-950/40">
              <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                <MessageCircle className="h-8 w-8" />
              </div>
              <h3 className="mt-4 text-base font-extrabold text-navy-950 dark:text-white">
                Pilih Percakapan Pegawai
              </h3>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Klik salah satu percakapan di sebelah kiri untuk membaca riwayat pesan, mengambil
                alih layanan, dan membalas secara realtime.
              </p>
            </div>
          ) : (
            <>
              {/* Header Percakapan Aktif */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-4 py-3 dark:border-navy-800 dark:bg-navy-900">
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={closeChatView}
                    aria-label="Kembali ke daftar percakapan"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 lg:hidden dark:border-navy-700 dark:text-slate-300"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-sm font-extrabold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                    {(activeSession.nama || 'P').slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-sm font-extrabold text-navy-950 dark:text-white">
                        {activeSession.nama}
                      </h3>
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          (CHAT_STATUS_STYLE[activeSession.status] || CHAT_STATUS_STYLE.baru)
                            .badgeClass
                        }`}
                      >
                        {(CHAT_STATUS_STYLE[activeSession.status] || CHAT_STATUS_STYLE.baru).label}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {activeSession.departemen}
                      {activeSession.booking_id ? ` • Booking: ${activeSession.booking_id}` : ''}
                      {activeSession.assigned_admin
                        ? ` • Dilayani: ${activeSession.assigned_admin}`
                        : ' • Belum diambil admin'}
                    </p>
                  </div>
                </div>

                {/* Aksi Pengelolaan + Tombol Close Panel Chat */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {!isClosed && (
                    <>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleTakeOverOrServe(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200 transition hover:bg-emerald-100 disabled:opacity-50 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        {activeSession.assigned_admin && activeSession.assigned_admin !== user?.nama
                          ? 'Ambil Alih'
                          : 'Layani Chat'}
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => setCloseConfirmOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-100 disabled:opacity-50 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Akhiri Sesi
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={actionBusy || deleting}
                    onClick={() => setDeleteTarget(activeSession)}
                    title="Hapus permanen chat & data di Spreadsheet"
                    aria-label="Hapus permanen chat"
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50/70 px-2.5 py-2 text-xs font-bold text-rose-600 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400 dark:hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Hapus</span>
                  </button>
                  <button
                    type="button"
                    onClick={closeChatView}
                    title="Tutup tampilan chat (Esc)"
                    aria-label="Tutup tampilan chat"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-300 dark:hover:bg-navy-700 dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Area Pesan */}
              <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/80 p-4 dark:bg-navy-950/50">
                {loadingMessages ? (
                  <div className="flex h-full items-center justify-center text-xs text-slate-500">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-500" />
                    Memuat riwayat pesan...
                  </div>
                ) : (
                  messages.map((m) => {
                    if (m.sender === 'system') {
                      return (
                        <div key={m.message_id} className="flex justify-center">
                          <div className="max-w-[85%] rounded-2xl border border-slate-200 bg-white/90 px-3.5 py-2 text-center text-[11px] text-slate-600 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-300">
                            {m.message}
                          </div>
                        </div>
                      );
                    }

                    const isAdminMsg = m.sender === 'admin';
                    return (
                      <div
                        key={m.message_id || m.client_message_id}
                        className={`flex flex-col ${isAdminMsg ? 'items-end' : 'items-start'}`}
                      >
                        <span className="mb-0.5 px-1 text-[10px] font-bold text-slate-400">
                          {isAdminMsg
                            ? String(m.sender_id || 'Admin').split(' (@')[0]
                            : `${activeSession.nama} (${activeSession.departemen})`}
                        </span>
                        <div
                          className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-xs ${
                            isAdminMsg
                              ? 'rounded-br-md bg-emerald-600 text-white'
                              : 'rounded-bl-md border border-slate-200 bg-white text-slate-900 dark:border-navy-700 dark:bg-navy-800 dark:text-white'
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words">{m.message}</p>
                          <div
                            className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                              isAdminMsg ? 'text-emerald-100/90' : 'text-slate-400'
                            }`}
                          >
                            <span className="tabular-nums">{formatWibTime(m.timestamp)} WIB</span>
                            {isAdminMsg && (
                              <span
                                title={
                                  m.pending
                                    ? 'Mengirim...'
                                    : m.read_status === 'dibaca'
                                    ? 'Dibaca oleh Pegawai'
                                    : 'Terkirim'
                                }
                              >
                                {m.pending ? (
                                  <Clock className="h-3 w-3 animate-pulse" />
                                ) : m.read_status === 'dibaca' ? (
                                  <CheckCheck className="h-3.5 w-3.5 text-sky-200" />
                                ) : (
                                  <Check className="h-3 w-3" />
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Input Balasan Admin */}
              {isClosed ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-navy-800 dark:bg-navy-900 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    Percakapan ini telah selesai &amp; ditutup
                    {activeSession.closed_at ? ` (${formatWibDateTimeShort(activeSession.closed_at)})` : ''}.
                  </span>
                  <button
                    type="button"
                    onClick={closeChatView}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200 dark:hover:bg-navy-700"
                  >
                    <X className="h-3.5 w-3.5" />
                    Tutup Tampilan
                  </button>
                </div>
              ) : (
                <div className="border-t border-slate-200 bg-white p-3 dark:border-navy-800 dark:bg-navy-900">
                  {/* Balasan Cepat */}
                  <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
                    {QUICK_REPLIES.map((qr) => (
                      <button
                        key={qr}
                        type="button"
                        onClick={() => handleReplyInputChange(qr)}
                        className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-300"
                      >
                        {qr.length > 42 ? `${qr.slice(0, 42)}...` : qr}
                      </button>
                    ))}
                  </div>

                  <form onSubmit={handleSendReply} className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={1000}
                      value={replyText}
                      onChange={(e) => handleReplyInputChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendReply();
                        }
                      }}
                      placeholder={`Balas ${activeSession.nama} sebagai ${user?.nama || 'Admin'}...`}
                      disabled={sending}
                      className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={sending || !replyText.trim()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-45"
                    >
                      {sending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                      <span className="hidden sm:inline">Kirim</span>
                    </button>
                  </form>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Info Keamanan & Multi-Admin */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/80 px-4 py-2.5 text-[11px] text-slate-500 dark:border-navy-800 dark:bg-navy-900/60 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
          Seluruh percakapan tersimpan aman di Google Sheets (CHAT_SESSIONS &amp; CHAT_MESSAGES) dengan autentikasi token server.
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5 text-emerald-500" />
          Smart Polling 4–5 dtk (otomatis jeda saat tab tidak aktif)
        </span>
      </div>

      {/* Konfirmasi Tutup Chat */}
      <ConfirmDialog
        open={closeConfirmOpen}
        onClose={() => setCloseConfirmOpen(false)}
        onConfirm={handleCloseChat}
        loading={actionBusy}
        variant="warning"
        title="Tutup Percakapan Live Chat?"
        description={`Tandai percakapan bersama ${activeSession?.nama} (${activeSession?.departemen}) sebagai Selesai? Pegawai tidak dapat mengirim pesan lagi di sesi ini dan perlu memulai sesi baru bila butuh bantuan lagi.`}
        confirmLabel="Ya, Tutup Percakapan"
      />

      {/* Konfirmasi Hapus Permanen Chat (Dashboard + Google Sheets) */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteChat}
        loading={deleting}
        variant="danger"
        title="Hapus Permanen Percakapan?"
        description={`Percakapan bersama ${deleteTarget?.nama} (${deleteTarget?.departemen}) beserta seluruh riwayat pesannya akan dihapus permanen dari dashboard dan Google Sheets (CHAT_SESSIONS & CHAT_MESSAGES). Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Ya, Hapus Permanen"
      />
    </div>
  );
}
