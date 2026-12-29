import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  History,
  Loader2,
  MessageCircle,
  Plus,
  Send,
  ShieldCheck,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { api } from '../../services/api';
import { getWibParts } from '../../utils/time';

const CHAT_HISTORY_KEY = 'ruanghub_employee_chat_sessions_v1';
const CHAT_ACTIVE_ID_KEY = 'ruanghub_employee_chat_active_id_v1';
const ACTIVE_POLL_MS = 4000; // 4 detik saat jendela chat terbuka & aktif
const MINIMIZED_POLL_MS = 12000; // 12 detik saat minimized (hemat kuota GAS)

function loadSavedSessions() {
  try {
    const raw = localStorage.getItem(CHAT_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 10) : [];
  } catch {
    return [];
  }
}

function saveSessionsList(list) {
  try {
    localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(list.slice(0, 10)));
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }
}

function loadActiveChatId() {
  try {
    return localStorage.getItem(CHAT_ACTIVE_ID_KEY) || '';
  } catch {
    return '';
  }
}

function saveActiveChatId(id) {
  try {
    if (id) localStorage.setItem(CHAT_ACTIVE_ID_KEY, id);
    else localStorage.removeItem(CHAT_ACTIVE_ID_KEY);
  } catch {
    // Abaikan
  }
}

