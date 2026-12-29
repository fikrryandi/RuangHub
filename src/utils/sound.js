/**
 * Mesin Notifikasi Suara RuangHub (Laptop, PC, & HP):
 * - Seluruh sinyal audio dinormalisasi pada level penuh bersih (volume = 1.0, peak ~0.94)
 *   tanpa pengecilan buatan, sehingga kenyaringan suara 100% otomatis mengikuti
 *   volume fisik perangkat yang sedang dibuka (Laptop, PC, atau HP).
 * - Menggunakan dual-engine: HTML5 <audio> (PCM WAV berkualitas jernih di memori,
 *   mengikuti jalur Media Volume perangkat) + Web Audio API sebagai cadangan.
 * - Mendukung Pengumuman Suara Bahasa Indonesia (Web Speech API, volume = 1.0)
 *   setelah nada bel berbunyi, serta getar lembut di HP Android.
 * - Dilengkapi auto-unlock audio pada interaksi pertama pengguna agar tidak diblokir
 *   kebijakan autoplay Chrome/Safari Desktop maupun Mobile.
 */

const SOUND_PREF_KEY = 'ruanghub_admin_sound_enabled';
const VOICE_PREF_KEY = 'ruanghub_admin_voice_enabled';

let sharedAudioCtx = null;
let sharedAudioEl = null;
let audioUnlocked = false;
let unlockListenersAttached = false;
const unlockSubscribers = new Set();
const wavUrlCache = new Map();
let speechTimer = null;

