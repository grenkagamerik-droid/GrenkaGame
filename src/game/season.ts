// === СЕЗОН РАССВЕТА (SEASON OF DAWN) — сезонная мета-система ===
// Календарь: сезон = 28 дней (4 недели) от фиксированной эпохи. Сезонные поля
// прогресса (GP, уровни пасса, миссии, премиум) живут в prog.season и сбрасываются
// при смене seasonKey; титулы и рекорд ранга хранятся в профиле (titles/bestSeasonRank).
import type { GameProgress, PlayableHeroId } from './types.ts';

export const MS_WEEK = 7 * 24 * 60 * 60 * 1000;
export const SEASON_LENGTH_DAYS = 28;
export const SEASON_LENGTH_MS = SEASON_LENGTH_DAYS * 24 * 60 * 60 * 1000;
/** Эпоха сезонов: полночь UTC 5 января 2026 (понедельник). */
export const SEASON_EPOCH = Date.UTC(2026, 0, 5);

export interface SeasonInfo {
  number: number;
  key: number;
  day: number; // 1..28
  daysLeft: number; // 1..28 (день смены сезона = 28)
  week: number; // 1..4
  weekKey: number; // season.key * 4 + (week - 1)
}

export function getSeasonKey(now: number = Date.now()): number {
  return Math.floor((now - SEASON_EPOCH) / SEASON_LENGTH_MS);
}

export function getSeasonInfo(now: number = Date.now()): SeasonInfo {
  const key = getSeasonKey(now);
  const offset = now - SEASON_EPOCH - key * SEASON_LENGTH_MS;
  const day = Math.min(SEASON_LENGTH_DAYS, Math.floor(offset / (24 * 60 * 60 * 1000)) + 1);
  const week = Math.floor((day - 1) / 7) + 1;
  return {
    number: key + 1,
    key,
    day,
    daysLeft: SEASON_LENGTH_DAYS - day + 1,
    week,
    weekKey: key * 4 + (week - 1),
  };
}

// ── Очки Славы (GP) ─────────────────────────────────────────────────────────
export const SEASON_DAILY_GP_CAP = 500;
export const SEASON_GP_RULES = {
  campaignBase: 10,
  campaignPerStage: 2,
  eliteMult: 2,
  towerBase: 8,
  towerPerFloor: 0.6,
  factionTowerBase: 12,
  factionTowerPerFloor: 1,
  labyrinthRoom: 15,
  labyrinthRunBonus: 15,
  worldBossThreshold: 20,
  leagueWin: 15,
  leagueCup: 20,
  trial: 10,
  training: 0,
} as const;

export type SeasonGpSource =
  | 'campaign'
  | 'elite'
  | 'tower'
  | 'faction_tower'
  | 'labyrinth'
  | 'world_boss'
  | 'league'
  | 'league_cup'
  | 'trial'
  | 'training'
  | 'season_mission';

const R = SEASON_GP_RULES;

/** Базовый GP (до дневного бонуса/капа) за конкретное событие режима. */
export function getBaseGpForEvent(
  source: SeasonGpSource,
  params: { stage?: number; floor?: number; difficulty?: 'hard' | 'night' } = {}
): number {
  const floor = Math.max(1, Math.floor(params.floor ?? 1));
  switch (source) {
    case 'campaign': {
      const stage = Math.max(1, Math.floor(params.stage ?? 1));
      const base = R.campaignBase + stage * R.campaignPerStage;
      const diffMult = params.difficulty === 'night' ? 3 : params.difficulty === 'hard' ? 2 : 1;
      return Math.round(base * diffMult);
    }
    case 'elite':
      return Math.round((R.campaignBase + Math.max(1, Math.floor(params.stage ?? 1)) * R.campaignPerStage) * R.eliteMult);
    case 'tower':
      return Math.round(R.towerBase + floor * R.towerPerFloor);
    case 'faction_tower':
      return R.factionTowerBase + floor * R.factionTowerPerFloor;
    case 'labyrinth':
      return R.labyrinthRoom;
    case 'world_boss':
      return R.worldBossThreshold;
    case 'league':
      return R.leagueWin;
    case 'league_cup':
      return R.leagueCup;
    case 'trial':
      return R.trial;
    default:
      return R.training;
  }
}

/** «День режима ×2»: ротация 5 режимов по кругу от даты (деньKey → режим). */
export const DAILY_BONUS_MODES = ['tower', 'labyrinth', 'world_boss', 'league', 'trial'] as const;
export type DailyBonusMode = (typeof DAILY_BONUS_MODES)[number];

export const DAILY_BONUS_LABELS: Record<DailyBonusMode, string> = {
  tower: 'Башня Зари',
  labyrinth: 'Лабиринт Зари',
  world_boss: 'Мировой Лорд',
  league: 'Лига ИИ',
  trial: 'Испытания',
};

