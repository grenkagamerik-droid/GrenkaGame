// V13: детерминированный повтор боя — нормализация ввода, передача записи
// в Blood и сохранение событий в результате для кнопки «Повторить без наград».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeReplayEvents, upperBoundEvent, type BattleReplay } from '../src/game/rng.ts';
import { buildBattleResult, buildBloodStartCfg, type BloodRawResult } from '../src/game/bloodBridge.ts';
import { createDefaultProgress } from '../src/game/data.ts';
import type { BattleStartConfig } from '../src/game/types.ts';

const replay: BattleReplay = {
  seed: 424242,
  autoUlt: false,
  events: [
    { t: 3.0, frame: 180, kind: 'ult', idx: 2 },
    { t: 0.5, frame: 30, kind: 'order', value: 2 },
    { t: 1.0, frame: 60, kind: 'tap', idx: 6 },
    { t: 1.5, kind: 'spell' },
    { t: 2.0, frame: 120, kind: 'auto', value: 1 },
    { t: 2.5, frame: 150, kind: 'focus', idx: -1 },
  ],
};

test('V13 replay: нормализация сортирует события по шагу и заполняет frame/t', () => {
  const norm = normalizeReplayEvents([
    ...replay.events,
    { kind: 'unknown', t: 1 },
    null,
    { kind: 'ult', t: 2, idx: 1 },
  ]);
  // Сортировка по шагу симуляции, устойчивая: при равных шагах сохраняется
  // порядок записи (ult с t=2 → шаг 120 идёт после auto с шагом 120).
  assert.deepEqual(
    norm.map((e) => e.kind),
    ['order', 'tap', 'spell', 'auto', 'ult', 'focus', 'ult']
  );
  // Событие без frame получает шаг из t (1.5 с → 90).
  assert.equal(norm.find((e) => e.kind === 'spell')?.frame, 90);
  assert.equal(norm.find((e) => e.kind === 'spell')?.t, 1.5);
  // Порядок и значения сохраняются.
  assert.equal(norm[0].value, 2);
  assert.equal(norm[1].idx, 6);
  assert.equal(norm[4].idx, 1, 'добавленный ult (t=2 → шаг 120) сохранил idx');
  assert.equal(norm[6].idx, 2, 'ult с шагом 180 остался последним');
  // Мусор и пустые данные не роняют.
  assert.deepEqual(normalizeReplayEvents(null), []);
  assert.deepEqual(normalizeReplayEvents('bad'), []);
  assert.deepEqual(normalizeReplayEvents([]), []);
});

test('V13 replay: upperBoundEvent работает с дублями и пустым списком', () => {
  const ev = normalizeReplayEvents(replay.events);
  assert.equal(upperBoundEvent(ev, -1), 0);
  assert.equal(upperBoundEvent(ev, 0.5), 1);
  assert.equal(upperBoundEvent(ev, 3.0), ev.length);
  assert.equal(upperBoundEvent([], 5), 0);
});

test('V13 replay: buildBloodStartCfg передаёт запись и авто-ульты из неё', () => {
  const prog = createDefaultProgress();
  prog.auto = true;
  const config: BattleStartConfig = {
    prog,
    training: false,
    practice: 1,
    trial: -1,
    leagueMatch: null,
    stage: 4,
    seed: 999,
    replay,
  };
  const cfg = buildBloodStartCfg(config);
  assert.equal(cfg.seed, 424242, 'seed повтора перекрывает seed конфига');
  assert.equal(cfg.auto, false, 'autoUlt из записи перекрывает настройку прогресса');
  assert.ok(cfg.replay);
  assert.equal(cfg.replay?.seed, 424242);
  assert.equal(cfg.replay?.autoUlt, false);
  assert.equal(cfg.replay?.events.length, 6);
  assert.equal(cfg.replay?.events[0].kind, 'order');

  // Без повтора поведение прежнее.
  const normal = buildBloodStartCfg({ ...config, replay: undefined });
  assert.equal(normal.seed, 999);
  assert.equal(normal.auto, true);
  assert.equal(normal.replay, undefined);
});

test('V13 replay: buildBattleResult сохраняет запись из Blood для повтора', () => {
  const prog = createDefaultProgress();
  const config: BattleStartConfig = {
    prog,
    training: false,
    practice: 1,
    trial: -1,
    leagueMatch: null,
    stage: 4,
  };
  const raw: BloodRawResult = {
    win: true,
    mode: 0,
    difficulty: 0,
    stage: 4,
    time: 20,
    timer: 30,
    duration: 60,
    elapsed: 20,
    kills: 5,
    combos: 1,
    interrupts: 0,
    allyDeaths: 0,
    stars: 3,
    score: 5000,
    wbDmg: 0,
    bossPhase: 0,
    bossAlive: 0,
    spellId: 0,
    comboChainBest: 0,
    orderMode: 0,
    replay: { seed: 424242, autoUlt: false, events: replay.events },
    allies: [],
    enemies: [],
  };
  const res = buildBattleResult(config, raw, buildBloodStartCfg(config));
  assert.equal(res.isReplay, false);
  assert.equal(res.replay?.seed, 424242);
  assert.equal(res.replay?.autoUlt, false);
  assert.equal(res.replay?.events.length, 6);
  // По возрастанию шага: order 30, tap 60, spell 90, auto 120, focus 150, ult 180.
  assert.equal(res.replay?.events.map((e) => e.kind).join(','), 'order,tap,spell,auto,focus,ult');
  assert.equal(res.replay?.events[0].frame, 30);

  // Старая сборка без raw.replay получает пустую запись с сидом старта.
  const noRawReplay = buildBattleResult(config, { ...raw, replay: null });
  assert.equal(noRawReplay.replay?.events.length, 0);
  assert.ok(Number(res.replay!.seed) > 0);

  // Сам повтор сохраняет исходную запись и помечается isReplay.
  const replayRes = buildBattleResult({ ...config, replay: res.replay }, raw);
  assert.equal(replayRes.isReplay, true);
  assert.equal(replayRes.replay?.events.length, 6);
  assert.equal(replayRes.replay?.seed, 424242);
});
