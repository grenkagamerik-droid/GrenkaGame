// Снапшот-тесты кривых силы. Фиксируют текущий баланс, чтобы будущие правки
// не проходили молча: любое изменение линии должно быть осознанным.
//
// ВАЖНО: это не «идеальный баланс», а зафиксированное текущее состояние.
// Пила (босс +50%, после −30%) известна и описана в docs/BALANCE.md как
// незакрытая задача — тесты лишь не дают ей измениться случайно.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getStageEnemyPower,
  getTowerFloorPower,
  MAX_CAMPAIGN_STAGE,
  TOWER_MAX_FLOOR,
} from '../src/game/data.ts';

const CAMP = [8400, 8988, 9576, 10672, 11000, 11770, 12540, 13976, 14400, 15408,
  16416, 18295, 18800, 20116, 21432, 23885, 24600, 26322, 28044, 31254];

const TOWER_HEAD = [8873, 10229, 10751, 12309, 21755, 15577, 13235, 16509, 15454, 27791];

test('balance: кривая кампании совпадает со снапшотом', () => {
  const line: number[] = [];
  for (let s = 1; s <= MAX_CAMPAIGN_STAGE; s++) line.push(getStageEnemyPower(s, 3));
  assert.deepEqual(line, CAMP, 'кривая кампании изменилась — обнови снапшот осознанно');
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

test('balance: боссовые этапы 12/16/20 сильнее предыдущего этапа', () => {
  for (const boss of [12, 16, 20]) {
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