const DAILY_BONUS_EPOCH_DAY = Math.floor(SEASON_EPOCH / (24 * 60 * 60 * 1000));

export function getDailyBonusMode(now: number = Date.now()): DailyBonusMode {
  const dayIdx = Math.floor(now / (24 * 60 * 60 * 1000)) - DAILY_BONUS_EPOCH_DAY;
  return DAILY_BONUS_MODES[((dayIdx % DAILY_BONUS_MODES.length) + DAILY_BONUS_MODES.length) % DAILY_BONUS_MODES.length];
}

export function isDailyBonusSource(source: SeasonGpSource, now: number = Date.now()): boolean {
  const mode = getDailyBonusMode(now);
  return (mode === 'tower' && source === 'tower') || mode === source;
}

// ── Ранги и титулы ──────────────────────────────────────────────────────────
export interface SeasonRankDef {
  tier: number; // 0..5
  name: string;
  gp: number;
  color: string;
  rewardDiamonds: number;
  rewardGold: number;
}

export const SEASON_RANKS: SeasonRankDef[] = [
  { tier: 0, name: 'Бронза', gp: 0, color: '#c98a5a', rewardDiamonds: 0, rewardGold: 0 },
  { tier: 1, name: 'Серебро', gp: 300, color: '#cbd5e1', rewardDiamonds: 100, rewardGold: 3000 },
  { tier: 2, name: 'Золото', gp: 900, color: '#f3ca72', rewardDiamonds: 180, rewardGold: 6000 },
  { tier: 3, name: 'Платина', gp: 1800, color: '#7dd3fc', rewardDiamonds: 280, rewardGold: 10000 },
  { tier: 4, name: 'Алмаз', gp: 3000, color: '#c084fc', rewardDiamonds: 420, rewardGold: 16000 },
  { tier: 5, name: 'Рассвет', gp: 4500, color: '#fde68a', rewardDiamonds: 650, rewardGold: 25000 },
];

export function getSeasonRank(gp: number): SeasonRankDef {
  let cur = SEASON_RANKS[0];
  for (const r of SEASON_RANKS) if (gp >= r.gp) cur = r;
  return cur;
}

export function getSeasonTitleName(tier: number): string {
  const def = SEASON_RANKS.find((r) => r.tier === tier) || SEASON_RANKS[0];
  return `Титул: ${def.name} Рассвета`;
}

// ── Сезон-пасс (30 уровней) ─────────────────────────────────────────────────
export const SEASON_PASS_LEVELS = 30;
/** Сколько GP требуется, чтобы закрыть уровень n (1-based). */
export function getSeasonLevelCost(level: number): number {
  return 60 + 12 * level;
}

/** Накопленный GP для уровня l — xp(l) = xp(l−1) + 60 + 12·l. */
export function getSeasonLevelThreshold(level: number): number {
  const l = Math.min(SEASON_PASS_LEVELS, Math.max(1, Math.floor(level)));
  return 66 * l + 6 * l * (l + 1);
}

export const SEASON_LEVEL_THRESHOLDS: number[] = Array.from(
  { length: SEASON_PASS_LEVELS },
  (_, i) => getSeasonLevelThreshold(i + 1)
);

/** Уровень пасса по накопленному GP (0..30). */
export function getSeasonLevel(gp: number): number {
  let lvl = 0;
  for (const t of SEASON_LEVEL_THRESHOLDS) if (gp >= t) lvl++;
  return lvl;
}

/** Накопленный GP на пороге уровня level (1-based) и прогресс к следующему. */
export function getSeasonLevelProgress(gp: number): { level: number; into: number; need: number; nextAt: number | null } {
  const level = getSeasonLevel(gp);
  if (level >= SEASON_PASS_LEVELS) return { level, into: 0, need: 0, nextAt: null };
  const prevAt = level === 0 ? 0 : SEASON_LEVEL_THRESHOLDS[level - 1];
  const nextAt = SEASON_LEVEL_THRESHOLDS[level];
  return { level, into: gp - prevAt, need: nextAt - gp, nextAt };
}

export interface SeasonRewardBundle {
  gold?: number;
  diamonds?: number;
  shards?: { heroId: PlayableHeroId; count: number };
  scrolls?: number;
  emblem?: number;
  forge?: number;
}

export interface SeasonPassLevelReward {
  level: number;
  free: SeasonRewardBundle;
  premium: SeasonRewardBundle;
}

// Легенды для осколков: те же 11 summonable SSR, что и LEGEND_HERO_IDS в data.ts
// (дублируем список здесь, чтобы убрать циклический импорт data ↔ season).
export const SEASON_LEGEND_IDS: PlayableHeroId[] = [
  'angela', 'miya', 'guinevere', 'gusion', 'argus', 'lunox',
  'kaede', 'morveyn', 'selesta', 'torn', 'veil',
];

