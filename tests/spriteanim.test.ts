// Тесты процедурной анимации спрайтов боя (spriteAnim.ts) — чистый модуль.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SPRITE_ATK_DUR,
  SPRITE_DEATH_DUR,
  deformSprite,
  spritePose,
  type SpriteAnimInput,
  type SpritePose,
} from '../src/game/spriteAnim.ts';

function inp(over: Partial<SpriteAnimInput> = {}): SpriteAnimInput {
  return {
    alive: true,
    moving: false,
    levitate: false,
    atkPhase: 0,
    hitFlash: 0,
    hitTilt: 0,
    stunTimer: 0,
    polyTimer: 0,
    deathTimer: 0,
    time: 0,
    seed: 1.3,
    ...over,
  };
}

function planeBase(rows: number): Float32Array {
  // 2 колонки × rows строк, как PlaneGeometry(1, 1, 1, rows−1) с началом в ступнях.
  const b = new Float32Array(rows * 2 * 2);
  let k = 0;
  for (let j = 0; j < rows; j++) {
    const y = j / (rows - 1);
    for (const x of [-0.5, 0.5]) {
      b[k++] = x;
      b[k++] = y;
    }
  }
  return b;
}

test('spriteAnim: покой — ступни не двигаются, есть только дыхание и лёгкий сдвиг верха', () => {
  const p = spritePose(inp({ time: 1.234 }));
  assert.equal(p.stride, 0, 'в покое ноги не шагают');
  assert.ok(p.sy > 0.97 && p.sy < 1.03, `дыхание в пределах ±3% (${p.sy})`);
  assert.ok(Math.abs(p.lean) < 0.02 && Math.abs(p.bend) < 0.02, 'наклон в покое почти нулевой');
  assert.equal(p.alpha, 1);
  assert.equal(p.stepping, false);
});

test('spriteAnim: ходьба — ноги переставляются, наклон вперёд, подъём мелкий (не парение)', () => {
  const p = spritePose(inp({ moving: true, time: 0.4 }));
  assert.ok(Math.abs(p.stride) > 0.02, `есть перестановка ног (${p.stride})`);
  assert.ok(p.lean > 0.06 && p.lean < 0.2, `наклон вперёд (${p.lean})`);
  assert.ok(p.bob > 0 && p.bob <= 0.04, `подъём — шаг, а не полёт (${p.bob})`);
  assert.equal(p.stepping, true);
  // Шаг меняется во времени: фаза растёт, индекс ступни переключается.
  const a = spritePose(inp({ moving: true, time: 0.4 }));
  const b = spritePose(inp({ moving: true, time: 0.7 }));
  assert.notEqual(a.stepIndex, b.stepIndex, 'за 300 мс происходит касание земли');
});

test('spriteAnim: ходьба даёт разную позицию ног и сдвиг верха в вершинной деформации', () => {
  const base = planeBase(9);
  const out = new Float32Array(base.length);
  const rest = spritePose(inp({ time: 0.5 }));
  const walk = spritePose(inp({ moving: true, time: 0.5 }));
  deformSprite(base, out, 100, 180, rest);
  const restBottomL = out[0];
  const restTopL = out[out.length - 4];
  deformSprite(base, out, 100, 180, walk);
  const walkBottomL = out[0];
  const walkTop = out[out.length - 4];
  assert.ok(Math.abs(walkBottomL - restBottomL) > 0.03, 'нижняя вершина (нога) переставлена');
  assert.ok(walkTop > restTopL + 0.05, 'верх ушёл вперёд при беге');
});

test('spriteAnim: ступни закреплены — при наклоне нижний ряд вершин остаётся на месте', () => {
  const base = planeBase(11);
  const out = new Float32Array(base.length);
  const lean: SpritePose = { ...spritePose(inp()), lean: 0.4 };
  deformSprite(base, out, 100, 200, lean);
  // Первые две вершины — нижний ряд (y0 = 0, вес w = 0): сдвиг нулевой.
  assert.ok(Math.abs(out[0] - base[0]) < 1e-6 && Math.abs(out[1] - base[1]) < 1e-6);
  assert.ok(Math.abs(out[2] - base[2]) < 1e-6 && Math.abs(out[3] - base[3]) < 1e-6);
  // Верхний ряд ушёл вперёд: tan(0.4)*200/100 ≈ 0.84 ширины.
  const topIdx = base.length - 4;
  const expected = -0.5 + Math.tan(0.4) * 2;
  assert.ok(Math.abs(out[topIdx] - expected) < 0.02, `верх: ${out[topIdx]} ≈ ${expected}`);
});

