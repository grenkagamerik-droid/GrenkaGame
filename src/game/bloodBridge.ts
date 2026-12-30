// Мост между оболочкой «Астреи» и боевым ядром Blood/WASM (blood-battle.html).
// Превращает BattleStartConfig в параметры arena_start и собирает BattleResultData
// из сырого снапшота боя, повторяя расчёт наград движка.
import {
  HERO_DB,
  LEGEND_BOSSES,
  PLAYABLE_IDS,
  TRIALS,
  getActiveSquadIds,
  getEffectiveSpeed,
  getDifficultyFirstClearReward,
  getEliteRewards,
  getFactionTowerFloorDef,
  getLabyrinthRoomDef,
  getSquadLayout,
  getStageDifficultyRewards,
  getStageEnemyIds,
  getStageEnemyLevel,
  getStageRewards,
  getTowerFloorDef,
} from './data.ts';
import { battleStars } from './combatRules.ts';
import { normalizeReplayEvents, type BattleReplay } from './rng.ts';
import type {
  BattleResultData,
  BattleSpellId,
  BattleStartConfig,
  CombatEventsSummary,
  PlayableHeroId,
  UnitId,
} from './types.ts';

export interface BloodCustomCfg {
  e0: number;
  e1: number;
  e2: number;
  e3: number;
  e4: number;
  enemyLevel: number;
  allyLevel: number;
  duration: number;
}

export interface BloodStartCfg {
  squad: number[];
  spell: number;
  mode: number;
  difficulty: number;
  stage: number;
  seed: number;
  formation: number;
  auto: boolean;
  speed: number;
  muted: boolean;
  sfxVolume: number;
  musicEnabled: boolean;
  /** V13: запись ввода для повтора боя (сид + ввод игрока по шагам Blood). */
  replay?: BattleReplay;
  custom?: BloodCustomCfg;
}

const BOSS_INDEX: Record<string, number> = { guardian: 21, tide: 22, owl: 23 };

function unitToBloodIndex(id: UnitId): number {
  const i = PLAYABLE_IDS.indexOf(id as PlayableHeroId);
  if (i >= 0) return i;
  return BOSS_INDEX[id] ?? -1;
}

function packCustomRoster(
  ids: UnitId[] | undefined,
  enemyLevel: number,
  allyLevel: number,
  duration = 0
): BloodCustomCfg | undefined {
  if (!ids || !ids.length) return undefined;
  const e = [-1, -1, -1, -1, -1];
  for (let i = 0; i < Math.min(5, ids.length); i++) {
    const idx = unitToBloodIndex(ids[i]);
    if (idx >= 0) e[i] = idx;
  }
  if (e.every((v) => v < 0)) return undefined;
  return { e0: e[0], e1: e[1], e2: e[2], e3: e[3], e4: e[4], enemyLevel, allyLevel, duration };
}

export interface BloodRawUnit {
  hero: number;
  id: string;
  name: string;
  dmgDealt: number;
  dmgTaken: number;
  healDone: number;
  kills: number;
  hpPct: number;
  alive: boolean;
  isBoss: boolean;
}

export interface BloodRawResult {
  win: boolean;
  mode: number;
  difficulty: number;
  stage: number;
  time: number;
  timer: number;
  duration: number;
  elapsed: number;
  kills: number;
  combos: number;
  interrupts: number;
  allyDeaths: number;
  stars: number;
  score: number;
  wbDmg: number;
  bossPhase: number;
  bossAlive: number;
  spellId: number;
  /** V12: лучшее созвучие и строй из снапшота Blood (старые сборки могут не слать). */
  comboChainBest?: number;
  orderMode?: number;
  /** V13: запись боя (сид + ввод игрока) для детерминированного повтора. */
  replay?: BattleReplay | null;
  allies: BloodRawUnit[];
  enemies: BloodRawUnit[];
}

const SPELL_INDEX: Record<BattleSpellId, number> = {
  aegis: 0,
  inspire: 1,
  execute: 2,
  purify: 3,
};

const clampInt = (v: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, Math.round(v)));

