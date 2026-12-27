// Тесты боевого пространства: изотропная метрика, контакт, выпад, реакция.
// Чистый модуль combatSpace.ts — без DOM/three, проверяется в Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ARENA_NX_TO_NY,
  ATK_PHASE_DUR,
  HIT_REACT_DUR,
  KNOCK_CRIT,
  KNOCK_NORMAL,
  KNOCK_ULT,
  MELEE_REACH_K,
  MELEE_REACH_MIN,
  SEPARATION_ALLY,
  SEPARATION_BOSS,
  SEPARATION_OPPONENT,
  STRIKE_APEX_FRAC,
  STRIKE_DELAY,
  effectiveRange,
  isMeleeRange,
  isoVector,
  lungeLength,
  lungeProfile,
} from '../src/game/combatSpace.ts';

test('combatSpace: метрика изотропна — 1 nx-единица весит ARENA_NX_TO_NY от ny', () => {
  assert.ok(ARENA_NX_TO_NY > 0.2 && ARENA_NX_TO_NY < 0.35);
  // Одинаковый «мировой» отрезок по X и по Y даёт одинаковую длину.
  const alongY = isoVector(0, 0.1).len;
  const alongX = isoVector(0.1 / ARENA_NX_TO_NY, 0).len;
  assert.ok(Math.abs(alongY - alongX) < 1e-9);
  // Раньше hypot(dx,dy) давал на X 0.1·worldW ≈ 0.47 мира против 1.75 по Y —
  // теперь дистанция совпадает с точностью до масштаба ny.
  assert.ok(Math.abs(isoVector(0.1, 0).len - 0.1 * ARENA_NX_TO_NY) < 1e-9);
});

test('combatSpace: isoVector возвращает единичное направление и длину', () => {
  const v = isoVector(0.3, 0.4);
  assert.ok(Math.abs(Math.hypot(v.ux, v.uy) - 1) < 1e-9);
  assert.ok(Math.abs(v.ux - v.x / v.len) < 1e-9);
  assert.ok(Math.abs(v.uy - v.y / v.len) < 1e-9);
  const zero = isoVector(0, 0);
  assert.ok(Number.isFinite(zero.ux) && Number.isFinite(zero.uy));
});

test('combatSpace: effectiveRange сжимает ближний бой до контакта ~1.1–1.3 мира', () => {
  assert.equal(isMeleeRange(0.2), true);
  assert.equal(isMeleeRange(0.46), false);
  const r14 = effectiveRange(0.14);
  const r20 = effectiveRange(0.2);
  assert.ok(Math.abs(r14 - MELEE_REACH_MIN) < 1e-9);
  assert.ok(Math.abs(r20 - (MELEE_REACH_MIN + 0.06 * MELEE_REACH_K)) < 1e-9);
  // В мире (BATTLE_DEPTH 17.5): 0.062..0.073 → 1.09..1.28 единицы.
  assert.ok(r14 * 17.5 > 1.0 && r20 * 17.5 < 1.4);
  // Дальний бой не меняется — стрелок бьёт из тыла.
  assert.equal(effectiveRange(0.46), 0.46);
  assert.equal(effectiveRange(0.54), 0.54);
});

test('combatSpace: профиль выпада — 0 в начале и конце, пик на кадре удара', () => {
  assert.equal(lungeProfile(0), 0);
  assert.equal(lungeProfile(-1), 0);
  const start = lungeProfile(ATK_PHASE_DUR);
  assert.ok(start < 0.05);
  const apex = lungeProfile(ATK_PHASE_DUR * (1 - STRIKE_APEX_FRAC));
  assert.ok(apex > 0.95 && apex <= 1);
  const end = lungeProfile(ATK_PHASE_DUR * 0.01);
  assert.ok(end < 0.05);
  // Монотонно растёт до пика и падает после.
  const a = lungeProfile(ATK_PHASE_DUR * 0.8);
  const b = lungeProfile(ATK_PHASE_DUR * 0.5);
  assert.ok(a < b && b < apex);
});

test('combatSpace: урон приходит в кадр удара (STRIKE_DELAY = 0.45 фазы)', () => {
  assert.ok(Math.abs(STRIKE_DELAY - ATK_PHASE_DUR * STRIKE_APEX_FRAC) < 1e-12);
  assert.ok(ATK_PHASE_DUR >= 0.4 && ATK_PHASE_DUR <= 0.5, `фаза ${ATK_PHASE_DUR}`);
  assert.ok(STRIKE_DELAY > 0.16 && STRIKE_DELAY < 0.24, `задержка ${STRIKE_DELAY}`);
  assert.ok(HIT_REACT_DUR > 0.15 && HIT_REACT_DUR < 0.4);
});

test('combatSpace: выпад ближнего боя — короткий (0.4 contact), не влетая в цель', () => {
  const contact = effectiveRange(0.14);
  const l = lungeLength(contact, 0.14, contact);
  // 0.75 contact на каждом ударе читалось как «скачут туда-сюда»;
  // теперь выпад — 0.4 contact: замах читается, прыжков по арене нет.
  assert.ok(Math.abs(l - contact * 0.4) < 1e-9);
  // Нельзя пролететь сквозь цель: при нулевом зазоре выпад 0.
  assert.equal(lungeLength(contact * 0.1, 0.14, contact), 0);
  // Дальний бой — короткий шаг ≤ 0.03.
  assert.ok(lungeLength(0.5, 0.46, 0.46) <= 0.03 + 1e-9);
  assert.equal(lungeLength(0.46, 0.46, 0.46), 0);
});

test('combatSpace: отдача и разделение в разумных пределах', () => {
  assert.ok(KNOCK_NORMAL < KNOCK_CRIT && KNOCK_CRIT < KNOCK_ULT);
  // Отброс не больше полуклетки (0.06 ny), сумма трёх стаков ограничена в движке.
  assert.ok(KNOCK_ULT < 0.03);
  // Разделение меньше контактной дистанции, иначе бойцы не смогут сойтись.
  const contact = effectiveRange(0.2);
  assert.ok(SEPARATION_OPPONENT < contact * 1.2);
  assert.ok(SEPARATION_ALLY > SEPARATION_OPPONENT);
  assert.ok(SEPARATION_BOSS >= SEPARATION_ALLY);
});
