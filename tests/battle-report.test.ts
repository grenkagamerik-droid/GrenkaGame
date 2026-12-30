// V12: разбор боя — медали, доли вклада, оценка, причины и советы.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeBattle, resonanceMultiplier } from '../src/game/battleReport.ts';
import { buildBattleResult, type BloodRawResult } from '../src/game/bloodBridge.ts';
import { createDefaultProgress } from '../src/game/data.ts';
import type { BattleResultData, BattleStartConfig } from '../src/game/types.ts';

const events = (over: Partial<BattleResultData['events']> = {}) => ({
  combo: 0,
  slam: 0,
  wave: 0,
  jump: 0,
  blocks: 0,
  protected: 0,
  volley: 0,
  first: '',
  rear: 0,
  ...over,
});

const makeResult = (over: Partial<BattleResultData> = {}): BattleResultData => ({
  win: true,
  stage: 4,
  training: false,
  trial: -1,
  practice: 4,
  goldEarned: 0,
  diamondsEarned: 0,
  interrupts: 0,
  stars: 3,
  elapsedSec: 28,
  allyDeaths: 0,
  events: events(),
  timerLeft: 32,
  allies: [
    { id: 'bramor', name: 'Брамор', dmgDealt: 12000, dmgTaken: 8000, healDone: 0, kills: 2 },
    { id: 'mirel', name: 'Мирель', dmgDealt: 8000, dmgTaken: 0, healDone: 6000, kills: 1 },
    { id: 'kairo', name: 'Кайро', dmgDealt: 10000, dmgTaken: 1000, healDone: 0, kills: 2 },
  ],
  enemies: [
    { id: 'garvin', name: 'Гарвин', dmgDealt: 6000, healDone: 0, alive: false },
  ],
  ...over,
});

test('V12 разбор: победа 3★ без потерь — оценка S, MVP, медали и факты', () => {
  const res = makeResult({
    maxComboChain: 3,
    score: 15000,
    interrupts: 1,
    events: events({ combo: 2, blocks: 1 }),
  });
  const r = analyzeBattle(res);
  assert.equal(r.grade, 'S');
  assert.equal(r.rating, 100);
  assert.equal(r.gradeLabel, 'Безупречно');
  assert.match(r.verdict, /Безупречная победа/);
  assert.equal(r.mvpId, 'bramor');
  assert.equal(r.heroes.find((h) => h.id === 'bramor')?.grade, 'S');
  assert.deepEqual(
    r.awards.map((a) => a.id).sort(),
    ['healer', 'killer', 'mvp', 'shield']
  );
  assert.equal(r.awards.find((a) => a.id === 'shield')?.heroId, 'bramor');
  assert.equal(r.awards.find((a) => a.id === 'healer')?.heroId, 'mirel');
  const shares = r.heroes.reduce((s, h) => s + h.dmgShare, 0);
  assert.ok(Math.abs(shares - 1) < 1e-9);
  const factIds = r.facts.map((f) => f.id);
  for (const id of ['dmg', 'heal', 'taken', 'kills', 'time', 'chain', 'combos', 'score']) {
    assert.ok(factIds.includes(id), `нет факта ${id}`);
  }
  assert.ok(r.moments.some((m) => m.id === 'chain' && m.value.includes('×3')));
  assert.ok(r.moments.some((m) => m.id === 'interrupts'));
  assert.ok(r.reasons.some((x) => x.includes('Созвучие')));
  assert.ok(r.tips.some((x) => x.includes('Идеальный темп')));
  assert.ok(r.totalDmg === 30000 && r.totalHeal === 6000 && r.totalTaken === 9000);
});

