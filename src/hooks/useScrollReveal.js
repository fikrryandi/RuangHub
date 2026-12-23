import { useEffect, useRef, useState } from 'react';

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Hook animasi scroll berbasis IntersectionObserver (hanya transform & opacity).
 * - Muncul sekali saja saat elemen masuk viewport lalu berhenti mengamati (unobserve).
 * - Menghormati prefers-reduced-motion dan menjaga konten tetap tampil bila IO tidak didukung.
 */
export function useScrollReveal({ threshold = 0.05, rootMargin = '0px 0px -24px 0px' } = {}) {
  const ref = useRef(null);
  const canAnimate =
    typeof window !== 'undefined' &&
    'IntersectionObserver' in window &&
    !prefersReducedMotion();

  const [isVisible, setIsVisible] = useState(!canAnimate);

  useEffect(() => {
    if (!canAnimate) {
      setIsVisible(true);
      return;
    }

    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsVisible(true);
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold, rootMargin }
    );

    observer.observe(node);

    return () => {
      observer.disconnect();
    };
  }, [canAnimate, threshold, rootMargin]);

  return { ref, isVisible, canAnimate };
}
