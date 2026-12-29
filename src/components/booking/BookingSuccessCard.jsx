import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Copy, Check, ShieldAlert, ArrowRight, KeyRound, Ticket } from 'lucide-react';
import { formatTanggalId } from '../../utils/time';

/**
 * Animasi centang sukses premium saat permintaan booking berhasil dikirim:
 * - Lingkaran hijau memantul lembut (spring)
 * - Gelombang ripple melebar + partikel kilau perayaan
 * - Garis centang SVG tergambar mulus (pathLength 0 -> 1)
 * - Hormati prefers-reduced-motion
 */
function AnimatedSuccessCheckmark() {
  const reduced = useReducedMotion();

  const sparkles = [
    { x: -42, y: -26, size: 7, color: '#10b981', delay: 0.35 },
    { x: 44, y: -22, size: 6, color: '#f59e0b', delay: 0.42 },
    { x: -38, y: 28, size: 5, color: '#38bdf8', delay: 0.48 },
    { x: 40, y: 26, size: 7, color: '#34d399', delay: 0.4 },
    { x: 0, y: -48, size: 6, color: '#fbbf24', delay: 0.38 },
  ];

  return (
    <div className="relative mx-auto flex h-24 w-24 items-center justify-center" aria-hidden="true">
      {/* Ripple Ring 1 */}
      {!reduced && (
        <motion.span
          initial={{ scale: 0.65, opacity: 0.65 }}
          animate={{ scale: 1.5, opacity: 0 }}
          transition={{ duration: 0.9, delay: 0.15, ease: 'easeOut' }}
          className="pointer-events-none absolute inset-1 rounded-full border-2 border-emerald-400"
        />
      )}

      {/* Ripple Ring 2 */}
      {!reduced && (
        <motion.span
          initial={{ scale: 0.75, opacity: 0.45 }}
          animate={{ scale: 1.75, opacity: 0 }}
          transition={{ duration: 1.1, delay: 0.3, ease: 'easeOut' }}
          className="pointer-events-none absolute inset-1 rounded-full bg-emerald-400/20"
        />
      )}

      {/* Partikel Kilau */}
      {!reduced &&
        sparkles.map((sp, idx) => (
          <motion.span
            key={idx}
            initial={{ x: 0, y: 0, scale: 0, opacity: 0 }}
            animate={{
              x: sp.x,
              y: sp.y,
              scale: [0, 1.15, 0.85, 0],
              opacity: [0, 1, 0.9, 0],
            }}
            transition={{ duration: 0.95, delay: sp.delay, ease: 'easeOut' }}
            style={{
              width: sp.size,
              height: sp.size,
              backgroundColor: sp.color,
            }}
            className="pointer-events-none absolute rounded-full"
          />
        ))}

      {/* Lingkaran Gradien Utama + Centang SVG */}
      <motion.div
        initial={reduced ? { scale: 1, opacity: 1 } : { scale: 0.3, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={
          reduced
            ? { duration: 0 }
            : { type: 'spring', stiffness: 280, damping: 18, mass: 0.8 }
        }
        className="relative flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 via-emerald-500 to-teal-600 shadow-lg shadow-emerald-500/35 ring-4 ring-emerald-100 dark:ring-emerald-500/25"
      >
        <svg
          viewBox="0 0 52 52"
          className="h-12 w-12 overflow-visible"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Lingkaran stroke dalam */}
          <motion.circle
            cx="26"
            cy="26"
            r="22"
            stroke="rgba(255,255,255,0.4)"
            strokeWidth="2.5"
            initial={reduced ? { pathLength: 1 } : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: reduced ? 0 : 0.45, ease: 'easeOut' }}
          />
          {/* Tanda Centang Tergambar Mulus */}
          <motion.path
            d="M15 27.2L22.6 34.8L37.5 18.2"
            stroke="#FFFFFF"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={reduced ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{
              pathLength: { duration: reduced ? 0 : 0.45, delay: reduced ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] },
              opacity: { duration: 0.1, delay: reduced ? 0 : 0.2 },
            }}
          />
        </svg>
      </motion.div>
    </div>
  );
}