test('V12 разбор: победа с потерей и медленная — оценка ниже, советы про 3★', () => {
  const res = makeResult({
    stars: 1,
    allyDeaths: 1,
    elapsedSec: 52,
    maxComboChain: 0,
    events: events({ combo: 0 }),
  });
  const r = analyzeBattle(res);
  assert.equal(r.grade, 'B');
  assert.ok(r.rating < 80);
  assert.match(r.verdict, /потерял 1 бойцов/);
  assert.ok(r.reasons.some((x) => x.includes('Отряд потерял 1 бойцов')));
  assert.ok(r.reasons.some((x) => x.includes('52 с')));
  assert.ok(r.tips.some((x) => x.includes('без потерь')));
  assert.ok(r.tips.some((x) => x.includes('35 с')));
  assert.equal(r.mvpId, 'bramor');
});

test('V12 разбор: поражение — причины по событиям, фаза босса и советы', () => {
  const res = makeResult({
    win: false,
    stars: undefined,
    allyDeaths: 2,
    elapsedSec: 60,
    timerLeft: 0,
    bossPhaseReached: 1,
    maxComboChain: 0,
    events: events({ combo: 0, first: 'Кайро', slam: 1, wave: 2, volley: 1, jump: 1, rear: 1 }),
    allies: [
      { id: 'bramor', name: 'Брамор', dmgDealt: 12000, dmgTaken: 30000, healDone: 0, kills: 1 },
      { id: 'mirel', name: 'Мирель', dmgDealt: 8000, dmgTaken: 15000, healDone: 0, kills: 0 },
    ],
    enemies: [
      { id: 'guardian', name: 'Страж', dmgDealt: 44000, healDone: 0, alive: true, isBoss: true },
      { id: 'garvin', name: 'Гарвин', dmgDealt: 5000, healDone: 0, alive: false },
    ],
    allyHpPct: { bramor: 0, mirel: 0 },
  });
  const r = analyzeBattle(res);
  assert.match(r.verdict, /Поражение/);
  assert.ok(['C', 'D'].includes(r.grade));
  assert.ok(r.reasons.some((x) => x.includes('Время вышло')));
  assert.ok(r.reasons.some((x) => x.includes('первым выбыл Кайро')));
  assert.ok(r.reasons.some((x) => x.includes('фазе 2')));
  assert.ok(r.reasons.some((x) => x.includes('Кара босса')));
  assert.ok(r.tips.some((x) => x.includes('Эгиду')));
  assert.ok(r.tips.some((x) => x.includes('по разным линиям')));
  assert.ok(r.tips.some((x) => x.includes('правой колонки')));
  assert.ok(r.tips.some((x) => x.includes('танка в тыл')));
  const bad = r.moments.filter((m) => m.tone === 'bad').map((m) => m.id);
  assert.deepEqual(bad.sort(), ['jump', 'slam', 'volley', 'wave']);
  assert.ok(r.facts.some((f) => f.id === 'phase' && f.value === '2'));
  assert.equal(r.enemiesKilled, 1);
  assert.equal(r.enemiesTotal, 2);
});

test('V12 разбор: «Последний оплот» одному выжившему при поражении', () => {
  const res = makeResult({
    win: false,
    allyDeaths: 1,
    maxComboChain: 0,
    allyHpPct: { bramor: 0, mirel: 0.22, kairo: 0 },
    allies: [
      { id: 'bramor', name: 'Брамор', dmgDealt: 12000, dmgTaken: 9000, healDone: 0, kills: 1 },
      { id: 'mirel', name: 'Мирель', dmgDealt: 4000, dmgTaken: 3000, healDone: 5000, kills: 0 },
      { id: 'kairo', name: 'Кайро', dmgDealt: 6000, dmgTaken: 4000, healDone: 0, kills: 1 },
    ],
    events: events({ combo: 1 }),
  });
  const r = analyzeBattle(res);
  assert.equal(r.awards.find((a) => a.id === 'lastStand')?.heroId, 'mirel');
  assert.ok(r.heroes.find((h) => h.id === 'mirel')?.awards.includes('lastStand'));
});