export function isNotificationSoundEnabled() {
  try {
    const val = localStorage.getItem(SOUND_PREF_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setNotificationSoundEnabled(enabled) {
  try {
    localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Abaikan jika storage tidak tersedia
  }
}

export function isVoiceAnnouncementEnabled() {
  try {
    const val = localStorage.getItem(VOICE_PREF_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setVoiceAnnouncementEnabled(enabled) {
  try {
    localStorage.setItem(VOICE_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Abaikan jika storage tidak tersedia
  }
}

export function isAudioUnlocked() {
  return audioUnlocked;
}

export function onAudioUnlockChange(callback) {
  unlockSubscribers.add(callback);
  return () => unlockSubscribers.delete(callback);
}

function markAudioUnlocked() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  unlockSubscribers.forEach((cb) => {
    try {
      cb(true);
    } catch {
      // Abaikan
    }
  });
}

function getSharedAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

function getSharedAudioElement() {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
    sharedAudioEl.preload = 'auto';
    sharedAudioEl.volume = 1.0; // Selalu 1.0 agar 100% mengikuti volume perangkat
    sharedAudioEl.playsInline = true;
  }
  return sharedAudioEl;
}

/**
 * Menghasilkan PCM 16-bit WAV (mono, 44.1 kHz) dengan normalisasi puncak 0.94
 * agar terdengar jernih, tegas, dan sepenuhnya mengikuti volume perangkat (PC/Laptop/HP).
 */
function buildChimeWavUrl(type) {
  if (wavUrlCache.has(type)) return wavUrlCache.get(type);

  const sampleRate = 44100;
  let notes;
  let durationSec;

  if (type === 'warning') {
    // Nada peringatan tegas & jelas (A5 -> E5 -> A5)
    durationSec = 1.05;
    notes = [
      { start: 0.0, dur: 0.28, freq: 880.0 },
      { start: 0.3, dur: 0.28, freq: 659.25 },
      { start: 0.6, dur: 0.4, freq: 880.0 },
    ];
  } else if (type === 'ob_task') {
    // Nada bel cerah khusus Tim TKC (C5 -> E5 -> G5 -> C6)
    durationSec = 1.15;
    notes = [
      { start: 0.0, dur: 0.26, freq: 523.25 },
      { start: 0.14, dur: 0.28, freq: 659.25 },
      { start: 0.28, dur: 0.34, freq: 783.99 },
      { start: 0.44, dur: 0.65, freq: 1046.5 },
    ];
  } else if (type === 'chat_message') {
    // Nada ping lembut & jernih khusus pesan Live Chat masuk (E5 -> B5)
    durationSec = 0.55;
    notes = [
      { start: 0.0, dur: 0.22, freq: 659.25 },
      { start: 0.14, dur: 0.36, freq: 987.77 },
    ];
  } else if (type === 'silent') {
    // Audio senyap sangat singkat (40ms) khusus untuk unlock autoplay mobile/desktop
    durationSec = 0.04;
    notes = [];
  } else {
    // Nada bel resepsionis elegan untuk booking masuk (D5 -> F#5 -> A5 -> D6)
    durationSec = 1.15;
    notes = [
      { start: 0.0, dur: 0.32, freq: 587.33 },
      { start: 0.15, dur: 0.34, freq: 739.99 },
      { start: 0.3, dur: 0.38, freq: 880.0 },
      { start: 0.46, dur: 0.65, freq: 1174.66 },
    ];
  }

  const numSamples = Math.floor(sampleRate * durationSec);
  const floatBuf = new Float32Array(numSamples);

  for (const n of notes) {
    const startIdx = Math.floor(n.start * sampleRate);
    const lenIdx = Math.floor(n.dur * sampleRate);
    const attackSamples = Math.max(1, Math.floor(0.012 * sampleRate));

    for (let i = 0; i < lenIdx; i++) {
      const idx = startIdx + i;
      if (idx >= numSamples) break;
      const t = i / sampleRate;
      const attack = i < attackSamples ? i / attackSamples : 1.0;
      const decay = Math.exp(-5.2 * (i / lenIdx));
      const env = attack * decay;

      // Fundamental + harmonik ke-2 & ke-3 untuk karakter bel jernih di speaker HP & laptop
      const wave =
        Math.sin(2 * Math.PI * n.freq * t) * 0.72 +
        Math.sin(2 * Math.PI * n.freq * 2 * t) * 0.2 +
        Math.sin(2 * Math.PI * n.freq * 3 * t) * 0.08;

      floatBuf[idx] += wave * env;
    }
  }

  // Normalisasi puncak ke 0.94 full-scale (volume penuh jernih tanpa distorsi/clipping)
  let maxAmp = 0;
  for (let i = 0; i < numSamples; i++) {
    const a = Math.abs(floatBuf[i]);
    if (a > maxAmp) maxAmp = a;
  }
  const scale = maxAmp > 0 ? 0.94 / maxAmp : 0;

  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const sample = Math.max(-1, Math.min(1, floatBuf[i] * scale));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  wavUrlCache.set(type, url);
  return url;
}

/**
 * Membuka kunci audio browser saat pengguna melakukan klik/tap pertama.
 */
export async function unlockNotificationAudio() {
  let unlocked = false;
  try {
    const ctx = getSharedAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (ctx.state === 'running') {
        unlocked = true;
      }
    }
  } catch {
    // Abaikan
  }

  try {
    const el = getSharedAudioElement();
    if (el) {
      el.volume = 1.0;
      el.src = buildChimeWavUrl('silent');
      const p = el.play();
      if (p && typeof p.then === 'function') {
        await p;
      }
      unlocked = true;
    }
  } catch {
    // Abaikan jika belum ada user gesture
  }

  if (unlocked) {
    markAudioUnlocked();
  }
  return unlocked;
}

/**
 * Memasang listener global sekali-pakai agar tap/klik pertama di mana saja
 * langsung mengaktifkan mesin suara notifikasi di Laptop, PC, dan HP.
 */
export function initAudioAutoUnlock() {
  if (typeof window === 'undefined' || unlockListenersAttached) return;
  unlockListenersAttached = true;

  // Coba unlock langsung tanpa klik (otomatis berhasil di Chrome/Edge desktop yang sudah pernah diizinkan)
  unlockNotificationAudio().catch(() => {});

  const events = ['pointerdown', 'touchstart', 'click', 'keydown'];
  const handleGesture = () => {
    unlockNotificationAudio().then((ok) => {
      if (ok) {
        events.forEach((ev) => window.removeEventListener(ev, handleGesture, true));
      }
    });
  };

  events.forEach((ev) => window.addEventListener(ev, handleGesture, { capture: true, passive: true }));

  // Pre-load daftar suara TTS jika browser mendukung
  if ('speechSynthesis' in window && typeof window.speechSynthesis.getVoices === 'function') {
    window.speechSynthesis.getVoices();
  }
}

function playWebAudioFallback(type) {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    // Volume penuh 0.95 (tanpa reduksi buatan) agar mengikuti volume perangkat
    masterGain.gain.setValueAtTime(0.95, now);

    const compressor = ctx.createDynamicsCompressor();
    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    const freqs =
      type === 'warning'
        ? [880, 659.25, 880]
        : type === 'ob_task'
        ? [523.25, 659.25, 783.99, 1046.5]
        : [587.33, 739.99, 880, 1174.66];

    freqs.forEach((freq, idx) => {
      const startAt = now + idx * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, startAt);

      gain.gain.setValueAtTime(0.001, startAt);
      gain.gain.linearRampToValueAtTime(0.85, startAt + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.42);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(startAt);
      osc.stop(startAt + 0.45);
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Membacakan pengumuman suara Bahasa Indonesia dengan volume penuh (1.0)
 * sehingga kenyaringan mengikuti volume perangkat (Laptop, PC, atau HP).
 */
export function speakNotificationText(text) {
  if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  if (!isNotificationSoundEnabled() || !isVoiceAnnouncementEnabled()) return;

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(String(text).slice(0, 240));
    utterance.lang = 'id-ID';
    utterance.volume = 1.0; // 100% mengikuti volume fisik perangkat
    utterance.rate = 1.02;
    utterance.pitch = 1.0;

    const voices = synth.getVoices ? synth.getVoices() : [];
    const idVoice =
      voices.find((v) => /id[-_]ID/i.test(v.lang) && /google|microsoft|gadis|damayanti/i.test(v.name)) ||
      voices.find((v) => /^id/i.test(v.lang));
    if (idVoice) {
      utterance.voice = idVoice;
    }

    synth.speak(utterance);
  } catch {
    // Abaikan jika SpeechSynthesis diblokir browser
  }
}

/**
 * Memutar notifikasi suara penuh (nada bel + opsional pengumuman suara Bahasa Indonesia + getar HP).
 * Volume otomatis mengikuti volume perangkat yang sedang digunakan (Laptop, PC, atau HP).
 */
export function playNotificationChime(type = 'new_booking', speechText = '') {
  if (!isNotificationSoundEnabled()) return;

  // Getar lembut pada perangkat HP Android jika didukung
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(type === 'warning' ? [260, 120, 260] : [180, 90, 220]);
    }
  } catch {
    // Abaikan
  }

  // Utamakan HTML5 <audio> dengan WAV normalisasi penuh (mengikuti Media Volume di PC/Laptop/HP)
  try {
    const el = getSharedAudioElement();
    if (el) {
      el.pause();
      el.volume = 1.0;
      el.src = buildChimeWavUrl(type);
      el.currentTime = 0;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            markAudioUnlocked();
          })
          .catch(() => {
            // Fallback ke Web Audio API jika <audio> ditolak
            playWebAudioFallback(type);
          });
      }
    } else {
      playWebAudioFallback(type);
    }
  } catch {
    playWebAudioFallback(type);
  }

  // Jalankan pengumuman suara Bahasa Indonesia setelah nada bel selesai (~900ms)
  if (speechText && isVoiceAnnouncementEnabled()) {
    if (speechTimer) clearTimeout(speechTimer);
    speechTimer = setTimeout(() => {
      speakNotificationText(speechText);
    }, 900);
  }
}