const shardHeroAt = (i: number): PlayableHeroId => SEASON_LEGEND_IDS[i % SEASON_LEGEND_IDS.length];

/** Таблица наград 30 уровней: бесплатная и премиумная ветки. */
export const SEASON_PASS_REWARDS: SeasonPassLevelReward[] = (() => {
  const out: SeasonPassLevelReward[] = [];
  for (let l = 1; l <= SEASON_PASS_LEVELS; l++) {
    const gold = 800 + l * 60;
    const free: SeasonRewardBundle = { gold };
    if (l % 5 === 0) free.diamonds = 20 + Math.floor(l / 5) * 10;
    if (l % 4 === 0) free.scrolls = 1;
    if (l % 3 === 0) free.emblem = 1;
    const premium: SeasonRewardBundle = {
      gold: 1500 + l * 110,
      diamonds: 30 + l * 2,
    };
    if (l % 2 === 0) premium.shards = { heroId: shardHeroAt(l), count: 2 + Math.floor(l / 6) };
    if (l % 5 === 0) premium.scrolls = 1;
    if (l % 6 === 0) premium.forge = 1;
    if (l === SEASON_PASS_LEVELS) {
      premium.shards = { heroId: shardHeroAt(0), count: 10 };
      premium.diamonds = 500;
      premium.scrolls = 3;
      premium.forge = 2;
    }
    out.push({ level: l, free, premium });
  }
  return out;
})();

export const SEASON_PREMIUM_COST = 500;

export function getSeasonPassReward(level: number): SeasonPassLevelReward | null {
  return SEASON_PASS_REWARDS[level - 1] ?? null;
}

// ── Миссии недели ──────────────────────────────────────────────────────────
export type SeasonMissionKind =
  | 'elite_clear'
  | 'labyrinth_run'
  | 'world_boss_thresh'
  | 'campaign_tower_wins'
  | 'hero_upgrades'
  | 'league_battles'
  | 'awaken_hero'
  | 'faction_floor'
  | 'hard_clear'
  | 'tower_floors';

export interface SeasonMissionDef {
  id: string;
  kind: SeasonMissionKind;
  title: string;
  desc: string;
  target: number;
  gp: number;
  gold?: number;
  diamonds?: number;
  shards?: { heroId: PlayableHeroId; count: number };
  scrolls?: number;
}

export const WEEKLY_MISSION_POOL: SeasonMissionDef[] = [
  { id: 'w_elite3', kind: 'elite_clear', title: 'Элитный охотник', desc: 'Пройди 3 элитных этапа', target: 3, gp: 90, gold: 2500 },
  { id: 'w_labyrinth', kind: 'labyrinth_run', title: 'Покоритель Лабиринта', desc: 'Закрой забег Лабиринта Зари', target: 1, gp: 100, gold: 3000, scrolls: 1 },
  { id: 'w_lord', kind: 'world_boss_thresh', title: 'Гроза Лорда', desc: 'Победи Мирового Лорда (новый порог урона)', target: 1, gp: 80, gold: 2000 },
  { id: 'w_wins10', kind: 'campaign_tower_wins', title: 'Десять побед', desc: 'Выиграй 10 боёв кампании или Башни Зари', target: 10, gp: 100, gold: 4000 },
  { id: 'w_upgrades5', kind: 'hero_upgrades', title: 'Кузнец отряда', desc: 'Сделай 5 улучшений героев', target: 5, gp: 70, gold: 2000 },
  { id: 'w_league3', kind: 'league_battles', title: 'Дуэлянт Лиги', desc: 'Проведи 3 боя в Лиге ИИ', target: 3, gp: 80, gold: 2200 },
  { id: 'w_awaken', kind: 'awaken_hero', title: 'Зов пробуждения', desc: 'Пробуди героя', target: 1, gp: 90, gold: 2500 },
  { id: 'w_faction_floor', kind: 'faction_floor', title: 'Штурм шпиля', desc: 'Пройди этаж Башни фракций', target: 1, gp: 80, gold: 2200 },
  { id: 'w_hard_clear', kind: 'hard_clear', title: 'Героический заход', desc: 'Пройди героический этап кампании', target: 1, gp: 90, gold: 2500 },
  { id: 'w_tower_floors', kind: 'tower_floors', title: 'Восхождение', desc: 'Пройди 3 яруса Башни Зари', target: 3, gp: 80, gold: 2000 },
];

