// 5.5 Свайп вниз для закрытия модалок: чистые правила (тестируются в Node без DOM).
// Жест считается только если он начался в шапке панели (верхние HEADER_ZONE пикселей),
// чтобы вертикальная прокрутка содержимого не закрывала модалку случайно.

export const SWIPE_CLOSE_PX = 88;
export const SWIPE_CLOSE_VELOCITY = 0.35; // px/мс — быстрый короткий рывок
export const SWIPE_MIN_PX = 36;
export const SWIPE_HEADER_ZONE = 104;
export const SWIPE_MAX_OFFSET = 220;

/** Начало касания внутри шапки панели (localY — смещение от верха панели). */
export function swipeStartInHeader(localY: number, headerZone = SWIPE_HEADER_ZONE): boolean {
  return Number.isFinite(localY) && localY >= 0 && localY <= headerZone;
}

/** Жест преимущественно вертикальный вниз (а не горизонтальный скролл/тап). */
export function swipeIsVertical(dx: number, dy: number): boolean {
  return dy > 6 && Math.abs(dy) > Math.abs(dx) * 1.25;
}

/** Пора закрывать: прошли порог или резко рванули вниз на достаточное расстояние. */
export function swipeShouldClose(
  dy: number,
  dtMs: number,
  threshold = SWIPE_CLOSE_PX,
  velocity = SWIPE_CLOSE_VELOCITY,
): boolean {
  if (!(dy > 0)) return false;
  if (dy >= threshold) return true;
  if (!(dtMs > 0)) return false;
  return dy >= SWIPE_MIN_PX && dy / dtMs >= velocity;
}

/** Визуальное смещение панели за пальцем (вниз, с потолком). */
export function swipeOffset(dy: number, max = SWIPE_MAX_OFFSET): number {
  if (!(dy > 0)) return 0;
  return Math.min(dy, max);
}