export function BookingSuccessCard({ result, onClose }) {
  const [copiedField, setCopiedField] = useState('');
  const reduced = useReducedMotion();
  const b = result.booking;
  const bookingList =
    Array.isArray(result.bookings) && result.bookings.length > 0 ? result.bookings : [b];
  const isMultiDay = bookingList.length > 1;
  const skippedDates = Array.isArray(result.skipped_dates) ? result.skipped_dates : [];

  const copyText = async (text, field) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(''), 2000);
    } catch {
      // Fallback
    }
  };

  const fullSummaryCopyText = isMultiDay
    ? [
        `Booking Room (${bookingList.length} Hari Berturut-turut)`,
        `Ruangan: ${b.room_name}`,
        `Jadwal: ${formatTanggalId(bookingList[0].tanggal, true)} – ${formatTanggalId(
          bookingList[bookingList.length - 1].tanggal,
          true
        )} (${b.jam_mulai}-${b.jam_selesai} WIB)`,
        `PIN Checkout (Berlaku untuk semua hari): ${result.pin_checkout}`,
        '',
        'Daftar Kode Booking per Hari:',
        ...bookingList.map(
          (item, idx) =>
            `${idx + 1}. ${formatTanggalId(item.tanggal, true)} — ${item.kode_booking}`
        ),
      ].join('\n')
    : `Booking Room\nKode: ${result.kode_booking}\nPIN Checkout: ${result.pin_checkout}\nRuangan: ${b.room_name}\nTanggal: ${b.tanggal} (${b.jam_mulai}-${b.jam_selesai} WIB)`;

  return (
    <motion.div
      initial={reduced ? { opacity: 1 } : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="space-y-4 text-center sm:space-y-5"
    >
      <AnimatedSuccessCheckmark />

      <motion.div
        initial={reduced ? { opacity: 1 } : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: reduced ? 0 : 0.3, duration: 0.35 }}
      >
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
          {isMultiDay ? `${bookingList.length} Hari Berturut-turut Terkirim` : 'Berhasil Terkirim'}
        </span>
        <h3 className="mt-2 text-xl font-extrabold text-navy-950 dark:text-white sm:text-2xl">
          {isMultiDay
            ? `${bookingList.length} Booking Berturut-turut Terkirim!`
            : 'Permintaan Booking Terkirim!'}
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {isMultiDay ? (
            <>
              Permintaan Anda untuk <strong>{b.room_name}</strong> selama{' '}
              <strong>{bookingList.length} hari</strong> (
              <strong>
                {formatTanggalId(bookingList[0].tanggal, true)} –{' '}
                {formatTanggalId(bookingList[bookingList.length - 1].tanggal, true)}
              </strong>
              , pukul {b.jam_mulai}–{b.jam_selesai} WIB) sedang{' '}
              <strong>{b.status === 'approved' ? 'disetujui' : 'menunggu persetujuan admin'}</strong>.
            </>
          ) : (
            <>
              Permintaan Anda untuk <strong>{b.room_name}</strong> pada{' '}
              <strong>{formatTanggalId(b.tanggal, true)}</strong> ({b.jam_mulai}–{b.jam_selesai}{' '}
              WIB) sedang{' '}
              <strong>{b.status === 'approved' ? 'disetujui' : 'menunggu persetujuan admin'}</strong>.
            </>
          )}
        </p>
      </motion.div>

      {/* Kotak Kode Booking & PIN Checkout */}
      {isMultiDay ? (
        <motion.div
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: reduced ? 0 : 0.42, duration: 0.35 }}
          className="space-y-3"
        >
          {/* 1 PIN Bersama untuk Semua Hari */}
          <div className="rounded-2xl border border-gold-300/80 bg-gold-50/70 p-4 dark:border-gold-500/30 dark:bg-gold-500/10">
            <div className="flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-gold-300">
              <KeyRound className="h-3.5 w-3.5" />
              PIN Checkout Bersama (Berlaku untuk Seluruh {bookingList.length} Hari)
            </div>
            <p className="mt-1.5 font-mono text-2xl font-extrabold tracking-[0.25em] text-navy-950 dark:text-gold-200">
              {result.pin_checkout}
            </p>
            <button
              type="button"
              onClick={() => copyText(result.pin_checkout, 'pin')}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 shadow-sm ring-1 ring-gold-300 transition hover:bg-gold-100 dark:bg-navy-900 dark:text-gold-200 dark:ring-gold-500/40"
            >
              {copiedField === 'pin' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" /> PIN Tersalin!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Salin PIN Bersama
                </>
              )}
            </button>
          </div>

          {/* Daftar Kode Booking Per Hari */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-left dark:border-navy-700 dark:bg-navy-800/70">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                <Ticket className="h-3.5 w-3.5 text-emerald-500" />
                Daftar Kode Booking ({bookingList.length} Hari)
              </span>
              <span className="text-[10px] font-semibold text-slate-400">
                Gunakan kode sesuai tanggal check-in
              </span>
            </div>
            <div className="max-h-48 divide-y divide-slate-200/80 overflow-y-auto rounded-xl border border-slate-200 bg-white dark:divide-navy-700 dark:border-navy-700 dark:bg-navy-900">
              {bookingList.map((item, idx) => (
                <div
                  key={item.id || item.kode_booking}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-800 dark:text-slate-100">
                      Hari {idx + 1}: {formatTanggalId(item.tanggal, true)}
                    </p>
                    <p className="font-mono text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400">
                      {item.kode_booking}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(item.kode_booking, `kode-${item.kode_booking}`)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200"
                  >
                    {copiedField === `kode-${item.kode_booking}` ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-500" /> Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" /> Salin
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {skippedDates.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-left text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <strong>{skippedDates.length} tanggal dilewati karena bentrok:</strong>{' '}
              {skippedDates.map((s) => formatTanggalId(s.tanggal, true)).join(', ')}.
            </div>
          )}
        </motion.div>
      ) : (
        <motion.div
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: reduced ? 0 : 0.42, duration: 0.35 }}
          className="grid gap-3 sm:grid-cols-2"
        >
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-navy-700 dark:bg-navy-800/70">
            <div className="flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Ticket className="h-3.5 w-3.5 text-emerald-500" />
              Kode Booking
            </div>
            <p className="mt-1.5 break-all font-mono text-lg font-extrabold tracking-wider text-navy-950 dark:text-white sm:text-xl">
              {result.kode_booking}
            </p>
            <button
              type="button"
              onClick={() => copyText(result.kode_booking, 'kode')}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-100 dark:bg-navy-900 dark:text-slate-200 dark:ring-navy-700"
            >
              {copiedField === 'kode' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" /> Tersalin!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Salin Kode
                </>
              )}
            </button>
          </div>

          <div className="rounded-2xl border border-gold-300/80 bg-gold-50/70 p-4 dark:border-gold-500/30 dark:bg-gold-500/10">
            <div className="flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-gold-300">
              <KeyRound className="h-3.5 w-3.5" />
              PIN Checkout
            </div>
            <p className="mt-1.5 font-mono text-2xl font-extrabold tracking-[0.25em] text-navy-950 dark:text-gold-200">
              {result.pin_checkout}
            </p>
            <button
              type="button"
              onClick={() => copyText(result.pin_checkout, 'pin')}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 shadow-sm ring-1 ring-gold-300 transition hover:bg-gold-100 dark:bg-navy-900 dark:text-gold-200 dark:ring-gold-500/40"
            >
              {copiedField === 'pin' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" /> Tersalin!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Salin PIN
                </>
              )}
            </button>
          </div>
        </motion.div>
      )}

      {/* Salin Keduanya */}
      <button
        type="button"
        onClick={() => copyText(fullSummaryCopyText, 'all')}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline dark:text-emerald-400"
      >
        {copiedField === 'all' ? (
          <>
            <Check className="h-3.5 w-3.5" /> Detail lengkap disalin ke clipboard!
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5" />{' '}
            {isMultiDay
              ? `Salin Semua ${bookingList.length} Kode + PIN + Jadwal Sekaligus`
              : 'Salin Kode + PIN + Ringkasan Sekaligus'}
          </>
        )}
      </button>

      {/* Peringatan Penting */}
      <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-left text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="leading-relaxed">
          <strong>Simpan kode dan PIN ini, dibutuhkan untuk check-in dan checkout.</strong> Demi keamanan,
          PIN dienkripsi (hash) di server dan <strong>tidak dapat ditampilkan kembali</strong> setelah jendela ini ditutup.
        </p>
      </div>

      <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
        <Link
          to={`/cek-status?kode=${encodeURIComponent(result.kode_booking)}`}
          onClick={onClose}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
        >
          Buka Halaman Cek Status
          <ArrowRight className="h-4 w-4" />
        </Link>
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 dark:border-navy-700 dark:text-slate-200 dark:hover:bg-navy-800"
        >
          Tutup
        </button>
      </div>
    </motion.div>
  );
}