/** 4 недельные миссии из пула по weekKey (детерминированно, без повторов). */
export function getWeeklyMissions(weekKey: number): SeasonMissionDef[] {
  const pool = [...WEEKLY_MISSION_POOL].sort((a, b) => ((hashStr(a.id + ':' + weekKey) % 9973) - (hashStr(b.id + ':' + weekKey) % 9973)));
  return pool.slice(0, 4);
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

// ── Сезонные миссии (на весь сезон) ─────────────────────────────────────────
export interface SeasonMissionState {
  progress: Record<string, number>;
  claimed: string[];
}

export const SEASON_MISSIONS: SeasonMissionDef[] = [
  { id: 's_tower15', kind: 'tower_floors', title: 'Восхождение на 15 ярусов', desc: 'Пройди 15 ярусов Башни Зари за сезон', target: 15, gp: 150, diamonds: 120, gold: 4000 },
  { id: 's_awaken2', kind: 'awaken_hero', title: 'Пробуждение до 2 ступени', desc: 'Пробуди героя до 2-й ступени', target: 2, gp: 160, diamonds: 150 },
  { id: 's_hard', kind: 'hard_clear', title: 'Героический рубеж', desc: 'Пройди 5 героических этапов', target: 5, gp: 180, diamonds: 180, gold: 6000 },
  { id: 's_league15', kind: 'league_battles', title: 'Король Арены', desc: 'Победи в Лиге ИИ 15 раз', target: 15, gp: 200, diamonds: 200, gold: 8000 },
  { id: 's_elite8', kind: 'elite_clear', title: 'Охотник на элиту', desc: 'Пройди 8 элитных этапов', target: 8, gp: 170, diamonds: 150, gold: 5000 },
  { id: 's_labyrinth3', kind: 'labyrinth_run', title: 'Хозяин Лабиринта', desc: 'Закрой 3 забега Лабиринта', target: 3, gp: 180, diamonds: 160, gold: 6000 },
  { id: 's_faction8', kind: 'faction_floor', title: 'Четыре шпиля', desc: 'Пройди 8 этажей Башен фракций', target: 8, gp: 160, diamonds: 140, gold: 5000 },
  { id: 's_lord4', kind: 'world_boss_thresh', title: 'Палач Мирового Лорда', desc: 'Побей 4 порога урона Лорда', target: 4, gp: 150, diamonds: 150, gold: 5000 },
];

// ── Состояние сезона в сейве ────────────────────────────────────────────────
export function createDefaultSeasonState(now: number = Date.now()): SeasonState {
  const info = getSeasonInfo(now);
  return {
    key: info.key,
    gp: 0,
    claimedFree: [],
    claimedPremium: [],
    premium: false,
    weekly: { weekKey: info.weekKey, progress: {}, claimed: [] },
    missions: { progress: {}, claimed: [] },
    dailyGp: { dayKey: '', got: 0 },
    ranksClaimed: [],
  };
}

export type SeasonState = NonNullable<GameProgress['season']>;

/** Приводит сезонное состояние к актуальному ключу (сброс сезона/недели/дня). */
export function syncSeasonState(
  seasonIn: GameProgress['season'] | undefined,
  now: number = Date.now()
): SeasonState {
  const info = getSeasonInfo(now);
  const def = createDefaultSeasonState(now);
  if (!seasonIn || seasonIn.key !== info.key) return def;
  const intList = (v: unknown, lo: number, hi: number): number[] =>
    Array.isArray(v)
      ? Array.from(new Set(v.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi))).sort((a, b) => a - b)
      : [];
  const isRecord = (v: unknown): v is Record<string, number> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  const cleanProgress = (v: unknown): Record<string, number> => {
    const out: Record<string, number> = {};
    if (!isRecord(v)) return out;
    for (const [k, val] of Object.entries(v)) {
      if (typeof k === 'string' && k.length <= 64 && typeof val === 'number' && Number.isFinite(val) && val > 0) out[k] = Math.floor(val);
    }
    return out;
  };
  const strList = (v: unknown): string[] =>
    Array.isArray(v) ? Array.from(new Set(v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 64))) : [];
  const weeklyIn = seasonIn.weekly;
  const weekly: SeasonState['weekly'] =
    weeklyIn && !Array.isArray(weeklyIn) && weeklyIn.weekKey === info.weekKey
      ? { weekKey: info.weekKey, progress: cleanProgress(weeklyIn.progress), claimed: strList(weeklyIn.claimed) }
      : { weekKey: info.weekKey, progress: {}, claimed: [] };
  const missionsIn = seasonIn.missions;
  const missions: SeasonState['missions'] =
    missionsIn && !Array.isArray(missionsIn)
      ? { progress: cleanProgress(missionsIn.progress), claimed: strList(missionsIn.claimed) }
      : { progress: {}, claimed: [] };
  const dayKey = getSeasonDayKey(now);
  const dgIn = seasonIn.dailyGp;
  const dailyGp: SeasonState['dailyGp'] =
    dgIn && !Array.isArray(dgIn) && dgIn.dayKey === dayKey
      ? { dayKey, got: Math.min(SEASON_DAILY_GP_CAP, Math.max(0, typeof dgIn.got === 'number' && Number.isFinite(dgIn.got) ? Math.floor(dgIn.got) : 0)) }
      : { dayKey: '', got: 0 };
  return {
    key: info.key,
    gp: Math.max(0, typeof seasonIn.gp === 'number' && Number.isFinite(seasonIn.gp) ? Math.floor(seasonIn.gp) : 0),
    claimedFree: intList(seasonIn.claimedFree, 1, SEASON_PASS_LEVELS),
    claimedPremium: intList(seasonIn.claimedPremium, 1, SEASON_PASS_LEVELS),
    premium: Boolean(seasonIn.premium),
    weekly,
    missions,
    dailyGp,
    ranksClaimed: intList(seasonIn.ranksClaimed, 0, 5),
  };
}

