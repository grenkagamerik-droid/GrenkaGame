// V06: мост Blood ↔ оболочка — кастомные ростеры режимов, испытания, награды,
// seed повтора и данные Лабиринта для мёртвых/живых героев.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultProgress,
  getFactionTowerFloorDef,
  getLabyrinthRoomDef,
  getStageEnemyIds,
  getStageEnemyLevel,
  getTowerFloorDef,
  TRIALS,
} from '../src/game/data.ts';
import { buildBattleResult, buildBloodStartCfg, type BloodRawResult } from '../src/game/bloodBridge.ts';
import type { BattleStartConfig } from '../src/game/types.ts';

const baseConfig = (over: Partial<BattleStartConfig> = {}): BattleStartConfig => ({
  prog: createDefaultProgress(),
  training: false,
  practice: 1,
  trial: -1,
  leagueMatch: null,
  ...over,
});

const rawResult = (over: Partial<BloodRawResult> = {}): BloodRawResult => ({
  win: true,
  mode: 0,
  difficulty: 0,
  stage: 1,
  time: 20,
  timer: 0,
  duration: 60,
  elapsed: 20,
  kills: 3,
  combos: 0,
  interrupts: 0,
  allyDeaths: 0,
  stars: 3,
  score: 0,
  wbDmg: 0,
  bossPhase: 0,
  bossAlive: 0,
  spellId: 0,
  allies: [],
  enemies: [],
  ...over,
});

const idx = (id: string): number => {
  const order = [
    'bramor', 'mirel', 'kairo', 'aurel', 'vespera', 'dorgal', 'garvin', 'mirlo',
    'karsten', 'zaria', 'lumen', 'talia', 'ferren', 'isolda', 'maltheon', 'aevira',
    'kaede', 'mirel', 'selesta', 'morveyn', 'torn',
  ];
  // Use the real PLAYABLE_IDS order via a fresh build when needed; indices below are only
  // used for boss ids (21..23) and roster pass-through checks against the same helper.
  return order.indexOf(id);
};

test('V06: обычная кампания не получает custom, а башня/фракция/лабиринт/лига/испытания — получают', () => {
  const prog = createDefaultProgress();
  const normal = buildBloodStartCfg(baseConfig({ prog, stage: 6 }));
  assert.equal(normal.mode, 0);
  assert.equal(normal.custom, undefined);

  const tdef = getTowerFloorDef(5);
  const tower = buildBloodStartCfg(baseConfig({ prog, towerFloor: 5 }));
  assert.equal(tower.mode, 0);
  assert.ok(tower.custom);
  assert.equal(tower.custom.enemyLevel, tdef.enemyLevel);
  assert.equal(tower.custom.allyLevel, tdef.enemyLevel + 1);
  assert.equal(tower.custom.e0, 21); // guardian
  assert.equal(tower.custom.duration, 0);

  const fdef = getFactionTowerFloorDef('light', 3);
  const faction = buildBloodStartCfg(
    baseConfig({ prog, factionTower: { faction: 'light', floor: 3, squadIds: ['aurel', 'mirel'] } })
  );
  assert.deepEqual(faction.squad, [3, 1]);
  assert.ok(faction.custom);
  assert.equal(faction.custom.enemyLevel, fdef.enemyLevel);
  assert.equal(faction.custom.allyLevel, fdef.enemyLevel + 1);

  const ldef = getLabyrinthRoomDef(2, prog, 'standard');
  const lab = buildBloodStartCfg(baseConfig({ prog, labyrinthRoom: 2 }));
  assert.ok(lab.custom);
  assert.equal(lab.custom.enemyLevel, ldef.enemyLevel);
  assert.equal(lab.custom.allyLevel, ldef.enemyLevel + 1);

  const league = buildBloodStartCfg(
    baseConfig({
      prog,
      leagueMatch: {
        i: 0, name: 'Кай', kind: 'duel', style: '', weak: '',
        mine: ['bramor', 'mirel', 'kairo'],
        order: 0, foeOrder: 0,
        enemy: ['vespera', 'garvin', 'dorgal'],
        layout: [[1, 0], [0, 1], [2, 2]],
        formation: [[1, 0], [0, 1], [2, 2]],
        change: '', events: [],
      },
    })
  );
  assert.ok(league.custom);
  assert.equal(league.custom.enemyLevel, 3);
  assert.equal(league.custom.allyLevel, 3);
  assert.equal(league.custom.e0, 4); // vespera
  assert.equal(league.custom.e1, 6); // garvin
  assert.equal(league.custom.e2, 5); // dorgal
  assert.ok(league.formation > 0);

  for (let i = 0; i < TRIALS.length; i++) {
    const t = TRIALS[i];
    const cfg = buildBloodStartCfg(baseConfig({ prog, trial: i }));
    assert.equal(cfg.mode, 10 + i);
    assert.ok(cfg.custom);
    assert.equal(cfg.custom.duration, t.duration);
    assert.equal(cfg.custom.enemyLevel, getStageEnemyLevel(t.level));
    assert.equal(cfg.custom.allyLevel, -1);
    const roster = getStageEnemyIds(t.level, prog.format);
    const bossIndex = roster[0] === 'guardian' ? 21 : roster[0] === 'tide' ? 22 : roster[0] === 'owl' ? 23 : idx(roster[0]);
    assert.equal(cfg.custom.e0, bossIndex);
  }

  const heroTrial = buildBloodStartCfg(baseConfig({ prog, trialHeroId: 'bramor' }));
  assert.deepEqual(heroTrial.squad, [0, 1, 10]);
  assert.ok(heroTrial.custom);
  assert.equal(heroTrial.custom.enemyLevel, 9);
  assert.equal(heroTrial.custom.allyLevel, 12);
  assert.equal(heroTrial.custom.e0, 5); // dorgal
  assert.equal(heroTrial.custom.e1, 9); // zaria
  assert.equal(heroTrial.custom.e2, 1); // mirel
});

