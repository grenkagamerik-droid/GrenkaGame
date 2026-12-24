/**
 * Процедурная «кукольная» анимация спрайтов боя (side-view 2.5D).
 *
 * Чистые функции: по снимку состояния юнита и времени арены считают позу, которую
 * arena3d применяет к мешу спрайта (изгиб вершин, поворот вокруг ступней, альфа).
 * Нет зависимостей от three/DOM — проверяется в Node (tests/spriteanim.test.ts).
 *
 * Локальная система координат спрайта: +x — «вперёд» (в сторону взгляда; текстура
 * врагов уже отзеркалена), y = 0 — ступни, y = 1 — макушка.
 *
 * Ключевая идея против «летающих картинок»: центр деформации — ступни.
 * Ноги (нижние вершины) остаются на полу и переставляются (stride), корпус
 * наклоняется/изгибается (bend/lean), а подъём (bob) — это шаг на несколько
 * процентов роста, а не парение всей фигуры.
 */

import { ATK_PHASE_DUR } from './combatSpace.ts';

/** Длительность фазы удара (совпадает с engine: atkPhase ставится в 0.3 и тикает в секундах). */
export const SPRITE_ATK_DUR = ATK_PHASE_DUR;
/** Длительность анимации смерти (совпадает с engine: deathTimer = 0.65). */
export const SPRITE_DEATH_DUR = 0.65;

export interface SpriteAnimInput {
  alive: boolean;
  moving: boolean;
  levitate: boolean;
  atkPhase: number;
  hitFlash: number;
  /** Остаток реакции на попадание (HIT_REACT_DUR → 0); необязателен для старых вызовов. */
  hitReact?: number;
  hitTilt: number;
  stunTimer: number;
  polyTimer: number;
  /** Остаток анимации смерти, SPRITE_DEATH_DUR → 0. */
  deathTimer: number;
  /** Время арены, с. */
  time: number;
  /** Фазовая подпись юнита (nx*9.7 и т.п.) — десинхронизация анимаций. */
  seed: number;
}

