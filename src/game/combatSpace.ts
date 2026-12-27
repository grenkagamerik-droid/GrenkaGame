// === БОЕВОЕ ПРОСТРАНСТВО: изотропная метрика, выпад, контакт ===
// Движок работает в нормализованных координатах nx/ny ∈ [0..1], но в мире
// 1.0 по ny — это 17.5 единиц (BATTLE_DEPTH), а 1.0 по nx — всего ~4.7
// (worldW). Если считать дистанции как hypot(dx, dy) в нормализованных
// единицах, ближний бой «сходится» на 0.76 мира по X и на 2.45 по Y —
// втрое по-разному. Здесь всё переводится в общую метрику ny-единиц:
// dx сначала умножается на ARENA_NX_TO_NY (= worldW / worldD).
// Модуль без DOM/three — импортируется и движком, и 3D-ареной, и тестами.

/** Отношение ширины арены к глубине в мировых единицах (worldW / worldD). */
export const ARENA_NX_TO_NY = 0.27;

/**
 * Длительность фазы атаки (с). 0.30 → 0.44: при 0.30 замах/пик/возврат
 * укладывались в 18 кадров, а пик удара жил 1–2 кадра, и выпад читался как
 * «покачивание». Дольше — но обычно раз в 1–1.5 с, наложение атак не растёт.
 */
export const ATK_PHASE_DUR = 0.44;

/** Граница «ближний бой» по HERO_DB.range (как в движке). */
export const MELEE_RANGE_LIMIT = 0.22;

/** Контактная дистанция ближнего боя в ny-единицах: 0.062…0.073 → ~1.1–1.3 мира. */
export const MELEE_REACH_MIN = 0.062;
export const MELEE_REACH_K = 0.18;

/** Разделение бойцов (ny-единицы): враги, союзники, босс. */
export const SEPARATION_OPPONENT = 0.06;
export const SEPARATION_ALLY = 0.085;
export const SEPARATION_BOSS = 0.1;

/** Доля фазы атаки, на которой наносится урон (кадр замаха). */
export const STRIKE_APEX_FRAC = 0.45;
/** Задержка удара ближнего боя после начала фазы (с). */
export const STRIKE_DELAY = ATK_PHASE_DUR * STRIKE_APEX_FRAC;

/** Реакция на попадание (с) и отброс (ny-единицы). */
export const HIT_REACT_DUR = 0.24;
export const KNOCK_NORMAL = 0.008;
export const KNOCK_CRIT = 0.015;
export const KNOCK_ULT = 0.022;

/** Стоп-кадр на сильном ударе (с). 0.04 → 0.055: на 60 FPS это 3–4 кадра замирания позы удара. */
export const HITSTOP_MELEE = 0.055;
export const HITSTOP_CRIT = 0.06;
export const HITSTOP_ULT = 0.085;
export const HITSTOP_MAX = 0.1;

export function isMeleeRange(range: number): boolean {
  return range <= MELEE_RANGE_LIMIT;
}

/**
 * Контактная дистанция для range из HERO_DB. Ближний бой подходит вплотную
 * (1.1–1.3 мира), дальний сохраняет свою нормализованную дистанцию (она
 * трактуется в ny-единицах, т.е. ~7–9 мира — стрелок бьёт из тыла).
 */
export function effectiveRange(range: number): number {
  if (!isMeleeRange(range)) return range;
  const r = Math.max(0.14, Math.min(0.2, range));
  return MELEE_REACH_MIN + (r - 0.14) * MELEE_REACH_K;
}

export interface IsoVector {
  /** Смещение по X в ny-масштабе (dx * ARENA_NX_TO_NY). */
  x: number;
  /** Смещение по Y (ny). */
  y: number;
  /** Длина в ny-единицах. */
  len: number;
  /** Единичный вектор в изотропной метрике. */
  ux: number;
  uy: number;
}

/** Вектор между точками в изотропной метрике (nx сжимается до ny-масштаба). */
export function isoVector(dnx: number, dny: number): IsoVector {
  const x = dnx * ARENA_NX_TO_NY;
  const len = Math.hypot(x, dny) || 1e-6;
  return { x, y: dny, len, ux: x / len, uy: dny / len };
}

/**
 * Профиль выпада за фазу атаки: 0 в начале, пик 1 на 0.45 фазы (кадр удара),
 * плавный возврат к 0 в конце. Им пользуются и 2D-полотно, и 3D-арена —
 * цифра урона и дуга удара приходят ровно в вершину выпада.
 */
export function lungeProfile(atkPhase: number): number {
  if (atkPhase <= 0) return 0;
  const p = Math.max(0, Math.min(1, 1 - atkPhase / ATK_PHASE_DUR));
  if (p < STRIKE_APEX_FRAC) return Math.pow(p / STRIKE_APEX_FRAC, 1.4);
  return Math.max(0, 1 - (p - STRIKE_APEX_FRAC) / (1 - STRIKE_APEX_FRAC));
}

/** Длина выпада (ny-единицы) для атаки с зазором gap: ближний бой — доля зазора. */
export function lungeLength(gap: number, range: number, contact: number): number {
  if (isMeleeRange(range)) {
    // Короткий выпад: 0.75 contact на каждом ударе читалось как «скачут
    // туда-сюда»; 0.4 contact сохраняет читаемость замаха без прыжков.
    return Math.max(0, Math.min(contact * 0.4, gap - contact * 0.25));
  }
  // дальний — короткий шаг вперёд при выстреле
  return Math.min(0.03, Math.max(0, gap - contact));
}