export function buildBloodStartCfg(config: BattleStartConfig): BloodStartCfg {
  const p = config.prog;

  let squadIds: PlayableHeroId[];
  if (config.trialHeroId) {
    const heroId = config.trialHeroId;
    const sidekicks: PlayableHeroId[] =
      heroId === 'bramor'
        ? ['mirel', 'lumen']
        : heroId === 'lumen' || heroId === 'aurel'
          ? ['bramor', 'talia']
          : ['bramor', 'aurel'];
    squadIds = [heroId, ...sidekicks];
  } else if (config.leagueMatch?.mine?.length) {
    squadIds = config.leagueMatch.mine;
  } else if (config.factionTower?.squadIds?.length) {
    squadIds = config.factionTower.squadIds;
  } else {
    squadIds = getActiveSquadIds(p);
  }
  if (!squadIds.length) squadIds = p.squad.length ? p.squad : (['bramor', 'mirel', 'kairo', 'aurel', 'vespera'] as PlayableHeroId[]);
  if (config.labyrinthMercenary && !squadIds.includes(config.labyrinthMercenary)) {
    squadIds = [...squadIds.slice(0, Math.max(0, squadIds.length - 1)), config.labyrinthMercenary];
  }
  const squad = squadIds
    .map((id) => PLAYABLE_IDS.indexOf(id))
    .filter((i) => i >= 0)
    .slice(0, 5);
  if (!squad.length) squad.push(0, 1, 2, 3, 4);

  const spell = SPELL_INDEX[p.activeSpell] ?? 0;

  let mode = 0;
  let difficulty = 0;
  let stage = clampInt(p.stage, 1, 24);
  let custom: BloodCustomCfg | undefined;
  const pFormat: 3 | 5 = p.format === 3 ? 3 : 5;

  if (config.difficulty) {
    difficulty = config.difficulty === 'night' ? 2 : 1;
    stage = clampInt(config.stage ?? p.stage, 1, 24);
  } else if (config.eliteStage) {
    mode = 1;
    stage = clampInt(config.eliteStage, 1, 24);
  } else if (config.legendBoss !== undefined) {
    // Режимы 5..9 — настоящие бои боссов-легенд (3 врага, босс + крылья),
    // а не 45-секундные испытания мирового босса.
    const ldef = LEGEND_BOSSES[config.legendBoss];
    mode = 5 + Math.max(0, Math.min(4, Math.round(config.legendBoss)));
    stage = clampInt(ldef?.stage ?? 4, 1, 24);
    difficulty = 0;
  } else if (config.worldBoss) {
    mode = 2;
    stage = 1;
  } else if (config.towerFloor) {
    // Башня: собственный ростер/уровень/босс этажа, не 45-секундный мировой босс.
    const tdef = getTowerFloorDef(config.towerFloor);
    stage = clampInt(config.towerFloor, 1, 24);
    mode = 0;
    difficulty = 0;
    custom = packCustomRoster(tdef.enemies, tdef.enemyLevel, tdef.enemyLevel + 1);
  } else if (config.factionTower) {
    const fdef = getFactionTowerFloorDef(config.factionTower.faction, config.factionTower.floor);
    stage = clampInt(config.factionTower.floor, 1, 24);
    mode = 0;
    difficulty = 0;
    custom = packCustomRoster(fdef.enemies, fdef.enemyLevel, fdef.enemyLevel + 1);
  } else if (config.labyrinthRoom) {
    const ldef = getLabyrinthRoomDef(config.labyrinthRoom, p, config.labyrinthBranch);
    stage = clampInt(config.labyrinthRoom * 3, 1, 24);
    mode = 0;
    difficulty = 0;
    custom = packCustomRoster(ldef.enemies, ldef.enemyLevel, ldef.enemyLevel + 1);
  } else if (config.trial >= 0) {
    // Испытания: режимы 10..12 с особыми условиями победы/поражения в Blood.
    const tdef = TRIALS[config.trial];
    const level = tdef?.level ?? 12;
    stage = clampInt(level, 1, 24);
    mode = 10 + clampInt(config.trial, 0, 2);
    difficulty = 0;
    custom = packCustomRoster(
      getStageEnemyIds(level, pFormat),
      getStageEnemyLevel(level),
      -1,
      tdef?.duration ?? 0
    );
  } else if (config.leagueMatch) {
    // Лига: ростер соперника и его порядок, обе стороны 3 уровня как в legacy.
    stage = 1;
    mode = 0;
    difficulty = 0;
    custom = packCustomRoster(config.leagueMatch.enemy, 3, 3);
  } else if (config.trialHeroId) {
    stage = 1;
    mode = 0;
    difficulty = 0;
    custom = packCustomRoster(['dorgal', 'zaria', 'mirel'], 9, 12);
  } else if (config.training) {
    stage = clampInt(config.practice ?? p.stage, 1, 24);
  }

  const rawSeed =
    config.replay?.seed ??
    config.seed ??
    ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0);
  const seedNum = Number.isFinite(Number(rawSeed)) ? Math.trunc(Number(rawSeed)) : 12345;
  // N01: единый диапазон сида боя 1…16 777 215 (без 0 и отрицательных).
  const seed = seedNum <= 0 ? (((seedNum % 16777215) + 16777215) % 16777215) + 1 : ((seedNum - 1) % 16777215) + 1;
  const effSpeed = getEffectiveSpeed(p) === 3 ? 4 : getEffectiveSpeed(p) === 2 ? 2 : 1;
  // N02: упаковка расстановки в порядке возрастания индекса героя (как их
  // выбирает Blood по битовой маске): cell = 1 + col + 3*row, по 4 бита на слот.
  let formation = 0;
  const layout =
    config.leagueMatch?.layout?.length === squad.length ? config.leagueMatch.layout : getSquadLayout(p);
  if (layout.length === squad.length && squad.length > 0) {
    const cells = squad.map((hero, i) => {
      const [col, row] = layout[i];
      return { hero, cell: 1 + col + 3 * row };
    });
    const valid =
      cells.every((c) => Number.isInteger(c.cell) && c.cell >= 1 && c.cell <= 9) &&
      new Set(cells.map((c) => c.cell)).size === cells.length;
    if (valid) {
      cells.sort((a, b) => a.hero - b.hero);
      formation = cells.reduce((sum, c, i) => sum + c.cell * 16 ** i, 0);
    }
  }

  return {
    squad,
    spell,
    mode,
    difficulty,
    stage,
    seed,
    formation,
    auto: config.replay ? config.replay.autoUlt !== false : p.auto !== false,
    speed: effSpeed,
    muted: Boolean(p.muted),
    sfxVolume: typeof config.sfxVolume === 'number' ? Math.max(0, Math.min(1, config.sfxVolume)) : Math.max(0, Math.min(1, p.sfxVolume ?? 1)),
    musicEnabled: config.musicEnabled !== undefined ? config.musicEnabled : true,
    ...(config.replay
      ? {
          replay: {
            seed,
            autoUlt: config.replay.autoUlt !== false,
            events: normalizeReplayEvents(config.replay.events),
          },
        }
      : {}),
    ...(custom ? { custom } : {}),
  };
}

