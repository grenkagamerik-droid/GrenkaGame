// Снапшот-тесты кривых силы. Фиксируют текущий баланс, чтобы будущие правки
// не проходили молча: любое изменение линии должно быть осознанным.
//
// ВАЖНО: это не «идеальный баланс», а зафиксированное текущее состояние.
// Кривые кампании и башни теперь монотонны: сила задаётся формулой, а состав
// ростера её только распределяет. Снапшоты ловят случайные изменения формулы.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getStageEnemyPower,
  getStageTargetPower,
  getStageRewards,
  getTowerFloorPower,
  getTowerFloorDef,
  MAX_CAMPAIGN_STAGE,
  TOWER_MAX_FLOOR,
} from '../src/game/data.ts';

const CAMP = [8400, 8988, 9576, 10672, 11000, 11770, 12540, 13976, 14400, 15408,
  16416, 18295, 18800, 20116, 21432, 23885, 24600, 26322, 28044, 31254,
  32200, 34454, 36708, 40910];

const TOWER_HEAD = [8900, 9414, 9958, 10533, 11475, 11784, 12465, 13185, 13946, 15194];

// Полная кривая башни: 40 ярусов, строго неубывающая.
const TOWER_ALL = [8900, 9414, 9958, 10533, 11475, 11784, 12465, 13185, 13946, 15194,
  15604, 16505, 17458, 18466, 20119, 20661, 21854, 23116, 24451, 26639,
  27357, 28937, 30608, 32376, 35273, 36224, 38316, 40528, 42869, 46705,
  47964, 50734, 53663, 56763, 61842, 63508, 67176, 71056, 75159, 81885];

test('balance: кривая кампании совпадает со снапшотом', () => {
  const line: number[] = [];
  for (let s = 1; s <= MAX_CAMPAIGN_STAGE; s++) line.push(getStageEnemyPower(s, 3));
  assert.deepEqual(line, CAMP, 'кривая кампании изменилась — обнови снапшот осознанно');
});

test('balance: кривая башни строго неубывающая на всех 40 ярусах (пилы больше нет)', () => {
  let prev = 0;
  for (let f = 1; f <= TOWER_MAX_FLOOR; f++) {
    const cur = getTowerFloorPower(f, 3);
    assert.ok(cur >= prev, `ярус ${f} (${cur}) слабее яруса ${f - 1} (${prev}) — пила вернулась`);
    prev = cur;
  }
  assert.deepEqual(
    Array.from({ length: TOWER_MAX_FLOOR }, (_, i) => getTowerFloorPower(i + 1, 3)),
    TOWER_ALL,
    'полная кривая башни изменилась — обнови снапшот осознанно',
  );
});

test('balance: первые 10 этажей башни совпадают со снапшотом', () => {
  const line: number[] = [];
  for (let f = 1; f <= 10; f++) line.push(getTowerFloorPower(f, 3));
  assert.deepEqual(line, TOWER_HEAD, 'кривая башни изменилась — обнови снапшот осознанно');
});

test('balance: кривая кампании строго неубывающая (пилы больше нет)', () => {
  let prev = 0;
  for (let s = 1; s <= MAX_CAMPAIGN_STAGE; s++) {
    const cur = getStageEnemyPower(s, 3);
    assert.ok(cur >= prev, `этап ${s} (${cur}) слабее этапа ${s - 1} (${prev}) — пила вернулась`);
    prev = cur;
  }
});

test('balance: сила растёт от этапа 1 к этапу последнему', () => {
  const first = getStageEnemyPower(1, 3);
  const last = getStageEnemyPower(MAX_CAMPAIGN_STAGE, 3);
  assert.ok(last > first * 3, `финал (${last}) должен быть заметно сильнее старта (${first})`);
});

test('balance: боссовые этапы 12/16/20/24 сильнее предыдущего этапа', () => {
  for (const boss of [12, 16, 20, 24]) {
    const prev = getStageEnemyPower(boss - 1, 3);
    const cur = getStageEnemyPower(boss, 3);
    assert.ok(cur > prev, `босс ${boss} (${cur}) должен быть сильнее этапа ${boss - 1} (${prev})`);
  }
});

