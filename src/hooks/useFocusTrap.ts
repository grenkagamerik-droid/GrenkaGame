// Focus trap для модалок (сутки №3, блок 2, дефекты A1–A3 из A11Y_AUDIT).
// При активации: запоминает триггер фокуса, ставит стартовый фокус на первый
// интерактивный элемент (или контейнер), Циклит Tab/Shift+Tab внутри,
// при деактивации возвращает фокус триггеру.
// ESC обрабатывается отдельно (не везде уместен) — см. onClose-параметр.
import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export interface FocusTrapOptions {
  /** Закрыть по ESC; не передавать, если ESC не должен закрывать (например, результат боя). */
  onClose?: () => void;
  /** Поставить стартовый фокус (по умолчанию: первый интерактивный элемент). */
  initialFocus?: boolean;
}

export function useFocusTrap(active: boolean, options: FocusTrapOptions = {}) {
  const { onClose, initialFocus = true } = options;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<Element | null>(null);

  useEffect(() => {
    if (!active) return;
    triggerRef.current = document.activeElement;
    const container = containerRef.current;

    if (container && initialFocus) {
      const first = container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      const target = first ?? container;
      if (!container.hasAttribute('tabindex')) container.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !container) return;
      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (focusables.length === 0) {
        e.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }
      const firstEl = focusables[0];
      const lastEl = focusables[focusables.length - 1];
      const activeEl = document.activeElement;
      if (e.shiftKey) {
        if (activeEl === firstEl || !container.contains(activeEl)) {
          e.preventDefault();
          lastEl.focus({ preventScroll: true });
        }
      } else if (activeEl === lastEl || !container.contains(activeEl)) {
        e.preventDefault();
        firstEl.focus({ preventScroll: true });
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      const t = triggerRef.current;
      if (t instanceof HTMLElement && document.contains(t)) {
        t.focus({ preventScroll: true });
      }
      triggerRef.current = null;
    };
  }, [active, onClose, initialFocus]);

  return containerRef;
}