export function buildBattleResult(
  config: BattleStartConfig,
  raw: BloodRawResult,
  startCfg?: BloodStartCfg
): BattleResultData {
  const p = config.prog;
  const win = raw.win;
  const elapsedSec = Math.max(0, Math.round(raw.elapsed || raw.time || 0));
  const allyDeaths = Math.max(0, Math.round(raw.allyDeaths));

  const isCampaignBattle =
    !config.training &&
    !config.trialHeroId &&
    config.trial < 0 &&
    !config.labyrinthRoom &&
    !config.factionTower &&
    !config.towerFloor &&
    !config.worldBoss &&
    !config.leagueMatch &&
    config.legendBoss === undefined;

  const stars = isCampaignBattle
    ? battleStars({ win, allyDeaths, elapsedSec })
    : undefined;

  const allies = raw.allies
    .map((u) => ({
      id: u.id as UnitId,
      name: u.name,
      dmgDealt: u.dmgDealt,
      dmgTaken: u.dmgTaken,
      healDone: u.healDone,
      kills: u.kills,
    }))
    .sort((a, b) => b.dmgDealt - a.dmgDealt);
  const cfg = startCfg ?? buildBloodStartCfg(config);
  if (!allies.length) {
    allies.push(
      ...cfg.squad.map((i) => ({
        id: PLAYABLE_IDS[i] as UnitId,
        name: HERO_DB[PLAYABLE_IDS[i] as UnitId]?.name ?? PLAYABLE_IDS[i],
        dmgDealt: 0,
        dmgTaken: 0,
        healDone: 0,
        kills: 0,
      }))
    );
  }

  const enemies = raw.enemies.map((u) => ({
    id: u.id as UnitId,
    name: u.name,
    dmgDealt: u.dmgDealt,
    healDone: u.healDone,
    dmgTaken: u.dmgTaken,
    kills: u.kills,
    alive: u.alive,
    isBoss: u.isBoss,
  }));

  // V12: доля ОЗ союзников на конец боя (для разбора и «последнего оплота»).
  const allyHpPct: Partial<Record<PlayableHeroId, number>> = {};
  raw.allies.forEach((u) => {
    if (PLAYABLE_IDS.includes(u.id as PlayableHeroId)) {
      allyHpPct[u.id as PlayableHeroId] =
        u.alive === false ? 0 : Math.max(0, Math.min(1, Number.isFinite(u.hpPct) ? u.hpPct : 0));
    }
  });
  const hasBoss =
    Boolean(config.worldBoss) ||
    config.legendBoss !== undefined ||
    raw.enemies.some((u) => Boolean(u.isBoss));

  const totalAllyDmg = allies.reduce((s, u) => s + u.dmgDealt, 0);
  const runStage =
    config.legendBoss !== undefined
      ? LEGEND_BOSSES[config.legendBoss]?.stage ?? 24
      : config.training
        ? config.practice
        : config.eliteStage ?? config.stage ?? Math.min(24, p.stage);

  const stageRewards = getStageRewards(runStage);
  const isElite = config.eliteStage !== undefined;
  const diff = config.difficulty;

  let goldEarned = stageRewards.goldReward;
  let diamondsEarned = stageRewards.diamondReward;
  let scrollsEarned =
    !config.training &&
    !config.leagueMatch &&
    !config.trialHeroId &&
    !isElite &&
    win &&
    runStage % 4 === 0
      ? 2
      : 0;
  let shardsEarned: { heroId: PlayableHeroId; count: number } | undefined;

  if (config.legendBoss !== undefined) {
    const ldef = LEGEND_BOSSES[config.legendBoss];
    if (ldef) {
      const firstClear = !(p.legendCleared ?? []).includes(config.legendBoss);
      goldEarned = ldef.gold;
      diamondsEarned = firstClear ? ldef.diamonds : 0;
      scrollsEarned = firstClear ? ldef.scrolls : 0;
      if (win && firstClear && ldef.shards > 0) {
        shardsEarned = { heroId: ldef.shardHeroId, count: ldef.shards };
      }
    }
  } else if (diff) {
    const rw = getStageDifficultyRewards(runStage, diff);
    goldEarned = rw.gold;
    diamondsEarned = rw.diamonds;
    scrollsEarned = win && runStage % 4 === 0 ? 1 : 0;
    const clearedList = diff === 'night' ? p.nightCleared ?? [] : p.hardCleared ?? [];
    if (win && !clearedList.includes(runStage)) {
      const first = getDifficultyFirstClearReward(runStage, diff);
      diamondsEarned += first.diamonds;
      shardsEarned = { heroId: first.heroId, count: first.shards };
    }
  } else if (isElite && config.eliteStage !== undefined) {
    const firstClear = !(p.eliteCleared ?? []).includes(config.eliteStage);
    const rw = getEliteRewards(config.eliteStage, firstClear);
    goldEarned = rw.gold;
    diamondsEarned = rw.diamonds;
    scrollsEarned = 0;
    if (win && rw.shards > 0) {
      shardsEarned = { heroId: rw.shardHeroId, count: rw.shards };
    }
  } else if (config.trialHeroId) {
    goldEarned = 0;
    diamondsEarned = 0;
    scrollsEarned = 0;
  } else if (config.labyrinthRoom) {
    const rDef = getLabyrinthRoomDef(config.labyrinthRoom, p, config.labyrinthBranch);
    goldEarned = rDef.goldReward;
    diamondsEarned = rDef.diamondReward;
    scrollsEarned = rDef.scrollReward;
  } else if (config.factionTower) {
    const fDef = getFactionTowerFloorDef(config.factionTower.faction, config.factionTower.floor);
    goldEarned = fDef.goldReward;
    diamondsEarned = fDef.diamondReward;
    scrollsEarned = fDef.scrollReward;
    if (win && fDef.shardReward) {
      shardsEarned = { ...fDef.shardReward };
    }
  } else if (config.towerFloor) {
    const tDef = getTowerFloorDef(config.towerFloor);
    goldEarned = tDef.goldReward;
    diamondsEarned = tDef.diamondReward;
    scrollsEarned = tDef.scrollReward;
  } else if (config.worldBoss) {
    goldEarned = Math.min(2500, 350 + Math.floor(totalAllyDmg / 85));
    diamondsEarned = Math.min(220, 45 + Math.floor(totalAllyDmg / 1800));
    scrollsEarned = 0;
  }

  const survivingHpPct: Partial<Record<PlayableHeroId, number>> = {};
  if (config.labyrinthRoom) {
    raw.allies.forEach((u) => {
      if (PLAYABLE_IDS.includes(u.id as PlayableHeroId)) {
        survivingHpPct[u.id as PlayableHeroId] = u.alive
          ? Math.max(0.08, Math.min(1, u.hpPct))
          : 0;
      }
    });
  }

  const events: CombatEventsSummary = {
    combo: Math.round(raw.combos),
    slam: 0,
    wave: 0,
    jump: 0,
    blocks: 0,
    protected: 0,
    volley: 0,
    first: '',
    rear: 0,
  };

  return {
    win,
    stage: runStage,
    training: config.training || Boolean(config.trialHeroId),
    trial: config.trial,
    practice: config.practice,
    towerFloor: config.towerFloor ?? undefined,
    factionTower: config.factionTower
      ? { faction: config.factionTower.faction, floor: config.factionTower.floor }
      : undefined,
    worldBoss: config.worldBoss || undefined,
    bossDamageDealt: config.worldBoss ? Math.round(raw.wbDmg || totalAllyDmg) : undefined,
    labyrinthRoom: config.labyrinthRoom ?? undefined,
    eliteStage: config.eliteStage ?? undefined,
    legendBoss: config.legendBoss ?? undefined,
    legendFirstClear:
      config.legendBoss !== undefined && win
        ? !(p.legendCleared ?? []).includes(config.legendBoss)
        : undefined,
    difficulty: diff ?? undefined,
    survivingHpPct: config.labyrinthRoom ? survivingHpPct : undefined,
    trialHeroId: config.trialHeroId ?? undefined,
    goldEarned,
    diamondsEarned,
    scrollsEarned,
    shardsEarned,
    interrupts: Math.round(raw.interrupts),
    stars,
    elapsedSec,
    allyDeaths,
    maxComboChain: Math.max(0, Math.round(raw.comboChainBest ?? 0)),
    bossPhaseReached: hasBoss ? Math.max(0, Math.round(raw.bossPhase ?? 0)) : undefined,
    score: Math.max(0, Math.round(raw.score ?? 0)),
    orderMode: Math.max(0, Math.min(2, Math.round(raw.orderMode ?? 0))),
    allyHpPct: Object.keys(allyHpPct).length > 0 ? allyHpPct : undefined,
    events,
    timerLeft: raw.timer,
    allies,
    enemies,
    leagueMatch: config.leagueMatch,
    isReplay: Boolean(config.replay),
    replay: (() => {
      const src =
        raw.replay && Array.isArray(raw.replay.events)
          ? raw.replay
          : config.replay && Array.isArray(config.replay.events)
            ? config.replay
            : null;
      return {
        seed: src?.seed ?? cfg.seed,
        autoUlt: src ? src.autoUlt !== false : config.replay ? config.replay.autoUlt !== false : p.auto !== false,
        events: src ? normalizeReplayEvents(src.events) : [],
      };
    })(),
  };
}
