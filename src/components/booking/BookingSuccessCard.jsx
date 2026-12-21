import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle2, Copy, Check, ShieldAlert, ArrowRight, KeyRound, Ticket } from 'lucide-react';
import { formatTanggalId } from '../../utils/time';

export function BookingSuccessCard({ result, onClose }) {
  const [copiedField, setCopiedField] = useState('');
  const b = result.booking;

  const copyText = async (text, field) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(''), 2000);
    } catch {
      // Fallback
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      className="space-y-5 text-center"
    >
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-emerald-100 text-emerald-600 shadow-glow dark:bg-emerald-500/20 dark:text-emerald-400">
        <CheckCircle2 className="h-9 w-9" />
      </div>

      <div>
        <h3 className="text-xl font-extrabold text-navy-950 dark:text-white">
          Permintaan Booking Terkirim!
        </h3>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Permintaan Anda untuk <strong>{b.room_name}</strong> pada{' '}
          <strong>{formatTanggalId(b.tanggal, true)}</strong> ({b.jam_mulai}–{b.jam_selesai} WIB) sedang{' '}
          <strong>{b.status === 'approved' ? 'disetujui' : 'menunggu persetujuan admin'}</strong>.
        </p>
      </div>

      {/* Kotak Kode Booking & PIN Checkout */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-navy-700 dark:bg-navy-800/70">
          <div className="flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Ticket className="h-3.5 w-3.5 text-emerald-500" />
            Kode Booking
          </div>
          <p className="mt-1.5 font-mono text-xl font-extrabold tracking-wider text-navy-950 dark:text-white">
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
      </div>

      {/* Salin Keduanya */}
      <button
        type="button"
        onClick={() =>
          copyText(
            `RuangHub Booking\nKode: ${result.kode_booking}\nPIN Checkout: ${result.pin_checkout}\nRuangan: ${b.room_name}\nTanggal: ${b.tanggal} (${b.jam_mulai}-${b.jam_selesai} WIB)`,
            'all'
          )
        }
        className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline dark:text-emerald-400"
      >
        {copiedField === 'all' ? (
          <>
            <Check className="h-3.5 w-3.5" /> Detail lengkap disalin ke clipboard!
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5" /> Salin Kode + PIN + Ringkasan Sekaligus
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