test('balance: сила башни положительна на всех 40 этажах', () => {
  for (let f = 1; f <= TOWER_MAX_FLOOR; f++) {
    assert.ok(getTowerFloorPower(f, 3) > 0, `этаж ${f} должен иметь положительную силу`);
  }
});

test('balance: награды башни пропорциональны силе яруса (допуск ±25%)', () => {
  const firstPower = getTowerFloorPower(1, 3);
  const first = getTowerFloorDef(1);
  const baseGoldRatio = first.goldReward / firstPower;
  const baseDiamondRatio = first.diamondReward / firstPower;

  for (let f = 1; f <= TOWER_MAX_FLOOR; f++) {
    const def = getTowerFloorDef(f);
    const power = getTowerFloorPower(f, 3);
    const goldRatio = def.goldReward / power;
    const diamondRatio = def.diamondReward / power;
    // Доля от силы должна держаться на всей кривой, включая боссовые ярусы:
    // иначе награда снова начнёт «опережать» или отставать от сложности.
    assert.ok(
      Math.abs(goldRatio / baseGoldRatio - 1) <= 0.25,
      `ярус ${f}: золото/сила ${goldRatio.toFixed(4)} выбивается из ${baseGoldRatio.toFixed(4)}`,
    );
    assert.ok(
      Math.abs(diamondRatio / baseDiamondRatio - 1) <= 0.25,
      `ярус ${f}: алмазы/сила ${diamondRatio.toFixed(4)} выбиваются из ${baseDiamondRatio.toFixed(4)}`,
    );
  }

  // Осознанные опорные значения: порядок величин на краях кривой сохранён
  // (было 540/87 на 1-м и 5870/735 на 40-м ярусах).
  assert.equal(first.goldReward, 579);
  assert.equal(first.diamondReward, 89);
  const last = getTowerFloorDef(TOWER_MAX_FLOOR);
  assert.equal(last.goldReward, 5323);
  assert.equal(last.diamondReward, 819);
});

test('balance: награды кампании пропорциональны силе этапа (допуск ±25%)', () => {
  const firstPower = getStageTargetPower(1);
  const first = getStageRewards(1);
  const baseGoldRatio = first.goldReward / firstPower;
  const baseDiamondRatio = first.diamondReward / firstPower;

  let totalGold = 0;
  let totalDiamonds = 0;
  for (let s = 1; s <= MAX_CAMPAIGN_STAGE; s++) {
    const power = getStageTargetPower(s);
    const rewards = getStageRewards(s);
    totalGold += rewards.goldReward;
    totalDiamonds += rewards.diamondReward;
    const goldRatio = rewards.goldReward / power;
    const diamondRatio = rewards.diamondReward / power;
    // Награда — доля силы этапа на всей кривой, включая боссовые этапы (4/8/12/16/20/24):
    // иначе боссы снова начнут платить больше или меньше, чем стоят по сложности.
    assert.ok(
      Math.abs(goldRatio / baseGoldRatio - 1) <= 0.25,
      `этап ${s}: золото/сила ${goldRatio.toFixed(4)} выбивается из ${baseGoldRatio.toFixed(4)}`,
    );
    assert.ok(
      Math.abs(diamondRatio / baseDiamondRatio - 1) <= 0.25,
      `этап ${s}: алмазы/сила ${diamondRatio.toFixed(4)} выбиваются из ${baseDiamondRatio.toFixed(4)}`,
    );
  }

  // Осознанные опорные значения: было 600/85 на этапе 1, 1500/280 на боссах 4 и 20.
  // Теперь боссовый бонус — только +5% силы в getStageTargetPower, без надбавки к награде.
  assert.deepEqual(getStageRewards(1), { goldReward: 546, diamondReward: 84 });
  assert.deepEqual(getStageRewards(4), { goldReward: 694, diamondReward: 107 });
  assert.deepEqual(getStageRewards(20), { goldReward: 2032, diamondReward: 313 });
  assert.deepEqual(getStageRewards(24), { goldReward: 2659, diamondReward: 409 });

  // Сумма за кампанию: было 28 650 золота и 2 675 алмазов (5 глав — 22 484 / 3 459).
  assert.equal(totalGold, 31862);
  assert.equal(totalDiamonds, 4902);
});
