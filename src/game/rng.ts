// 6.3: детерминированный ГПСЧ боя (mulberry32) + таймлайн реплея.
// Чистый модуль без DOM — используется движком и тестами в Node.

export type Rng = () => number;

/** Детерминированный ГПСЧ: одинаковый seed → одинаковая последовательность [0,1). */
export function createRng(seed: number): Rng {
  let a = (seed >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Новый случайный сид боя (32 бита). */
export function randomSeed(): number {
  return (Math.random() * 0x100000000) >>> 0;
}

/** Нормализация сида из сейва/конфига: целое 0..2^32-1. */
export function normalizeSeed(v: unknown): number | undefined {
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
  return (Math.floor(v) >>> 0) || undefined;
}

/** Событие реплея: высокоуровневый ввод игрока на игровом времени боя (сек). */
export interface ReplayEvent {
  /** Игровое время записи, сек (для старых записей без frame). */
  t: number;
  /** Номер кадра updateCombat на момент ввода — точная шкала реплея. */
  frame?: number;
  kind: 'ult' | 'spell' | 'tap';
  uid?: string;
  aimPt?: { nx: number; ny: number } | null;
}

/** Запись боя для «Повтора»: сид + ввод игрока + авто-ульты. */
export interface BattleReplay {
  seed: number;
  autoUlt: boolean;
  events: ReplayEvent[];
}

/** Индекс первого события с t > clock (для курсора реплея). */
export function upperBoundEvent(events: ReplayEvent[], clock: number): number {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].t <= clock) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