export function getSeasonDayKey(now: number = Date.now()): string {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
}

export interface SeasonGpResult {
  prog: GameProgress;
  gpAwarded: number;
  doubled: boolean;
  capped: boolean;
}

/**
 * Единая точка начисления GP. Чистая функция: возвращает новый прогресс и
 * фактически начисленное. Учитывает синхронизацию сезона/дня, дневной бонус ×2
 * и дневной кап (первые начисления дня до капа — полные, дальше — до остатка).
 */
export function addSeasonGp(
  prog: GameProgress,
  amount: number,
  source: SeasonGpSource,
  now: number = Date.now(),
  opts: { alreadyDoubled?: boolean } = {}
): SeasonGpResult {
  const season = syncSeasonState(prog.season, now);
  const dayKey = getSeasonDayKey(now);
  const base = Math.max(0, Math.round(amount));
  const doubled = !opts.alreadyDoubled && isDailyBonusSource(source, now);
  const wanted = doubled ? base * 2 : base;
  const gotToday = season.dailyGp.got || 0;
  const room = Math.max(0, SEASON_DAILY_GP_CAP - gotToday);
  const gpAwarded = Math.min(wanted, room);
  if (gpAwarded <= 0) {
    return { prog: { ...prog, season }, gpAwarded: 0, doubled, capped: wanted > 0 };
  }
  const nextSeason: SeasonState = {
    ...season,
    gp: season.gp + gpAwarded,
    dailyGp: { dayKey, got: gotToday + gpAwarded },
  };
  return {
    prog: { ...prog, season: nextSeason },
    gpAwarded,
    doubled,
    capped: gpAwarded < wanted,
  };
}

/** Добавить прогресс миссий (недельные + сезонные) по kind. Чистая функция. */
export function applySeasonMissionProgress(
  seasonIn: GameProgress['season'] | undefined,
  kind: SeasonMissionKind,
  delta: number,
  now: number = Date.now()
): GameProgress['season'] {
  const season = syncSeasonState(seasonIn, now);
  if (delta <= 0) return season;
  const weekly = { ...season.weekly, progress: { ...season.weekly.progress } };
  for (const m of getWeeklyMissions(season.weekly.weekKey)) {
    if (m.kind === kind) weekly.progress[m.id] = (weekly.progress[m.id] || 0) + delta;
  }
  const missions = { ...season.missions, progress: { ...season.missions.progress } };
  for (const m of SEASON_MISSIONS) {
    if (m.kind === kind) missions.progress[m.id] = (missions.progress[m.id] || 0) + delta;
  }
  return { ...season, weekly, missions };
}

// ── Выдача наград пасса и рангов ────────────────────────────────────────────
export interface ClaimableSeasonCounts {
  free: number;
  premium: number;
  total: number;
}

export function getClaimableSeasonCounts(prog: GameProgress, now: number = Date.now()): ClaimableSeasonCounts {
  const s = syncSeasonState(prog.season, now);
  const level = getSeasonLevel(s.gp);
  let free = 0;
  let premium = 0;
  for (let l = 1; l <= level; l++) {
    if (!s.claimedFree.includes(l)) free++;
    if (s.premium && !s.claimedPremium.includes(l)) premium++;
  }
  return { free, premium, total: free + premium };
}

/** Уровни, открытые для выдачи (free и премиум отдельно). */
export function getSeasonPassStatus(prog: GameProgress, now: number = Date.now()): {
  season: SeasonState;
  level: number;
  maxGp: number;
  claimableFree: number[];
  claimablePremium: number[];
} {
  const season = syncSeasonState(prog.season, now);
  const level = getSeasonLevel(season.gp);
  const claimableFree: number[] = [];
  const claimablePremium: number[] = [];
  for (let l = 1; l <= level; l++) {
    if (!season.claimedFree.includes(l)) claimableFree.push(l);
    if (season.premium && !season.claimedPremium.includes(l)) claimablePremium.push(l);
  }
  return { season, level, maxGp: SEASON_LEVEL_THRESHOLDS[SEASON_PASS_LEVELS - 1], claimableFree, claimablePremium };
}