test('V12 разбор: пустой состав не падает', () => {
  const r = analyzeBattle(makeResult({ allies: [], enemies: [], stars: undefined, win: false }));
  assert.equal(r.mvpId, null);
  assert.equal(r.heroes.length, 0);
  assert.equal(r.awards.length, 0);
  assert.equal(r.totalDmg, 0);
  assert.ok(r.reasons.length >= 1);
  assert.ok(r.tips.length >= 1);
  const winEmpty = analyzeBattle(makeResult({ allies: [], enemies: [] }));
  assert.equal(winEmpty.mvpId, null);
  assert.equal(winEmpty.grade, 'S');
});

test('V12: множитель созвучия 1/1.12/1.24 и клип 0..3', () => {
  assert.equal(resonanceMultiplier(0), 1);
  assert.equal(resonanceMultiplier(1), 1);
  assert.ok(Math.abs(resonanceMultiplier(2) - 1.12) < 1e-9);
  assert.ok(Math.abs(resonanceMultiplier(3) - 1.24) < 1e-9);
  assert.ok(Math.abs(resonanceMultiplier(9) - 1.24) < 1e-9);
});

test('V12 мост: buildBattleResult переносит созвучие, очки, фазу, карту ОЗ и врагов', () => {
  const prog = createDefaultProgress();
  const config: BattleStartConfig = {
    prog,
    training: false,
    practice: 1,
    trial: -1,
    leagueMatch: null,
    legendBoss: 0,
  };
  const raw: BloodRawResult = {
    win: false,
    mode: 5,
    difficulty: 0,
    stage: 24,
    time: 41,
    timer: 0,
    duration: 60,
    elapsed: 41,
    kills: 1,
    combos: 3,
    interrupts: 2,
    allyDeaths: 1,
    stars: 0,
    score: 12345,
    wbDmg: 0,
    bossPhase: 1,
    bossAlive: 1,
    spellId: 0,
    comboChainBest: 2,
    orderMode: 2,
    allies: [
      {
        hero: 0, id: 'bramor', name: 'Брамор', dmgDealt: 8000, dmgTaken: 12000,
        healDone: 0, kills: 1, hpPct: 0, alive: false, isBoss: false,
      },
      {
        hero: 1, id: 'mirel', name: 'Мирель', dmgDealt: 4000, dmgTaken: 2000,
        healDone: 3000, kills: 0, hpPct: 0.4, alive: true, isBoss: false,
      },
    ],
    enemies: [
      {
        hero: 21, id: 'guardian', name: 'Страж Первого Света', dmgDealt: 15000,
        dmgTaken: 12000, healDone: 0, kills: 1, hpPct: 0.6, alive: true, isBoss: true,
      },
    ],
  };
  const res = buildBattleResult(config, raw);
  assert.equal(res.maxComboChain, 2);
  assert.equal(res.score, 12345);
  assert.equal(res.orderMode, 2);
  assert.equal(res.bossPhaseReached, 1);
  assert.equal(res.allyHpPct?.bramor, 0);
  assert.equal(res.allyHpPct?.mirel, 0.4);
  assert.equal(res.enemies[0].isBoss, true);
  assert.equal(res.enemies[0].alive, true);
  assert.equal(res.enemies[0].dmgTaken, 12000);
  assert.equal(res.enemies[0].kills, 1);

  // Обычный бой без босса не выставляет фазу босса.
  const normal = buildBattleResult(
    { prog, training: false, practice: 1, trial: -1, leagueMatch: null, stage: 3 },
    {
      ...raw,
      mode: 0,
      stage: 3,
      bossPhase: 0,
      enemies: [
        {
          hero: 6, id: 'garvin', name: 'Гарвин', dmgDealt: 5000, dmgTaken: 9000,
          healDone: 0, kills: 0, hpPct: 0, alive: false, isBoss: false,
        },
      ],
    } as BloodRawResult
  );
  assert.equal(normal.bossPhaseReached, undefined);
  assert.equal(normal.enemies[0].id, 'garvin');
});
