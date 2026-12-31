// Ежедневный бонус входа (день 4): награды, серия, сброс, цикл и сейв-нормализация.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDailyBonus,
  dailyBonusReward,
  dayKeyUTC,
  getDailyBonus,
  normalizeDailyBonus,
} from '../src/game/dailyBonus.ts';
import { createDefaultProgress, normalizeProgress } from '../src/game/data.ts';
import type { GameProgress } from '../src/game/types.ts';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 31, 12, 0, 0);

test('daily bonus: таблица наград дня 1–7 и перенос цикла', () => {
  assert.deepEqual(dailyBonusReward(1), { gold: 600, diamonds: 0 });
  assert.deepEqual(dailyBonusReward(2), { gold: 800, diamonds: 0 });
  assert.deepEqual(dailyBonusReward(3), { gold: 1000, diamonds: 70 });
  assert.deepEqual(dailyBonusReward(7), { gold: 1800, diamonds: 110 });
  assert.deepEqual(dailyBonusReward(8), dailyBonusReward(1));
  assert.deepEqual(dailyBonusReward(0), dailyBonusReward(1));
});

test('daily bonus: старый сейв без поля — забор доступен, день 1', () => {
  const prog = createDefaultProgress();
  const v = getDailyBonus(prog, T0);
  assert.equal(v.canClaim, true);
  assert.equal(v.day, 1);
  assert.equal(v.streak, 1);
  assert.equal(v.gold, 600);
  assert.equal(v.diamonds, 0);
});

test('daily bonus: повторный забор в тот же день невозможен', () => {
  const prog = applyDailyBonus(createDefaultProgress(), T0);
  const v = getDailyBonus(prog, T0 + 3600_000);
  assert.equal(v.canClaim, false);
  assert.equal(v.day, 0);
  assert.equal(v.gold, 0);
});

test('daily bonus: серия подряд, сброс после пропуска и перенос цикла', () => {
  let prog = applyDailyBonus(createDefaultProgress(), T0); // день 1
  const v2 = getDailyBonus(prog, T0 + DAY); // следующий день — продолжение
  assert.equal(v2.day, 2);
  assert.equal(v2.streak, 2);
  prog = applyDailyBonus(prog, T0 + DAY);
  const v3 = getDailyBonus(prog, T0 + 2 * DAY);
  assert.equal(v3.day, 3);
  assert.equal(v3.diamonds, 70);
  prog = applyDailyBonus(prog, T0 + 2 * DAY);
  const gap = getDailyBonus(prog, T0 + 5 * DAY); // пропуск двух дней — сброс
  assert.equal(gap.day, 1);
  assert.equal(gap.streak, 1);
  let p = createDefaultProgress();
  for (let i = 0; i < 7; i++) p = applyDailyBonus(p, T0 + i * DAY);
  const v8 = getDailyBonus(p, T0 + 7 * DAY);
  assert.equal(v8.day, 1);
  assert.equal(v8.streak, 8);
});

test('daily bonus: apply начисляет золото/алмазы и пишет ключ дня', () => {
  const before = createDefaultProgress();
  const after = applyDailyBonus(before, T0);
  assert.equal(after.gold, before.gold + 600);
  assert.equal(after.dailyBonus?.lastClaimDay, dayKeyUTC(T0));
  assert.equal(after.dailyBonus?.streak, 1);
  assert.equal(applyDailyBonus(after, T0), after); // no-op без мутации
});

test('daily bonus: нормализация сейва чистит мусор и читает старый сейв', () => {
  assert.deepEqual(normalizeDailyBonus({ lastClaimDay: '2026-12-31', streak: 3 }), {
    lastClaimDay: '2026-12-31',
    streak: 3,
  });
  assert.deepEqual(normalizeDailyBonus({ lastClaimDay: 'ups', streak: 'x' }), {
    lastClaimDay: '',
    streak: 0,
  });
  assert.equal(normalizeDailyBonus(null), undefined);
  assert.equal(normalizeDailyBonus([]), undefined);
  const norm = normalizeProgress({
    ...createDefaultProgress(),
    dailyBonus: { lastClaimDay: 42, streak: 1e9 } as unknown as GameProgress['dailyBonus'],
  });
  assert.deepEqual(norm.dailyBonus, { lastClaimDay: '', streak: 9999 });
  const old = normalizeProgress({ ...createDefaultProgress(), dailyBonus: undefined });
  assert.deepEqual(old.dailyBonus, { lastClaimDay: '', streak: 0 });
});