function applyRewardBundle(
  owned: GameProgress['owned'],
  bundle: SeasonRewardBundle
): { owned: GameProgress['owned']; gold: number; diamonds: number; scrolls: number; emblems: number; forge: number; shardsAdded: { heroId: PlayableHeroId; count: number } | null } {
  let nextOwned = owned;
  let shardsAdded: { heroId: PlayableHeroId; count: number } | null = null;
  if (bundle.shards) {
    const cur = nextOwned[bundle.shards.heroId];
    nextOwned = {
      ...nextOwned,
      [bundle.shards.heroId]: { ...cur, shards: (cur.shards ?? 0) + bundle.shards.count },
    };
    shardsAdded = bundle.shards;
  }
  return {
    owned: nextOwned,
    gold: bundle.gold ?? 0,
    diamonds: bundle.diamonds ?? 0,
    scrolls: bundle.scrolls ?? 0,
    emblems: bundle.emblem ?? 0,
    forge: bundle.forge ?? 0,
    shardsAdded,
  };
}

export interface SeasonClaimResult {
  prog: GameProgress;
  levels: number[];
  gold: number;
  diamonds: number;
  scrolls: number;
  emblems: number;
  forge: number;
  shardsAdded: { heroId: PlayableHeroId; count: number }[];
}

/** Забрать награды уровней (free/premium) — только доступные. */
export function claimSeasonRewards(
  prog: GameProgress,
  mode: 'free' | 'premium',
  levels?: number[],
  now: number = Date.now()
): SeasonClaimResult | null {
  const st = getSeasonPassStatus(prog, now);
  const available = mode === 'free' ? st.claimableFree : st.claimablePremium;
  const pick = (levels && levels.length ? levels.filter((l) => available.includes(l)) : available).sort((a, b) => a - b);
  if (pick.length === 0) return null;
  let next: GameProgress = { ...prog, season: st.season };
  let owned = next.owned;
  let gold = 0;
  let diamonds = 0;
  let scrolls = 0;
  let emblems = 0;
  let forge = 0;
  const shardsAdded: { heroId: PlayableHeroId; count: number }[] = [];
  for (const l of pick) {
    const rw = getSeasonPassReward(l);
    if (!rw) continue;
    const bundle = mode === 'free' ? rw.free : rw.premium;
    const ap = applyRewardBundle(owned, bundle);
    owned = ap.owned;
    gold += ap.gold;
    diamonds += ap.diamonds;
    scrolls += ap.scrolls;
    emblems += ap.emblems;
    forge += ap.forge;
    if (ap.shardsAdded) shardsAdded.push(ap.shardsAdded);
  }
  const season: SeasonState = {
    ...st.season,
    claimedFree: mode === 'free' ? [...new Set([...st.season.claimedFree, ...pick])].sort((a, b) => a - b) : st.season.claimedFree,
    claimedPremium: mode === 'premium' ? [...new Set([...st.season.claimedPremium, ...pick])].sort((a, b) => a - b) : st.season.claimedPremium,
  };
  next = {
    ...next,
    gold: next.gold + gold,
    diamonds: next.diamonds + diamonds,
    scrolls: (next.scrolls ?? 0) + scrolls,
    owned,
    season,
  };
  if (emblems > 0) {
    // Эмблемы ролей: каждая награда-эмблема даёт +1 к эмблеме «Боец» (роль-универсал).
    const em = { ...(next.emblems || {}) };
    em.fighter = (em.fighter || 0) + emblems;
    next = { ...next, emblems: em };
  }
  if (forge > 0) {
    const tiers = { ...(next.itemTiers || {}) };
    let left = forge;
    const ids = Object.keys(tiers) as (keyof typeof tiers)[];
    for (const id of ids) {
      if (left <= 0) break;
      const cur = tiers[id] || 0;
      if (cur < 5) {
        tiers[id] = cur + 1;
        left--;
      }
    }
    if (left > 0) {
      const first = ids[0] || 'immortality';
      tiers[first] = Math.min(5, (tiers[first] || 0) + left);
    }
    next = { ...next, itemTiers: tiers };
  }
  return { prog: next, levels: pick, gold, diamonds, scrolls, emblems, forge, shardsAdded };
}

/** Купить премиум-ветку сезона (один раз за сезон, 500 алмазов). */
export function buySeasonPremium(prog: GameProgress, now: number = Date.now()): GameProgress | null {
  const s = syncSeasonState(prog.season, now);
  if (s.premium) return null;
  if (prog.diamonds < SEASON_PREMIUM_COST) return null;
  return {
    ...prog,
    diamonds: prog.diamonds - SEASON_PREMIUM_COST,
    season: { ...s, premium: true },
  };
}

export interface SeasonRankClaimResult {
  prog: GameProgress;
  tiers: number[];
  diamonds: number;
  gold: number;
  titles: string[];
}

