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

/** Событие реплея: ввод игрока на игровом времени боя (сек) и/или шаге симуляции. */
export interface ReplayEvent {
  /** Игровое время записи, сек (для старых записей без frame). */
  t: number;
  /** Номер шага симуляции Blood (1 шаг = 1/60 с) — точная шкала повтора. */
  frame?: number;
  /**
   * V13: помимо старых ult/spell/tap записываются тактические вводы:
   * focus (idx, -1 снять), order (value 0..2), auto (value 0/1).
   */
  kind: 'ult' | 'spell' | 'tap' | 'focus' | 'order' | 'auto';
  /** Индекс юнита для ult/tap/focus (в Blood он детерминирован составом). */
  idx?: number;
  /** Значение для order/auto. */
  value?: number;
  uid?: string;
  aimPt?: { nx: number; ny: number } | null;
}

/** Запись боя для «Повтора»: сид + ввод игрока + авто-ульты. */
export interface BattleReplay {
  seed: number;
  autoUlt: boolean;
  events: ReplayEvent[];
}

/** V13: нормализация событий повтора из Blood/сейва (фильтр мусора, сортировка по шагу). */
export function normalizeReplayEvents(events: unknown): ReplayEvent[] {
  if (!Array.isArray(events)) return [];
  const kinds = new Set(['ult', 'spell', 'tap', 'focus', 'order', 'auto']);
  const out: ReplayEvent[] = [];
  for (const raw of events) {
    if (!raw || typeof raw !== 'object') continue;
    const e = raw as Partial<ReplayEvent>;
    if (typeof e.kind !== 'string' || !kinds.has(e.kind)) continue;
    let frame = Number.isFinite(e.frame) ? Math.round(Number(e.frame)) : Math.round((Number(e.t) || 0) * 60);
    if (frame < 0) frame = 0;
    const rec: ReplayEvent = {
      t: Number.isFinite(e.t) ? Number(e.t) : frame / 60,
      frame,
      kind: e.kind as ReplayEvent['kind'],
    };
    if (typeof e.idx === 'number' && Number.isFinite(e.idx)) rec.idx = Math.round(e.idx);
    if (typeof e.value === 'number' && Number.isFinite(e.value)) rec.value = e.value;
    if (typeof e.uid === 'string') rec.uid = e.uid;
    if (e.aimPt && typeof e.aimPt === 'object') rec.aimPt = e.aimPt;
    out.push(rec);
  }
  out.sort((a, b) => (a.frame ?? Math.round(a.t * 60)) - (b.frame ?? Math.round(b.t * 60)));
  return out;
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
