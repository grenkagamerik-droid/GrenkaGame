// Бесконечная башня (ярус 41+), рекорды высоты и сложность кампании
// (героическая/кошмарная): формула силы, награды, GP, открытие и нормализация.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPreBattleContext,
  createDefaultProgress,
  getDifficultyFirstClearReward,
  getBaseGpForEvent,
  getStageDifficultyRewards,
  getStageEnemyLevel,
  getStageEnemyPower,
  getStageRewards,
  getTowerFloorDef,
  getTowerFloorPower,
  getTowerRecordReward,
  getTowerTargetPower,
  isStageHardCleared,
  isStageHardUnlocked,
  isStageNightCleared,
  isStageNightUnlocked,
  normalizeProgress,
  TOWER_MAX_FLOOR,
  CAMPAIGN_DIFFICULTY_GP_MULT,
  CAMPAIGN_DIFFICULTY_MULT,
  CAMPAIGN_DIFFICULTY_NAME,
} from '../src/game/data.ts';
import { buildBattleResult, buildBloodStartCfg } from '../src/game/bloodBridge.ts';

test('tower: выше 40 ярус не капится и растёт по кривой 8900·1.0578^(f−1) (+3% босс)', () => {
  const p40 = getTowerTargetPower(40);
  const p41 = getTowerTargetPower(41);
  const p45 = getTowerTargetPower(45);
  assert.ok(p41 > p40);
  assert.ok(p45 > p41);
  // Формула продолжает геометрию: 41-й ярус = база 8900 × рост^40.
  const growth = Math.pow(79500 / 8900, 1 / (TOWER_MAX_FLOOR - 1));
  assert.equal(p41, Math.round(8900 * Math.pow(growth, 40)));
  assert.equal(p45, Math.round(8900 * Math.pow(growth, 44) * 1.03));
  assert.equal(getTowerFloorDef(41).floor, 41);
  assert.equal(getTowerFloorDef(41).isBoss, false);
  assert.equal(getTowerFloorDef(45).isBoss, true);
  assert.ok(getTowerFloorDef(41).goldReward > getTowerFloorDef(40).goldReward);
  assert.ok(getTowerFloorDef(50).diamondReward > getTowerFloorDef(45).diamondReward);
  assert.equal(getTowerFloorDef(41).enemyLevel > getTowerFloorDef(40).enemyLevel, true);
});

test('tower: рекорд высоты даёт золото, осколки и GP (распределены по легендам)', () => {
  const r = getTowerRecordReward(41);
  assert.ok(r.gold > 0);
  assert.ok(r.shards >= 1 && r.shards <= 10);
  assert.ok(r.gp >= 33);
  assert.ok(typeof r.heroId === 'string' && r.heroId.length > 0);
  // Чем выше рекорд — тем больше золото и GP.
  assert.ok(getTowerRecordReward(60).gold > getTowerRecordReward(41).gold);
  assert.ok(getTowerRecordReward(60).gp > getTowerRecordReward(41).gp);
  // GP башни за ярус: 8 + 0.6·f.
  assert.equal(getBaseGpForEvent('tower', { floor: 41 }), 33);
  assert.equal(getBaseGpForEvent('tower', { floor: 100 }), 68);
});

test('tower: normalizeProgress хранит towerBest и не клампит towerFloor выше 40', () => {
  const p = normalizeProgress({ towerFloor: 47, towerBest: 47 } as never);
  assert.equal(p.towerFloor, 47);
  assert.equal(p.towerBest, 47);
  const broken = normalizeProgress({ towerFloor: 'abc', towerBest: 'x' } as never);
  assert.equal(broken.towerFloor, 1);
  assert.equal(broken.towerBest, 0);
});

test('difficulty: открытие — героик после обычной победы, кошмар после героика', () => {
  const prog = createDefaultProgress();
  prog.stage = 6; // этапы 1..5 обычной пройдены
  assert.equal(isStageHardUnlocked(prog, 5), true);
  assert.equal(isStageHardUnlocked(prog, 6), false);
  assert.equal(isStageHardUnlocked(prog, 0), false);
  assert.equal(isStageHardUnlocked(prog, 21), false);
  assert.equal(isStageHardUnlocked(prog, 1.5), false);
  // Кошмар закрыт, пока не пройден героик.
  assert.equal(isStageNightUnlocked(prog, 3), false);
  const hardDone = { ...prog, hardCleared: [3] };
  assert.equal(isStageHardCleared(hardDone, 3), true);
  assert.equal(isStageNightUnlocked(hardDone, 3), true);
  assert.equal(isStageNightUnlocked(hardDone, 4), false);
  const nightDone = { ...prog, nightCleared: [3] };
  assert.equal(isStageNightCleared(nightDone, 3), true);
});