/** Выдать достигнутые и ещё не взятые ранги/титулы (разово за сезон). */
export function claimSeasonRanks(prog: GameProgress, now: number = Date.now()): SeasonRankClaimResult | null {
  const s = syncSeasonState(prog.season, now);
  const cur = getSeasonRank(s.gp);
  const pending = SEASON_RANKS.filter((r) => r.tier > 0 && r.tier <= cur.tier && !s.ranksClaimed.includes(r.tier));
  if (pending.length === 0) return null;
  const diamonds = pending.reduce((a, r) => a + r.rewardDiamonds, 0);
  const gold = pending.reduce((a, r) => a + r.rewardGold, 0);
  const titles = pending.map((r) => getSeasonTitleName(r.tier));
  const existingTitles = prog.titles || [];
  const nextTitles = Array.from(new Set([...existingTitles, ...titles]));
  return {
    prog: {
      ...prog,
      gold: prog.gold + gold,
      diamonds: prog.diamonds + diamonds,
      titles: nextTitles,
      bestSeasonRank: Math.max(prog.bestSeasonRank ?? 0, cur.tier),
      season: { ...s, ranksClaimed: [...s.ranksClaimed, ...pending.map((r) => r.tier)].sort((a, b) => a - b) },
    },
    tiers: pending.map((r) => r.tier),
    diamonds,
    gold,
    titles,
  };
}

export interface MissionClaimResult {
  prog: GameProgress;
  id: string;
  gp: number;
  gold: number;
  diamonds: number;
  scrolls: number;
  shards: { heroId: PlayableHeroId; count: number } | null;
}

export function getWeeklyMissionStatus(prog: GameProgress, now: number = Date.now()): { season: SeasonState; defs: SeasonMissionDef[]; progress: Record<string, number>; claimed: string[] } {
  const season = syncSeasonState(prog.season, now);
  const defs = getWeeklyMissions(season.weekly.weekKey);
  return { season, defs, progress: season.weekly.progress, claimed: season.weekly.claimed };
}

export function getSeasonMissionStatus(prog: GameProgress, now: number = Date.now()): { season: SeasonState; defs: SeasonMissionDef[]; progress: Record<string, number>; claimed: string[] } {
  const season = syncSeasonState(prog.season, now);
  return { season, defs: SEASON_MISSIONS, progress: season.missions.progress, claimed: season.missions.claimed };
}

export function claimSeasonMission(
  prog: GameProgress,
  id: string,
  kind: 'weekly' | 'season',
  now: number = Date.now()
): MissionClaimResult | null {
  const season = syncSeasonState(prog.season, now);
  const def = kind === 'weekly' ? getWeeklyMissions(season.weekly.weekKey).find((m) => m.id === id) : SEASON_MISSIONS.find((m) => m.id === id);
  if (!def) return null;
  const container = kind === 'weekly' ? season.weekly : season.missions;
  if (container.claimed.includes(id)) return null;
  if ((container.progress[id] || 0) < def.target) return null;
  const nextWeekly: SeasonState['weekly'] = kind === 'weekly'
    ? { ...season.weekly, claimed: [...season.weekly.claimed, id] }
    : season.weekly;
  const nextMissions: SeasonState['missions'] = kind === 'season'
    ? { ...season.missions, claimed: [...season.missions.claimed, id] }
    : season.missions;
  let gp = def.gp;
  const gold = def.gold ?? 0;
  const diamonds = def.diamonds ?? 0;
  const scrolls = def.scrolls ?? 0;
  let owned = prog.owned;
  if (def.shards) {
    const cur = owned[def.shards.heroId];
    owned = { ...owned, [def.shards.heroId]: { ...cur, shards: (cur.shards ?? 0) + def.shards.count } };
  }
  // GP миссии проходит через общий кап.
  const gpRes = addSeasonGp({ ...prog, season: { ...season, weekly: nextWeekly, missions: nextMissions } }, gp, 'season_mission', now, { alreadyDoubled: true });
  gp = gpRes.gpAwarded;
  const finalSeason: SeasonState = gpRes.prog.season ?? season;
  return {
    prog: {
      ...gpRes.prog,
      gold: prog.gold + gold,
      diamonds: prog.diamonds + diamonds,
      scrolls: (prog.scrolls ?? 0) + scrolls,
      owned,
      season: finalSeason,
    },
    id,
    gp,
    gold,
    diamonds,
    scrolls,
    shards: def.shards ?? null,
  };
}

// ── Бесконечная башня ───────────────────────────────────────────────────────
export const TOWER_INFINITE_START_FLOOR = 40; // первые 40 — кампания башни, дальше ∞

