import { useScrollReveal } from '../../hooks/useScrollReveal';

/**
 * Pembungkus section / elemen untuk animasi fade-up dari translateY(32px) sekali saat masuk layar.
 * Hanya menganimasikan transform dan opacity agar tetap 60fps di HP.
 */
export function ScrollReveal({
  as: Tag = 'div',
  delayMs = 0,
  className = '',
  style = {},
  children,
  ...rest
}) {
  const { ref, isVisible, canAnimate } = useScrollReveal();

  const revealClass = canAnimate
    ? `rh-reveal ${isVisible ? 'rh-reveal-visible' : 'rh-reveal-pending'}`
    : '';

  const mergedStyle =
    canAnimate && delayMs > 0
      ? { ...style, transitionDelay: isVisible ? `${delayMs}ms` : '0ms' }
      : style;

  return (
    <Tag
      ref={ref}
      className={`${revealClass} ${className}`.trim()}
      style={mergedStyle}
      {...rest}
    >
      {children}
    </Tag>
  );
}