test('spriteAnim: атака — замах назад, затем выпад вперёд и возврат', () => {
  const wind = spritePose(inp({ atkPhase: SPRITE_ATK_DUR * 0.8 })); // ap ≈ 0.20 — замах
  const hit = spritePose(inp({ atkPhase: SPRITE_ATK_DUR * 0.56 })); // ap ≈ 0.44 — момент удара
  const hold = spritePose(inp({ atkPhase: SPRITE_ATK_DUR * 0.45 })); // ap ≈ 0.55 — удержание
  const tail = spritePose(inp({ atkPhase: SPRITE_ATK_DUR * 0.02 })); // почти конец
  assert.ok(wind.lean < -0.05, `замах: назад (${wind.lean})`);
  assert.ok(hit.lean > 0.2, `удар: вперёд (${hit.lean})`);
  assert.ok(hit.bend > 0.15 && hit.sx > 1.05, 'корпус тянется в ударе');
  assert.ok(Math.abs(tail.lean) < 0.2, `возврат в стойку (${tail.lean})`);
  assert.ok(hit.stride > 0.03, 'выпад одной ногой');
  // «Пружина»: всё тело отводится назад и сносится вперёд, а не только наклоняется.
  assert.ok(wind.push < -0.08, `замах отводит тело назад (${wind.push})`);
  assert.ok(hit.push > 0.18, `удар сносит тело вперёд (${hit.push})`);
  assert.ok(hold.push > 0.18 && hold.lean > 0.3, 'ударная поза удерживается несколько кадров');
});

test('spriteAnim: попадание — прогиб назад и сжатие; оглушение — шатание', () => {
  const calm = spritePose(inp({ time: 2 }));
  const hit = spritePose(inp({ time: 2, hitFlash: 0.1, hitTilt: 0.2, hitReact: 0.2 }));
  assert.ok(hit.lean < calm.lean - 0.1, 'удар откидывает корпус назад');
  assert.ok(hit.bend < calm.bend - 0.08);
  assert.ok(hit.sx > calm.sx && hit.sy < calm.sy, 'сжатие по вертикали');
  assert.ok(hit.push < calm.push - 0.1, 'отдача отбрасывает тело назад');
  // Оглушение: знак наклона меняется со временем (шатается).
  const s1 = spritePose(inp({ stunTimer: 1, time: 0.1 }));
  const s2 = spritePose(inp({ stunTimer: 1, time: 0.45 }));
  assert.ok(Math.sign(s1.lean) !== Math.sign(s2.lean), 'шатание в обе стороны');
});

test('spriteAnim: смерть — падение вокруг ступней, осадка, затем растворение', () => {
  const early = spritePose(inp({ alive: false, deathTimer: SPRITE_DEATH_DUR * 0.95 }));
  const mid = spritePose(inp({ alive: false, deathTimer: SPRITE_DEATH_DUR * 0.5 }));
  const late = spritePose(inp({ alive: false, deathTimer: 0.02 }));
  assert.ok(early.rot < 0.15, 'в начале падение только началось');
  assert.ok(mid.rot > 0.9, `в середине уже лежит (${mid.rot})`);
  assert.ok(late.rot > 1.3, 'к концу лежит на земле');
  assert.ok(mid.alpha < 1, 'в середине уже тает');
  assert.ok(late.alpha < 0.15, `к концу почти прозрачен (${late.alpha})`);
  assert.ok(mid.sink > early.sink, 'оседает вниз');
  // Мёртвый не шагает и не дышит.
  assert.equal(late.stride, 0);
  assert.equal(late.stepping, false);
});

test('spriteAnim: левитация — единственный режим с заметным парением', () => {
  const lev = spritePose(inp({ levitate: true, time: 1.1 }));
  const stand = spritePose(inp({ time: 1.1 }));
  assert.ok(lev.bob > 0.01, `висит (${lev.bob})`);
  // «Пружинка» коленей в стойке — до 0.6% роста (≤0.012), это не парение.
  assert.ok(stand.bob >= 0 && stand.bob <= 0.012, `стоящая фигура на земле (${stand.bob})`);
  assert.ok(lev.bob > stand.bob * 3, 'левитация заметно выше стойки');
});