test('difficulty: множители силы/наград и GP (героик ×1.25 / ×1.5 / ×2; кошмар ×1.5 / ×2 / ×3)', () => {
  assert.equal(CAMPAIGN_DIFFICULTY_MULT.hard, 1.25);
  assert.equal(CAMPAIGN_DIFFICULTY_MULT.night, 1.5);
  assert.equal(CAMPAIGN_DIFFICULTY_GP_MULT.hard, 2);
  assert.equal(CAMPAIGN_DIFFICULTY_GP_MULT.night, 3);
  assert.equal(CAMPAIGN_DIFFICULTY_NAME.hard, 'Героическая');
  assert.equal(CAMPAIGN_DIFFICULTY_NAME.night, 'Кошмарная');

  const base = getStageRewards(10);
  const hard = getStageDifficultyRewards(10, 'hard');
  const night = getStageDifficultyRewards(10, 'night');
  assert.equal(hard.gold, Math.round(base.goldReward * 1.5));
  assert.equal(hard.diamonds, Math.round(base.diamondReward * 1.5));
  assert.equal(night.gold, Math.round(base.goldReward * 2));
  assert.equal(night.diamonds, Math.round(base.diamondReward * 2));
  assert.deepEqual(getStageDifficultyRewards(10, undefined), { gold: base.goldReward, diamonds: base.diamondReward });

  // GP: база кампании (10 + 2·этап) × 2 / × 3.
  assert.equal(getBaseGpForEvent('campaign', { stage: 10 }), 30);
  assert.equal(getBaseGpForEvent('campaign', { stage: 10, difficulty: 'hard' }), 60);
  assert.equal(getBaseGpForEvent('campaign', { stage: 10, difficulty: 'night' }), 90);

  // Первая победа на сложности — сундук (алмазы + осколки), кошмар щедрее.
  const hardFirst = getDifficultyFirstClearReward(9, 'hard');
  const nightFirst = getDifficultyFirstClearReward(9, 'night');
  assert.ok(hardFirst.diamonds > 0 && hardFirst.shards > 0);
  assert.ok(nightFirst.diamonds > hardFirst.diamonds);
  assert.ok(nightFirst.shards > hardFirst.shards);
});

test('difficulty: buildPreBattleContext для сложности — сила врагов, уровень и метка', () => {
  const prog = { ...createDefaultProgress(), stage: 8, hardCleared: [5], nightCleared: [] };
  const hardCtx = buildPreBattleContext('campaign', prog, 5, undefined, 'hard');
  assert.equal(hardCtx.mode, 'campaign');
  assert.equal(hardCtx.difficulty, 'hard');
  assert.equal(hardCtx.stageNum, 5);
  assert.equal(hardCtx.enemyLevel, getStageEnemyLevel(5) + 2);
  assert.equal(hardCtx.enemyPower, Math.round(getStageEnemyPower(5, prog.format) * 1.25));
  assert.match(hardCtx.title, /Героическая/);
  assert.match(hardCtx.modLabel ?? '', /×1\.25/);

  const nightCtx = buildPreBattleContext('campaign', prog, 5, undefined, 'night');
  assert.equal(nightCtx.difficulty, 'night');
  assert.equal(nightCtx.enemyLevel, getStageEnemyLevel(5) + 4);
  assert.equal(nightCtx.enemyPower, Math.round(getStageEnemyPower(5, prog.format) * 1.5));
  assert.match(nightCtx.title, /Кошмарная/);

  const normalCtx = buildPreBattleContext('campaign', prog, 5);
  assert.equal(normalCtx.difficulty, undefined);
  assert.equal(normalCtx.enemyPower, getStageEnemyPower(5, prog.format));
});

