import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';

export function ImageGallery({ images = [], roomName = 'Ruangan' }) {
  const list =
    images.length > 0
      ? images
      : ['https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1200&q=80'];
  const [index, setIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const prev = () => setIndex((i) => (i - 1 + list.length) % list.length);
  const next = () => setIndex((i) => (i + 1) % list.length);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setLightboxOpen(false);
      if (e.key === 'ArrowLeft') prev();
      if (e.key === 'ArrowRight') next();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [lightboxOpen, list.length]);

  return (
    <div className="min-w-0 w-full space-y-2.5 sm:space-y-3">
      {/* Main Carousel */}
      <div className="group relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-slate-200 shadow-soft dark:bg-navy-800 sm:aspect-[16/9] sm:rounded-3xl">
        <img
          src={list[index]}
          alt={`${roomName} - Foto ${index + 1}`}
          onClick={() => setLightboxOpen(true)}
          className="h-full w-full cursor-zoom-in object-cover transition-transform duration-500"
        />

        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          aria-label="Perbesar foto ruangan"
          className="absolute right-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-xl bg-navy-950/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md transition hover:bg-navy-950 sm:right-4 sm:top-4 sm:px-3 sm:py-1.5 sm:text-xs"
        >
          <Expand className="h-3.5 w-3.5" />
          Perbesar ({index + 1}/{list.length})
        </button>

        {list.length > 1 && (
          <>
            <button
              type="button"
              onClick={prev}
              aria-label="Foto sebelumnya"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-1.5 text-navy-950 shadow-md transition hover:bg-white dark:bg-navy-900/90 dark:text-white sm:left-3 sm:p-2"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={next}
              aria-label="Foto berikutnya"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-1.5 text-navy-950 shadow-md transition hover:bg-white dark:bg-navy-900/90 dark:text-white sm:right-3 sm:p-2"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}
      </div>

      {/* Thumbnails — dikurung ketat dengan w-full max-w-full agar tidak melebarkan grid mobile */}
      {list.length > 1 && (
        <div className="flex w-full max-w-full gap-2 overflow-x-auto pb-1 sm:gap-2.5">
          {list.map((src, i) => (
            <button
              key={src + i}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Lihat foto ${i + 1}`}
              className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-xl border-2 transition sm:h-16 sm:w-24 ${
                i === index
                  ? 'border-emerald-500 ring-2 ring-emerald-500/30'
                  : 'border-transparent opacity-70 hover:opacity-100'
              }`}
            >
              <img src={src} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {/* Lightbox Modal */}
      <AnimatePresence>
        {lightboxOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] flex items-center justify-center bg-navy-950/95 p-4 backdrop-blur-md"
            role="dialog"
            aria-modal="true"
            aria-label="Galeri foto layar penuh"
            onClick={() => setLightboxOpen(false)}
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="Tutup lightbox"
              className="absolute right-5 top-5 rounded-full bg-white/10 p-2.5 text-white transition hover:bg-white/20"
            >
              <X className="h-6 w-6" />
            </button>

            {list.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    prev();
                  }}
                  aria-label="Foto sebelumnya"
                  className="absolute left-4 rounded-full bg-white/10 p-3 text-white transition hover:bg-white/20"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    next();
                  }}
                  aria-label="Foto berikutnya"
                  className="absolute right-4 rounded-full bg-white/10 p-3 text-white transition hover:bg-white/20"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}

            <img
              src={list[index]}
              alt={`${roomName} - Foto ${index + 1}`}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[86vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