export interface SpritePose {
  /** Подъём ступней в долях роста (шаг/левитация/подброс). */
  bob: number;
  /** Наклон корпуса вперёд, рад (в локальной плоскости спрайта). */
  lean: number;
  /** Масштаб по ширине/высоте. */
  sx: number;
  sy: number;
  /** Сдвиг верха корпуса в долях ширины (+ — вперёд). */
  bend: number;
  /** Размах шага: ноги переставляются в противофазе, в долях ширины. */
  stride: number;
  /** Снос всего тела вперёд/назад в долях роста (+ — вперёд, к цели): «пружина» удара. */
  push: number;
  /** Прогиб дугой (лук), в долях ширины. */
  arch: number;
  /** Поворот всей фигуры вокруг ступней, рад (падение при смерти). */
  rot: number;
  /** Прозрачность 0..1. */
  alpha: number;
  /** Осадка вниз в долях роста (смерть). */
  sink: number;
  /** Фаза шага, рад (по ней arena3d ловит касание земли). */
  stepPhase: number;
  /** Номер шага (меняется на каждом касании земли). */
  stepIndex: number;
  /** Бежит ли фигура (для пыли из-под ног). */
  stepping: boolean;
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smooth(x: number): number {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
}

function clampAbs(x: number, lim: number): number {
  return x < -lim ? -lim : x > lim ? lim : x;
}

function basePose(): SpritePose {
  return {
    bob: 0,
    lean: 0,
    sx: 1,
    sy: 1,
    bend: 0,
    stride: 0,
    push: 0,
    arch: 0,
    rot: 0,
    alpha: 1,
    sink: 0,
    stepPhase: 0,
    stepIndex: 0,
    stepping: false,
  };
}

export function spritePose(a: SpriteAnimInput): SpritePose {
  const p = basePose();
  const t = a.time;
  const seed = a.seed;

  if (!a.alive) {
    // Смерть: фигура оседает и падает на спину, вращаясь вокруг ступней,
    // затем растворяется. Раньше спрайт просто исчезал в кадре.
    const d = clamp01(1 - a.deathTimer / SPRITE_DEATH_DUR);
    const fall = smooth(d / 0.42);
    p.rot = fall * 1.42;
    p.sink = fall * 0.12;
    p.sy = 1 - fall * 0.1;
    p.sx = 1 + fall * 0.06;
    p.lean = -fall * 0.2;
    p.alpha = d < 0.45 ? 1 : clamp01(1 - (d - 0.45) / 0.55);
    return p;
  }

  // Дыхание, перенос веса и «пружинка» коленей: даже в стойке силуэт живёт
  // (vision на стоп-кадре без атаки: «фигуры застыли, как иконки»).
  const br = Math.sin(t * 2.3 + seed);
  const sway = Math.sin(t * 1.15 + seed * 1.7);
  const dip = 0.5 + 0.5 * Math.sin(t * 2.3 + seed + 0.9);
  p.sy = 1 + br * 0.022 - dip * 0.006;
  p.sx = 1 - br * 0.014 + dip * 0.005;
  p.lean = sway * 0.014;
  p.bend = sway * 0.011 + 0.006;
  p.arch = br * 0.008;
  p.bob = dip * 0.006;

  if (a.moving) {
    // Шаг: ноги переставляются в противофазе, корпус наклонён вперёд,
    // фигура чуть подпрыгивает на каждом шаге (а не парит целиком).
    const ph = t * 13.5 + seed;
    const s = Math.sin(ph);
    const c = Math.cos(ph);
    p.stepPhase = ph;
    p.stepIndex = Math.floor(ph / Math.PI);
    p.stepping = true;
    p.stride = s * 0.085;
    p.bob = Math.abs(c) * 0.03;
    p.lean = 0.11 + s * 0.025;
    p.bend = 0.045 + s * 0.02;
    p.arch = s * 0.014;
    p.sy *= 1 + Math.abs(c) * 0.022;
    p.sx *= 1 - Math.abs(c) * 0.02;
  } else if (a.levitate) {
    // Левитация — единственный случай, когда фигура действительно висит.
    p.bob = 0.06 + Math.sin(t * 3.1 + seed) * 0.04;
    p.stride = Math.sin(t * 1.9 + seed) * 0.03;
  }

  if (a.atkPhase > 0) {
    // Замах (0..0.30) → выброс (0.30..0.42) → удержание ударной позы (0.42..0.62)
    // → возврат. Удержание существует потому, что пик «точка» в 1 кадр глаз не
    // читает; в сочетании с hitstop поза удара держится 4–7 кадров.
    // push двигает ВСЁ тело на 15% роста назад и на 28% вперёд — силуэт меняется
    // на ~40 px, а не на 10, поэтому удар видно даже в тесном строю.
    const ap = clamp01(1 - a.atkPhase / SPRITE_ATK_DUR);
    const wind = ap < 0.3 ? smooth(ap / 0.3) : 1 - smooth((ap - 0.3) / 0.12);
    const strikeUp = smooth((ap - 0.3) / 0.12);
    const strike = ap <= 0.3 ? 0 : ap <= 0.62 ? strikeUp : 1 - smooth((ap - 0.62) / 0.38);
    p.lean += -0.42 * wind + 0.6 * strike;
    p.bend += -0.28 * wind + 0.36 * strike;
    p.sx *= 1 - 0.12 * wind + 0.16 * strike;
    p.sy *= 1 + 0.08 * wind - 0.08 * strike;
    p.stride += 0.14 * strike;
    p.bob += 0.03 * strike;
    p.arch += -0.05 * wind + 0.04 * strike;
    p.push += -0.15 * wind + 0.28 * strike;
  }

  if ((a.hitReact ?? 0) > 0) {
    // Реакция на попадание: корпус сминается и откидывается назад, фигура
    // «садится» (шире и ниже) — удар должно быть видно по цели, а не только по искре.
    const k = clamp01((a.hitReact ?? 0) / 0.24);
    p.lean -= 0.5 * k;
    p.bend -= 0.3 * k;
    p.sx *= 1 + 0.18 * k;
    p.sy *= 1 - 0.18 * k;
    p.stride += 0.08 * k;
    p.bob += 0.02 * k;
    p.push -= 0.2 * k;
  }

  if (a.hitFlash > 0) {
    // Вспышка попадания: резкий прогиб назад и сжатие.
    const k = clamp01(a.hitFlash / 0.12);
    p.lean -= 0.085 * k;
    p.bend -= 0.055 * k;
    p.sx *= 1 + 0.045 * k;
    p.sy *= 1 - 0.045 * k;
  }
  if (a.hitTilt !== 0) {
    const k = clamp01(Math.abs(a.hitTilt) / 0.22);
    p.lean -= 0.07 * k;
    p.bend -= 0.07 * k;
    p.stride += 0.035 * k;
  }
  if (a.stunTimer > 0) {
    // Оглушение: шатается из стороны в сторону.
    const w = Math.sin(t * 9 + seed);
    p.lean += w * 0.075;
    p.bend += w * 0.05;
    p.arch += w * 0.03;
  }
  if (a.polyTimer > 0) {
    // Подброс в воздух (полиморф/подкидывание): кувырок и подскок.
    p.bob += Math.abs(Math.sin(t * 12)) * 0.16;
    p.rot += Math.sin(t * 9 + seed) * 0.22;
  }

  p.lean = clampAbs(p.lean, 0.65);
  p.bend = clampAbs(p.bend, 0.45);
  p.arch = clampAbs(p.arch, 0.14);
  p.stride = clampAbs(p.stride, 0.22);
  p.push = clampAbs(p.push, 0.32);
  return p;
}

/**
 * Раздвинуть вершины плоскости (локальные x ∈ [-0.5..0.5], y ∈ [0..1]) по позе.
 * Возвращает число изменённых вершин (для теста/диагностики).
 *
 * @param base    исходные координаты (x0, y0) парой на вершину, длина 2*N
 * @param out     буфер, куда пишутся (x, y), длина 2*N (может совпадать с base? нет — пишем в out)
 * @param widthPx ширина спрайта в мировых единицах
 * @param heightPx высота спрайта в мировых единицах
 */
export function deformSprite(base: ArrayLike<number>, out: Float32Array, widthPx: number, heightPx: number, pose: SpritePose): number {
  const n = (base.length / 2) | 0;
  const leanShift = Math.tan(pose.lean) * (heightPx / Math.max(1e-4, widthPx));
  const bendX = pose.bend + leanShift;
  for (let i = 0; i < n; i++) {
    const x0 = base[i * 2];
    const y0 = base[i * 2 + 1];
    const w = y0; // 0 — ступни, 1 — макушка
    const leg = x0 < 0 ? -1 : 1;
    const legW = (1 - w) * (1 - w);
    const dx = bendX * w + pose.arch * Math.sin(Math.PI * w) + pose.stride * leg * legW;
    out[i * 2] = x0 + dx;
    out[i * 2 + 1] = y0;
  }
  return n;
}