/** Награда за новый рекорд высоты Basни (золото + осколки + GP). */
export function getTowerRecordReward(floor: number): { gold: number; shards: number; heroId: PlayableHeroId; gp: number } {
  const f = Math.max(1, Math.floor(floor));
  const power = seasonTowerPower(f);
  return {
    gold: Math.round(power * 0.03),
    shards: Math.min(10, 1 + Math.floor(f / 10)),
    heroId: SEASON_LEGEND_IDS[Math.floor(f / 5) % SEASON_LEGEND_IDS.length],
    gp: Math.round(8 + f * 0.6),
  };
}

// ── Сложность кампании ──────────────────────────────────────────────────────
export type CampaignDifficulty = 'hard' | 'night';
export const CAMPAIGN_DIFFICULTY_MULT: Record<CampaignDifficulty, number> = { hard: 1.25, night: 1.5 };
export const CAMPAIGN_DIFFICULTY_GP_MULT: Record<CampaignDifficulty, number> = { hard: 2, night: 3 };
export const CAMPAIGN_DIFFICULTY_NAME: Record<CampaignDifficulty, string> = { hard: 'Героическая', night: 'Кошмарная' };
export const CAMPAIGN_DIFFICULTY_LABEL: Record<CampaignDifficulty, string> = { hard: 'Героик', night: 'Кошмар' };

export function isStageHardUnlocked(prog: GameProgress, stageNum: number): boolean {
  if (!Number.isInteger(stageNum) || stageNum < 1 || stageNum > 20) return false;
  // этап на обычной пройден (следующий этап — текущий прогресс)
  return stageNum < prog.stage || stageNum <= 0;
}

export function isStageHardCleared(prog: GameProgress, stageNum: number): boolean {
  return (prog.hardCleared ?? []).includes(stageNum);
}

export function isStageNightUnlocked(prog: GameProgress, stageNum: number): boolean {
  return isStageHardCleared(prog, stageNum);
}

export function isStageNightCleared(prog: GameProgress, stageNum: number): boolean {
  return (prog.nightCleared ?? []).includes(stageNum);
}

/** Множитель наград сложности (золото/алмазы): героик ×1.5, кошмар ×2. */
export function getCampaignDifficultyRewardMult(d: CampaignDifficulty | undefined): number {
  return d === 'night' ? 2 : d === 'hard' ? 1.5 : 1;
}

/** Базовая сила этапа кампании (копия формулы data.getStageTargetPower — без циклического импорта). */
const SEASON_STAGE_CHAPTER_BASE = [8400, 11000, 14400, 18800, 24600];
function seasonStagePower(stageNum: number): number {
  const clamped = Math.min(20, Math.max(1, stageNum));
  const chapter = Math.floor((clamped - 1) / 4);
  const pos = (clamped - 1) % 4;
  const base = SEASON_STAGE_CHAPTER_BASE[chapter] * (1 + 0.07 * pos);
  return Math.round(base * (clamped % 4 === 0 ? 1.05 : 1));
}

/** Сила яруса башни (копия data.getTowerTargetPower — без циклического импорта). */
const SEASON_TOWER_START = 8900;
const SEASON_TOWER_END = 79500;
const SEASON_TOWER_GROWTH = Math.pow(SEASON_TOWER_END / SEASON_TOWER_START, 1 / 39);
function seasonTowerPower(floor: number): number {
  const f = Math.max(1, Math.floor(floor));
  return Math.round(SEASON_TOWER_START * Math.pow(SEASON_TOWER_GROWTH, f - 1) * (f % 5 === 0 ? 1.03 : 1));
}

export function getStageDifficultyRewards(stageNum: number, d: CampaignDifficulty | undefined): { gold: number; diamonds: number } {
  const power = seasonStagePower(stageNum);
  const m = getCampaignDifficultyRewardMult(d);
  return { gold: Math.round(Math.round(power * 0.065) * m), diamonds: Math.round(Math.round(power * 0.01) * m) };
}

/** Первая победа на сложности даёт бонусный сундук (алмазы + осколки). */
export function getDifficultyFirstClearReward(stageNum: number, d: CampaignDifficulty): { diamonds: number; shards: number; heroId: PlayableHeroId } {
  const chapter = Math.floor((Math.max(1, Math.min(20, stageNum)) - 1) / 4);
  return {
    diamonds: (d === 'night' ? 60 : 30) + chapter * 10,
    shards: d === 'night' ? 5 : 3,
    heroId: SEASON_LEGEND_IDS[(Math.max(1, stageNum) - 1) % SEASON_LEGEND_IDS.length],
  };
}

/** Бонусные враги: уровень и множитель статов для сложности (используется data/engine). */
export function getDifficultyEnemyLevelBonus(d: CampaignDifficulty): number {
  return d === 'night' ? 4 : 2;
}

// ── Прочее ──────────────────────────────────────────────────────────────────
/** Героические фракции для UI-подсказок (единый источник). */