function createClientMessageId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `CMSG-${crypto.randomUUID()}`;
  }
  return `CMSG-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatChatTime(isoStr) {
  if (!isoStr) return '';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '';
  return getWibParts(dt).timeStr;
}

function formatChatDateShort(isoStr) {
  if (!isoStr) return '';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '';
  const p = getWibParts(dt);
  return `${p.day} ${p.monthShort}, ${p.timeStr}`;
}

export function LiveChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [savedSessions, setSavedSessions] = useState(() => loadSavedSessions());
  const [activeChatId, setActiveChatId] = useState(() => loadActiveChatId());
  const [viewMode, setViewMode] = useState(() => (loadActiveChatId() ? 'chat' : 'form')); // form | chat | history

  // Form identitas pegawai (tanpa login)
  const [nama, setNama] = useState('');
  const [departemen, setDepartemen] = useState('');
  const [bookingId, setBookingId] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');

  // State percakapan aktif
  const [sessionMeta, setSessionMeta] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [closingChat, setClosingChat] = useState(false);

  // Status realtime & kehadiran admin
  const [adminPresence, setAdminPresence] = useState({
    online: false,
    online_count: 0,
    online_admins: [],
    is_typing: false,
    typing_admin_name: '',
  });
  const [unreadCount, setUnreadCount] = useState(0);
  const [connectionError, setConnectionError] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const messagesContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const lastMessageIdRef = useRef('');
  const lastTimestampRef = useRef('');
  const inFlightPollRef = useRef(false);
  const sendingRef = useRef(false);
  const pollTimerRef = useRef(null);

  const activeCreds = useMemo(
    () => savedSessions.find((s) => s.chat_id === activeChatId) || null,
    [savedSessions, activeChatId]
  );

  const persistSessionUpdate = useCallback((chatId, patch) => {
    setSavedSessions((prev) => {
      const next = prev.map((item) => (item.chat_id === chatId ? { ...item, ...patch } : item));
      saveSessionsList(next);
      return next;
    });
  }, []);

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

  const handleScrollContainer = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 90);
  };

  // Sinkronisasi daftar pesan tanpa duplikasi (berdasarkan message_id dan client_message_id)
  const mergeMessages = useCallback((incoming, readMessageIds = []) => {
    const readSet = new Set(readMessageIds || []);
    setMessages((prev) => {
      let next = [...prev];

      for (const msg of incoming || []) {
        const existingIdx = next.findIndex(
          (m) =>
            m.message_id === msg.message_id ||
            (msg.client_message_id && m.client_message_id === msg.client_message_id)
        );
        if (existingIdx !== -1) {
          next[existingIdx] = { ...next[existingIdx], ...msg, pending: false };
        } else {
          next.push({ ...msg, pending: false });
        }
      }

      if (readSet.size > 0) {
        next = next.map((m) =>
          readSet.has(m.message_id) ? { ...m, read_status: 'dibaca' } : m
        );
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

  // Tandai pesan admin sudah dibaca saat jendela chat terbuka
  const markAdminMessagesRead = useCallback(async (creds) => {
    if (!creds?.chat_id || !creds?.session_token) return;
    try {
      await api.markMessageAsRead(
        { chat_id: creds.chat_id, session_token: creds.session_token },
        false
      );
      setUnreadCount(0);
    } catch {
      // Abaikan kegagalan sementara saat mark read
    }
  }, []);

  // Muat penuh percakapan saat membuka / beralih sesi
  const loadFullConversation = useCallback(
    async (creds) => {
      if (!creds?.chat_id || !creds?.session_token) return;
      setLoadingHistory(true);
      setConnectionError(false);
      lastMessageIdRef.current = '';
      lastTimestampRef.current = '';
      try {
        const res = await api.getChatMessages(
          {
            chat_id: creds.chat_id,
            session_token: creds.session_token,
            limit: 80,
          },
          false
        );
        setSessionMeta(res.session);
        setMessages(res.messages || []);
        if (res.messages?.length) {
          const latest = res.messages[res.messages.length - 1];
          lastMessageIdRef.current = latest.message_id;
          lastTimestampRef.current = latest.timestamp;
        }
        if (res.admin_presence) setAdminPresence(res.admin_presence);
        persistSessionUpdate(creds.chat_id, {
          status: res.session?.status || creds.status,
          last_message: res.session?.last_message || creds.last_message,
          last_message_at: res.session?.last_message_at || creds.last_message_at,
          assigned_admin: res.session?.assigned_admin || '',
        });
        if (isOpen) {
          if (res.unread_count > 0) {
            markAdminMessagesRead(creds);
          } else {
            setUnreadCount(0);
          }
          scrollToBottom(false);
        } else {
          setUnreadCount(res.unread_count || 0);
        }
      } catch (err) {
        if (String(err?.message || '').includes('UNAUTHORIZED')) {
          // Token sesi tidak valid di server -> bersihkan dari daftar lokal
          setSavedSessions((prev) => {
            const next = prev.filter((s) => s.chat_id !== creds.chat_id);
            saveSessionsList(next);
            return next;
          });
          setActiveChatId('');
          saveActiveChatId('');
          setViewMode('form');
        } else {
          setConnectionError(true);
        }
      } finally {
        setLoadingHistory(false);
      }
    },
    [isOpen, markAdminMessagesRead, persistSessionUpdate, scrollToBottom]
  );

  // Muat riwayat awal ketika memilih / membuka sesi aktif
  useEffect(() => {
    if (activeCreds && viewMode === 'chat') {
      loadFullConversation(activeCreds);
    }
  }, [activeCreds?.chat_id, viewMode]);

  // Cek kehadiran admin saat jendela chat dibuka (walaupun masih di form identitas)
  useEffect(() => {
    if (!isOpen || activeCreds) return;
    let active = true;
    api
      .getAdminPresence()
      .then((res) => {
        if (active && res.admin_presence) setAdminPresence(res.admin_presence);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, activeCreds]);

  // Smart Incremental Polling (3-5s saat aktif, 12s saat minimized, pause saat tab tidak aktif)
  useEffect(() => {
    if (!activeCreds) return undefined;

    let cancelled = false;

    const clearPoll = () => {
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };

    const pollDelta = async () => {
      if (cancelled || inFlightPollRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setConnectionError(true);
        return;
      }

      inFlightPollRef.current = true;
      try {
        const res = await api.getChatMessages(
          {
            chat_id: activeCreds.chat_id,
            session_token: activeCreds.session_token,
            after_message_id: lastMessageIdRef.current || undefined,
            after_timestamp: lastTimestampRef.current || undefined,
            include_read_sync: true,
          },
          false
        );

        if (cancelled) return;
        setConnectionError(false);

        if (res.session) {
          setSessionMeta(res.session);
          persistSessionUpdate(activeCreds.chat_id, {
            status: res.session.status,
            last_message: res.session.last_message,
            last_message_at: res.session.last_message_at,
            assigned_admin: res.session.assigned_admin || '',
          });
        }
        if (res.admin_presence) {
          setAdminPresence(res.admin_presence);
        }

        const newMsgs = res.messages || [];
        if (newMsgs.length > 0 || (res.read_message_ids || []).length > 0) {
          mergeMessages(newMsgs, res.read_message_ids);
        }

        if (isOpen && viewMode === 'chat') {
          if (newMsgs.length > 0) {
            scrollToBottom(true);
          }
          if (res.unread_count > 0) {
            markAdminMessagesRead(activeCreds);
          } else {
            setUnreadCount(0);
          }
        } else {
          setUnreadCount(res.unread_count || 0);
        }
      } catch {
        if (!cancelled) {
          setConnectionError(true);
        }
      } finally {
        inFlightPollRef.current = false;
        if (!cancelled && !(typeof document !== 'undefined' && document.hidden)) {
          const isClosed = sessionMeta?.status === 'selesai';
          const delay = isClosed
            ? 20000
            : isOpen && viewMode === 'chat'
            ? ACTIVE_POLL_MS
            : MINIMIZED_POLL_MS;
          clearPoll();
          pollTimerRef.current = setTimeout(pollDelta, delay);
        }
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        clearPoll();
      } else {
        pollDelta();
      }
    };
    const handleOnline = () => {
      setConnectionError(false);
      pollDelta();
    };
    const handleOffline = () => {
      clearPoll();
      setConnectionError(true);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const initialDelay = isOpen && viewMode === 'chat' ? ACTIVE_POLL_MS : MINIMIZED_POLL_MS;
    pollTimerRef.current = setTimeout(pollDelta, initialDelay);

    return () => {
      cancelled = true;
      clearPoll();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [
    activeCreds,
    isOpen,
    viewMode,
    sessionMeta?.status,
    mergeMessages,
    markAdminMessagesRead,
    persistSessionUpdate,
    scrollToBottom,
  ]);

  // Saat jendela dibuka kembali, tandai dibaca & scroll ke bawah
  useEffect(() => {
    if (isOpen && viewMode === 'chat' && activeCreds) {
      scrollToBottom(false);
      if (unreadCount > 0) {
        markAdminMessagesRead(activeCreds);
      }
    }
  }, [isOpen, viewMode, activeCreds, unreadCount, markAdminMessagesRead, scrollToBottom]);

  // Mulai sesi chat baru
  const handleStartChat = async (e) => {
    e.preventDefault();
    const cleanNama = nama.trim();
    const cleanDept = departemen.trim();
    if (cleanNama.length < 2) {
      setFormError('Nama pegawai wajib diisi (minimal 2 karakter).');
      return;
    }
    if (cleanDept.length < 2) {
      setFormError('Departemen / divisi wajib diisi.');
      return;
    }

    setCreating(true);
    setFormError('');
    try {
      const res = await api.createChatSession({
        nama: cleanNama,
        departemen: cleanDept,
        booking_id: bookingId.trim().toUpperCase(),
      });
      const newRecord = {
        chat_id: res.chat_id,
        session_token: res.session_token,
        nama: cleanNama,
        departemen: cleanDept,
        booking_id: bookingId.trim().toUpperCase(),
        status: res.session?.status || 'baru',
        last_message: res.session?.last_message || '',
        last_message_at: res.session?.last_message_at || res.server_time,
        assigned_admin: '',
      };
      setSavedSessions((prev) => {
        const next = [newRecord, ...prev.filter((x) => x.chat_id !== newRecord.chat_id)].slice(0, 10);
        saveSessionsList(next);
        return next;
      });
      setActiveChatId(res.chat_id);
      saveActiveChatId(res.chat_id);
      setSessionMeta(res.session);
      setMessages(res.messages || []);
      if (res.messages?.length) {
        const last = res.messages[res.messages.length - 1];
        lastMessageIdRef.current = last.message_id;
        lastTimestampRef.current = last.timestamp;
      }
      if (res.admin_presence) setAdminPresence(res.admin_presence);
      setUnreadCount(0);
      setViewMode('chat');
      scrollToBottom(false);
    } catch (err) {
      setFormError(err.message || 'Gagal memulai sesi Live Chat. Coba sesaat lagi.');
    } finally {
      setCreating(false);
    }
  };

  // Kirim pesan dengan idempotensi (Client_Message_ID) & anti-double-send
  const handleSendMessage = async (e) => {
    if (e) e.preventDefault();
    if (!activeCreds || sendingRef.current) return;
    if (sessionMeta?.status === 'selesai') return;

    const text = inputText.trim();
    if (!text) return;

    const clientMsgId = createClientMessageId();
    const optimistic = {
      message_id: `TMP-${clientMsgId}`,
      chat_id: activeCreds.chat_id,
      sender: 'pegawai',
      sender_id: activeCreds.nama,
      message: text,
      timestamp: new Date().toISOString(),
      read_status: 'terkirim',
      client_message_id: clientMsgId,
      pending: true,
    };

    sendingRef.current = true;
    setSending(true);
    setInputText('');
    setMessages((prev) => [...prev, optimistic]);
    scrollToBottom(true);

    try {
      const res = await api.sendChatMessage(
        {
          chat_id: activeCreds.chat_id,
          session_token: activeCreds.session_token,
          message: text,
          client_message_id: clientMsgId,
        },
        false
      );
      setConnectionError(false);
      if (res.message) {
        mergeMessages([res.message]);
      }
      if (res.session) {
        setSessionMeta(res.session);
        persistSessionUpdate(activeCreds.chat_id, {
          status: res.session.status,
          last_message: res.session.last_message,
          last_message_at: res.session.last_message_at,
        });
      }
    } catch (err) {
      // Hapus pesan sementara & kembalikan teks ke input bila gagal
      setMessages((prev) => prev.filter((m) => m.client_message_id !== clientMsgId));
      setInputText(text);
      setConnectionError(true);
      if (err?.code === 'CHAT_CLOSED') {
        setSessionMeta((prev) => (prev ? { ...prev, status: 'selesai' } : prev));
      }
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const handleCloseOwnChat = async () => {
    if (!activeCreds || closingChat) return;
    setClosingChat(true);
    try {
      const res = await api.closeChatSession(
        { chat_id: activeCreds.chat_id, session_token: activeCreds.session_token },
        false
      );
      if (res.session) {
        setSessionMeta(res.session);
        persistSessionUpdate(activeCreds.chat_id, { status: 'selesai' });
      }
      await loadFullConversation(activeCreds);
    } catch {
      setConnectionError(true);
    } finally {
      setClosingChat(false);
    }
  };

  const handleSelectHistorySession = (sess) => {
    setActiveChatId(sess.chat_id);
    saveActiveChatId(sess.chat_id);
    setViewMode('chat');
  };

  const handleStartNewFromChat = () => {
    setNama(activeCreds?.nama || '');
    setDepartemen(activeCreds?.departemen || '');
    setBookingId('');
    setFormError('');
    setViewMode('form');
  };

  const isClosed = sessionMeta?.status === 'selesai';

  return (
    <div className="fixed bottom-4 right-4 z-50 sm:bottom-6 sm:right-6">
      {/* Jendela Live Chat */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.95 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="mb-3 flex h-[min(82vh,570px)] w-[calc(100vw-2rem)] max-w-[390px] flex-col overflow-hidden rounded-3xl border border-emerald-200/80 bg-white shadow-2xl dark:border-navy-700 dark:bg-navy-900"
            role="dialog"
            aria-label="Live Chat Resepsionis Booking Room"
          >
            {/* Header Hijau-Navy Elegan */}
            <div className="relative bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 px-4 py-3.5 text-white">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/15 backdrop-blur">
                    <MessageCircle className="h-5 w-5 text-white" />
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-emerald-700 ${
                        adminPresence.online ? 'bg-lime-300' : 'bg-slate-300'
                      }`}
                    />
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-extrabold leading-tight">
                      Live Chat Resepsionis
                    </h3>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-emerald-100">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          adminPresence.online ? 'animate-pulse bg-lime-300' : 'bg-slate-300'
                        }`}
                      />
                      {adminPresence.online
                        ? `Admin Online (${adminPresence.online_count})`
                        : 'Admin Offline — Pesan tetap tersimpan'}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {savedSessions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setViewMode((m) => (m === 'history' ? (activeCreds ? 'chat' : 'form') : 'history'))}
                      title="Riwayat percakapan Anda"
                      className="rounded-xl p-1.5 text-emerald-100 transition hover:bg-white/15 hover:text-white"
                    >
                      <History className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label="Tutup jendela Live Chat"
                    className="rounded-xl p-1.5 text-emerald-100 transition hover:bg-white/15 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Sub-info sesi aktif */}
              {viewMode === 'chat' && sessionMeta && (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 rounded-xl bg-black/15 px-3 py-1.5 text-[11px]">
                  <span className="truncate font-semibold text-emerald-50">
                    {sessionMeta.nama} • {sessionMeta.departemen}
                  </span>
                  <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold">
                    {sessionMeta.status === 'selesai'
                      ? 'Selesai'
                      : sessionMeta.assigned_admin
                      ? `Dilayani: ${sessionMeta.assigned_admin}`
                      : 'Menunggu Admin'}
                  </span>
                </div>
              )}
            </div>

            {/* Banner Koneksi Terputus */}
            {connectionError && (
              <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-3.5 py-2 text-[11px] font-semibold text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>Koneksi terganggu. Mencoba menyambung kembali otomatis...</span>
              </div>
            )}

            {/* BODY: 3 MODE (FORM IDENTITAS / RIWAYAT / PERCAKAPAN) */}
            {viewMode === 'history' ? (
              <div className="flex flex-1 flex-col overflow-hidden bg-slate-50/70 dark:bg-navy-950/50">
                <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-4 py-3 dark:border-navy-800 dark:bg-navy-900">
                  <p className="text-xs font-extrabold text-navy-950 dark:text-white">
                    Riwayat Percakapan Anda ({savedSessions.length})
                  </p>
                  <button
                    type="button"
                    onClick={handleStartNewFromChat}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Chat Baru
                  </button>
                </div>
                <div className="flex-1 space-y-2 overflow-y-auto p-3">
                  {savedSessions.map((item) => (
                    <button
                      key={item.chat_id}
                      type="button"
                      onClick={() => handleSelectHistorySession(item)}
                      className={`w-full rounded-2xl border p-3 text-left transition ${
                        item.chat_id === activeChatId
                          ? 'border-emerald-400 bg-emerald-50/70 dark:border-emerald-500/50 dark:bg-emerald-500/15'
                          : 'border-slate-200 bg-white hover:border-emerald-300 dark:border-navy-800 dark:bg-navy-900'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-extrabold text-navy-950 dark:text-white">
                          {item.nama} • {item.departemen}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            item.status === 'selesai'
                              ? 'bg-slate-200 text-slate-600 dark:bg-navy-800 dark:text-slate-400'
                              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                          }`}
                        >
                          {item.status === 'selesai' ? 'Selesai' : 'Aktif'}
                        </span>
                      </div>
                      {item.booking_id && (
                        <p className="mt-0.5 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                          Kode: {item.booking_id}
                        </p>
                      )}
                      <p className="mt-1 line-clamp-1 text-[11px] text-slate-600 dark:text-slate-300">
                        {item.last_message || 'Buka percakapan...'}
                      </p>
                      <p className="mt-1 text-[10px] text-slate-400">
                        {formatChatDateShort(item.last_message_at)}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : viewMode === 'form' || !activeCreds ? (
              <div className="flex-1 overflow-y-auto bg-slate-50/70 p-4 dark:bg-navy-950/50">
                <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/80 p-3 text-xs text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100">
                  <p className="font-bold">Butuh bantuan pemesanan ruangan?</p>
                  <p className="mt-0.5 leading-relaxed opacity-90">
                    Isi identitas singkat di bawah untuk terhubung langsung dengan Admin Resepsionis
                    (tanpa perlu login).
                  </p>
                </div>

                {formError && (
                  <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                    {formError}
                  </div>
                )}

                <form onSubmit={handleStartChat} className="mt-3.5 space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                      Nama Pegawai <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={nama}
                      onChange={(e) => setNama(e.target.value)}
                      placeholder="Contoh: Budi Santoso"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                      Departemen <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={departemen}
                      onChange={(e) => setDepartemen(e.target.value)}
                      placeholder="Contoh: Produksi, HRD, GA, Quality..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                      Nomor Booking{' '}
                      <span className="font-normal text-slate-400">(opsional)</span>
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={bookingId}
                      onChange={(e) => setBookingId(e.target.value.toUpperCase())}
                      placeholder="Contoh: RH-2612-8A4"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-sm uppercase text-slate-900 placeholder:font-sans placeholder:normal-case focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-900 dark:text-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={creating}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {creating ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Memulai Percakapan...
                      </>
                    ) : (
                      <>
                        <MessageCircle className="h-4 w-4" />
                        Mulai Live Chat
                      </>
                    )}
                  </button>
                </form>

                {savedSessions.length > 0 && (
                  <div className="mt-4 border-t border-slate-200 pt-3 dark:border-navy-800">
                    <button
                      type="button"
                      onClick={() => setViewMode('history')}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200"
                    >
                      <History className="h-3.5 w-3.5 text-emerald-600" />
                      Lanjutkan Percakapan Sebelumnya ({savedSessions.length})
                    </button>
                  </div>
                )}

                <p className="mt-3 flex items-center justify-center gap-1 text-[10px] text-slate-400">
                  <ShieldCheck className="h-3 w-3 text-emerald-500" />
                  Sesi dilindungi token unik — hanya dapat dilihat oleh Anda &amp; Admin.
                </p>
              </div>
            ) : (
              <>
                {/* Area Daftar Pesan */}
                <div
                  ref={messagesContainerRef}
                  onScroll={handleScrollContainer}
                  className="relative flex-1 space-y-2.5 overflow-y-auto bg-slate-50/80 p-3.5 dark:bg-navy-950/60"
                >
                  {loadingHistory && messages.length === 0 ? (
                    <div className="flex h-full items-center justify-center text-xs text-slate-500">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-600" />
                      Memuat percakapan...
                    </div>
                  ) : (
                    messages.map((m) => {
                      if (m.sender === 'system') {
                        return (
                          <div key={m.message_id} className="flex justify-center">
                            <div className="max-w-[92%] rounded-2xl border border-emerald-200/70 bg-emerald-50/90 px-3 py-2 text-center text-[11px] leading-relaxed text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                              {m.message}
                            </div>
                          </div>
                        );
                      }

                      const isOwn = m.sender === 'pegawai';
                      return (
                        <div
                          key={m.message_id || m.client_message_id}
                          className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}
                        >
                          {!isOwn && (
                            <span className="mb-0.5 ml-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                              {String(m.sender_id || 'Admin Resepsionis').split(' (@')[0]}
                            </span>
                          )}
                          <div
                            className={`max-w-[84%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed shadow-xs ${
                              isOwn
                                ? 'rounded-br-md bg-emerald-600 text-white'
                                : 'rounded-bl-md border border-slate-200/90 bg-white text-slate-800 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-100'
                            }`}
                          >
                            <p className="whitespace-pre-wrap break-words">{m.message}</p>
                            <div
                              className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                                isOwn ? 'text-emerald-100/90' : 'text-slate-400'
                              }`}
                            >
                              <span className="tabular-nums">{formatChatTime(m.timestamp)}</span>
                              {isOwn && (
                                <span
                                  title={
                                    m.pending
                                      ? 'Mengirim...'
                                      : m.read_status === 'dibaca'
                                      ? 'Dibaca oleh Admin'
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

                  {/* Indikator Admin Sedang Mengetik */}
                  {adminPresence.is_typing && !isClosed && (
                    <div className="flex items-start">
                      <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-md border border-emerald-200 bg-white px-3 py-2 text-[11px] font-semibold text-emerald-700 shadow-xs dark:border-navy-700 dark:bg-navy-800 dark:text-emerald-300">
                        <span>{adminPresence.typing_admin_name || 'Admin'} sedang mengetik</span>
                        <span className="inline-flex gap-0.5">
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500 [animation-delay:-0.2s]" />
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500 [animation-delay:-0.1s]" />
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500" />
                        </span>
                      </div>
                    </div>
                  )}

                  <div ref={messagesEndRef} />

                  {showScrollBottom && (
                    <button
                      type="button"
                      onClick={() => scrollToBottom(true)}
                      aria-label="Gulir ke pesan terbaru"
                      className="sticky bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-emerald-300 bg-white px-3 py-1 text-[11px] font-bold text-emerald-700 shadow-md hover:bg-emerald-50 dark:border-navy-600 dark:bg-navy-800 dark:text-emerald-300"
                    >
                      <ChevronDown className="inline h-3.5 w-3.5" /> Pesan Terbaru
                    </button>
                  )}
                </div>

                {/* Area Input / Penutupan Sesi */}
                {isClosed ? (
                  <div className="border-t border-slate-200 bg-white p-3.5 text-center dark:border-navy-800 dark:bg-navy-900">
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Sesi percakapan ini telah selesai.
                    </p>
                    <button
                      type="button"
                      onClick={handleStartNewFromChat}
                      className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-emerald-700"
                    >
                      <Plus className="h-4 w-4" />
                      Mulai Percakapan Baru
                    </button>
                  </div>
                ) : (
                  <div className="border-t border-slate-200 bg-white p-3 dark:border-navy-800 dark:bg-navy-900">
                    <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={1000}
                        value={inputText}
                        onChange={(e) => setInputText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSendMessage();
                          }
                        }}
                        placeholder="Ketik pesan ke resepsionis..."
                        disabled={sending}
                        className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-navy-700 dark:bg-navy-950 dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={sending || !inputText.trim()}
                        aria-label="Kirim pesan"
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-45"
                      >
                        {sending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Send className="h-4 w-4" />
                        )}
                      </button>
                    </form>
                    <div className="mt-1.5 flex items-center justify-between px-1 text-[10px] text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3 w-3" />
                        {activeCreds.chat_id}
                      </span>
                      <button
                        type="button"
                        disabled={closingChat}
                        onClick={handleCloseOwnChat}
                        className="font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
                      >
                        {closingChat ? 'Menutup...' : 'Akhiri Chat'}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tombol Floating Live Chat Pojok Kanan Bawah */}
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-label={isOpen ? 'Tutup Live Chat Resepsionis' : 'Buka Live Chat Resepsionis'}
        aria-expanded={isOpen}
        className="group relative ml-auto flex h-14 items-center gap-2.5 rounded-full bg-gradient-to-r from-emerald-600 to-teal-600 px-4 text-white shadow-xl shadow-emerald-600/35 ring-2 ring-white/80 transition hover:scale-105 hover:from-emerald-500 hover:to-teal-500 active:scale-95 dark:ring-navy-900 sm:px-5"
      >
        {unreadCount > 0 && !isOpen && (
          <span className="pointer-events-none absolute -inset-1 animate-ping rounded-full bg-emerald-400/40" />
        )}
        <span className="relative flex h-6 w-6 items-center justify-center">
          {isOpen ? <X className="h-5 w-5" /> : <MessageCircle className="h-6 w-6" />}
        </span>
        <span className="hidden text-sm font-extrabold sm:inline">
          {isOpen ? 'Tutup Chat' : 'Live Chat'}
        </span>

        {/* Badge Pesan Belum Dibaca */}
        {unreadCount > 0 && !isOpen && (
          <span className="tabular-nums absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-extrabold text-white shadow-md ring-2 ring-white dark:ring-navy-950">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>
    </div>
  );
}