test('V06: легенда получает режим 5..9, этап и нулевую сложность', () => {
  const cfg = buildBloodStartCfg(baseConfig({ legendBoss: 2 }));
  assert.equal(cfg.mode, 7);
  assert.equal(cfg.stage, 12);
  assert.equal(cfg.difficulty, 0);
  assert.equal(cfg.custom, undefined);
});

test('V06: buildBattleResult берёт seed из фактического startCfg и даёт 2 свитка на этапе % 4', () => {
  const prog = createDefaultProgress();
  const cfg = buildBloodStartCfg(baseConfig({ prog, stage: 4, seed: 111 }));
  assert.equal(cfg.seed, 111);
  const res = buildBattleResult(baseConfig({ prog, stage: 4, seed: 999 }), rawResult({ stage: 4 }), cfg);
  assert.equal(res.replay?.seed, 111);
  assert.equal(res.scrollsEarned, 2);
  assert.equal(res.stars, 3);

  const noScroll = buildBattleResult(baseConfig({ prog, stage: 5, seed: 111 }), rawResult({ stage: 5 }), buildBloodStartCfg(baseConfig({ prog, stage: 5, seed: 111 })));
  assert.equal(noScroll.scrollsEarned, 0);
});

test('V06: fallback-союзники без raw.allies получают человекочитаемые имена', () => {
  const prog = createDefaultProgress();
  const config = baseConfig({ prog, stage: 2, seed: 5 });
  const res = buildBattleResult(config, rawResult(), buildBloodStartCfg(config));
  assert.ok(res.allies.length > 0);
  const bramor = res.allies.find((a) => a.id === 'bramor');
  assert.ok(bramor);
  assert.equal(bramor.name, 'Брамор');
});

test('V06: Лабиринт сохраняет мёртвых как 0 и живых с минимумом 8% ОЗ', () => {
  const prog = createDefaultProgress();
  const config = baseConfig({ prog, labyrinthRoom: 1 });
  const raw = rawResult({
    allies: [
      { hero: 0, id: 'bramor', name: 'Брамор', dmgDealt: 10, dmgTaken: 0, healDone: 0, kills: 0, hpPct: 0, alive: false, isBoss: false },
      { hero: 1, id: 'mirel', name: 'Мирель', dmgDealt: 20, dmgTaken: 0, healDone: 0, kills: 0, hpPct: 0.02, alive: true, isBoss: false },
    ],
  });
  const res = buildBattleResult(config, raw, buildBloodStartCfg(config));
  assert.equal(res.survivingHpPct?.bramor, 0);
  assert.equal(res.survivingHpPct?.mirel, 0.08);
  assert.equal(res.allies.length, 2);
  assert.equal(res.allies[0].id, 'mirel');
});