test('difficulty: бой на выбранном этапе (не текущем) передаёт stage в Blood и считает награды по нему', () => {
  const prog = { ...createDefaultProgress(), stage: 21, hardCleared: [17], nightCleared: [] };
  const base = {
    prog,
    training: false,
    practice: 4,
    trial: -1,
    leagueMatch: null,
    stage: 17,
    difficulty: 'hard' as const,
  };
  const cfg = buildBloodStartCfg(base);
  assert.equal(cfg.mode, 0);
  assert.equal(cfg.difficulty, 1);
  assert.equal(cfg.stage, 17);
  assert.equal(buildBloodStartCfg({ ...base, difficulty: 'night' }).stage, 17);
  // Без явного stage (старые вызовы) fallback — текущий этап прогресса.
  assert.equal(buildBloodStartCfg({ ...base, stage: undefined }).stage, 21);

  const res = buildBattleResult(base, {
    win: true,
    mode: 0,
    difficulty: 1,
    stage: 17,
    time: 20,
    timer: 0,
    duration: 20,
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
  });
  assert.equal(res.stage, 17);
  assert.equal(res.difficulty, 'hard');
  assert.equal(res.goldEarned, getStageDifficultyRewards(17, 'hard').gold);
});

test('difficulty: normalizeProgress санитизирует hardCleared/nightCleared и дефолты', () => {
  const d = createDefaultProgress();
  assert.deepEqual(d.hardCleared, []);
  assert.deepEqual(d.nightCleared, []);
  const p = normalizeProgress({
    hardCleared: [3, 1, 3, 0, 99, 'a', 2.5] as never,
    nightCleared: [20, -1, null] as never,
  });
  assert.deepEqual(p.hardCleared, [1, 3]);
  assert.deepEqual(p.nightCleared, [20]);
  const old = normalizeProgress({ stage: 4 } as never);
  assert.deepEqual(old.hardCleared, []);
  assert.deepEqual(old.nightCleared, []);
});

test('difficulty: победа на героике/кошмаре учитывается в GP-механике addSeasonGp', () => {
  // GP за героическую победу выше обычной — проверяем через базовую формулу.
  for (const s of [1, 5, 12, 20]) {
    const normal = getBaseGpForEvent('campaign', { stage: s });
    const hard = getBaseGpForEvent('campaign', { stage: s, difficulty: 'hard' });
    const night = getBaseGpForEvent('campaign', { stage: s, difficulty: 'night' });
    assert.equal(hard, normal * 2);
    assert.equal(night, normal * 3);
  }
});

test('battle start: сид всегда в диапазоне 1…16 777 215, replay сохраняет исходный сид', () => {
  const prog = createDefaultProgress();
  const base = { prog, training: true, practice: 0, trial: -1, leagueMatch: null };
  for (const raw of [0, -5, 16777215, 16777216, 999999999, NaN]) {
    const cfg = buildBloodStartCfg({ ...base, seed: raw });
    assert.ok(
      Number.isInteger(cfg.seed) && cfg.seed >= 1 && cfg.seed <= 16777215,
      `seed ${raw} -> ${cfg.seed}`
    );
  }
  assert.equal(buildBloodStartCfg({ ...base, seed: 424242 }).seed, 424242);
  const rep = buildBloodStartCfg({
    ...base,
    replay: { seed: 777, autoUlt: true, events: [] },
  });
  assert.equal(rep.seed, 777);
});

test('formation: клетки упакованы по возрастанию индекса героя, наёмник Лабиринта входит в состав', () => {
  const prog = {
    ...createDefaultProgress(),
    format: 2,
    squad: ['mirel', 'bramor'] as const,
    layouts: { 2: [[2, 0], [0, 1]] as [number, number][] },
  };
  const base = { prog: prog as never, training: true, practice: 0, trial: -1, leagueMatch: null };
  const cfg = buildBloodStartCfg(base);
  // bramor(0) стоит в позиции 1 -> [0,1] -> cell 4 (nibble 0);
  // mirel(1) стоит в позиции 0 -> [2,0] -> cell 3 (nibble 1).
  assert.equal(cfg.formation, 4 + 3 * 16);
  assert.deepEqual(cfg.squad, [1, 0]);

  const labProg = createDefaultProgress();
  const labCfg = buildBloodStartCfg({
    prog: labProg,
    training: false,
    practice: 1,
    trial: -1,
    leagueMatch: null,
    labyrinthRoom: 1,
    labyrinthMercenary: 'garvin',
  });
  assert.ok(labCfg.squad.includes(6));
  assert.equal(labCfg.squad[labCfg.squad.length - 1], 6);
  assert.equal(labCfg.formation, 2 + 4 * 16 + 9 * 256);

  const badProg = {
    ...createDefaultProgress(),
    format: 2,
    squad: ['bramor', 'mirel'] as const,
    layouts: { 2: [[0, 0], [0, 0]] as [number, number][] },
  };
  const bad = buildBloodStartCfg({ ...base, prog: badProg as never });
  assert.equal(bad.formation, 0);
});
