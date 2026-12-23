import { useCallback, useRef, useState } from 'react';
import type React from 'react';
import {
  SWIPE_HEADER_ZONE,
  swipeIsVertical,
  swipeOffset,
  swipeShouldClose,
  swipeStartInHeader,
} from '../game/swipe';

// 5.5 Общий хук: тянешь модалку вниз за шапку — она едет за пальцем и закрывается
// (порог 88 px или быстрый рывок ≥0.45 px/мс). Мышь и прокрутка содержимого не задеты:
// жест начинается только в верхней зоне панели и только одним касанием.

interface SwipeCloseOptions {
  /** Выключить (например, у результата боя — его нельзя закрыть случайно). */
  enabled?: boolean;
  /** Высота зоны шапки в пикселях от верха панели. */
  headerZone?: number;
}

export function useSwipeClose(onClose: () => void, opts: SwipeCloseOptions = {}) {
  const { enabled = true, headerZone = SWIPE_HEADER_ZONE } = opts;
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  // Флаги жеста дублируются в ref: при быстром рывке touchMove и touchEnd попадают
  // в один батч React, и state-«dragging» в замыкании onTouchEnd ещё не обновлён.
  const draggingRef = useRef(false);
  const [dy, setDy] = useState(0);
  const [dragging, setDragging] = useState(false);

  const reset = useCallback(() => {
    start.current = null;
    draggingRef.current = false;
    setDy(0);
    setDragging(false);
  }, []);

  const onTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (!enabled || e.touches.length !== 1) return;
      const el = e.currentTarget as HTMLElement;
      const t = e.touches[0];
      const localY = t.clientY - el.getBoundingClientRect().top;
      if (!swipeStartInHeader(localY, headerZone)) return;
      draggingRef.current = false;
      start.current = { x: t.clientX, y: t.clientY, t: performance.now() };
    },
    [enabled, headerZone],
  );

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    const s = start.current;
    if (!s) return;
    const t = e.touches[0];
    const dx = t.clientX - s.x;
    const d = t.clientY - s.y;
    if (swipeIsVertical(dx, d)) {
      draggingRef.current = true;
      setDragging(true);
      setDy(swipeOffset(d));
    }
  }, []);

  const onTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      const s = start.current;
      if (!s) {
        reset();
        return;
      }
      const t = e.changedTouches[0];
      const totalDy = t.clientY - s.y;
      const dt = Math.max(1, performance.now() - s.t);
      const should = draggingRef.current && swipeShouldClose(totalDy, dt);
      reset();
      if (should) onClose();
    },
    [onClose, reset],
  );

  const onTouchCancel = useCallback(() => reset(), [reset]);

  return {
    swipeHandlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel },
    swipeStyle: dragging
      ? { transform: `translateY(${dy}px)`, transition: 'none' as const }
      : { transition: 'transform 160ms ease-out' as const },
  };
}
