import { ArtStore } from '../../src/game/art';
import { createRng, normalizeSeed, randomSeed, type BattleReplay, type ReplayEvent, type Rng } from '../../src/game/rng';
import { SFX } from '../../src/game/audio';
import {
  ARENA_NX_TO_NY,
  ATK_PHASE_DUR,
  HIT_REACT_DUR,
  HITSTOP_CRIT,
  HITSTOP_MELEE,
  HITSTOP_MAX,
  HITSTOP_ULT,
  KNOCK_CRIT,
  KNOCK_NORMAL,
  KNOCK_ULT,
  SEPARATION_ALLY,
  SEPARATION_BOSS,
  SEPARATION_OPPONENT,
  STRIKE_DELAY,
  effectiveRange,
  isMeleeRange,
  isoVector,
  lungeLength,
  lungeProfile,
} from '../../src/game/combatSpace';
import { getHeroTile } from '../../src/game/heroSprites';
import {
  KAEDE_BLEED_DUR,
  KAEDE_BLEED_HEAL_PCT,
  KAEDE_BLEED_MAX_STACKS,
  KAEDE_BLEED_PCT,
  MORVEYN_EXEC_BONUS,
  MORVEYN_EXEC_THRESHOLD,
  MORVEYN_KILL_ENERGY,
  MORVEYN_ULT_LOW_BONUS,
  MORVEYN_ULT_LOW_THRESHOLD,
  PERFECT_ULT_BONUS,
  SELESTA_MARK_DUR,
  SELESTA_MARK_STACKS_STUN,
  SELESTA_MARK_VULN,
  SELESTA_STUN_DUR,
  TORN_CORA_DR,
  TORN_CORA_THRESHOLD,
  TORN_REGEN_CD,
  TORN_REGEN_PCT,
  VEIL_ENERGY_PER_HIT,
  BATTLE_TIME_LIMIT,
  battleStars,
  BOSS_TAP_RADIUS,
  BOSS_TAP_STUN,
  canTapInterrupt,
  VEIL_MARK_BONUS,
  counterMult,
  defaultMdef,
  effectiveAtkInt,
  isPerfectUltWindow,
  projKindForRole,
  resolveDmgType,
  roleBadge,
  type ProjKind,
} from '../../src/game/combatRules';
import { drawRoleIcon, roleIcon } from '../../src/game/roleIcon';
import {
  BATTLE_SPELLS,
  COMBO_PAIRS,
  DEFAULT_SLOTS,
  FACTION_TOWER_META,
  HERO_DB,
  LABYRINTH_MAX_ROOMS,
  MAX_CAMPAIGN_STAGE,
  RECOMMENDED_ITEMS,
  SPELL_MAP,
  TRIALS,
  getActiveSquadIds,
  getActiveSynergies,
  getAwakenStatMult,
  getAwakenUltMult,
  getAwakenedTier,
  getChapterIndex,
  getDailyBlessing,
  getEffectiveHeroLevel,
  getEffectiveSpeed,
  getEliteRewards,
  getFactionTowerFloorDef,
  getHeroEmblemBonuses,
  getItemTier,
  getWeeklyTrialHero,
  WEEKLY_TRIAL_BONUS,
  getLabyrinthRoomDef,
  getResonanceLevel,
  getSquadLayout,
  getStageEliteLevel,
  getStageEnemyIds,
  getStageEnemyLevel,
  getStageLabel,
  getStageRewards,
  getTowerFloorDef,
  hasEclipseResonance,
  isHeroBlessedToday,
  isHeroUnlocked,
  CAMPAIGN_DIFFICULTY_MULT,
  CAMPAIGN_DIFFICULTY_NAME,
  getDifficultyFirstClearReward,
  getStageDifficultyRewards,
  getWorldBossPhase,
  WORLD_BOSS_PHASES,
  LEGEND_BOSSES,
} from '../../src/game/data';
import { getDifficultyEnemyLevelBonus } from '../../src/game/season.ts';
import type {
  BattleResultData,
  CombatEventsSummary,
  CombatHudSnapshot,
  CombatUnit,
  FactionId,
  GameProgress,
  ItemId,
  LabyrinthRelicId,
  LeagueDraft,
  PlayableHeroId,
  StandardFactionId,
  UnitId,
} from '../../src/game/types';
import type { CampaignDifficulty } from '../../src/game/season.ts';

interface Projectile {
  x: number;
  y: number;
  att: CombatUnit;
  tgt: CombatUnit;
  dmg: number;
  color: string;
  spd: number;
  kind: ProjKind;
}

interface VfxItem {
  type: 'ring' | 'beam' | 'hook' | 'slash' | 'cross' | 'lightning' | 'spark' | 'crest';
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  nx?: number;
  ny?: number;
  vx?: number;
  vy?: number;
  r?: number;
  maxR?: number;
  width?: number;
  ang?: number;
  symbol?: string;
  color: string;
  life: number;
  maxLife: number;
}

// --- Кэши отрисовки (мобильный FPS): градиенты и фильтры пересчитываются один раз. ---
let shadowSpriteCache: HTMLCanvasElement | null = null;
function unitShadowSprite(): HTMLCanvasElement {
  if (shadowSpriteCache) return shadowSpriteCache;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 24;
  const g = c.getContext('2d')!;
  const sg = g.createRadialGradient(32, 12, 2, 32, 12, 32);
  sg.addColorStop(0, 'rgba(0,0,0,0.55)');
  sg.addColorStop(0.7, 'rgba(0,0,0,0.28)');
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = sg;
  g.beginPath();
  g.ellipse(32, 12, 32, 12, 0, 0, Math.PI * 2);
  g.fill();
  shadowSpriteCache = c;
  return c;
}

const silhouetteCache = new Map<CanvasImageSource, HTMLCanvasElement>();
function whiteSilhouette(spr: CanvasImageSource & { width: number; height: number }): HTMLCanvasElement {
  const hit = silhouetteCache.get(spr);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = spr.width;
  c.height = spr.height;
  const g = c.getContext('2d')!;
  g.drawImage(spr, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  silhouetteCache.set(spr, c);
  return c;
}

const glowCache = new Map<string, HTMLCanvasElement>();
function glowSprite(color: string, radius: number): HTMLCanvasElement {
  const key = `${color}:${radius}`;
  const hit = glowCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = radius * 2;
  c.height = radius * 2;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(radius, radius, 1, radius, radius, radius);
  grd.addColorStop(0, color);
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, radius * 2, radius * 2);
  glowCache.set(key, c);
  return c;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
  /** Крит: рендер делает число крупнее и заметнее. */
  crit?: boolean;
  /** Исходные nx/ny юнита — якорь для 3D-слоя без 2D-смещения текста. */
  rawNx?: number;
  rawNy?: number;
}

interface DustPuff {
  x: number;
  y: number;
  r: number;
  life: number;
  maxLife: number;
  /** Horizontal/vertical drift (px/sec); optional for backward compatibility. */
  vx?: number;
  vy?: number;
}

interface BurnEffect {
  att: CombatUnit;
  tgt: CombatUnit;
  delay: number;
  ticks: number;
}

export interface BattleStartConfig {
  prog: GameProgress;
  training: boolean;
  practice: number;
  trial: number;
  leagueMatch: LeagueDraft | null;
  towerFloor?: number;
  factionTower?: {
    faction: StandardFactionId;
    floor: number;
    squadIds: PlayableHeroId[];
  };
  worldBoss?: boolean;
  /** Номер этапа кампании, чей элитный вариант играем (враги +5 уровней, особые награды). */
  eliteStage?: number;
  /** Индекс босса-легенды из LEGEND_BOSSES (3.4). */
  legendBoss?: number;
  /** Сложность кампании: 'hard' (враги ×1.25, награды ×1.5, GP ×2) | 'night' (×1.5, ×2, GP ×3). */
  difficulty?: CampaignDifficulty;
  labyrinthRoom?: number;
  labyrinthBranch?: 'standard' | 'elite';
  labyrinthRelics?: LabyrinthRelicId[];
  labyrinthHpPct?: Partial<Record<PlayableHeroId, number>>;
  labyrinthMercenary?: PlayableHeroId | null;
  trialHeroId?: PlayableHeroId;
  /** 6.3: сид ГПСЧ боя (без него выбирается случайный; результат несёт его в replay). */
  seed?: number;
  /** 6.3: воспроизвести бой по записи (сид + ввод игрока) — «Повтор боя». */
  replay?: BattleReplay;
}

const ULTIMATE_GLYPHS: Partial<Record<UnitId, string>> = {
  bramor: '✦',
  mirel: '✧',
  kairo: '✕',
  aurel: '✚',
  vespera: '☽',
  dorgal: '✹',
  garvin: '⚓',
  mirlo: '❀',
  karsten: '☄',
  zaria: 'ϟ',
  lumen: '♥',
  talia: '➶',
  isolda: '✿',
  ferren: '❖',
  maltheon: '☩',
  aevira: '☯',
  kaede: '✠',
  morveyn: '☠',
  erida: '✶',
  torn: '❧',
  kaine: '⌖',
};

// === 2D-сцена «боком» (диорама в духе жанра) ===
// Движок живёт в нормализованных nx (поперёк поля) × ny (в глубину).
// На 2D-полотне оси меняются местами: ny → экранный X (союзники слева,
// враги справа), nx → экранный Y (колонки отряда = вертикальные позиции).
// Симуляция не меняется — только отображение.
const SIDE_SPAN_X = 1.45;
const SIDE_SPAN_Y = 0.84;
const SIDE_BASE_Y = 0.45;
const SIDE_UNIT_SCALE = 1.15;
// Середина диапазона ny (ряды 0.196…0.736): относительно неё центрируем строй,
// иначе отряд союзников съезжал к левому краю и обрезался.
const SIDE_CENTER_NY = 0.466;
// Задние ряды (дальше от центра строя) поднимаются на экране — силуэты
// соседей перестают сливаться в одно пятно.
const SIDE_ROW_TILT = 0.3;

/** Скруглённый прямоугольник для 2D-полотна (аналог heroSprites.roundRectPath). */
function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

export class CombatEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId: number | null = null;
  private lastTime = 0;
  private lastHudPush = 0;

  public w = 420;
  public h = 760;
  private dpr = 1;

  private prog!: GameProgress;
  private active = false;
  public paused = false;
  public autoUlt = false;
  public speed: 1 | 2 | 3 = 1;
  /** 6.3: ГПСЧ боя — this.rng() только когда сид не задан (по умолчанию сид есть). */
  private rng: Rng = Math.random;
  private battleSeed = 0;
  /** Игровое время боя (сек) — шкала для событий реплея. */
  private combatClock = 0;
  /** Номер кадра updateCombat (целая шкала реплея — не зависит от плавающих секунд). */
  private combatFrame = 0;
  private replay: BattleReplay | null = null;
  private replayMode = false;
  private applyingReplay = false;
  private replayCursor = 0;
  private recordedEvents: ReplayEvent[] = [];

  private timer = BATTLE_TIME_LIMIT;
  private duration = BATTLE_TIME_LIMIT;
  private hitstop = 0;
  private shake = 0;
  /** Баннер-анонс в стиле ML: «ПЕРВАЯ КРОВЬ» и подобные события боя. */
  private announce: { text: string; life: number; max: number } | null = null;
  private firstBlood = false;
  /** Kill-фид для HUD: последние убийства; в снапшот уходят записи младше 4 с. */
  private killFeed: { killer: string; victim: string; killerAlly: boolean; at: number }[] = [];
  /** Метка времени (performance.now) последнего звука попадания: не даём
   *  многократным ударам за кадр слиться в треск (≥38 мс между щелчками). */
  private lastHitSfx = 0;
  /** Мировой босс: текущая фаза (0..3), см. WORLD_BOSS_PHASES. */
  private wbPhase = 0;
  /** Фабрика юнитов из spawnTeams — нужна для призыва наёмников по ходу боя. */
  private addFactory:
    | ((uid: string, id: UnitId, team: 'ally' | 'enemy', col: number, row: number, lvl: number, stars: number, isBoss?: boolean) => CombatUnit)
    | null = null;
  /** Отложенные удары ближнего боя: урон приходит в вершину замаха. */
  private strikes: { att: CombatUnit; tgt: CombatUnit; delay: number; isCritAnim: boolean }[] = [];
  private spellCd = 0;
  private inspireBuff = 0;

  private training = false;
  private practice = 4;
  private trial = -1;
  private towerFloor: number | null = null;
  private factionTower: { faction: StandardFactionId; floor: number; squadIds: PlayableHeroId[] } | null = null;
  private dailyBlessingLabel = '';
  private worldBoss = false;
  private eliteStageNum: number | null = null;
  private legendBossIdx: number | null = null;
  private difficulty: CampaignDifficulty | null = null;
  private labyrinthRoom: number | null = null;
  private labyrinthBranch: 'standard' | 'elite' = 'standard';
  private labyrinthRelics: LabyrinthRelicId[] = [];
  private labyrinthHpPct: Partial<Record<PlayableHeroId, number>> = {};
  private labyrinthMercenary: PlayableHeroId | null = null;
  private trialHeroId: PlayableHeroId | null = null;
  private weeklyTrialHero: PlayableHeroId | null = null;
  private eclipseActive = false;
  private runStage = 1;
  private hasGuardian = false;
  private volley = false;
  private interrupts = 0;
  private leagueMatch: LeagueDraft | null = null;
  private stageTitle = '';

  private units: CombatUnit[] = [];
  private projs: Projectile[] = [];
  private vfx: VfxItem[] = [];
  private floats: FloatText[] = [];
  private dust: DustPuff[] = [];
  private burns: BurnEffect[] = [];

  private focus: CombatUnit | null = null;
  private noticeText = '';
  private noticeUntil = 0;
  private rayLink: { targets: CombatUnit[]; end: number } | null = null;
  private extraLink: { from: UnitId; to: UnitId; name: string; until: number } | null = null;
  private comboBanner: { from: UnitId; to: UnitId; name: string; until: number; seq: number } | null = null;
  private comboBannerSeq = 0;
  // «Идеальная ульта»: босс в телеграфе или цель ниже 30% ОЗ → +30% урона ультимейта.
  private ultCutIn: {
    id: UnitId;
    name: string;
    ultName: string;
    accent: string;
    seq: number;
    until: number;
    perfect?: boolean;
  } | null = null;
  private ultCutInSeq = 0;
  private ultBonus = 1;
  // Кинематографическая камера ульты (3D-слой читает через getRenderState().cine).
  private ultCine: { nx: number; ny: number; team: 'ally' | 'enemy'; start: number; until: number } | null = null;
  // Короткое slow-mo (реальные секунды) после союзной ульты.
  private slowmo = 0;
  private lastCastUid: string | null = null;
  private lastCastSeq = 0;
  private lastFrameDt = 0;

  private events: CombatEventsSummary = {
    combo: 0,
    slam: 0,
    wave: 0,
    jump: 0,
    blocks: 0,
    protected: 0,
    volley: 0,
    first: '',
    rear: 0,
  };

  public aim: {
    active: boolean;
    unit: CombatUnit | null;
    moved: boolean;
    nx: number;
    ny: number;
    cancelHot: boolean;
  } = {
    active: false,
    unit: null,
    moved: false,
    nx: 0.5,
    ny: 0.5,
    cancelHot: false,
  };

  private tokenCache = new Map<string, { face: CanvasImageSource; tile: HTMLCanvasElement; lite: boolean }>();
  private onHudUpdate: (snap: CombatHudSnapshot) => void;
  private onBattleEnd: (res: BattleResultData) => void;
  /** Внешний слой рендера (3D): вызывается каждый кадр после 2D-отрисовки. */
  private onFrame: ((state: ReturnType<CombatEngine['getRenderState']>, dt: number) => void) | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    onHudUpdate: (snap: CombatHudSnapshot) => void,
    onBattleEnd: (res: BattleResultData) => void
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.onHudUpdate = onHudUpdate;
    this.onBattleEnd = onBattleEnd;
  }

  public resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.w = Math.max(280, Math.round(rect.width));
    this.h = Math.max(420, Math.round(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, this.prog?.lite ? 1 : 1.75);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  public start(config: BattleStartConfig) {
    this.stop();
    this.prog = config.prog;
    this.battleSeed = normalizeSeed(config.replay?.seed) ?? normalizeSeed(config.seed) ?? randomSeed();
    this.rng = createRng(this.battleSeed);
    this.replay = config.replay ?? null;
    this.replayMode = Boolean(config.replay);
    this.applyingReplay = false;
    this.replayCursor = 0;
    this.combatFrame = 0;
    this.recordedEvents = [];
    this.combatClock = 0;
    this.training = config.training;
    this.practice = config.practice;
    this.trial = config.trial;
    this.towerFloor = config.towerFloor ?? null;
    this.factionTower = config.factionTower ?? null;
    this.worldBoss = Boolean(config.worldBoss);
    this.eliteStageNum =
      config.eliteStage && config.eliteStage >= 1
        ? Math.min(MAX_CAMPAIGN_STAGE, Math.floor(config.eliteStage))
        : null;
    this.difficulty = config.difficulty ?? null;
    this.legendBossIdx =
      typeof config.legendBoss === 'number' && LEGEND_BOSSES[config.legendBoss]
        ? config.legendBoss
        : null;
    this.labyrinthRoom = config.labyrinthRoom ?? null;
    this.labyrinthBranch = config.labyrinthBranch ?? 'standard';
    this.labyrinthRelics = config.labyrinthRelics ?? [];
    this.labyrinthHpPct = config.labyrinthHpPct ?? {};
    this.labyrinthMercenary = config.labyrinthMercenary ?? null;
    this.trialHeroId = config.trialHeroId ?? null;
    this.weeklyTrialHero = this.trial >= 0 ? getWeeklyTrialHero() : null;
    this.leagueMatch = config.leagueMatch;
    this.autoUlt = Boolean(config.prog.auto);
    if (config.replay) this.autoUlt = config.replay.autoUlt;
    this.speed = getEffectiveSpeed(config.prog);
    this.paused = false;
    this.active = true;
    this.ultCutIn = null;
    this.ultCine = null;
    this.ultBonus = 1;
    this.slowmo = 0;

    const blessingApplies =
      !this.leagueMatch &&
      !this.trialHeroId &&
      Boolean(this.towerFloor || this.factionTower || this.labyrinthRoom || this.worldBoss);
    if (blessingApplies) {
      const b = getDailyBlessing();
      this.dailyBlessingLabel = `✦ Дар дня: ${b.name} (+15% АТК/Энергии)`;
    } else {
      this.dailyBlessingLabel = '';
    }

    this.resize();
    this.resetCombatState();
    this.spawnTeams();
    this.hasGuardian = this.units.some((u) => u.isBoss);
    this.runStage =
      this.legendBossIdx !== null
        ? LEGEND_BOSSES[this.legendBossIdx].stage
        : this.training
          ? this.practice
          : this.eliteStageNum !== null
            ? this.eliteStageNum
            : Math.min(MAX_CAMPAIGN_STAGE, this.prog.stage);
    this.volley =
      !this.leagueMatch &&
      !this.towerFloor &&
      !this.factionTower &&
      !this.worldBoss &&
      !this.labyrinthRoom &&
      !this.trialHeroId &&
      !this.difficulty &&
      this.legendBossIdx === null &&
      this.runStage === 2;
    this.duration = this.worldBoss ? 45 : this.trial >= 0 ? TRIALS[this.trial].duration : BATTLE_TIME_LIMIT;
    this.timer = this.duration;

    if (this.trialHeroId) {
      this.stageTitle = `Тест легенды · ${HERO_DB[this.trialHeroId].name}`;
      this.notice(`Испытай ульту «${HERO_DB[this.trialHeroId].ultName}» на макс. мощи!`);
    } else if (this.worldBoss) {
      this.stageTitle = 'Мировой Лорд · 45 с';
      this.notice('Испытание урона · Бей рекорды!');
    } else if (this.labyrinthRoom) {
      const roomDef = getLabyrinthRoomDef(this.labyrinthRoom, this.prog, this.labyrinthBranch);
      this.stageTitle = `Лабиринт · Зал ${this.labyrinthRoom}/${LABYRINTH_MAX_ROOMS}`;
      this.notice(
        `${roomDef.title}${this.labyrinthBranch === 'elite' && !roomDef.isBoss ? ' (Элита)' : ''} · Реликвий: ${this.labyrinthRelics.length}`
      );
    } else if (this.factionTower) {
      const meta = FACTION_TOWER_META[this.factionTower.faction];
      this.stageTitle = `${meta.title} · Этаж ${this.factionTower.floor}`;
      this.notice(`${meta.subtitle}`);
    } else if (this.towerFloor) {
      const floorDef = getTowerFloorDef(this.towerFloor);
      this.stageTitle = `Башня · Ярус ${this.towerFloor}`;
      if (floorDef.modKey !== 'none') {
        this.notice(`${floorDef.modTitle}: ${floorDef.modDesc}`);
      }
    } else if (this.leagueMatch) {
      this.stageTitle = `Лига ИИ · ${this.leagueMatch.name}`;
      this.notice(`ИИ · ${this.leagueMatch.style}`);
    } else if (this.trial >= 0) {
      this.stageTitle = TRIALS[this.trial].name;
      if (this.weeklyTrialHero) {
        const active = getActiveSquadIds(this.prog).includes(this.weeklyTrialHero);
        if (active) {
          this.notice(`Герой недели ${HERO_DB[this.weeklyTrialHero].name}: +${Math.round(WEEKLY_TRIAL_BONUS * 100)}% БМ`);
        }
      }
    } else if (this.legendBossIdx !== null) {
      const def = LEGEND_BOSSES[this.legendBossIdx];
      this.stageTitle = `Легенда · ${def.name}`;
      this.notice(`${def.epithet} · враги ${def.enemyLevel} ур. · награда: осколки и титул`);
    } else if (this.eliteStageNum !== null) {
      this.stageTitle = `Элита · ${getStageLabel(this.eliteStageNum)}`;
      this.notice(`Элитный этап: враги на ${getStageEliteLevel(this.eliteStageNum) - getStageEnemyLevel(this.eliteStageNum)} уровней сильнее!`);
    } else if (this.difficulty) {
      this.stageTitle = `${CAMPAIGN_DIFFICULTY_NAME[this.difficulty]} · ${getStageLabel(this.prog.stage)}`;
      this.notice(`${CAMPAIGN_DIFFICULTY_NAME[this.difficulty]} сложность: враги ×${CAMPAIGN_DIFFICULTY_MULT[this.difficulty]} силы!`);
    } else if (this.training) {
      this.stageTitle = `Тренировка · ${getStageLabel(this.practice)}`;
    } else {
      this.stageTitle = `Бой · ${getStageLabel(this.prog.stage)}`;
    }

    if (
      !this.training &&
      !this.leagueMatch &&
      !this.towerFloor &&
      !this.factionTower &&
      !this.worldBoss &&
      !this.labyrinthRoom &&
      !this.trialHeroId &&
      this.eliteStageNum === null &&
      !this.difficulty &&
      this.legendBossIdx === null &&
      this.prog.stage === 4
    ) {
      if (this.prog.forkL === 1) {
        this.getAllies().forEach((a) => {
          a.shield += Math.round(a.maxHp * 0.2);
        });
      }
      if (this.prog.forkL === 2) {
        this.getAllies().forEach((a) => {
          a.energy = Math.min(100, a.energy + 40);
        });
      }
    }

    if (this.replayMode) this.stageTitle += ' · Реплей';
    SFX.play('ult');
    this.pushHud(true);
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  public stop() {
    this.active = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.aim.active = false;
    this.aim.unit = null;
    SFX.stopAll();
  }

  public setPaused(p: boolean) {
    if (!this.active) return;
    this.paused = p;
    if (p) {
      this.aim.active = false;
      this.aim.unit = null;
      SFX.stopAll();
    }
    this.lastTime = performance.now();
    this.pushHud(true);
  }

  public setAutoUlt(v: boolean) {
    this.autoUlt = v;
  }

  /** 6.6 Отладка (?debug=1): мгновенно завершить бой (победа/поражение) обычным путём. */
  public skipBattle(win = true) {
    this.finishBattle(win);
  }

  public setSpeed(s: 1 | 2 | 3) {
    this.speed = s;
  }

  /** Подключить внешний 3D-слой рендера. Передать null, чтобы отключить. */
  public setFrameSink(fn: ((state: ReturnType<CombatEngine['getRenderState']>, dt: number) => void) | null) {
    this.onFrame = fn;
  }

  public isLite() {
    return Boolean(this.prog?.lite);
  }

  /** Снимок состояния для внешнего 3D-слоя. Симуляцию не трогает. */
  public getRenderState() {
    // Цели под меткой Кейна: его uid лежит в veilTargetId у юнита Кейна.
    const veilMarkedUids = new Set<string>();
    for (const a of this.units) {
      if (a.id === 'kaine' && a.veilTargetId !== '') veilMarkedUids.add(a.veilTargetId);
    }
    return {
      w: this.w,
      h: this.h,
      format: this.prog?.format ?? 3,
      lite: Boolean(this.prog?.lite),
      shake: this.shake,
      units: this.units.map((u) => ({
        uid: u.uid,
        id: u.id,
        team: u.team,
        isBoss: u.isBoss,
        role: u.cfg.role,
        awakened: u.awakened ?? 0,
        nx: u.nx,
        ny: u.ny,
        z: u.z,
        facing: u.facing,
        alive: u.alive,
        hp: u.hp,
        maxHp: u.maxHp,
        shield: u.shield,
        moving: u.moving,
        atkPhase: u.atkPhase,
        hitFlash: u.hitFlash,
        hitTilt: u.hitTilt,
        deathTimer: u.alive ? 0 : u.deathTimer,
        lungeX: u.lungeX,
        lungeY: u.lungeY,
        knockX: u.knockX,
        knockY: u.knockY,
        hitReact: u.hitReact,
        tgtUid: u.tgtUid,
        engaged: u.engaged,
        range: u.cfg.range,
        faceX: u.faceX,
        faceY: u.faceY,
        stunTimer: u.stunTimer,
        polyTimer: u.polyTimer,
        bossCasting: u.bossCasting,
        levitate: Boolean(u.cfg.levitate),
        bleedStacks: u.bleedStacks,
        markStacks: u.markStacks,
        veilMarked: veilMarkedUids.has(u.uid),
      })),
      // Числа урона, прицел ульты и зона залпа — только для 3D-слоя:
      // 2D-полотно при активном 3D-слое движок не рисует (см. render()).
      floats: this.floats.map((f) => ({
        nx: f.x / this.w,
        ny: f.y / this.h,
        text: f.text,
        color: f.color,
        size: f.size,
        life: Math.max(0, Math.min(1, f.life / f.maxLife)),
        crit: Boolean(f.crit),
        rnx: f.rawNx,
        rny: f.rawNy,
      })),
      aim:
        this.aim.active && this.aim.unit
          ? {
              nx: this.aim.nx,
              ny: this.aim.ny,
              unitNx: this.aim.unit.nx,
              unitNy: this.aim.unit.ny,
              ultType: this.aim.unit.cfg.ultType,
              ultR: this.aim.unit.cfg.ultR,
            }
          : null,
      cine:
        this.ultCine && this.timer <= this.ultCine.start && this.timer > this.ultCine.until
          ? {
              nx: this.ultCine.nx,
              ny: this.ultCine.ny,
              team: this.ultCine.team,
              p: Math.max(
                0,
                Math.min(1, (this.ultCine.start - this.timer) / (this.ultCine.start - this.ultCine.until))
              ),
            }
          : null,
      volley: Boolean(this.volley),
      // 3D-слой: те же VFX и снаряды, что рисует 2D-канвас, в нормализованных координатах.
      // Раньше 3D-арена их не получала вовсе (удары/лучи/кольца были только в 2D).
      vfx: this.vfx.map((v) => {
        const W = this.w || 1;
        const H = this.h || 1;
        const p = v.maxLife > 0 ? Math.max(0, Math.min(1, 1 - v.life / v.maxLife)) : 0;
        const out: {
          type: VfxItem['type'];
          p: number;
          color: string;
          nx?: number;
          ny?: number;
          x1?: number;
          y1?: number;
          x2?: number;
          y2?: number;
          r?: number;
          maxR?: number;
          width?: number;
          ang?: number;
        } = { type: v.type, p, color: v.color };
        if (v.type === 'ring') {
          out.nx = v.nx ?? 0.5;
          out.ny = v.ny ?? 0.5;
          out.r = (v.r ?? 10) / W;
          out.maxR = (v.maxR ?? 60) / W;
        } else if (v.type === 'beam' || v.type === 'hook') {
          out.x1 = (v.x1 ?? 0) / W;
          out.y1 = (v.y1 ?? 0) / H;
          out.x2 = (v.x2 ?? 0) / W;
          out.y2 = (v.y2 ?? 0) / H;
          out.width = (v.width ?? 10) / W;
        } else {
          out.nx = (v.x ?? 0) / W;
          out.ny = (v.y ?? 0) / H;
          out.ang = v.ang ?? 0;
        }
        return out;
      }),
      projs: this.projs.map((p) => ({
        nx: p.x / (this.w || 1),
        ny: p.y / (this.h || 1),
        color: p.color,
        kind: p.kind,
        tx: p.tgt.nx,
        ty: p.tgt.ny,
      })),
    };
  }

  private resetCombatState() {
    this.units = [];
    this.projs = [];
    this.vfx = [];
    this.floats = [];
    this.dust = [];
    this.burns = [];
    this.focus = null;
    this.hitstop = 0;
    this.strikes = [];
    this.shake = 0;
    this.announce = null;
    this.firstBlood = false;
    this.spellCd = 0;
    this.inspireBuff = 0;
    this.interrupts = 0;
    this.rayLink = null;
    this.extraLink = null;
    this.comboBanner = null;
    this.ultCine = null;
    this.ultBonus = 1;
    this.slowmo = 0;
    this.noticeText = '';
    this.noticeUntil = 0;
    this.aim = { active: false, unit: null, moved: false, nx: 0.5, ny: 0.5, cancelHot: false };
    this.events = {
      combo: 0,
      slam: 0,
      wave: 0,
      jump: 0,
      blocks: 0,
      protected: 0,
      volley: 0,
      first: '',
      rear: 0,
    };
  }

  private gridToNorm(team: 'ally' | 'enemy', col: number, row: number) {
    const nx = 0.27 + col * 0.23;
    const ny = team === 'ally' ? 0.56 + row * 0.088 : 0.36 - row * 0.082;
    return { nx, ny };
  }

  private depthScale(ny: number) {
    const t = Math.max(0, Math.min(1, (ny - 0.18) / 0.58));
    return (0.78 + t * 0.34) * Math.min(1.04, Math.max(0.7, this.h / 780));
  }

  /** Точка 2D-сцены «боком» (nx, ny движка) → экранные px. */
  private viewPoint(nx: number, ny: number) {
    return {
      x: this.w * (0.5 + (SIDE_CENTER_NY - ny) * SIDE_SPAN_X),
      y: this.h * (
        SIDE_BASE_Y +
        (nx - 0.5) * SIDE_SPAN_Y -
        Math.abs(ny - SIDE_CENTER_NY) * SIDE_ROW_TILT
      ),
    };
  }

  /** Экранные px из координат движка (px в пространстве nx*w × ny*h). */
  private viewPx(xPx: number, yPx: number) {
    return this.viewPoint(xPx / (this.w || 1), yPx / (this.h || 1));
  }

  /** Глубина в боковой сцене — это nx: нижние колонки крупнее. */
  private viewDepthScale(nx: number) {
    return 0.88 + Math.max(0, Math.min(1, nx)) * 0.2;
  }

  /** Экранные px → нормализованные nx/ny движка (обратное к viewPoint). */
  private viewToNorm(x: number, y: number) {
    const ny = SIDE_CENTER_NY - (x / (this.w || 1) - 0.5) / SIDE_SPAN_X;
    return {
      nx: 0.5 + (y / (this.h || 1) - SIDE_BASE_Y + Math.abs(ny - SIDE_CENTER_NY) * SIDE_ROW_TILT) / SIDE_SPAN_Y,
      ny,
    };
  }

  private getAllies() {
    return this.units.filter((u) => u.team === 'ally');
  }

  private getEnemies() {
    return this.units.filter((u) => u.team === 'enemy');
  }

  private isOwlLinked() {
    return this.units.some((u) => u.team === 'enemy' && !u.isBoss && u.alive);
  }

  private isRayComboLive() {
    return Boolean(
      this.rayLink && this.timer > this.rayLink.end && this.rayLink.targets.some((a) => a.alive)
    );
  }

  private getReadyPair(): [string, string] | null {
    if (this.extraLink && this.timer > this.extraLink.until) {
      return [this.extraLink.from, this.extraLink.to];
    }
    if (this.isRayComboLive()) {
      return [COMBO_PAIRS[0].from, COMBO_PAIRS[0].to];
    }
    return null;
  }

  private spawnTeams() {
    const match = this.leagueMatch;
    const count = match ? match.mine.length : this.prog.format;
    const allyIds = match
      ? match.mine
      : this.factionTower
        ? this.factionTower.squadIds
        : getActiveSquadIds(this.prog);
    const allyLayout = match ? match.layout : getSquadLayout(this.prog);
    const enemySlots = DEFAULT_SLOTS;

    const activeSyns = getActiveSynergies(allyIds);
    const synSet = new Set<FactionId>(activeSyns);
    this.eclipseActive = !match && hasEclipseResonance(allyIds);
    const towerDef = this.towerFloor ? getTowerFloorDef(this.towerFloor) : null;
    const factionTowerDef = this.factionTower
      ? getFactionTowerFloorDef(this.factionTower.faction, this.factionTower.floor)
      : null;
    const labSet = new Set<LabyrinthRelicId>(this.labyrinthRoom ? this.labyrinthRelics : []);
    const blessingActive =
      !match &&
      !this.trialHeroId &&
      Boolean(this.towerFloor || this.factionTower || this.labyrinthRoom || this.worldBoss);
    const dailyBlessing = blessingActive ? getDailyBlessing() : null;

    const createUnit = (
      uid: string,
      id: UnitId,
      team: 'ally' | 'enemy',
      col: number,
      row: number,
      lvl: number,
      stars: number,
      itemId: ItemId | null,
      isBoss = false,
      soulVessel = 0,
      awakened = 0
    ): CombatUnit => {
      const cfg = HERO_DB[id];
      const effLvl = match ? 3 : lvl;
      const effStars = match ? 1 : stars;
      const effItem = match ? null : itemId;
      const itemTier = !match && team === 'ally' ? getItemTier(this.prog, effItem) : 0;
      const svMult = !match && team === 'ally' ? 1 + soulVessel * 0.025 : 1;
      const awMult = !match && team === 'ally' ? getAwakenStatMult(awakened) : 1;
      const mult = (1 + (effLvl - 1) * 0.14) * (1 + (effStars - 1) * 0.2) * svMult * awMult;

      let hp = Math.round(cfg.hp * mult);
      let atk = Math.round(cfg.atk * mult);
      let def = Math.round(cfg.def * mult);

      const emb = team === 'ally' && !match ? getHeroEmblemBonuses(this.prog, id) : null;

      if (team === 'ally' && !match) {
        if (emb) {
          hp = Math.round(hp * emb.hpMult);
          atk = Math.round(atk * emb.atkMult);
          def = Math.round(def * emb.defMult);
        }
        const plan = this.prog.plan ?? 0;
        if (plan === 0) atk = Math.round(atk * 1.1);
        if (plan === 1) hp = Math.round(hp * 1.15);
        if (synSet.has('light')) hp = Math.round(hp * 1.2);
        if (synSet.has('tech')) atk = Math.round(atk * 1.2);
        if (synSet.has('chaos')) atk = Math.round(atk * 1.14);
        if (effItem === 'twilight_edge') atk = Math.round(atk * (1.3 + itemTier * 0.05));
        if (effItem === 'ironhide_cuirass') hp = Math.round(hp * (1.25 + itemTier * 0.05));
        if (effItem === 'ember_core') hp = Math.round(hp * (1 + itemTier * 0.04));
        if (effItem === 'bastion_shield') def = Math.round(def * (1 + itemTier * 0.04));
        if (effItem === 'blood_fangs') atk = Math.round(atk * (1 + itemTier * 0.03));
        if (effItem === 'gilded_scepter') atk = Math.round(atk * (1 + itemTier * 0.03));
        if (effItem === 'sovereign_plume') hp = Math.round(hp * (1.12 + itemTier * 0.04));
        if (labSet.has('ember_wrath')) atk = Math.round(atk * 1.22);
        if (labSet.has('thunder_seal')) atk = Math.round(atk * 1.15);
        if (labSet.has('guardian_heart')) hp = Math.round(hp * 1.25);
        if (labSet.has('chrono_feather')) def = Math.round(def * 1.25);
        if (dailyBlessing && isHeroBlessedToday(id)) {
          atk = Math.round(atk * dailyBlessing.atkMult);
        }
        if (this.trial >= 0 && this.weeklyTrialHero === id) {
          const wm = 1 + WEEKLY_TRIAL_BONUS;
          hp = Math.round(hp * wm);
          atk = Math.round(atk * wm);
          def = Math.round(def * wm);
        }
      }

      if (towerDef?.modKey === 'fury') {
        atk = Math.round(atk * 1.2);
      }

      let energyRate = 1;
      if (!match && team === 'ally') {
        if (emb) energyRate *= emb.energyMult;
        if (synSet.has('nature')) energyRate *= 1.2;
        if (synSet.has('order')) energyRate *= 1.12;
        if (effItem === 'gilded_scepter') energyRate *= 1.25;
        if (labSet.has('mana_spring')) energyRate *= 1.2;
        if (awakened > 0) energyRate *= 1 + Math.min(3, awakened) * 0.05;
        if (dailyBlessing && isHeroBlessedToday(id)) {
          energyRate *= dailyBlessing.energyMult;
        }
      }
      if (towerDef?.modKey === 'mana_surge') {
        energyRate *= 1.35;
      }

      let initShield = effItem === 'bastion_shield' ? Math.round(hp * (0.22 + itemTier * 0.04)) : 0;
      if (towerDef?.modKey === 'aegis_wall') {
        initShield += Math.round(hp * 0.18);
      }
      if (team === 'ally' && labSet.has('titan_aegis')) {
        initShield += Math.round(hp * 0.24);
      }
      if (team === 'ally' && labSet.has('moon_blessing')) {
        initShield += Math.round(hp * 0.1);
      }

      let startEnergy = match ? 10 : team === 'ally' ? (this.prog.plan === 2 ? 35 : 10) : 0;
      if (team === 'ally' && labSet.has('mana_spring')) {
        startEnergy = Math.min(100, startEnergy + 35);
      }

      let drain = !match && team === 'ally' && synSet.has('dark') ? 0.2 : 0;
      if (emb) drain += emb.drainAdd;
      if (team === 'ally' && labSet.has('vamp_fang')) {
        drain += 0.18;
      }

      const { nx, ny } = this.gridToNorm(team, col, row);
      const dotted = resolveDmgType(cfg);
      return {
        uid,
        id,
        cfg,
        team,
        isBoss,
        col,
        row,
        nx,
        ny,
        facing: team === 'ally' ? 1 : -1,
        hp,
        maxHp: hp,
        dispHp: hp,
        atk,
        def,
        mdef: cfg.mdef !== undefined ? cfg.mdef : defaultMdef(def),
        dmgType: dotted,
        bleedStacks: 0,
        bleedDmg: 0,
        bleedUntil: 0,
        bleedNextTick: 0,
        bleedSrcId: '',
        markStacks: 0,
        markUntil: 0,
        tornRegenAt: this.timer - TORN_REGEN_CD,
        veilTargetId: '',
        tgtUid: '',
        engaged: false,
        shield: initShield,
        athenaCd: 12,
        itemId: effItem,
        itemTier,
        soulVessel: !match && team === 'ally' ? soulVessel : 0,
        awakened: !match && team === 'ally' ? awakened : 0,
        hasImmortality: effItem === 'ember_core',
        revivingTimer: 0,
        immortalTimer: 0,
        argusPassiveUsed: false,
        atkBuffTimer: 0,
        atkBuffMult: 1,
        spdBuffTimer: 0,
        spdBuffMult: 1,
        energy: startEnergy,
        energyRate,
        drain,
        alive: true,
        deathTimer: 0,
        // Entrance: бойцы «приземляются» на арену с небольшим разбросом.
        z: 40 + this.rng() * 16,
        vz: 0,
        stunTimer: 0,
        polyTimer: 0,
        hitFlash: 0,
        hitTilt: 0,
        atkCd: 0.4 + this.rng() * 0.3,
        skillCd: 4.0 + this.rng() * 1.8,
        atkPhase: 0,
        lungeX: 0,
        lungeY: 0,
        knockX: 0,
        knockY: 0,
        hitReact: 0,
        faceX: 0,
        faceY: 0,
        moving: false,
        didDash: false,
        bossRage: 0,
        bossCasting: 0,
        lastShieldFloat: 0,
        dmgDealt: 0,
        dmgTaken: 0,
        healDone: 0,
        kills: 0,
      };
    };

    // Фабрика юнитов для призывов по ходу боя (мировой босс, фаза 1).
    this.addFactory = (uid, id, team, col, row, lvl, stars, isBoss = false) =>
      createUnit(uid, id, team, col, row, lvl, stars, null, isBoss);

    // 2.5D Legend Trial Showcase Mode (from Summon Temple "Тест героя")
    if (this.trialHeroId) {
      const heroId = this.trialHeroId;
      const sidekicks: PlayableHeroId[] =
        heroId === 'bramor'
          ? ['mirel', 'lumen']
          : heroId === 'lumen' || heroId === 'aurel'
            ? ['bramor', 'talia']
            : ['bramor', 'aurel'];
      const demoAllies: PlayableHeroId[] = [heroId, ...sidekicks];
      const demoLayout: [number, number][] = [
        HERO_DB[heroId].range > 0.3 ? [1, 2] : [1, 0],
        [0, 0],
        [2, 2],
      ];
      demoAllies.forEach((id, i) => {
        const isStar = id === heroId;
        const [c, r] = demoLayout[i];
        const sigItem = RECOMMENDED_ITEMS[id]?.[0] ?? 'astral_prism';
        const u = createUnit(
          `trial_${id}`,
          id,
          'ally',
          c,
          r,
          isStar ? 12 : 10,
          isStar ? 5 : 3,
          sigItem,
          false,
          isStar ? 5 : 2
        );
        u.energy = isStar ? 92 : 65;
        this.units.push(u);
      });
      const demoEnemies: UnitId[] = ['dorgal', 'zaria', 'mirel'];
      demoEnemies.forEach((eid, i) => {
        const [ec, er] = enemySlots[i];
        this.units.push(createUnit(`trial_e_${eid}_${i}`, eid, 'enemy', ec, er, 9, 2, null, false));
      });
      return;
    }

    const effectiveLabIds: PlayableHeroId[] =
      this.labyrinthRoom && this.labyrinthMercenary && !allyIds.includes(this.labyrinthMercenary)
        ? [...allyIds.slice(0, Math.max(0, allyIds.length - 1)), this.labyrinthMercenary]
        : allyIds;

    const spawnAllyIds = this.labyrinthRoom ? effectiveLabIds : allyIds;
    const anyLabAlive = this.labyrinthRoom
      ? spawnAllyIds.some((id) => (this.labyrinthHpPct[id] ?? 1) > 0)
      : true;

    spawnAllyIds.forEach((id, i) => {
      const isMerc = Boolean(this.labyrinthRoom && this.labyrinthMercenary === id && !isHeroUnlocked(this.prog, id));
      const own = this.prog.owned[id] || { level: 1, stars: 1, item: null, soulVessel: 0 };
      const effLvl = isMerc ? Math.max(4, getResonanceLevel(this.prog)) : getEffectiveHeroLevel(this.prog, id);
      const effStars = isMerc ? 4 : own.stars;
      const effItem = isMerc ? RECOMMENDED_ITEMS[id]?.[0] ?? null : own.item;
      const [c, r] = allyLayout[i] || DEFAULT_SLOTS[i];
      const u = createUnit(
        `a_${id}`,
        id,
        'ally',
        c,
        r,
        effLvl,
        effStars,
        effItem,
        false,
        isMerc ? 3 : own.soulVessel ?? 0,
        isMerc ? 0 : getAwakenedTier(own)
      );
      if (this.labyrinthRoom) {
        const savedPct = this.labyrinthHpPct[id];
        if (savedPct !== undefined) {
          if (savedPct <= 0 && anyLabAlive) {
            u.hp = 0;
            u.alive = false;
            u.deathTimer = 0.65;
          } else {
            const effPct = savedPct <= 0 ? 0.22 : Math.max(0.08, Math.min(1, savedPct));
            u.hp = Math.max(1, Math.round(u.maxHp * effPct));
          }
        }
      }
      this.units.push(u);
    });

    // Номер этапа для спавна врагов: на элите берём элитный этап, а не текущий прогресс.
    const stageNum =
      this.eliteStageNum !== null
        ? this.eliteStageNum
        : this.training
          ? this.practice
          : Math.min(MAX_CAMPAIGN_STAGE, this.prog.stage);
    for (const u of this.units) {
      if (!u.alive) continue;
      if (u.row === 0) u.shield += Math.round(u.maxHp * 0.18);
      if (u.row === 1) u.energy = Math.min(100, u.energy + 10);
      if (u.row === 2) u.atk = Math.round(u.atk * 1.12);
      if (
        !match &&
        !this.towerFloor &&
        !this.factionTower &&
        !this.worldBoss &&
        !this.labyrinthRoom &&
        this.eliteStageNum === null &&
        !this.difficulty &&
        this.legendBossIdx === null &&
        stageNum === 1 &&
        (u === this.units[0] || u.id === 'mirel')
      ) {
        u.energy = 60;
      }
    }

    if (this.worldBoss) {
      const boss = createUnit('world_lord', 'guardian', 'enemy', 1, 1, 8, 2, null, true);
      boss.ny = 0.34;
      boss.hp = boss.maxHp = 999_999;
      boss.atk = Math.round(boss.atk * 0.52);
      boss.def = 48;
      boss.bossRage = 35;
      this.units.push(boss);
      return;
    }

    if (this.legendBossIdx !== null) {
      const ldef = LEGEND_BOSSES[this.legendBossIdx];
      const roster = ldef.roster.slice(0, Math.max(3, count));
      roster.forEach((id, i) => {
        const isB = Boolean(HERO_DB[id].isBoss);
        const [ec, er] = enemySlots[i % enemySlots.length];
        const e = createUnit(
          `lg_${ldef.id}_${id}_${i}`,
          id,
          'enemy',
          ec,
          er,
          ldef.enemyLevel,
          3,
          null,
          isB
        );
        if (isB) {
          e.ny = 0.35;
          e.bossRage = 55;
          e.hp = e.maxHp = Math.round(e.hp * (count === 5 ? 1.55 : 1.15));
          e.atk = Math.round(e.atk * 0.9);
        } else {
          e.hp = e.maxHp = Math.round(e.hp * 0.95);
        }
        this.units.push(e);
      });
      return;
    }

    if (this.labyrinthRoom) {
      const roomDef = getLabyrinthRoomDef(this.labyrinthRoom, this.prog, this.labyrinthBranch);
      const roster = roomDef.isBoss ? roomDef.enemies : roomDef.enemies.slice(0, count);
      roster.forEach((id, i) => {
        const isB = Boolean(HERO_DB[id].isBoss);
        const [ec, er] = isB ? [1, 1] : enemySlots[i % enemySlots.length];
        const e = createUnit(
          `lab_${id}_${i}`,
          id,
          'enemy',
          ec,
          er,
          roomDef.enemyLevel,
          isB ? 2 : Math.min(3, 1 + Math.floor(this.labyrinthRoom! / 3)),
          null,
          isB
        );
        if (isB) {
          e.ny = 0.35;
          e.bossRage = 55;
          e.hp = e.maxHp = Math.round(e.hp * (count === 5 ? 1.55 : 1.1));
          e.atk = Math.round(e.atk * 0.9);
        }
        this.units.push(e);
      });
      return;
    }

    if (factionTowerDef) {
      const roster = factionTowerDef.isBoss ? factionTowerDef.enemies : factionTowerDef.enemies.slice(0, count);
      roster.forEach((id, i) => {
        const isB = Boolean(HERO_DB[id].isBoss);
        const [ec, er] = isB ? [1, 1] : enemySlots[i % enemySlots.length];
        const e = createUnit(
          `ft_${id}_${i}`,
          id,
          'enemy',
          ec,
          er,
          factionTowerDef.enemyLevel,
          isB ? 2 : Math.min(4, 1 + Math.floor(factionTowerDef.floor / 5)),
          null,
          isB
        );
        if (isB) {
          e.ny = 0.35;
          e.bossRage = 55;
          e.hp = e.maxHp = Math.round(e.hp * (count === 5 ? 1.45 : 1.1));
          e.atk = Math.round(e.atk * 0.88);
        }
        this.units.push(e);
      });
      return;
    }

    if (towerDef) {
      const roster = towerDef.isBoss ? towerDef.enemies : towerDef.enemies.slice(0, count);
      roster.forEach((id, i) => {
        const isB = Boolean(HERO_DB[id].isBoss);
        const [ec, er] = isB ? [1, 1] : enemySlots[i % enemySlots.length];
        const e = createUnit(`t_${id}_${i}`, id, 'enemy', ec, er, towerDef.enemyLevel, isB ? 1 : Math.min(4, 1 + Math.floor(towerDef.floor / 10)), null, isB);
        if (isB) {
          e.ny = 0.35;
          e.bossRage = 55;
          e.hp = e.maxHp = Math.round(e.hp * (count === 5 ? 1.55 : 1.15));
          e.atk = Math.round(e.atk * 0.88);
        }
        this.units.push(e);
      });
      return;
    }

    const enLvl =
      this.eliteStageNum !== null
        ? getStageEliteLevel(this.eliteStageNum)
        : getStageEnemyLevel(stageNum) + (this.difficulty ? getDifficultyEnemyLevelBonus(this.difficulty) : 0);
    const diffMult = this.difficulty ? CAMPAIGN_DIFFICULTY_MULT[this.difficulty] : 1;
    const applyDiffMult = (u: CombatUnit) => {
      if (diffMult === 1) return;
      u.maxHp = Math.round(u.maxHp * diffMult);
      u.hp = Math.min(u.maxHp, Math.round(u.hp * diffMult));
      u.atk = Math.round(u.atk * diffMult);
      u.def = Math.round(u.def * diffMult);
    };
    const stageEnemyIds = getStageEnemyIds(stageNum, count as 3 | 5);

    if (match) {
      match.enemy.forEach((id, i) => {
        const [ec, er] = match.formation[i] || enemySlots[i];
        const e = createUnit(`e_${id}`, id, 'enemy', ec, er, 3, 1, null, false);
        if (e.row === 0) e.shield += Math.round(e.maxHp * 0.18);
        if (e.row === 1) e.energy += 10;
        if (e.row === 2) e.atk = Math.round(e.atk * 1.12);
        this.units.push(e);
      });
    } else if (stageNum % 4 === 0) {
      const [bossId, ...wings] = stageEnemyIds;
      const boss = createUnit('boss', bossId, 'enemy', 1, 1, enLvl, stageNum >= 16 ? 2 : 1, null, true);
      boss.ny = 0.36;
      boss.bossRage = 65;
      boss.hp = boss.maxHp = Math.round(boss.hp * (count === 5 ? 1.5 : 1));
      boss.atk = Math.round(boss.atk * 0.9);
      applyDiffMult(boss);
      this.getAllies()
        .filter((u) => u.row === 0)
        .forEach((u) => {
          u.energy = 50;
        });
      this.units.push(boss);

      wings.forEach((id, i) => {
        const wing = createUnit(`wing_${i}`, id, 'enemy', i * 2, 0, Math.max(1, enLvl - 2), 1, null, false);
        wing.hp = wing.maxHp = Math.round(wing.maxHp * 0.93);
        wing.shield = stageNum >= 16 ? 1200 : 600;
        wing.ny = 0.32;
        applyDiffMult(wing);
        this.units.push(wing);
      });
    } else {
      stageEnemyIds.forEach((id, i) => {
        const [ec, er] = enemySlots[i];
        const eu = createUnit(`e_${id}_${i}`, id, 'enemy', ec, er, enLvl, stageNum >= 13 ? 2 : 1, null, false);
        applyDiffMult(eu);
        this.units.push(eu);
      });
    }
  }

  /**
   * Мировой босс, 3 фазы по накопленному урону отряда (WORLD_BOSS_PHASE_DMG):
   * 1) призыв двух наёмников бездны, 2) щит на 26 000, 3) атака ×1.28.
   * Каждая фаза срабатывает ровно один раз, с подписью в HUD.
   */
  private updateWorldBossPhase() {
    const dmg = this.getAllies().reduce((s, u) => s + u.dmgDealt, 0);
    const ph = getWorldBossPhase(dmg);
    if (ph <= this.wbPhase) return;
    const boss = this.units.find((u) => u.isBoss && u.alive);
    while (this.wbPhase < ph) {
      this.wbPhase++;
      if (this.wbPhase === 1) {
        const factory = this.addFactory;
        if (factory) {
          const adds: [string, UnitId, number, number][] = [
            ['wb_add_0', 'dorgal', 0.3, 0.26],
            ['wb_add_1', 'zaria', 0.7, 0.26],
          ];
          adds.forEach(([uid, id, nx, ny], i) => {
            const a = factory(uid, id, 'enemy', i * 2, 2, 8, 2, false);
            a.nx = nx;
            a.ny = ny;
            a.atkCd = 1.2 + i * 0.5;
            this.units.push(a);
          });
        }
      } else if (this.wbPhase === 2) {
        if (boss) boss.shield = Math.max(boss.shield, 26_000);
      } else if (boss) {
        boss.atk = Math.round(boss.atk * 1.28);
      }
      const meta = WORLD_BOSS_PHASES[this.wbPhase];
      if (meta) this.notice(`Фаза ${this.wbPhase + 1}: ${meta.name}`);
    }
  }

  private notice(msg: string) {
    this.noticeText = msg;
    this.noticeUntil = this.timer - 1.45;
  }

  private recordLeagueEvent(u: CombatUnit, text: string, key = false) {
    if (!this.leagueMatch) return;
    const ev = this.leagueMatch.events;
    if (ev.length >= 42) ev.shift();
    ev.push({
      t: (this.duration - this.timer).toFixed(1),
      s: `${u.team === 'ally' ? 'Мы' : 'ИИ'} · ${u.cfg.name} — ${text}`,
      key,
    });
  }

  private addFloat(nx: number, ny: number, text: string, color = '#ffffff', size = 13, crit = false) {
    // Цифры не должны сбиваться в «стену»: держим не больше 7 и живут они короче,
    // чтобы над головами бойцов оставалось место для анимации.
    if (this.floats.length >= 7) this.floats.shift();
    let finalColor = color;
    if (text === 'СТАН' || text === 'СТЯЖКА!' || text === 'ВЗМАХ!' || text === 'КРЮК!') {
      finalColor = '#e2c2ff';
    }
    const jitterX = (this.rng() - 0.5) * 22;
    const jitterNY = (this.rng() - 0.5) * 16;
    const offsetY = (this.floats.length % 3) * 14;
    let fx = nx * this.w + jitterX;
    let fy = ny * this.h - 46 - offsetY + jitterNY;
    // Не даём цифрам лечь друг на друга («-57..» и «-416» в одном месте —
    // vision видел нечитаемую кашу): при совпадении по X и Y поднимаем новую выше.
    for (let pass = 0; pass < 5; pass++) {
      const hit = this.floats.find((f) => f.life > 0.3 && Math.abs(f.x - fx) < 46 && Math.abs(f.y - fy) < 19);
      if (!hit) break;
      fy = hit.y - 21;
    }
    this.floats.push({
      x: fx,
      y: fy,
      text,
      color: finalColor,
      size,
      life: 0.66,
      maxLife: 0.66,
      crit: crit || undefined,
      rawNx: nx,
      rawNy: ny,
    });
  }

  /** Обновляет метку Кейна: самый раненый (по % ОЗ) живой враг. */
  private refreshVeilTarget(att: CombatUnit) {
    const weak = this.units
      .filter((x) => x.alive && x.team !== att.team && x.revivingTimer <= 0)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    att.veilTargetId = weak ? weak.uid : '';
  }

  /** Накладывает/обновляет кровотечение Каэдэ. */
  private applyBleed(att: CombatUnit, tgt: CombatUnit, stacks: number) {
    if (!tgt.alive || stacks <= 0) return;
    // Таймер боя идёт вниз: дедлайны храним как timer - длительность,
    // эффект активен, пока this.timer > дедлайн.
    const fresh = tgt.bleedStacks <= 0 || this.timer <= tgt.bleedUntil;
    tgt.bleedStacks = Math.min(KAEDE_BLEED_MAX_STACKS, (fresh ? 0 : tgt.bleedStacks) + stacks);
    tgt.bleedDmg = Math.max(1, Math.round(att.atk * KAEDE_BLEED_PCT));
    tgt.bleedSrcId = att.uid;
    tgt.bleedUntil = this.timer - KAEDE_BLEED_DUR;
    // Тик через 1 с; при обновлении активного кровотечения не сдвигаем уже назначенный тик.
    if (fresh) tgt.bleedNextTick = this.timer - 1;
    else if (tgt.bleedNextTick < tgt.bleedUntil) tgt.bleedNextTick = tgt.bleedUntil;
  }

  /** Добавляет стак метки Эриды; на 3-м стаке оглушает и сбрасывает стаки. */
  private applySelestaMark(tgt: CombatUnit, stacks = 1) {
    if (!tgt.alive) return;
    tgt.markStacks += stacks;
    tgt.markUntil = this.timer - SELESTA_MARK_DUR;
    if (tgt.markStacks >= SELESTA_MARK_STACKS_STUN) {
      this.applyStun(tgt, SELESTA_STUN_DUR, 'МЕТКА');
      tgt.markStacks = 0;
    }
    this.addFloat(tgt.nx, tgt.ny, `✧ ${tgt.markStacks || SELESTA_MARK_STACKS_STUN}`, '#93c5fd', 11.5);
  }

  private applyDamage(att: CombatUnit, tgt: CombatUnit, raw: number, isUlt = false, pure = false): number {
    if (!tgt.alive || tgt.revivingTimer > 0) return 0;
    if (!pure && att.id === 'kaine' && !isUlt) this.refreshVeilTarget(att);

    let dmg: number;
    let crit = false;
    let veilMarked = false;

    if (pure) {
      // Чистый урон DoT (кровотечение): без множителей, крита и DEF/MDEF.
      dmg = Math.max(1, Math.round(raw));
    } else {
      let mult = 1.0;
      if (att.atkBuffTimer > 0) mult *= att.atkBuffMult;
      if (isUlt && att.soulVessel > 0) mult *= 1 + att.soulVessel * 0.02;
      if (isUlt && (att.awakened ?? 0) > 0) mult *= getAwakenUltMult(att.awakened ?? 0);
      if (isUlt && att.team === 'ally' && this.eclipseActive) mult *= 1.15;
      if (isUlt && att.team === 'ally' && this.ultBonus > 1) mult *= this.ultBonus;
      if (tgt.id === 'owl' && this.isOwlLinked()) {
        mult *= 0.18;
        this.events.protected++;
      }
      if (att.itemId === 'twilight_edge' && tgt.hp < tgt.maxHp * 0.5) mult *= 1.3 + att.itemTier * 0.04;
      if (att.itemId === 'astral_prism' && isUlt) mult *= 1.3 + att.itemTier * 0.06;
      if (att.team === 'ally' && this.labyrinthRoom) {
        if (isUlt && this.labyrinthRelics.includes('eclipse_edge')) mult *= 1.3;
        if (tgt.stunTimer > 0 && this.labyrinthRelics.includes('chrono_feather')) mult *= 1.35;
        if (this.labyrinthRelics.includes('thunder_seal')) mult *= 1.08;
      }
      if (tgt.team === 'ally' && this.labyrinthRoom && this.labyrinthRelics.includes('guardian_heart')) {
        mult *= 0.88;
      }
      if (tgt.itemId === 'sovereign_plume' && tgt.hp < tgt.maxHp * 0.45) {
        mult *= Math.max(0.42, 0.65 - tgt.itemTier * 0.04);
      }
      // Контр-система фракций: +30% за превосходство; гибрид-защитник бонуса не даёт.
      if (att.team !== tgt.team) mult *= counterMult(att.cfg, tgt.cfg);
      // Метка Эриды: +18% получаемого урона, пока активна.
      if (tgt.markUntil !== 0 && this.timer > tgt.markUntil) mult *= 1 + SELESTA_MARK_VULN;
      // Пассивка Морвейна: казнь целей ниже 25% ОЗ (+60%).
      if (att.id === 'morveyn' && tgt.hp < tgt.maxHp * MORVEYN_EXEC_THRESHOLD) {
        mult *= 1 + MORVEYN_EXEC_BONUS;
      }
      // Пассивка Кейна: +25% урона по помеченной цели.
      veilMarked = att.id === 'kaine' && att.veilTargetId !== '' && tgt.uid === att.veilTargetId;
      if (veilMarked) mult *= 1 + VEIL_MARK_BONUS;
      // Пассивка Торна: кора снижает входящий урон, пока ОЗ выше 50%.
      if (tgt.id === 'torn' && tgt.hp > tgt.maxHp * TORN_CORA_THRESHOLD) {
        mult *= 1 - TORN_CORA_DR;
      }
      crit = this.rng() < (isUlt ? 0.28 : 0.18);
      if (crit) mult *= 1.5;

      const baseDef = att.dmgType === 'magic' ? tgt.mdef : tgt.def;
      // Пробитие Хаоса: учитываем обе фракции гибрида (основную и faction2).
      const attackerIsChaos = att.cfg.faction === 'chaos' || att.cfg.faction2 === 'chaos';
      const effDef = attackerIsChaos ? baseDef * 0.78 : baseDef;
      dmg = Math.max(24, Math.round(raw * mult * (100 / (100 + effDef))));
      if (
        att.team === 'ally' &&
        this.labyrinthRoom &&
        this.labyrinthRelics.includes('boss_bane') &&
        (tgt.isBoss || this.labyrinthRoom === 3 || this.labyrinthRoom === 5)
      ) {
        dmg += Math.round(tgt.maxHp * 0.025);
      }
    }
    if (tgt.shield > 0) {
      const abs = Math.min(tgt.shield, dmg);
      tgt.shield -= abs;
      dmg -= abs;
    }
    if (dmg <= 0) {
      const now = performance.now();
      if (now - tgt.lastShieldFloat > 500) {
        tgt.lastShieldFloat = now;
        this.addFloat(tgt.nx, tgt.ny, '🛡', '#7dd3fc', 11.5);
      }
      return 0;
    }

    if (tgt.immortalTimer > 0) {
      dmg = Math.min(dmg, Math.max(0, tgt.hp - 1));
    } else {
      dmg = Math.min(dmg, tgt.hp);
    }
    tgt.hp -= dmg;
    tgt.hitFlash = 0.12;
    tgt.hitTilt = (att.nx < tgt.nx ? 1 : -1) * 0.22;
    // Звук попадания: обычный — глухой «impact», крит — «clang» с металлом.
    // Только для не-DoT и не по себе; троттлинг, чтобы группа из 4 бойцов,
    // бьющая в один такт, не превращалась в треск.
    if (!pure && att !== tgt) {
      const nowMs = performance.now();
      if (nowMs - this.lastHitSfx > 38) {
        this.lastHitSfx = nowMs;
        SFX.play(crit ? 'clang' : 'impact');
      }
    }
    if (!pure) {
      // Реакция на попадание: клип Hit_A, отброс по линии удара и стоп-кадр
      // на крите/ульте (стоп-кадр реализован в loop(): hitstop > 0 → dt = 0).
      tgt.hitReact = HIT_REACT_DUR;
      const kdir = isoVector(tgt.nx - att.nx, tgt.ny - att.ny);
      const kmag = isUlt ? KNOCK_ULT : crit ? KNOCK_CRIT : KNOCK_NORMAL;
      tgt.knockX = Math.max(-0.06, Math.min(0.06, tgt.knockX + (kdir.ux * kmag) / ARENA_NX_TO_NY));
      tgt.knockY = Math.max(-0.06, Math.min(0.06, tgt.knockY + kdir.uy * kmag));
      if (isUlt || crit) {
        this.hitstop = Math.max(this.hitstop, Math.min(HITSTOP_MAX, isUlt ? HITSTOP_ULT : HITSTOP_CRIT));
        this.shake = Math.max(this.shake, isUlt ? 6 : 3.5);
      } else if (att.cfg.range <= 0.22) {
        // Стоп-кадр на каждом ближнем попадании: удар «стукает» в тело цели.
        this.hitstop = Math.max(this.hitstop, HITSTOP_MELEE);
      }
    }
    att.dmgDealt += dmg;
    tgt.dmgTaken += dmg;
    if (this.worldBoss && att.team === 'ally') this.updateWorldBossPhase();

    const ls = pure
      ? 0
      : att.drain +
        (att.itemId === 'blood_fangs' ? 0.25 + att.itemTier * 0.04 : 0) +
        (att.itemId === 'sovereign_plume' && att.hp < att.maxHp * 0.45 ? 0.3 : 0) +
        (att.id === 'maltheon' && att.immortalTimer > 0 ? 1.0 : 0) +
        (att.team === 'ally' && this.inspireBuff > 0 ? 0.25 : 0);
    if (att.alive && ls > 0) {
      const hl = Math.min(att.maxHp - att.hp, Math.round(dmg * ls));
      att.hp = Math.min(att.maxHp, att.hp + hl);
      att.healDone += hl;
    }

    if (!pure && tgt.itemId === 'ironhide_cuirass' && att.cfg.range <= 0.22 && att.alive) {
      att.hp = Math.max(1, att.hp - Math.round(dmg * (0.2 + tgt.itemTier * 0.04)));
    }

    if (!pure) {
      const enMult = att.itemId === 'astral_prism' ? 1.2 : 1.0;
      tgt.energy = Math.min(100, tgt.energy + 12 * tgt.energyRate);
      if (!isUlt) att.energy = Math.min(100, att.energy + 18 * enMult * att.energyRate);
      // Кейн: +8 энергии за удар по помеченной цели.
      if (veilMarked) att.energy = Math.min(100, att.energy + VEIL_ENERGY_PER_HIT);
      // Каэдэ: реальный урон накладывает кровотечение (обычная атака — 1 стак, ульта — 2).
      if (att.id === 'kaede' && tgt.hp > 0) this.applyBleed(att, tgt, isUlt ? 2 : 1);
    }

    // 1.4: криты и ульты получают отдельный цвет, размер и «!» — читаются
    // даже в свалке мелких чисел; двойной «!!» — крит ультой.
    const dmgText = pure
      ? `🩸 −${dmg}`
      : isUlt && crit
        ? `✦ −${dmg}!!`
        : crit
          ? `−${dmg}!`
          : isUlt
            ? `✦ −${dmg}`
            : `−${dmg}`;
    const dmgColor = pure
      ? '#ef4444'
      : tgt.team === 'ally'
        ? crit
          ? '#ff5a4a'
          : '#ff9782'
        : isUlt && crit
          ? '#ffb347'
          : crit
            ? '#ffe29d'
            : isUlt
              ? '#d8b4fe'
              : '#fff2dc';
    const dmgSize = pure ? 12.5 : isUlt && crit ? 19 : crit ? 16.5 : isUlt ? 14.5 : 12.5;
    this.addFloat(tgt.nx, tgt.ny, dmgText, dmgColor, dmgSize, !pure && crit);

    // 1.5: ударная дуга для любого ближнего попадания (танк/боец/убийца),
    // а не только для обычной атаки из очереди strikes.
    if (!pure && att.alive && att.cfg.range <= 0.22 && att !== tgt) {
      const dxN = tgt.nx - att.nx;
      const dyN = tgt.ny - att.ny;
      const ang = Math.atan2(dyN * this.h, dxN * this.w);
      const life = isUlt ? 0.3 : 0.22;
      this.vfx.push({
        type: 'slash',
        x: tgt.nx * this.w,
        y: tgt.ny * this.h - 24,
        ang,
        r: isUlt ? 68 : 44,
        color: isUlt ? '#fbbf24' : att.cfg.accent,
        life,
        maxLife: life,
      });
      if (!this.prog.lite) {
        // Вспышка-искра в точке попадания: удар читается даже без цифр.
        this.vfx.push({
          type: 'spark',
          x: tgt.nx * this.w,
          y: tgt.ny * this.h - 26,
          vx: 0,
          vy: 0,
          color: isUlt ? '#ffe29d' : att.cfg.accent,
          life: isUlt ? 0.24 : 0.17,
          maxLife: isUlt ? 0.24 : 0.17,
        });
      }
      if (!this.prog.lite) {
        // Пыль из-под ног цели: удар «толкает» её по полу.
        for (let i = 0; i < 3; i += 1) {
          this.dust.push({
            x: (tgt.nx + (this.rng() - 0.5) * 0.06) * this.w,
            y: (tgt.ny + (this.rng() - 0.5) * 0.02) * this.h,
            r: 3 + this.rng() * 5,
            life: 0.4,
            maxLife: 0.4,
          });
        }
      }
    }

    // Крит/ульта: короткое ударное кольцо в точке попадания — вспышка
    // читается даже без цифр, в 2D и 3D (кольцо рисуют оба слоя).
    if (!pure && att !== tgt && (crit || isUlt)) {
      this.vfx.push({
        type: 'ring',
        nx: tgt.nx,
        ny: tgt.ny,
        r: 8,
        maxR: isUlt ? 66 : 46,
        color: isUlt ? '#fbbf24' : '#ffe29d',
        life: 0.26,
        maxLife: 0.26,
      });
    }

    if (tgt.hp <= 0) {
      // Argus iconic жанра passive: cheat death into 3.5s Eternal Evil!
      if (tgt.id === 'maltheon' && !tgt.argusPassiveUsed) {
        tgt.argusPassiveUsed = true;
        tgt.hp = 1;
        tgt.immortalTimer = 3.5;
        tgt.atkBuffTimer = 3.5;
        tgt.atkBuffMult = 1.3;
        this.addFloat(tgt.nx, tgt.ny, 'ВЕЧНОЕ ЗЛО!', '#34d399', 15);
        this.vfx.push({
          type: 'ring',
          nx: tgt.nx,
          ny: tgt.ny,
          r: 10,
          maxR: 84,
          color: '#34d399',
          life: 0.5,
          maxLife: 0.5,
        });
        SFX.play('ult');
        return dmg;
      }

      if (tgt.hasImmortality) {
        tgt.hasImmortality = false;
        tgt.hp = 1;
        tgt.revivingTimer = 1.5;
        this.addFloat(tgt.nx, tgt.ny, 'ВОСКРЕШЕНИЕ', '#fef08a', 13);
        return dmg;
      }

      if (tgt.team === 'ally') {
        if (!this.events.first) this.events.first = tgt.cfg.name;
        if (tgt.row === 2) this.events.rear++;
      }

      tgt.hp = 0;
      tgt.alive = false;
      tgt.deathTimer = 0.65;
      tgt.vz = 140;
      // Пыль от падения: смерть читается как событие, а не исчезновение.
      for (let i = 0; i < 5; i += 1) {
        this.dust.push({
          x: (tgt.nx + (this.rng() - 0.5) * 0.08) * this.w,
          y: (tgt.ny + (this.rng() - 0.5) * 0.02) * this.h,
          vx: (this.rng() - 0.5) * 70,
          vy: -20 - this.rng() * 30,
          r: 2.4 + this.rng() * 3,
          life: 0.36 + this.rng() * 0.18,
          maxLife: 0.54,
        });
      }
      if (!this.firstBlood) {
        this.firstBlood = true;
        this.announce = { text: 'ПЕРВАЯ КРОВЬ', life: 1.7, max: 1.7 };
      }
      // Kill-фид: кто кого — MOBA-читаемость событий прямо в бою.
            this.killFeed.push({
              killer: att.cfg.name,
              victim: tgt.cfg.name,
              killerAlly: att.team === 'ally',
              at: this.combatClock,
            });
            if (this.killFeed.length > 6) this.killFeed.splice(0, this.killFeed.length - 6);
      tgt.bleedStacks = 0;
      tgt.bleedDmg = 0;
      tgt.bleedSrcId = '';
      tgt.bleedUntil = 0;
      tgt.bleedNextTick = 0;
      tgt.markStacks = 0;
      tgt.markUntil = 0;
      att.kills++;
      // Каэдэ: если кровотечение добивает цель — лечится на 15% maxHp.
      if (pure && att.id === 'kaede' && att.alive) {
        const hl = Math.min(att.maxHp - att.hp, Math.round(att.maxHp * KAEDE_BLEED_HEAL_PCT));
        att.hp = Math.min(att.maxHp, att.hp + hl);
        att.healDone += hl;
        this.addFloat(att.nx, att.ny, `КРОВЬ +${hl}`, '#f87171', 13.5);
      }
      if (this.leagueMatch) this.recordLeagueEvent(att, `выбивает ${tgt.cfg.name}`, true);

      this.vfx.push({
        type: 'ring',
        nx: tgt.nx,
        ny: tgt.ny,
        r: 8,
        maxR: 54,
        color: '#f43f5e',
        life: 0.35,
        maxLife: 0.35,
      });

      if (!this.prog.lite) {
        // Пыльный всплеск от падения тела: 5 клубов вокруг ног, живут дольше
        // шаговой пыли (0.45 с), чтобы смерть «ударяла» по земле.
        for (let i = 0; i < 5; i++) {
          this.dust.push({
            x: tgt.nx * this.w + (this.rng() - 0.5) * 22,
            y: tgt.ny * this.h + (this.rng() - 0.5) * 10,
            r: 5 + this.rng() * 5,
            life: 0.45,
            maxLife: 0.45,
          });
        }
        for (let i = 0; i < 8; i++) {
          this.vfx.push({
            type: 'spark',
            x: tgt.nx * this.w,
            y: tgt.ny * this.h - 20,
            vx: (this.rng() - 0.5) * 90,
            vy: -50 - this.rng() * 80,
            color: tgt.team === 'ally' ? '#7dd3fc' : '#fb7185',
            life: 0.6,
            maxLife: 0.6,
          });
        }
      }
      this.pushHud(true);
    }

    return dmg;
  }

  /** Тик статусов: кровотечение Каэдэ, истечение метки Эриды, регенерация Торна. */
  private tickStatuses() {
    for (const u of this.units) {
      if (!u.alive || u.revivingTimer > 0) continue;

      if (u.bleedStacks > 0) {
        if (this.timer <= u.bleedUntil) {
          u.bleedStacks = 0;
          u.bleedDmg = 0;
          u.bleedSrcId = '';
        } else if (this.timer <= u.bleedNextTick) {
          u.bleedNextTick -= 1;
          const src = this.units.find((x) => x.uid === u.bleedSrcId);
          if (src) {
            this.applyDamage(src, u, u.bleedDmg * u.bleedStacks, false, true);
          } else {
            u.bleedStacks = 0;
            u.bleedDmg = 0;
            u.bleedSrcId = '';
          }
        }
      }

      if (u.markUntil !== 0 && this.timer <= u.markUntil) {
        u.markStacks = 0;
        u.markUntil = 0;
      }

      if (u.id === 'torn' && u.hp > 0 && u.hp < u.maxHp * TORN_CORA_THRESHOLD && this.timer <= u.tornRegenAt) {
        const hl = Math.min(u.maxHp - u.hp, Math.round(u.maxHp * TORN_REGEN_PCT));
        u.hp = Math.min(u.maxHp, u.hp + hl);
        u.healDone += hl;
        u.tornRegenAt = this.timer - TORN_REGEN_CD;
        this.addFloat(u.nx, u.ny, `+${hl}`, '#4ade80', 12.5);
      }
    }
  }

  /** Тап по боссу в замахе: срыв каста, оглушение и сброс ярости. */
  private tapInterrupt(tgt: CombatUnit) {
    tgt.bossCasting = 0;
    tgt.bossRage = 0;
    tgt.stunTimer = Math.max(tgt.stunTimer, BOSS_TAP_STUN);
    this.interrupts++;
    this.notice('Замах прерван тапом');
    this.addFloat(tgt.nx, tgt.ny, 'ПРЕРВАНО!', '#38bdf8', 15);
    this.vfx.push({
      type: 'ring',
      nx: tgt.nx,
      ny: tgt.ny,
      r: 8,
      maxR: 72,
      color: '#38bdf8',
      life: 0.36,
      maxLife: 0.36,
    });
    SFX.play('boom');
    this.pushHud(true);
  }

  private applyStun(tgt: CombatUnit, dur: number, lbl = 'СТАН') {
    if (!tgt.alive || tgt.revivingTimer > 0) return;
    if (tgt.isBoss && tgt.id !== 'guardian') {
      if (!tgt.bossCasting) tgt.stunTimer = Math.min(0.4, dur);
      return;
    }
    if (tgt.isBoss && tgt.bossCasting > 0) {
      tgt.bossCasting = 0;
      tgt.bossRage = 0;
      tgt.stunTimer = 2.4;
      this.interrupts++;
      this.notice('Замах прерван · Страж оглушён');
      this.addFloat(tgt.nx, tgt.ny, 'ПРЕРВАНО!', '#38bdf8', 14);
      SFX.play('boom');
      return;
    }
    tgt.stunTimer = Math.max(tgt.stunTimer, dur);
    this.addFloat(tgt.nx, tgt.ny, lbl, '#fde047', 12);
  }

  /**
   * Цель по умолчанию: ближайшая в изотропной метрике. Ближник (кроме
   * ассасина), пока у врага есть живые ближники, выбирает только из них —
   * иначе строй разваливается на погоню за тыловыми стрелками, и в боковом
   * виде трое бойцов сходятся в одной точке у края (перекрытие силуэтов 100%).
   */
  private nearestEnemy(u: CombatUnit, foes: CombatUnit[]): CombatUnit {
    let pool = foes;
    if (isMeleeRange(u.cfg.range) && !u.cfg.assassin) {
      const front = foes.filter((e) => isMeleeRange(e.cfg.range));
      if (front.length) pool = front;
    }
    return [...pool].sort(
      (a, b) => isoVector(a.nx - u.nx, a.ny - u.ny).len - isoVector(b.nx - u.nx, b.ny - u.ny).len
    )[0];
  }

  private getPriorityTarget(u: CombatUnit, foes: CombatUnit[]): CombatUnit | undefined {
    if (!this.leagueMatch) return undefined;
    const order = u.team === 'ally' ? this.leagueMatch.order : this.leagueMatch.foeOrder;
    if (order === 1) return foes.find((x) => x.id === 'aurel') || foes.find((x) => x.id === 'mirlo');
    if (order === 0) return foes.find((x) => x.cfg.assassin && x.didDash);
    return undefined;
  }

  private mayAiCastUlt(u: CombatUnit): boolean {
    if (!this.leagueMatch) return true;
    const ally = u.team === 'ally';
    const order = ally ? this.leagueMatch.order : this.leagueMatch.foeOrder;
    if (ally && !this.autoUlt) return false;
    if (
      order === 0 &&
      u.id === 'aurel' &&
      !this.units.some((x) => x.team === u.team && x.alive && x.hp < x.maxHp * 0.72)
    ) {
      return false;
    }
    if (order !== 2) return true;
    const pair = COMBO_PAIRS.find((p) => u.id === p.from || u.id === p.to);
    if (!pair) return true;
    const isFirst = u.id === pair.from;
    const mateId = isFirst ? pair.to : pair.from;
    const mate = this.units.find((x) => x.team === u.team && x.id === mateId && x.alive);
    if (!mate) return true;

    const rayL = ally ? this.rayLink : this.leagueMatch.ray;
    const extL = ally ? this.extraLink : this.leagueMatch.extra;
    if (!isFirst && u.id === 'mirel' && rayL && this.timer > rayL.end) return true;
    if (!isFirst && u.id !== 'mirel' && extL && this.timer > extL.until) return true;
    if (isFirst && mate.energy >= (u.id === 'bramor' ? 55 : 65)) return true;

    if (u.holdL === undefined) u.holdL = this.timer - 3;
    return this.timer <= u.holdL;
  }

  private markTigrealLink(u: CombatUnit, targets: CombatUnit[]) {
    if (!targets.length) return;
    if (u.team === 'enemy' && this.leagueMatch) {
      const l = this.units.find((e) => e.team === 'enemy' && e.alive && e.id === 'mirel');
      if (l) {
        this.leagueMatch.ray = { targets, end: this.timer - 3.2 };
        l.energy = Math.min(100, l.energy + 45);
      }
      return;
    }
    if (u.team !== 'ally') return;
    const l = this.getAllies().find((a) => a.id === 'mirel' && a.alive);
    if (!l) return;
    l.energy = Math.min(100, l.energy + 45);
    this.rayLink = { targets, end: this.timer - 3.2 };
  }

  private fireLaylaRay(u: CombatUnit, tx: number, ty: number, enemies: CombatUnit[]) {
    const link = u.team === 'ally' ? this.rayLink : this.leagueMatch?.ray;
    const victims = link && this.timer > link.end ? link.targets.filter((x) => x.alive) : [];
    const linkedShot = victims.length > 0;
    let targetX = tx;
    let targetY = ty;

    if (linkedShot) {
      targetX = victims[0].nx;
      targetY = victims[0].ny;
      if (u.team === 'ally') {
        this.events.combo++;
        this.rayLink = null;
      } else if (this.leagueMatch) {
        this.leagueMatch.ray = null;
      }
      if (this.leagueMatch) this.recordLeagueEvent(u, `Луч Зари × ${victims.length}`, true);
      this.notice(`${u.team === 'ally' ? 'Связка! ' : 'ИИ · '}Луч Зари × ${victims.length}`);
      this.triggerComboBanner('bramor', 'mirel', 'Луч Зари');
      SFX.play('heal');
    }

    const dx = targetX - u.nx;
    const dy = targetY - u.ny;
    const len = Math.hypot(dx, dy) || 1;
    const beam = (x: number, y: number, color: string, width: number) => {
      this.vfx.push({
        type: 'beam',
        x1: u.nx * this.w,
        y1: u.ny * this.h - 26,
        x2: x * this.w,
        y2: y * this.h - 26,
        color,
        width,
        life: 0.52,
        maxLife: 0.52,
      });
    };

    beam(u.nx + dx / len, u.ny + dy / len, linkedShot ? '#f6af28' : '#ef74ac', linkedShot ? 25 : 15);
    for (const a of enemies) {
      const x = a.nx - u.nx;
      const y = a.ny - u.ny;
      if (victims.includes(a)) {
        beam(a.nx, a.ny, '#ffbf39', 9);
        this.applyDamage(u, a, u.atk * 4.03, true);
      } else if (dx * x + dy * y >= 0 && Math.abs(x * dy - y * dx) / len < 0.104) {
        this.applyDamage(u, a, u.atk * 2.6, true);
      }
    }
  }

  private triggerComboBanner(from: UnitId, to: UnitId, name: string) {
    this.comboBannerSeq += 1;
    this.comboBanner = {
      from,
      to,
      name,
      until: this.timer - 1.55,
      seq: this.comboBannerSeq,
    };
  }

  private handleComboSpecial(u: CombatUnit, friends: CombatUnit[], foes: CombatUnit[]) {
    if (this.leagueMatch) this.recordLeagueEvent(u, u.cfg.ultName);
    const ally = u.team === 'ally';
    if (!ally && !this.leagueMatch) return;

    const link = ally ? this.extraLink : this.leagueMatch?.extra;
    if (link && link.to === u.id && this.timer > link.until) {
      if (u.id === 'aurel') {
        for (const a of friends) {
          a.shield += Math.round(a.maxHp * 0.18);
          this.addFloat(a.nx, a.ny, 'ЩИТ', '#80faff');
        }
        SFX.play('heal');
      } else if (u.id === 'zaria') {
        for (const a of foes) this.applyStun(a, 1.2, 'СЕТЬ');
        SFX.play('laser');
      } else if (u.id === 'dorgal') {
        const sh = Math.round(u.maxHp * 0.18);
        u.shield += sh;
        this.addFloat(u.nx, u.ny, 'ОХОТА!', '#fbbf24', 15);
        this.vfx.push({
          type: 'ring',
          nx: u.nx,
          ny: u.ny,
          r: 14,
          maxR: 112,
          color: '#fb923c',
          life: 0.48,
          maxLife: 0.48,
        });
        for (const a of foes) {
          if (Math.hypot(a.nx - u.nx, a.ny - u.ny) < 0.28) {
            this.applyDamage(u, a, u.atk * 1.15, true);
          }
        }
        SFX.play('boom');
      } else if (u.id === 'vespera') {
        for (const a of friends) {
          const hl = Math.min(a.maxHp - a.hp, Math.round(a.maxHp * 0.14));
          a.hp = Math.min(a.maxHp, a.hp + hl);
          u.healDone += hl;
          this.addFloat(a.nx, a.ny, `+${hl}`, '#f472b6', 13);
          this.vfx.push({
            type: 'beam',
            x1: u.nx * this.w,
            y1: u.ny * this.h - 26,
            x2: a.nx * this.w,
            y2: a.ny * this.h - 26,
            color: '#e879f9',
            width: 6,
            life: 0.42,
            maxLife: 0.42,
          });
        }
        for (const a of foes) {
          if (Math.hypot(a.nx - u.nx, a.ny - u.ny) < 0.32) {
            this.burns.push({ att: u, tgt: a, delay: 0.5, ticks: 2 });
          }
        }
        SFX.play('heal');
      } else if (u.id === 'talia') {
        // Guinevere -> Miya: Starlight Tempest (+65% burst arrow rain on airborne/grouped enemies)
        for (const a of foes) {
          this.vfx.push({
            type: 'beam',
            x1: u.nx * this.w,
            y1: u.ny * this.h - 28,
            x2: a.nx * this.w,
            y2: a.ny * this.h - 24,
            color: '#7dd3fc',
            width: 8,
            life: 0.42,
            maxLife: 0.42,
          });
          this.applyDamage(u, a, u.atk * 1.95, true);
        }
        SFX.play('laser');
      } else if (u.id === 'lumen') {
        // Gusion -> Angela: Blade's Heart (massive shield + energy burst + shockwave around Gusion)
        const gus = friends.find((f) => f.id === 'ferren') || friends[0];
        if (gus) {
          gus.shield += Math.round(gus.maxHp * 0.38);
          gus.energy = Math.min(100, gus.energy + 40);
          this.addFloat(gus.nx, gus.ny, 'СЕРДЦЕ КЛИНКА!', '#fde047', 14);
          this.vfx.push({
            type: 'ring',
            nx: gus.nx,
            ny: gus.ny,
            r: 12,
            maxR: 98,
            color: '#fde047',
            life: 0.48,
            maxLife: 0.48,
          });
          for (const a of foes) {
            if (Math.hypot(a.nx - gus.nx, a.ny - gus.ny) < 0.28) {
              this.applyDamage(u, a, u.atk * 1.8, true);
            }
          }
        }
        SFX.play('heal');
      } else if (u.id === 'maltheon') {
        // Lunox -> Argus: Eclipse of Aeons (extended ember_core + pure twilight wave)
        u.immortalTimer = Math.max(u.immortalTimer, 4.5);
        this.vfx.push({
          type: 'ring',
          nx: u.nx,
          ny: u.ny,
          r: 14,
          maxR: 138,
          color: '#c084fc',
          life: 0.55,
          maxLife: 0.55,
        });
        for (const a of foes) {
          this.applyDamage(u, a, u.atk * 1.7 + Math.min(3500, Math.round(a.maxHp * 0.08)), true);
        }
        SFX.play('boom');
      }
      if (ally) this.events.combo++;
      if (this.leagueMatch) this.recordLeagueEvent(u, link.name, true);
      this.notice(`${ally ? 'Связка! ' : 'ИИ · '}${link.name}`);
      this.triggerComboBanner(link.from, link.to, link.name);
      if (ally) this.extraLink = null;
      else if (this.leagueMatch) this.leagueMatch.extra = null;
    }

    const pair = COMBO_PAIRS.find((p, idx) => idx > 0 && p.from === u.id);
    const mate = pair && friends.find((a) => a.id === pair.to);
    if (!mate || !pair) return;
    mate.energy = Math.min(100, mate.energy + 35);
    const next = { from: u.id, to: pair.to, name: pair.name, until: this.timer - 3.2 };
    if (ally) this.extraLink = next;
    else if (this.leagueMatch) this.leagueMatch.extra = next;
  }

  private castAutoSkill(u: CombatUnit) {
    const enemies = this.units.filter((x) => x.team !== u.team && x.alive && x.revivingTimer <= 0);
    const allies = this.units.filter((x) => x.team === u.team && x.alive && x.revivingTimer <= 0);
    if (!enemies.length) return;
    const near = [...enemies].sort(
      (a, b) => Math.hypot(a.nx - u.nx, a.ny - u.ny) - Math.hypot(b.nx - u.nx, b.ny - u.ny)
    )[0];

    if (u.id === 'garvin') {
      const far = [...enemies].sort(
        (a, b) => Math.hypot(b.nx - u.nx, b.ny - u.ny) - Math.hypot(a.nx - u.nx, a.ny - u.ny)
      )[0];
      if (far) {
        SFX.play('hook');
        this.vfx.push({
          type: 'hook',
          x1: u.nx * this.w,
          y1: u.ny * this.h - 24,
          x2: far.nx * this.w,
          y2: far.ny * this.h - 24,
          color: '#e2e8f0',
          life: 0.42,
          maxLife: 0.42,
        });
        if (!far.isBoss) {
          far.nx = u.nx + (far.nx > u.nx ? 0.08 : -0.08);
          far.ny = u.ny + (u.team === 'ally' ? -0.07 : 0.07);
        }
        this.applyStun(far, 1.3, 'КРЮК!');
        this.applyDamage(u, far, u.atk * 1.45, false);
      }
    } else if (u.id === 'mirlo') {
      const tgt = enemies[Math.floor(this.rng() * enemies.length)];
      if (tgt && !tgt.isBoss) {
        tgt.polyTimer = 2.2;
        this.addFloat(tgt.nx, tgt.ny, 'МОЛИНА!', '#f472b6', 12.5);
      }
    } else if (u.id === 'aurel') {
      const low = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (low) {
        SFX.play('heal');
        const hl = Math.min(low.maxHp - low.hp, Math.round(low.maxHp * 0.22));
        low.hp = Math.min(low.maxHp, low.hp + hl);
        u.healDone += hl;
        this.vfx.push({
          type: 'beam',
          x1: u.nx * this.w,
          y1: u.ny * this.h - 28,
          x2: low.nx * this.w,
          y2: low.ny * this.h - 28,
          color: '#34d399',
          width: 7,
          life: 0.42,
          maxLife: 0.42,
        });
        this.addFloat(low.nx, low.ny, `+${hl}`, '#4ade80', 13);
      }
    } else if (u.id === 'dorgal') {
      SFX.play('slash');
      this.vfx.push({
        type: 'ring',
        nx: u.nx,
        ny: u.ny,
        r: 10,
        maxR: 76,
        color: '#f97316',
        life: 0.4,
        maxLife: 0.4,
      });
      enemies.forEach((e) => {
        if (Math.hypot(e.nx - u.nx, e.ny - u.ny) < 0.22) this.applyDamage(u, e, u.atk * 1.45, false);
      });
    } else if (u.id === 'zaria') {
      SFX.play('laser');
      this.vfx.push({
        type: 'lightning',
        x: near.nx * this.w,
        y: near.ny * this.h - 20,
        color: '#a5b4fc',
        life: 0.34,
        maxLife: 0.34,
      });
      this.applyDamage(u, near, u.atk * 1.5, false);
    } else if (u.id === 'lumen') {
      const carry = [...allies].sort((a, b) => b.atk - a.atk)[0];
      if (carry) {
        SFX.play('heal');
        u.linkedAllyUid = carry.uid;
        const sh = Math.round(carry.maxHp * 0.16);
        carry.shield += sh;
        carry.atkBuffTimer = Math.max(carry.atkBuffTimer, 4);
        carry.atkBuffMult = Math.max(carry.atkBuffMult, 1.18);
        this.vfx.push({
          type: 'beam',
          x1: u.nx * this.w,
          y1: u.ny * this.h - 28,
          x2: carry.nx * this.w,
          y2: carry.ny * this.h - 28,
          color: '#fde047',
          width: 6,
          life: 0.38,
          maxLife: 0.38,
        });
        this.addFloat(carry.nx, carry.ny, '+ЩИТ/АТК', '#fde047', 12);
      }
    } else if (u.id === 'talia') {
      SFX.play('laser');
      enemies.slice(0, 3).forEach((e) => {
        this.projs.push({
          x: u.nx * this.w,
          y: u.ny * this.h - 26,
          att: u,
          tgt: e,
          dmg: Math.round(u.atk * 0.95),
          color: '#7dd3fc',
          spd: 620,
          kind: 'orb',
        });
      });
    } else if (u.id === 'isolda') {
      SFX.play('boom');
      this.vfx.push({
        type: 'ring',
        nx: near.nx,
        ny: near.ny,
        r: 8,
        maxR: 62,
        color: '#e879f9',
        life: 0.36,
        maxLife: 0.36,
      });
      this.applyStun(near, 0.9, 'ПОДБРОС');
      this.applyDamage(u, near, u.atk * 1.55, false);
    } else if (u.id === 'ferren') {
      SFX.play('slash');
      this.vfx.push({
        type: 'cross',
        x: near.nx * this.w,
        y: near.ny * this.h - 28,
        color: '#22d3ee',
        life: 0.32,
        maxLife: 0.32,
      });
      this.applyDamage(u, near, u.atk * 1.7, false);
    } else if (u.id === 'aevira') {
      SFX.play('laser');
      const bonusPct = Math.min(2600, Math.round(near.maxHp * 0.04));
      this.applyDamage(u, near, u.atk * 1.4 + bonusPct, false);
      const low = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (low) {
        const hl = Math.min(low.maxHp - low.hp, Math.round(low.maxHp * 0.1));
        low.hp = Math.min(low.maxHp, low.hp + hl);
        u.healDone += hl;
      }
    } else {
      this.applyDamage(u, near, u.atk * 1.35, false);
    }
  }

  public triggerUlt(uid: string, aimPt: { nx: number; ny: number } | null = null) {
    if (!this.active || this.paused) return;
    if (this.replayMode && !this.applyingReplay) return;
    this.doTriggerUlt(uid, aimPt, true);
  }

  /** Внутренний запуск ульты: record=false — авто-касты ИИ (в реплее они повторяются сами). */
  private doTriggerUlt(uid: string, aimPt: { nx: number; ny: number } | null, record: boolean) {
    if (!this.active || this.paused) return;
    const u = this.units.find((x) => x.uid === uid);
    if (!u || !u.alive || u.revivingTimer > 0 || u.energy < 100 || u.stunTimer > 0 || u.polyTimer > 0) return;

    if (record && !this.replayMode) {
      this.recordedEvents.push({
        t: this.combatClock,
        frame: this.combatFrame,
        kind: 'ult',
        uid,
        aimPt: aimPt ? { nx: aimPt.nx, ny: aimPt.ny } : null,
      });
    }
    u.energy = 0;
    u.holdL = undefined;
    u.atkPhase = 0.34;
    SFX.play('ult');
    this.hitstop = 0.14;
    this.shake = u.team === 'ally' ? 9 : 4;
    if (u.team === 'ally') {
      this.notice(`${u.cfg.name} · ${u.cfg.ultName}`);
      this.lastCastUid = u.uid;
      this.lastCastSeq++;
      this.ultCutIn = {
        id: u.id,
        name: u.cfg.name,
        ultName: u.cfg.ultName,
        accent: u.cfg.accent,
        seq: ++this.ultCutInSeq,
        until: this.timer - 1.1,
      };
    }

    const enemies = this.units.filter((x) => x.team !== u.team && x.alive && x.revivingTimer <= 0);
    const allies = this.units.filter((x) => x.team === u.team && x.alive && x.revivingTimer <= 0);
    if (!enemies.length) return;

    const near =
      u.team === 'ally' && this.focus && enemies.includes(this.focus)
        ? this.focus
        : this.getPriorityTarget(u, enemies) ||
          [...enemies].sort(
            (a, b) => Math.hypot(a.nx - u.nx, a.ny - u.ny) - Math.hypot(b.nx - u.nx, b.ny - u.ny)
          )[0];

    const tx = aimPt ? aimPt.nx : near.nx;
    const ty = aimPt ? aimPt.ny : near.ny;

    // «Идеальная ульта»: босс в телеграфе (окно прерывания) или цель ниже 30% ОЗ.
    if (u.team === 'ally') {
      const interrupting = Boolean(near.isBoss && near.bossCasting > 0);
      const perfect = isPerfectUltWindow({
        hp: near.hp,
        maxHp: near.maxHp,
        isBoss: near.isBoss,
        casting: interrupting,
      });
      this.ultBonus = perfect ? 1 + PERFECT_ULT_BONUS : 1;
      if (this.ultCutIn) this.ultCutIn.perfect = perfect;
      this.ultCine = { nx: u.nx, ny: u.ny, team: u.team, start: this.timer, until: this.timer - 0.62 };
      this.slowmo = Math.max(this.slowmo, 0.38);
      if (perfect) {
        this.addFloat(
          near.nx,
          near.ny - 0.04,
          interrupting ? 'ИДЕАЛЬНО · ПРЕРВАНЬЕ +30%' : 'ИДЕАЛЬНО +30%',
          '#ffe08a',
          16
        );
        this.vfx.push({
          type: 'ring',
          nx: near.nx,
          ny: near.ny,
          r: 10,
          maxR: 90,
          color: '#ffe08a',
          life: 0.42,
          maxLife: 0.42,
        });
      }
    }

    this.handleComboSpecial(u, allies, enemies);

    this.vfx.push({
      type: 'crest',
      symbol: ULTIMATE_GLYPHS[u.id] || '✦',
      x: u.nx * this.w,
      y: u.ny * this.h - 32,
      color: u.cfg.accent,
      life: 0.65,
      maxLife: 0.65,
    });

    if (u.id === 'bramor') {
      SFX.play('boom');
      u.shield += Math.round(u.maxHp * 0.32);
      const caught = enemies.filter((e) => Math.hypot(e.nx - tx, e.ny - ty) < 0.31);
      this.markTigrealLink(u, caught);
      this.vfx.push({
        type: 'ring',
        nx: tx,
        ny: ty,
        r: 12,
        maxR: 115,
        color: '#fbbf24',
        life: 0.48,
        maxLife: 0.48,
      });
      caught.forEach((e) => {
        if (!e.isBoss) {
          e.nx += (tx - e.nx) * 0.55;
          e.ny += (ty - e.ny) * 0.55;
          e.vz = 190;
        }
        this.applyStun(e, 1.7, 'СТЯЖКА!');
        this.applyDamage(u, e, u.atk * 2.15, true);
      });
    } else if (u.id === 'mirel') {
      SFX.play('laser');
      this.fireLaylaRay(u, tx, ty, enemies);
    } else if (u.id === 'garvin') {
      this.applyStun(near, 2.6, 'ЗАХВАТ');
      const weak = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (weak) {
        weak.shield += Math.round(weak.maxHp * 0.25);
        this.addFloat(weak.nx, weak.ny, 'ЩИТ', '#8aeaff');
      }
      this.vfx.push({
        type: 'hook',
        x1: u.nx * this.w,
        y1: u.ny * this.h - 25,
        x2: near.nx * this.w,
        y2: near.ny * this.h - 25,
        color: '#e2e8f0',
        life: 0.6,
        maxLife: 0.6,
      });
      this.applyDamage(u, near, u.atk * 2.9, true);
    } else if (u.id === 'dorgal') {
      this.vfx.push({
        type: 'ring',
        nx: tx,
        ny: ty,
        r: 8,
        maxR: 87,
        color: '#f57733',
        life: 0.38,
        maxLife: 0.38,
      });
      for (const e of enemies) {
        if (Math.hypot(e.nx - tx, e.ny - ty) < 0.24) {
          this.applyDamage(u, e, u.atk * (e.hp < 0.4 * e.maxHp ? 4.8 : 2.2), true);
        }
      }
    } else if (u.id === 'kaede') {
      // «Багровый крест»: рывок-разрез по линии, 2.6× АТК + 2 стака кровотечения.
      SFX.play('slash');
      const dx = tx - u.nx;
      const dy = ty - u.ny;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const reach = Math.max(0.45, Math.min(0.95, len + 0.2));
      const endX = u.nx + ux * reach;
      const endY = u.ny + uy * reach;
      this.vfx.push({
        type: 'beam',
        x1: u.nx * this.w,
        y1: u.ny * this.h - 26,
        x2: endX * this.w,
        y2: endY * this.h - 26,
        color: '#ef4444',
        width: 20,
        life: 0.44,
        maxLife: 0.44,
      });
      this.vfx.push({
        type: 'cross',
        x: endX * this.w,
        y: endY * this.h - 30,
        color: '#f87171',
        life: 0.4,
        maxLife: 0.4,
      });
      enemies.forEach((e) => {
        const rx = e.nx - u.nx;
        const ry = e.ny - u.ny;
        const proj = rx * ux + ry * uy;
        const perp = Math.abs(rx * uy - ry * ux);
        if (proj < -0.02 || proj > reach || perp > 0.15) return;
        this.applyDamage(u, e, u.atk * 2.6, true);
      });
    } else if (u.id === 'morveyn') {
      // «Жатва»: круг 2.4× АТК; по врагам ниже 30% ОЗ ещё ×1.5; за убийство +30 энергии.
      SFX.play('boom');
      this.vfx.push({
        type: 'ring',
        nx: tx,
        ny: ty,
        r: 12,
        maxR: 110,
        color: '#a855f7',
        life: 0.5,
        maxLife: 0.5,
      });
      let kills = 0;
      enemies.forEach((e) => {
        if (Math.hypot(e.nx - tx, e.ny - ty) >= 0.25) return;
        const wasAlive = e.alive;
        const low = e.hp / e.maxHp < MORVEYN_ULT_LOW_THRESHOLD;
        this.applyDamage(u, e, u.atk * 2.4 * (low ? 1 + MORVEYN_ULT_LOW_BONUS : 1), true);
        if (wasAlive && !e.alive) kills++;
      });
      if (kills > 0) {
        u.energy = Math.min(100, u.energy + MORVEYN_KILL_ENERGY);
        this.addFloat(u.nx, u.ny, `ЖАТВА +${MORVEYN_KILL_ENERGY}`, '#a855f7', 13.5);
      }
    } else if (u.id === 'erida') {
      // «Звёздный дождь»: 5 звёзд по 0.7× АТК в круге; каждая вешает стак метки (3 → стан 0.8с).
      SFX.play('laser');
      const stars = enemies.filter((e) => Math.hypot(e.nx - tx, e.ny - ty) < 0.27);
      this.vfx.push({
        type: 'ring',
        nx: tx,
        ny: ty,
        r: 14,
        maxR: 100,
        color: '#93c5fd',
        life: 0.5,
        maxLife: 0.5,
      });
      if (stars.length) {
        for (let i = 0; i < 5; i++) {
          const e = stars[i % stars.length];
          if (!e.alive) continue;
          this.vfx.push({
            type: 'beam',
            x1: e.nx * this.w,
            y1: (e.ny - 0.36) * this.h,
            x2: e.nx * this.w,
            y2: e.ny * this.h - 24,
            color: '#bfdbfe',
            width: 5,
            life: 0.36,
            maxLife: 0.36,
          });
          this.applyDamage(u, e, u.atk * 0.7, true);
          if (e.alive) this.applySelestaMark(e, 1);
        }
      }
    } else if (u.id === 'torn') {
      // «Пробуждение корней»: 1.6× АТК и оглушение 1.4с в круге; себе щит 25% maxHp.
      SFX.play('boom');
      u.shield += Math.round(u.maxHp * 0.25);
      this.addFloat(u.nx, u.ny, 'ЩИТ', '#86efac', 13);
      this.vfx.push({
        type: 'ring',
        nx: tx,
        ny: ty,
        r: 12,
        maxR: 112,
        color: '#22c55e',
        life: 0.5,
        maxLife: 0.5,
      });
      enemies.forEach((e) => {
        if (Math.hypot(e.nx - tx, e.ny - ty) >= 0.24) return;
        this.applyStun(e, 1.4, 'КОРНИ');
        this.applyDamage(u, e, u.atk * 1.6, true);
      });
    } else if (u.id === 'kaine') {
      // «Пристрел»: пробивающий выстрел 2.2× АТК по линии и метка на самого раненого врага.
      SFX.play('laser');
      const weakBefore = [...enemies].filter((e) => e.alive).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      const dx = tx - u.nx;
      const dy = ty - u.ny;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const reach = 0.95;
      const endX = u.nx + ux * reach;
      const endY = u.ny + uy * reach;
      this.vfx.push({
        type: 'beam',
        x1: u.nx * this.w,
        y1: u.ny * this.h - 26,
        x2: endX * this.w,
        y2: endY * this.h - 26,
        color: '#f59e0b',
        width: 16,
        life: 0.42,
        maxLife: 0.42,
      });
      enemies.forEach((e) => {
        const rx = e.nx - u.nx;
        const ry = e.ny - u.ny;
        const proj = rx * ux + ry * uy;
        const perp = Math.abs(rx * uy - ry * ux);
        if (proj < -0.02 || proj > reach || perp > 0.12) return;
        this.applyDamage(u, e, u.atk * 2.2, true);
      });
      const marked = weakBefore && weakBefore.alive ? weakBefore : undefined;
      u.veilTargetId = marked ? marked.uid : '';
      if (marked) {
        this.addFloat(marked.nx, marked.ny, 'МЕТКА', '#fbbf24', 13);
        this.vfx.push({
          type: 'ring',
          nx: marked.nx,
          ny: marked.ny,
          r: 6,
          maxR: 44,
          color: '#fbbf24',
          life: 0.4,
          maxLife: 0.4,
        });
      }
    } else if (u.cfg.ultType === 'line') {
      SFX.play('laser');
      const dx = tx - u.nx;
      const dy = ty - u.ny;
      const len = Math.hypot(dx, dy) || 1;
      const ex = u.nx + (dx / len) * 0.85;
      const ey = u.ny + (dy / len) * 0.85;
      this.vfx.push({
        type: 'beam',
        x1: u.nx * this.w,
        y1: u.ny * this.h - 26,
        x2: ex * this.w,
        y2: ey * this.h - 26,
        color: u.cfg.accent,
        width: 22,
        life: 0.46,
        maxLife: 0.46,
      });
      enemies.forEach((e) => {
        if (Math.hypot(e.nx - tx, e.ny - ty) > 0.3) return;
        const d = this.applyDamage(u, e, u.atk * 2.6, true);
        if (u.id === 'karsten') {
          const hl = Math.min(u.maxHp - u.hp, Math.round(d * 0.45));
          u.hp = Math.min(u.maxHp, u.hp + hl);
          u.healDone += hl;
        }
      });
    } else if (u.id === 'kairo') {
      SFX.play('slash');
      const tgt = aimPt
        ? [...enemies].sort((a, b) => Math.hypot(a.nx - tx, a.ny - ty) - Math.hypot(b.nx - tx, b.ny - ty))[0]
        : near;
      if (!tgt.isBoss) {
        u.nx = tgt.nx;
        u.ny = tgt.ny + (u.team === 'ally' ? 0.06 : -0.06);
        tgt.vz = 240;
      }
      this.applyStun(tgt, 1.5, 'ВЗМАХ!');
      this.vfx.push({
        type: 'cross',
        x: tgt.nx * this.w,
        y: tgt.ny * this.h - 40,
        color: '#38bdf8',
        life: 0.42,
        maxLife: 0.42,
      });
      this.applyDamage(u, tgt, u.atk * 3.3, true);
    } else if (u.id === 'aurel') {
      SFX.play('heal');
      this.vfx.push({
        type: 'ring',
        nx: u.nx,
        ny: u.ny,
        r: 10,
        maxR: 130,
        color: '#34d399',
        life: 0.55,
        maxLife: 0.55,
      });
      allies.forEach((a) => {
        const hl = Math.min(a.maxHp - a.hp, Math.round(a.maxHp * 0.38));
        a.hp = Math.min(a.maxHp, a.hp + hl);
        u.healDone += hl;
        this.vfx.push({
          type: 'beam',
          x1: u.nx * this.w,
          y1: u.ny * this.h - 28,
          x2: a.nx * this.w,
          y2: a.ny * this.h - 28,
          color: '#34d399',
          width: 8,
          life: 0.5,
          maxLife: 0.5,
        });
        this.addFloat(a.nx, a.ny, `+${hl}`, '#4ade80', 14);
      });
    } else if (u.id === 'zaria') {
      SFX.play('boom');
      enemies.forEach((e) => {
        if (Math.hypot(e.nx - tx, e.ny - ty) < 0.28) {
          this.vfx.push({
            type: 'lightning',
            x: e.nx * this.w,
            y: e.ny * this.h - 20,
            color: '#a5b4fc',
            life: 0.4,
            maxLife: 0.4,
          });
          this.applyDamage(u, e, u.atk * (e.stunTimer > 0 ? 3.8 : 2.75), true);
        }
      });
    } else if (u.id === 'lumen') {
      // Heartguard: massive shield + heal + +32% ATK buff on highest-ATK ally + heal pulse
      SFX.play('heal');
      const carry = [...allies].sort((a, b) => b.atk - a.atk)[0] || u;
      u.linkedAllyUid = carry.uid;
      carry.shield += Math.round(carry.maxHp * 0.36);
      carry.atkBuffTimer = 6.5;
      carry.atkBuffMult = 1.32;
      const hl = Math.min(carry.maxHp - carry.hp, Math.round(carry.maxHp * 0.3));
      carry.hp = Math.min(carry.maxHp, carry.hp + hl);
      u.healDone += hl;
      this.addFloat(carry.nx, carry.ny, 'СТРАЖА +32% АТК', '#fde047', 14);
      this.vfx.push({
        type: 'beam',
        x1: u.nx * this.w,
        y1: u.ny * this.h - 28,
        x2: carry.nx * this.w,
        y2: carry.ny * this.h - 28,
        color: '#fde047',
        width: 14,
        life: 0.58,
        maxLife: 0.58,
      });
      this.vfx.push({
        type: 'ring',
        nx: carry.nx,
        ny: carry.ny,
        r: 12,
        maxR: 96,
        color: '#2dd4bf',
        life: 0.52,
        maxLife: 0.52,
      });
      allies.forEach((a) => {
        if (a !== carry) {
          const teamHeal = Math.min(a.maxHp - a.hp, Math.round(a.maxHp * 0.14));
          a.hp = Math.min(a.maxHp, a.hp + teamHeal);
          u.healDone += teamHeal;
        }
      });
    } else if (u.id === 'talia') {
      // Hidden Moonlight: cleanse, +45% attack speed, volley of 5 moonlight arrows across enemies
      SFX.play('laser');
      u.stunTimer = 0;
      u.polyTimer = 0;
      u.spdBuffTimer = 5.5;
      u.spdBuffMult = 1.45;
      this.addFloat(u.nx, u.ny, 'ЛУННАЯ ТЕНЬ!', '#7dd3fc', 14);
      const targets = enemies.slice(0, 5);
      targets.forEach((e) => {
        this.vfx.push({
          type: 'beam',
          x1: u.nx * this.w,
          y1: u.ny * this.h - 28,
          x2: e.nx * this.w,
          y2: e.ny * this.h - 24,
          color: '#7dd3fc',
          width: 10,
          life: 0.45,
          maxLife: 0.45,
        });
        this.applyDamage(u, e, u.atk * 2.45, true);
      });
    } else if (u.id === 'isolda') {
      // Violet Requiem: leap into cluster, knock everyone airborne & stun
      SFX.play('boom');
      u.nx = tx;
      u.ny = Math.min(0.72, ty + (u.team === 'ally' ? 0.04 : -0.04));
      u.shield += Math.round(u.maxHp * 0.22);
      this.vfx.push({
        type: 'ring',
        nx: tx,
        ny: ty,
        r: 14,
        maxR: 120,
        color: '#e879f9',
        life: 0.55,
        maxLife: 0.55,
      });
      enemies.forEach((e) => {
        if (Math.hypot(e.nx - tx, e.ny - ty) < 0.3) {
          if (!e.isBoss) e.vz = 230;
          this.applyStun(e, 1.65, 'РЕКВИЕМ!');
          this.applyDamage(u, e, u.atk * 2.55, true);
        }
      });
    } else if (u.id === 'ferren') {
      // Incandescence: 5-dagger fan burst to backline target & recall pierce
      SFX.play('slash');
      const tgt = aimPt
        ? [...enemies].sort((a, b) => Math.hypot(a.nx - tx, a.ny - ty) - Math.hypot(b.nx - tx, b.ny - ty))[0]
        : [...enemies].sort((a, b) => (u.team === 'ally' ? a.ny - b.ny : b.ny - a.ny))[0] || near;
      if (!tgt.isBoss) {
        u.nx = tgt.nx;
        u.ny = tgt.ny + (u.team === 'ally' ? 0.05 : -0.05);
      }
      this.vfx.push({
        type: 'cross',
        x: tgt.nx * this.w,
        y: tgt.ny * this.h - 32,
        color: '#22d3ee',
        life: 0.48,
        maxLife: 0.48,
      });
      this.applyDamage(u, tgt, u.atk * 3.65, true);
      enemies.forEach((e) => {
        if (e !== tgt && Math.hypot(e.nx - tgt.nx, e.ny - tgt.ny) < 0.24) {
          this.vfx.push({
            type: 'beam',
            x1: tgt.nx * this.w,
            y1: tgt.ny * this.h - 24,
            x2: e.nx * this.w,
            y2: e.ny * this.h - 24,
            color: '#22d3ee',
            width: 7,
            life: 0.36,
            maxLife: 0.36,
          });
          this.applyDamage(u, e, u.atk * 1.65, true);
        }
      });
    } else if (u.id === 'maltheon') {
      // Eternal Evil: 3.5s ember_core + 100% lifesteal + emerald shockwave
      SFX.play('boom');
      u.stunTimer = 0;
      u.polyTimer = 0;
      u.immortalTimer = Math.max(u.immortalTimer, 3.6);
      u.atkBuffTimer = 4.5;
      u.atkBuffMult = 1.35;
      u.spdBuffTimer = 4.5;
      u.spdBuffMult = 1.3;
      this.addFloat(u.nx, u.ny, 'ВОСКРЕШЕНИЕ 3.6с', '#34d399', 15);
      this.vfx.push({
        type: 'ring',
        nx: u.nx,
        ny: u.ny,
        r: 14,
        maxR: 118,
        color: '#34d399',
        life: 0.55,
        maxLife: 0.55,
      });
      enemies.forEach((e) => {
        if (Math.hypot(e.nx - u.nx, e.ny - u.ny) < 0.3) {
          this.applyDamage(u, e, u.atk * 2.85, true);
        }
      });
    } else if (u.id === 'aevira') {
      // Order & Chaos: heals team with Order light + shreds enemies & bosses with % maxHP Chaos blast
      SFX.play('ult');
      u.shield += Math.round(u.maxHp * 0.28);
      allies.forEach((a) => {
        const hl = Math.min(a.maxHp - a.hp, Math.round(a.maxHp * 0.18));
        a.hp = Math.min(a.maxHp, a.hp + hl);
        u.healDone += hl;
        this.addFloat(a.nx, a.ny, `+${hl}`, '#fde047', 13);
      });
      this.vfx.push({
        type: 'ring',
        nx: tx,
        ny: ty,
        r: 16,
        maxR: 132,
        color: '#c084fc',
        life: 0.58,
        maxLife: 0.58,
      });
      enemies.forEach((e) => {
        if (Math.hypot(e.nx - tx, e.ny - ty) < 0.34) {
          const pctBonus = Math.min(6800, Math.round(e.maxHp * 0.09));
          this.vfx.push({
            type: 'beam',
            x1: u.nx * this.w,
            y1: u.ny * this.h - 30,
            x2: e.nx * this.w,
            y2: e.ny * this.h - 24,
            color: '#c084fc',
            width: 11,
            life: 0.48,
            maxLife: 0.48,
          });
          this.applyDamage(u, e, u.atk * 2.4 + pctBonus, true);
        }
      });
    } else {
      SFX.play('boom');
      this.vfx.push({
        type: 'ring',
        nx: tx,
        ny: ty,
        r: 12,
        maxR: 115,
        color: u.cfg.accent,
        life: 0.5,
        maxLife: 0.5,
      });
      let tot = 0;
      enemies.forEach((e) => {
        if (Math.hypot(e.nx - tx, e.ny - ty) < 0.28) {
          if (u.id === 'mirlo') this.applyStun(e, 1.6, 'СТАН');
          if (u.id === 'vespera') this.burns.push({ att: u, tgt: e, delay: 1, ticks: 4 });
          tot += this.applyDamage(u, e, u.atk * (u.id === 'vespera' ? 1.7 : 2.35), true);
        }
      });
      if (u.id === 'vespera') {
        const hl = Math.min(u.maxHp - u.hp, Math.round(tot * 0.4));
        u.hp = Math.min(u.maxHp, u.hp + hl);
        u.healDone += hl;
      }
    }

    this.ultBonus = 1;
    this.pushHud(true);
  }

  public triggerUltByIndex(index: number) {
    const allies = this.getAllies();
    const u = allies[index];
    if (u) this.triggerUlt(u.uid, null);
  }

  public castAllReadyUlts(): number {
    if (!this.active || this.paused) return 0;
    const ready = this.getAllies().filter(
      (u) => u.alive && u.revivingTimer <= 0 && u.energy >= 100 && u.stunTimer <= 0 && u.polyTimer <= 0
    );
    if (ready.length === 0) return 0;
    const starterSet = new Set<UnitId>(COMBO_PAIRS.map((p) => p.from));
    const ordered = [...ready].sort((a, b) => {
      const aStarter = starterSet.has(a.id) ? 0 : 1;
      const bStarter = starterSet.has(b.id) ? 0 : 1;
      return aStarter - bStarter;
    });
    for (const u of ordered) {
      this.triggerUlt(u.uid, null);
    }
    return ordered.length;
  }

  public castBattleSpell() {
    if (!this.active || this.paused || this.spellCd > 0) return;
    if (this.replayMode && !this.applyingReplay) return;
    if (!this.replayMode) {
      this.recordedEvents.push({ t: this.combatClock, frame: this.combatFrame, kind: 'spell' });
    }
    const sp = SPELL_MAP[this.prog.activeSpell] || BATTLE_SPELLS[0];
    this.spellCd = sp.cd;
    SFX.play('ult');
    this.shake = 6;
    const allies = this.getAllies().filter((u) => u.alive);
    const enemies = this.getEnemies().filter((u) => u.alive);

    if (sp.id === 'aegis') {
      allies.forEach((a) => {
        a.guardedUntil = this.timer - 3;
        a.shield += Math.round(a.maxHp * 0.26);
        this.addFloat(a.nx, a.ny, 'ЭГИДА', '#7dd3fc', 12);
      });
    } else if (sp.id === 'inspire') {
      this.inspireBuff = 5.0;
      allies.forEach((a) => this.addFloat(a.nx, a.ny, 'ВДОХНОВЕНИЕ', '#fde047', 12));
    } else if (sp.id === 'execute' && enemies.length) {
      const w = [...enemies].sort((a, b) => a.hp - b.hp)[0];
      this.vfx.push({
        type: 'ring',
        nx: w.nx,
        ny: w.ny,
        r: 8,
        maxR: 60,
        color: '#f43f5e',
        life: 0.35,
        maxLife: 0.35,
      });
      this.applyDamage(allies[0] || w, w, Math.round(w.maxHp * 0.22 + 400), true);
    } else if (sp.id === 'purify') {
      allies.forEach((a) => {
        a.stunTimer = 0;
        a.polyTimer = 0;
        const h = Math.round(a.maxHp * 0.2);
        a.hp = Math.min(a.maxHp, a.hp + h);
        a.healDone += h;
        this.addFloat(a.nx, a.ny, `+${h}`, '#4ade80', 12);
      });
    }
    this.pushHud(true);
  }

  public handleCanvasPointerDown(clientX: number, clientY: number) {
    if (!this.active || this.paused || this.aim.active) return;
    if (this.replayMode && !this.applyingReplay) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const dist = (u: CombatUnit) => {
      const vp = this.viewPoint(u.nx, u.ny);
      const headY = 52 * this.viewDepthScale(u.nx) * SIDE_UNIT_SCALE * (u.isBoss ? 1.48 : this.prog.format === 5 ? 0.82 : 1);
      return Math.hypot(vp.x - x, vp.y - headY - y);
    };

    const target = this.getEnemies()
      .filter((u) => u.alive && dist(u) < (canTapInterrupt(u) ? BOSS_TAP_RADIUS : 48))
      .sort((a, b) => dist(a) - dist(b))[0];

    if (!this.replayMode) {
      this.recordedEvents.push({ t: this.combatClock, frame: this.combatFrame, kind: 'tap', uid: target ? target.uid : '' });
    }

    if (target && canTapInterrupt(target)) {
      this.tapInterrupt(target);
      return;
    }

    if (!target) {
      if (this.focus) {
        this.focus = null;
        this.notice('Свободная атака');
        this.pushHud(true);
      }
      return;
    }

    this.focus = target === this.focus ? null : target;
    SFX.play('click');
    this.notice(this.focus ? `Цель · ${target.cfg.name}` : 'Свободная атака');
    this.pushHud(true);
  }

  /**
   * Тап по юниту в 3D-режиме: uid уже определён экранным пиком (Arena3D.pickUnit),
   * поэтому проекция 2D-сцены (viewPoint) здесь не используется.
   * Правила те же: босс в замахе — прерывание, враг — фокус, союзник/пусто — сброс фокуса.
   */
  public handleUnitTap(uid: string) {
    if (!this.active || this.paused || this.aim.active) return;
    if (this.replayMode && !this.applyingReplay) return;
    if (!this.replayMode) {
      this.recordedEvents.push({ t: this.combatClock, frame: this.combatFrame, kind: 'tap', uid });
    }
    const u = this.units.find((x) => x.uid === uid && x.alive);
    if (!u || u.team !== 'enemy') {
      if (this.focus) {
        this.focus = null;
        this.notice('Свободная атака');
        this.pushHud(true);
      }
      return;
    }
    if (canTapInterrupt(u)) {
      this.tapInterrupt(u);
      return;
    }
    this.focus = u === this.focus ? null : u;
    SFX.play('click');
    this.notice(this.focus ? `Цель · ${u.cfg.name}` : 'Свободная атака');
    this.pushHud(true);
  }

  public beginCardAim(uid: string) {
    if (!this.active || this.paused) return;
    if (this.replayMode && !this.applyingReplay) return;
    const u = this.units.find((x) => x.uid === uid);
    if (!u || !u.alive || u.revivingTimer > 0 || u.energy < 100 || u.stunTimer > 0 || u.polyTimer > 0) return;
    this.aim = {
      active: true,
      unit: u,
      moved: false,
      nx: u.nx,
      ny: Math.max(0.22, u.ny - 0.18),
      cancelHot: false,
    };
    this.pushHud(true);
  }

  public updateCardAim(clientX: number, clientY: number, cancelRect: DOMRect | null) {
    if (!this.aim.active || !this.aim.unit) return;
    const rect = this.canvas.getBoundingClientRect();
    const v = this.viewToNorm(clientX - rect.left, clientY - rect.top);
    this.aim.moved = true;
    this.aim.nx = Math.max(0.14, Math.min(0.86, v.nx));
    this.aim.ny = Math.max(0.16, Math.min(0.8, v.ny));
    const hot = Boolean(
      cancelRect &&
        clientX >= cancelRect.left - 18 &&
        clientX <= cancelRect.right + 18 &&
        clientY >= cancelRect.top - 18 &&
        clientY <= cancelRect.bottom + 18
    );
    if (hot !== this.aim.cancelHot) {
      this.aim.cancelHot = hot;
      this.pushHud(true);
    }
  }

  public endCardAim(cancelled = false) {
    if (!this.aim.active) return;
    const { unit, moved, cancelHot, nx, ny } = this.aim;
    this.aim.active = false;
    this.aim.unit = null;
    this.aim.cancelHot = false;
    if (!cancelled && !cancelHot && unit) {
      this.triggerUlt(unit.uid, moved ? { nx, ny } : null);
    }
    this.pushHud(true);
  }

  private onBossStartCast(u: CombatUnit) {
    if (u.id === 'tide') {
      const columns = [0, 1, 2].map(
        (col) => this.getAllies().filter((x) => x.alive && x.col === col).length
      );
      u.mass = Math.max(...columns);
      u.column = columns.indexOf(u.mass);
    }
  }

  private onBossCastImpact(u: CombatUnit) {
    let victims = this.getAllies().filter((a) => a.alive && a.revivingTimer <= 0);
    if (u.id === 'tide' && u.column !== undefined) {
      victims = victims.filter((a) => a.col === u.column);
    }
    const guarded = victims.some((a) => a.guardedUntil !== undefined && a.guardedUntil < this.timer);
    if (guarded) this.events.blocks++;
    else if (u.id === 'tide') this.events.wave = victims.length;
    else if (u.id === 'guardian') this.events.slam++;

    const power =
      u.id === 'tide'
        ? 2 + 2.7 * Math.max(0, (u.mass || 1) - 1)
        : u.id === 'owl'
          ? this.isOwlLinked()
            ? 5.8
            : 2.2
          : 5.6;

    for (const a of victims) {
      const isGuarded = a.guardedUntil !== undefined && a.guardedUntil < this.timer;
      this.applyDamage(u, a, u.atk * (isGuarded ? 1 : power), true);
      this.vfx.push({
        type: 'ring',
        nx: a.nx,
        ny: a.ny,
        r: 8,
        maxR: 54,
        color: u.id === 'tide' ? '#37bfea' : '#c261ac',
        life: 0.4,
        maxLife: 0.4,
      });
    }
    this.notice(guarded ? 'Эгида смягчила удар' : `${u.cfg.ultName} · задеты ${victims.length}`);
  }

  private checkTrialOutcome(): boolean | null {
    if (this.trial === 0) {
      if (this.interrupts > 0) return true;
      if (
        this.events.slam > 0 ||
        this.events.blocks > 0 ||
        !this.units.some((u) => u.isBoss && u.alive)
      ) {
        return false;
      }
    }
    if (this.trial === 1) {
      if (this.getAllies().some((u) => u.row === 2 && !u.alive)) return false;
      if (this.timer <= 0 || !this.getEnemies().some((u) => u.alive)) return true;
    }
    if (this.trial === 2 && !this.isOwlLinked()) {
      return true;
    }
    return null;
  }

  private finishBattle(win: boolean) {
    if (!this.active) return;
    // Звёзды считаем до stop() и до любых мутаций таймера/юнитов.
    const elapsedSec = Math.max(0, Math.round(this.duration - this.timer));
    const allyDeaths = this.getAllies().filter((u) => !u.alive && u.revivingTimer <= 0).length;
    const isCampaignBattle =
      !this.training &&
      !this.trialHeroId &&
      this.trial < 0 &&
      !this.labyrinthRoom &&
      !this.factionTower &&
      !this.towerFloor &&
      !this.worldBoss &&
      !this.leagueMatch &&
      this.legendBossIdx === null;
    const stars = isCampaignBattle ? battleStars({ win, allyDeaths, elapsedSec }) : undefined;
    this.stop();
    SFX.play(win ? 'victory' : 'defeat');
    const stage = this.runStage;
    const alliesSnap = this.getAllies()
      .map((u) => ({
        id: u.id,
        name: u.cfg.name,
        dmgDealt: u.dmgDealt,
        dmgTaken: u.dmgTaken,
        healDone: u.healDone,
        kills: u.kills,
      }))
      .sort((a, b) => b.dmgDealt - a.dmgDealt);

    const totalAllyDmg = alliesSnap.reduce((sum, u) => sum + u.dmgDealt, 0);
    const stageRewards = getStageRewards(stage);
    const isElite = this.eliteStageNum !== null;
    const diff = this.difficulty;
    let goldEarned = stageRewards.goldReward;
    let diamondsEarned = stageRewards.diamondReward;
    let scrollsEarned =
      !this.training && !this.leagueMatch && !this.trialHeroId && !isElite && win && stage % 4 === 0 ? 2 : 0;
    let shardsEarned: { heroId: PlayableHeroId; count: number } | undefined;

    if (this.legendBossIdx !== null) {
      // Босс-легенда (3.4): золото всегда, алмазы/свиток/осколки — только за первое прохождение.
      const ldef = LEGEND_BOSSES[this.legendBossIdx];
      const firstClear = !(this.prog.legendCleared ?? []).includes(this.legendBossIdx);
      goldEarned = ldef.gold;
      diamondsEarned = firstClear ? ldef.diamonds : 0;
      scrollsEarned = firstClear ? ldef.scrolls : 0;
      if (win && firstClear && ldef.shards > 0) {
        shardsEarned = { heroId: ldef.shardHeroId, count: ldef.shards };
      }
    } else if (diff) {
      // Сложность кампании: золото/алмазы ×1.5/×2, первая победа — бонусный сундук.
      const rw = getStageDifficultyRewards(stage, diff);
      goldEarned = rw.gold;
      diamondsEarned = rw.diamonds;
      scrollsEarned = win && stage % 4 === 0 ? 1 : 0;
      const clearedList = diff === 'night' ? this.prog.nightCleared ?? [] : this.prog.hardCleared ?? [];
      if (win && !clearedList.includes(stage)) {
        const first = getDifficultyFirstClearReward(stage, diff);
        diamondsEarned += first.diamonds;
        shardsEarned = { heroId: first.heroId, count: first.shards };
      }
    } else if (isElite && this.eliteStageNum !== null) {
      // Элита: первое прохождение даёт осколки/алмазы/двойное золото, повтор — золото этапа.
      const firstClear = !(this.prog.eliteCleared ?? []).includes(this.eliteStageNum);
      const rw = getEliteRewards(this.eliteStageNum, firstClear);
      goldEarned = rw.gold;
      diamondsEarned = rw.diamonds;
      scrollsEarned = 0;
      if (win && rw.shards > 0) {
        shardsEarned = { heroId: rw.shardHeroId, count: rw.shards };
      }
    } else if (this.trialHeroId) {
      goldEarned = 0;
      diamondsEarned = 0;
      scrollsEarned = 0;
    } else if (this.labyrinthRoom) {
      const rDef = getLabyrinthRoomDef(this.labyrinthRoom, this.prog, this.labyrinthBranch);
      goldEarned = rDef.goldReward;
      diamondsEarned = rDef.diamondReward;
      scrollsEarned = rDef.scrollReward;
    } else if (this.factionTower) {
      const fDef = getFactionTowerFloorDef(this.factionTower.faction, this.factionTower.floor);
      goldEarned = fDef.goldReward;
      diamondsEarned = fDef.diamondReward;
      scrollsEarned = fDef.scrollReward;
      if (win && fDef.shardReward) {
        shardsEarned = { ...fDef.shardReward };
      }
    } else if (this.towerFloor) {
      const tDef = getTowerFloorDef(this.towerFloor);
      goldEarned = tDef.goldReward;
      diamondsEarned = tDef.diamondReward;
      scrollsEarned = tDef.scrollReward;
    } else if (this.worldBoss) {
      goldEarned = Math.min(2500, 350 + Math.floor(totalAllyDmg / 85));
      diamondsEarned = Math.min(220, 45 + Math.floor(totalAllyDmg / 1800));
      scrollsEarned = 0;
    }

    const survivingHpPct: Partial<Record<PlayableHeroId, number>> = {};
    if (this.labyrinthRoom) {
      this.getAllies().forEach((u) => {
        survivingHpPct[u.id as PlayableHeroId] = u.alive
          ? Math.max(0.08, Math.min(1, u.hp / Math.max(1, u.maxHp)))
          : 0;
      });
    }

    const result: BattleResultData = {
      win,
      stage,
      training: this.training || Boolean(this.trialHeroId),
      trial: this.trial,
      practice: this.practice,
      towerFloor: this.towerFloor ?? undefined,
      factionTower: this.factionTower
        ? { faction: this.factionTower.faction, floor: this.factionTower.floor }
        : undefined,
      worldBoss: this.worldBoss || undefined,
      bossDamageDealt: this.worldBoss ? totalAllyDmg : undefined,
      labyrinthRoom: this.labyrinthRoom ?? undefined,
      eliteStage: this.eliteStageNum ?? undefined,
      legendBoss: this.legendBossIdx ?? undefined,
      legendFirstClear:
        this.legendBossIdx !== null && win
          ? !(this.prog.legendCleared ?? []).includes(this.legendBossIdx)
          : undefined,
      difficulty: diff ?? undefined,
      survivingHpPct: this.labyrinthRoom ? survivingHpPct : undefined,
      trialHeroId: this.trialHeroId ?? undefined,
      goldEarned,
      diamondsEarned,
      scrollsEarned,
      shardsEarned,
      interrupts: this.interrupts,
      stars,
      elapsedSec,
      allyDeaths,
      events: { ...this.events },
      timerLeft: this.timer,
      allies: alliesSnap,
      enemies: this.getEnemies().map((u) => ({
        id: u.id,
        name: u.cfg.name,
        dmgDealt: u.dmgDealt,
        healDone: u.healDone,
      })),
      leagueMatch: this.leagueMatch,
      isReplay: this.replayMode,
      replay:
        this.replayMode && this.replay
          ? this.replay
          : {
              seed: this.battleSeed,
              autoUlt: this.autoUlt,
              events: this.recordedEvents.map((e) => ({
                ...e,
                aimPt: e.aimPt ? { nx: e.aimPt.nx, ny: e.aimPt.ny } : e.aimPt,
              })),
            },
    };

    this.onBattleEnd(result);
  }

  private loop = (now: number) => {
    if (!this.active) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = Math.max(0, Math.min(0.05, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const elapsed = now / 1000;

    // 6.3: события реплея применяются на границе кадра — до slow-mo/hitstop,
    // ровно там же, где их применял живой ввод игрока между кадрами.
    if (!this.paused && !document.hidden) {
      this.combatFrame += 1;
      this.applyReplayEvents();
    }

    let dt = rawDt * this.speed;
    this.lastFrameDt = rawDt;
    if (this.slowmo > 0) {
      // Короткое slow-mo после ульты (0.5×): тикает по реальному времени.
      dt *= 0.5;
      this.slowmo = Math.max(0, this.slowmo - rawDt);
    }
    if (this.aim.active) dt = rawDt * 0.18;
    if (this.hitstop > 0) {
      this.hitstop -= rawDt;
      dt = 0;
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - rawDt * 28);
    if (this.announce) {
      this.announce.life -= rawDt;
      if (this.announce.life <= 0) this.announce = null;
    }

    if (!this.paused && !document.hidden) {
      this.updateCombat(dt, rawDt);
    }
    if (this.active && !this.paused) {
      this.render(elapsed);
      if (now - this.lastHudPush > 55) {
        this.pushHud(false);
        this.lastHudPush = now;
      }
    }
  };

  private applyReplayEvents() {
    if (!this.replay || !this.replayMode) return;
    // Событие записано на границе кадра K (после его механики) и должно примениться
    // в начале кадра K+1 — по целому номеру кадра, без плавающих секунд.
    while (this.replayCursor < this.replay.events.length) {
      const next = this.replay.events[this.replayCursor];
      const due = next.frame !== undefined ? next.frame < this.combatFrame : next.t < this.combatClock;
      if (!due) break;
      const ev = this.replay.events[this.replayCursor++];
      this.applyingReplay = true;
      if (ev.kind === 'ult' && ev.uid) this.triggerUlt(ev.uid, ev.aimPt ?? null);
      else if (ev.kind === 'spell') this.castBattleSpell();
      else if (ev.kind === 'tap') {
        if (ev.uid) this.handleUnitTap(ev.uid);
        else if (this.focus) {
          this.focus = null;
          this.pushHud(true);
        }
      }
      this.applyingReplay = false;
    }
  }

  private updateCombat(dt: number, rawDt: number) {
    this.combatClock += dt;
    const visualDt = dt || rawDt;
    // Поза удара НЕ ускоряется вместе с боем на 2x/3x: иначе вся анимация
    // сжималась до 100–150 мс и удар пропадал. При 2x — ×1.3, при 3x — ×1.6.
    const poseMul = this.speed <= 1 ? this.speed : 1 + (this.speed - 1) * 0.3;
    // Стоп-кадр попадания: пока идёт hitstop (dt = 0), поза удара и реакция цели
    // замирают, а VFX, пыль и тряска продолжают тикать по rawDt.
    const poseDt = this.hitstop > 0 ? 0 : rawDt * poseMul;
    this.timer = Math.max(0, this.timer - dt);

    if (this.volley && this.timer <= 87 && this.getEnemies().some((x) => x.alive)) {
      this.volley = false;
      const enemyAtt = this.getEnemies().find((x) => x.alive);
      if (enemyAtt) {
        for (const a of this.getAllies().filter((x) => x.col === 2 && x.alive)) {
          this.events.volley++;
          this.addFloat(a.nx, a.ny, 'ЗАЛП', '#ff9968', 15);
          this.applyDamage(enemyAtt, a, a.maxHp * 1.4, true);
        }
      }
    }

    // Удары ближнего боя из очереди: урон приходит в вершину замаха, а не в
    // начале анимации (STRIKE_DELAY от начала фазы).
    if (this.strikes.length > 0) {
      for (const s of this.strikes) {
        // Задержка удара идёт по часам позы: на 2x/3x урон приходит в тот же
        // кадр выпада, что и на 1x, а не раньше тела.
        s.delay -= poseDt;
        if (s.delay > 0) continue;
        if (s.att.alive && s.tgt.alive) {
          // Дугу удара спавнит applyDamage (единый путь для всех ближних).
          SFX.play('slash');
          this.applyDamage(s.att, s.tgt, s.att.atk, false);
        }
      }
      this.strikes = this.strikes.filter((s) => s.delay > 0);
    }

    this.burns = this.burns.filter((b) => {
      if (!b.tgt.alive) return false;
      b.delay -= dt;
      if (b.delay <= 0) {
        b.delay += 1;
        b.ticks--;
        this.applyDamage(b.att, b.tgt, b.att.atk * 0.58, true);
        this.addFloat(b.tgt.nx, b.tgt.ny, '☽', '#df90ff');
      }
      return b.ticks > 0;
    });

    this.tickStatuses();

    if (this.spellCd > 0) this.spellCd = Math.max(0, this.spellCd - dt);
    if (this.inspireBuff > 0) this.inspireBuff = Math.max(0, this.inspireBuff - dt);

    const kDecay = Math.exp(-rawDt * 9);
    for (const u of this.units) {
      if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - rawDt);
      if (Math.abs(u.hitTilt) > 0.005) u.hitTilt *= 0.84;
      if (u.atkPhase > 0) u.atkPhase = Math.max(0, u.atkPhase - poseDt);
      if (u.hitReact > 0) u.hitReact = Math.max(0, u.hitReact - poseDt);
      if (u.knockX !== 0) {
        u.knockX *= kDecay;
        if (Math.abs(u.knockX) < 1e-4) u.knockX = 0;
      }
      if (u.knockY !== 0) {
        u.knockY *= kDecay;
        if (Math.abs(u.knockY) < 1e-4) u.knockY = 0;
      }

      if (!u.alive) {
        if (u.deathTimer > 0) {
          u.deathTimer = Math.max(0, u.deathTimer - rawDt);
          u.z = Math.max(0, u.z + u.vz * rawDt);
          u.vz -= 520 * rawDt;
        }
        continue;
      }

      if (u.revivingTimer > 0) {
        u.engaged = false;
        u.revivingTimer -= dt;
        if (u.revivingTimer <= 0) {
          u.hp = Math.round(u.maxHp * (0.4 + u.itemTier * 0.06));
          u.shield = Math.round(u.maxHp * 0.2);
          this.vfx.push({
            type: 'ring',
            nx: u.nx,
            ny: u.ny,
            r: 8,
            maxR: 60,
            color: '#fef08a',
            life: 0.4,
            maxLife: 0.4,
          });
        }
        continue;
      }

      if (u.immortalTimer > 0) u.immortalTimer = Math.max(0, u.immortalTimer - dt);
      if (u.atkBuffTimer > 0) {
        u.atkBuffTimer = Math.max(0, u.atkBuffTimer - dt);
        if (u.atkBuffTimer <= 0) u.atkBuffMult = 1;
      }
      if (u.spdBuffTimer > 0) {
        u.spdBuffTimer = Math.max(0, u.spdBuffTimer - dt);
        if (u.spdBuffTimer <= 0) u.spdBuffMult = 1;
      }

      if (u.polyTimer > 0) {
        u.polyTimer -= dt;
        u.moving = false;
        continue;
      }

      if (u.itemId === 'bastion_shield') {
        u.athenaCd -= dt;
        if (u.athenaCd <= 0) {
          u.athenaCd = 12;
          u.shield = Math.max(u.shield, Math.round(u.maxHp * (0.22 + u.itemTier * 0.04)));
        }
      }

      // Ghost-полоса: потерянное ОЗ сливается плавно, как в ML.
      u.dispHp += (u.hp - u.dispHp) * Math.min(1, rawDt * 3.5);
      if (u.dispHp < u.hp) u.dispHp = u.hp;
      // Пыль из-под ног при беге: шаг читается без подскоков.
      if (u.alive && u.moving && u.z === 0 && this.rng() < rawDt * 5) {
        this.dust.push({
          x: u.nx * this.w + (this.rng() - 0.5) * 8,
          y: u.ny * this.h,
          vx: (this.rng() - 0.5) * 22,
          vy: -6 - this.rng() * 10,
          r: 1.4 + this.rng() * 1.6,
          life: 0.22 + this.rng() * 0.12,
          maxLife: 0.34,
        });
      }
      if (u.z > 0 || u.vz !== 0) {
        u.z += u.vz * dt;
        u.vz -= 640 * dt;
        if (u.z <= 0) {
          if (u.vz < -90 && u.alive) {
            // Пыль от приземления: вход и прыжки читаются физически.
            for (let i = 0; i < 4; i += 1) {
              this.dust.push({
                x: (u.nx + (this.rng() - 0.5) * 0.07) * this.w,
                y: (u.ny + (this.rng() - 0.5) * 0.02) * this.h,
                vx: (this.rng() - 0.5) * 50,
                vy: -18 - this.rng() * 26,
                r: 2 + this.rng() * 2.6,
                life: 0.34 + this.rng() * 0.16,
                maxLife: 0.5,
              });
            }
          }
          u.z = 0;
          u.vz = 0;
        }
      }

      if (u.stunTimer > 0) {
        u.stunTimer -= dt;
        u.moving = false;
        continue;
      }

      if (u.isBoss) {
        u.bossRage = Math.min(100, u.bossRage + dt * 11);
        if (u.bossCasting > 0) {
          u.bossCasting = Math.max(0, u.bossCasting - dt);
          if (u.bossCasting <= 0) {
            this.onBossCastImpact(u);
            SFX.play('boom');
            this.shake = 12;
            this.vfx.push({
              type: 'ring',
              nx: u.nx,
              ny: u.ny,
              r: 16,
              maxR: 150,
              color: '#fef08a',
              life: 0.5,
              maxLife: 0.5,
            });
          }
          continue;
        } else if (u.bossRage >= 100) {
          u.bossRage = 0;
          u.bossCasting = 3.0;
          this.onBossStartCast(u);
          this.addFloat(u.nx, u.ny, u.cfg.ultName, '#fef08a', 14);
          continue;
        }
      }

      if (
        !u.isBoss &&
        u.energy >= 100 &&
        this.mayAiCastUlt(u) &&
        (u.team === 'enemy' || (this.autoUlt && this.timer < this.duration - 1.4)) &&
        !this.aim.active
      ) {
        this.doTriggerUlt(u.uid, null, false);
      }

      const enemies = this.units.filter((x) => x.team !== u.team && x.alive && x.revivingTimer <= 0);
      if (!enemies.length) continue;

      if (u.cfg.assassin && !u.didDash) {
        u.didDash = true;
        const back = [...enemies].sort((a, b) => (u.team === 'ally' ? a.ny - b.ny : b.ny - a.ny))[0];
        if (back) {
          if (u.team === 'enemy' && back.row === 2) this.events.jump++;
          u.nx = back.nx;
          u.ny = back.ny + (u.team === 'ally' ? 0.06 : -0.06);
          this.vfx.push({
            type: 'ring',
            nx: u.nx,
            ny: u.ny,
            r: 6,
            maxR: 48,
            color: u.cfg.accent,
            life: 0.3,
            maxLife: 0.3,
          });
        }
      }

      u.skillCd -= dt;
      if (!u.isBoss && u.skillCd <= 0) {
        u.skillCd = 5.4 + this.rng() * 1.5;
        this.castAutoSkill(u);
      }

      // Ближники сначала разбираются с ближниками врага: без этого они
      // срывались в тыл к стрелкам (замер: karsten уходил в левый угол к
      // mirel, bramor шёл за ним — трое силуэтов в одном слоте, bbox-перекрытие
      // до 100%). Ассасины и приоритет лиги идут отдельными ветками.
      const tgt =
        u.team === 'ally' && this.focus && enemies.includes(this.focus)
          ? this.focus
          : this.getPriorityTarget(u, enemies) ||
            this.nearestEnemy(u, enemies);

      u.facing = tgt.nx >= u.nx ? 1 : -1;
      // Изотропная метрика: nx сжимается до масштаба ny, иначе ближний бой
      // «сходится» втрое ближе по X, чем по Y.
      const iso = isoVector(tgt.nx - u.nx, tgt.ny - u.ny);
      u.faceX = iso.ux;
      u.faceY = iso.uy;
      const dist = iso.len;
      const reach = effectiveRange(u.cfg.range);

      // Рендеру: к кому боец стоит вплотную (цель + в пределах досягаемости).
      u.tgtUid = tgt.uid;
      u.engaged = isMeleeRange(u.cfg.range) && dist <= reach * 1.2;

      if (dist > reach) {
        u.moving = true;
        const step = u.cfg.spd * dt;
        u.nx += (iso.ux * step) / ARENA_NX_TO_NY;
        u.ny += iso.uy * step;
        if (!this.prog.lite && this.rng() < 0.2) {
          this.dust.push({
            x: u.nx * this.w,
            y: u.ny * this.h,
            r: 3 + this.rng() * 4,
            life: 0.35,
            maxLife: 0.35,
          });
        }
      } else {
        u.moving = false;
        const staffMult = u.itemId === 'gilded_scepter' ? 1.3 + u.itemTier * 0.05 : 1.0;
        const buffSpd = u.spdBuffTimer > 0 ? u.spdBuffMult : 1.0;
        const aspdM = (u.team === 'ally' && this.inspireBuff > 0 ? 1.5 : 1.0) * staffMult * buffSpd;
        u.atkCd -= dt * aspdM;
        if (u.atkCd <= 0) {
          // ±8% разброса на цикл: иначе весь строй после первой атаки идёт
          // синхронной волной (замер: совпадающие atkPhase у 3+ юнитов).
          u.atkCd = effectiveAtkInt(u.cfg.atkInt) * (0.92 + this.rng() * 0.16);
          u.atkPhase = ATK_PHASE_DUR;
          if (!this.prog.lite) {
            // Пыль от толчка при старте выпада.
            this.dust.push({
              x: u.nx * this.w,
              y: u.ny * this.h,
              r: 4 + this.rng() * 3,
              life: 0.3,
              maxLife: 0.3,
            });
          }
          // Выпад — реальная доля зазора до цели, в нормированных единицах nx/ny.
          const lung = lungeLength(dist, u.cfg.range, reach);
          u.lungeX = (iso.ux * lung) / ARENA_NX_TO_NY;
          u.lungeY = iso.uy * lung;
          if (isMeleeRange(u.cfg.range)) {
            // Урон, дуга и звук — в вершину замаха (см. очередь strikes).
            this.strikes.push({ att: u, tgt, delay: STRIKE_DELAY, isCritAnim: false });
          } else {
            SFX.play('shoot');
            this.projs.push({
              x: u.nx * this.w,
              y: u.ny * this.h - 28,
              att: u,
              tgt,
              dmg: u.atk,
              color: u.cfg.accent,
              spd: 520,
              kind: projKindForRole(u.cfg.role),
            });
          }
        }
      }
    }

    // Soft unit separation within arena bounds
    for (let i = 0; i < this.units.length; i++) {
      const a = this.units[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.units.length; j++) {
        const b = this.units[j];
        if (!b.alive) continue;
        const minD = a.isBoss || b.isBoss ? SEPARATION_BOSS : a.team === b.team ? SEPARATION_ALLY : SEPARATION_OPPONENT;
        const sep = isoVector(b.nx - a.nx, b.ny - a.ny);
        if (sep.len < minD) {
          const p = (minD - sep.len) * 0.45;
          const pushX = (sep.ux * p) / ARENA_NX_TO_NY;
          const pushY = sep.uy * p;
          a.nx -= pushX;
          a.ny -= pushY;
          b.nx += pushX;
          b.ny += pushY;
        }
      }
      a.nx = Math.max(0.16, Math.min(0.84, a.nx));
      const upper = this.hasGuardian ? (a.isBoss ? 0.36 : 0.3) : 0.21;
      a.ny = Math.max(upper, Math.min(0.75, a.ny));
    }

    // Projectiles
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const p = this.projs[i];
      const tx = p.tgt.nx * this.w;
      const ty = p.tgt.ny * this.h - 26;
      const dist = Math.hypot(tx - p.x, ty - p.y);
      if (dist < 18) {
        if (p.tgt.alive) this.applyDamage(p.att, p.tgt, p.dmg, false);
        this.projs.splice(i, 1);
      } else {
        p.x += ((tx - p.x) / dist) * p.spd * dt;
        p.y += ((ty - p.y) / dist) * p.spd * dt;
      }
    }

    this.vfx = this.vfx.filter((v) => {
      v.life -= visualDt;
      if (v.type === 'spark' && v.x !== undefined && v.y !== undefined) {
        v.x += (v.vx || 0) * visualDt;
        v.y += (v.vy || 0) * visualDt;
      }
      return v.life > 0;
    });

    this.dust = this.dust.filter((d) => {
      d.life -= visualDt;
      d.y -= 10 * visualDt;
      d.x += (d.vx || 0) * visualDt;
      d.y += (d.vy || 0) * visualDt;
      return d.life > 0;
    });

    this.floats = this.floats.filter((f) => {
      f.life -= rawDt;
      f.y -= 32 * rawDt;
      return f.life > 0;
    });

    const trialOutcome = this.checkTrialOutcome();
    if (trialOutcome !== null) {
      this.finishBattle(trialOutcome);
      return;
    }

    const aliveA = this.getAllies().filter((u) => u.alive).length;
    const aliveE = this.getEnemies().filter((u) => u.alive).length;
    if (this.worldBoss) {
      if (aliveA === 0 || aliveE === 0 || this.timer <= 0) {
        this.finishBattle(true);
      }
    } else if (aliveE === 0) {
      this.finishBattle(true);
    } else if (aliveA === 0 || this.timer <= 0) {
      this.finishBattle(false);
    }
  }

  private getSignalState(): { text: string; warn: boolean } {
    const b = this.units.find((x) => x.isBoss && x.alive);
    let msg = this.timer > this.noticeUntil ? this.noticeText : '';

    if (b && b.bossCasting > 0) {
      const sec = `${b.bossCasting.toFixed(1)} с`;
      if (b.id === 'tide') {
        msg = `Волна ${['слева', 'в центре', 'справа'][b.column ?? 1]} · ${sec} · Щит!`;
      } else if (b.id === 'owl') {
        msg = `Затмение · ${sec} · Нужен щит!`;
      } else {
        msg = `Замах ${sec} · Тапни босса или оглуши`;
      }
    } else if (this.extraLink && this.timer > this.extraLink.until) {
      msg = `${HERO_DB[this.extraLink.to].name} · ${this.extraLink.name} · ${(
        this.timer - this.extraLink.until
      ).toFixed(1)} с`;
    } else if (this.isRayComboLive() && this.rayLink) {
      msg = `Стяжка! Луч Мирели · ${(this.timer - this.rayLink.end).toFixed(1)} с`;
    } else if (b?.id === 'owl' && this.isOwlLinked()) {
      msg = 'Щит Совы · выбери спутников';
    } else if (b?.id === 'tide' && !msg) {
      msg = 'Волна бьёт по плотному строю';
    } else if (this.volley) {
      msg = `Залп справа · ${Math.max(0, this.timer - 87).toFixed(1)} с`;
    } else if (!msg && this.trial === 1) {
      msg = `Защити тыл · ${Math.ceil(this.timer)} с`;
    } else if (!msg && this.trial === 2) {
      msg = `Устрани спутников · ${Math.ceil(this.timer)} с`;
    } else if (!msg) {
      if (this.focus?.alive) msg = `Цель · ${this.focus.cfg.name}`;
      else if (b) msg = b.id === 'guardian' ? 'Сбереги оглушение до замаха' : 'Подготовь щит';
      else if (this.runStage === 1 && !this.autoUlt) msg = 'Ульта копится · жми портрет с золотой рамкой';
      // Общая подсказка — только в первые 12 с боя: дальше она перекрывает арт
      // и мешает читать боевые сигналы (timers/boss/volley их перекрывают сами).
      else if (this.timer > this.duration - 12) msg = 'Коснись врага для фокуса · Потяни карту для прицела';
    }

    return { text: msg, warn: Boolean((b && b.bossCasting > 0) || this.volley) };
  }

  private pushHud(force: boolean) {
    if (!this.active && !force) return;
    const boss = this.units.find((u) => u.isBoss);
    const sig = this.getSignalState();
    const sp = SPELL_MAP[this.prog.activeSpell] || BATTLE_SPELLS[0];

    const snap: CombatHudSnapshot = {
      timer: this.timer,
      duration: this.duration,
      stageTitle: this.stageTitle,
      allyCrystals: this.getAllies().map((u) => u.alive),
      enemyCrystals: this.getEnemies().map((u) => u.alive),
      allyKills: this.getAllies().reduce((s, u) => s + u.kills, 0),
      enemyKills: this.getEnemies().reduce((s, u) => s + u.kills, 0),
      boss: boss
        ? {
            id: boss.id,
            name: boss.cfg.name,
            hpPct: Math.max(0, (boss.hp / boss.maxHp) * 100),
            ragePct: Math.min(100, boss.bossRage),
            castLabel:
              boss.bossCasting > 0
                ? boss.id === 'guardian'
                  ? 'ОГЛУШИ!'
                  : 'ЩИТ!'
                : boss.stunTimer > 0
                  ? 'ПРЕРВАНО'
                  : 'ЯРОСТЬ',
            casting: boss.bossCasting > 0,
          }
        : null,
      signalText: sig.text,
      signalWarn: sig.warn,
      spellCd: this.spellCd,
      spellMaxCd: sp.cd,
      cards: this.getAllies().map((u) => {
        const stunned = u.stunTimer > 0;
        const poly = u.polyTimer > 0;
        const ready = u.alive && u.revivingTimer <= 0 && u.energy >= 100 && !stunned && !poly;
        const linked =
          u.alive &&
          ((u.id === 'mirel' && this.isRayComboLive()) ||
            Boolean(this.extraLink && this.extraLink.to === u.id && this.timer > this.extraLink.until));
        return {
          uid: u.uid,
          id: u.id,
          name: u.cfg.name,
          hp: u.hp,
          maxHp: u.maxHp,
          energy: u.energy,
          alive: u.alive,
          stunned,
          poly,
          ready,
          linked,
          itemId: u.itemId,
          hasImmortality: u.hasImmortality,
          shieldPct: Math.min(100, Math.round((u.shield / Math.max(1, u.maxHp)) * 100)),
          immortalTimer: u.immortalTimer,
          atkBuffed: u.atkBuffTimer > 0 || this.inspireBuff > 0,
          blessed: Boolean(this.dailyBlessingLabel && isHeroBlessedToday(u.id)),
        };
      }),
      linkPair: this.getReadyPair(),
      linkTimerRatio:
        this.extraLink && this.timer > this.extraLink.until
          ? Math.max(0, Math.min(1, (this.timer - this.extraLink.until) / 3.2))
          : this.isRayComboLive() && this.rayLink
            ? Math.max(0, Math.min(1, (this.timer - this.rayLink.end) / 3.2))
            : 0,
      aimActive: this.aim.active,
      cancelHot: this.aim.cancelHot,
      lastCastUid: this.lastCastUid,
      lastCastSeq: this.lastCastSeq,
      comboBanner:
        this.comboBanner && this.timer > this.comboBanner.until
          ? {
              from: this.comboBanner.from,
              to: this.comboBanner.to,
              name: this.comboBanner.name,
              seq: this.comboBanner.seq,
            }
          : null,
      ultCutIn:
        this.ultCutIn && this.timer > this.ultCutIn.until
          ? {
              id: this.ultCutIn.id,
              name: this.ultCutIn.name,
              ultName: this.ultCutIn.ultName,
              accent: this.ultCutIn.accent,
              seq: this.ultCutIn.seq,
              perfect: Boolean(this.ultCutIn.perfect),
            }
          : null,
      enemyLineup: this.getEnemies()
        .slice(0, 9)
        .map((u) => ({ id: u.id, name: u.cfg.name, isBoss: u.isBoss })),
      announce: this.announce ? { text: this.announce.text, k: this.announce.life / this.announce.max } : null,
      worldBossDmg: this.worldBoss
        ? this.getAllies().reduce((sum, u) => sum + u.dmgDealt, 0)
        : undefined,
      worldBossPhase: this.worldBoss ? this.wbPhase : undefined,
      labyrinthRelics: this.labyrinthRoom ? [...this.labyrinthRelics] : undefined,
      dailyBlessingLabel: this.dailyBlessingLabel || undefined,
      killFeed: this.killFeed
        .slice()
        .map((e) => ({
          killer: e.killer,
          victim: e.victim,
          killerAlly: e.killerAlly,
          age: Math.max(0, this.combatClock - e.at),
        }))
        .filter((e) => e.age <= 4)
        .slice(-6),
      minimap: this.units
        .map((u) => ({
          nx: u.nx,
          ny: u.ny,
          hp: u.maxHp > 0 ? u.hp / u.maxHp : 0,
          team: u.team as 'ally' | 'enemy',
          alive: u.alive,
          ult: u.energy >= 100,
        })),
    };

    this.onHudUpdate(snap);
  }

  private getToken(u: CombatUnit, face: CanvasImageSource, color: string): HTMLCanvasElement {
    const key = `${u.id}_${u.team}`;
    const lite = Boolean(this.prog.lite);
    const entry = this.tokenCache.get(key);
    if (entry && entry.face === face && entry.lite === lite) return entry.tile;

    const tile = document.createElement('canvas');
    tile.width = tile.height = u.isBoss ? 192 : 128;
    const c = tile.getContext('2d')!;
    const d = tile.width / 72;
    c.setTransform(d, 0, 0, d, tile.width / 2, tile.height / 2);
    c.beginPath();
    c.arc(0, 0, 29, 0, Math.PI * 2);
    c.strokeStyle = color;
    c.lineWidth = 4;
    if (!lite) {
      c.shadowColor = color;
      c.shadowBlur = 4;
    }
    c.stroke();
    c.shadowBlur = 0;
    c.clip();
    c.imageSmoothingQuality = 'high';
    c.drawImage(face, -29, -29, 58, 58);
    c.strokeStyle = '#ffdf96';
    c.lineWidth = 2;
    c.stroke();
    this.tokenCache.set(key, { face, tile, lite });
    return tile;
  }

  private drawFallbackArena(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0f2938');
    g.addColorStop(0.4, '#1b495d');
    g.addColorStop(1, '#0d1f2a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const brGrad = ctx.createLinearGradient(0, h * 0.14, 0, h * 0.96);
    brGrad.addColorStop(0, '#364a63');
    brGrad.addColorStop(1, '#1c2b3c');
    ctx.fillStyle = brGrad;
    ctx.strokeStyle = '#e6b852';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.21, h * 0.14);
    ctx.lineTo(w * 0.79, h * 0.14);
    ctx.lineTo(w * 0.95, h * 0.96);
    ctx.lineTo(w * 0.05, h * 0.96);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.translate(w * 0.5, h * 0.46);
    ctx.strokeStyle = 'rgba(245, 205, 110, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.24, w * 0.13, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private render(elapsed: number) {
    // 3D-слой активен (CombatView поставил кадровый приёмник): он рисует кадр
    // сам, поэтому 2D-полотно не тратим. Если приёмник упал — снимаем его и
    // со следующего кадра возвращаемся к 2D.
    if (this.onFrame) {
      try {
        this.onFrame(this.getRenderState(), this.lastFrameDt);
      } catch {
        this.onFrame = null;
      }
      return;
    }
    const ctx = this.ctx;
    const w = this.w;
    const h = this.h;
    ctx.save();
    ctx.clearRect(0, 0, w + 1, h + 1);

    if (!this.prog.lite && this.shake > 0.2) {
      ctx.translate((this.rng() - 0.5) * this.shake * 0.35, (this.rng() - 0.5) * this.shake * 0.35);
    }

    // 1. Arena Backdrop
    const chapterIdx = getChapterIndex(this.runStage);
    const bgImg = ArtStore.getArenaImage(chapterIdx);
    if (bgImg) {
      const iw = bgImg instanceof HTMLImageElement ? bgImg.naturalWidth || bgImg.width : bgImg.width;
      const ih = bgImg instanceof HTMLImageElement ? bgImg.naturalHeight || bgImg.height : bgImg.height;
      const scale = Math.max(w / iw, h / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(bgImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
      // Subtle top/bottom vignette for HUD legibility
      const vig = ctx.createLinearGradient(0, 0, 0, h);
      vig.addColorStop(0, 'rgba(9, 25, 34, 0.42)');
      vig.addColorStop(0.18, 'rgba(9, 25, 34, 0)');
      vig.addColorStop(0.84, 'rgba(9, 25, 34, 0)');
      vig.addColorStop(1, 'rgba(9, 25, 34, 0.48)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    } else {
      this.drawFallbackArena(ctx, w, h);
    }

    // Floating petals/light motes
    if (!this.prog.lite && bgImg) {
      for (let i = 0; i < 22; i++) {
        const x = (i * 137.5 + 12 * Math.sin(elapsed + i)) % w;
        const y = h - ((i * 83 + elapsed * (7 + (i % 8))) % h);
        ctx.fillStyle = i % 2 ? 'rgba(255, 166, 188, 0.65)' : 'rgba(255, 251, 227, 0.78)';
        ctx.beginPath();
        ctx.ellipse(x, y, 2.8, 1.5, i + elapsed, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Stage 2 flank danger zone visual warning before volley lands
    if (this.volley) {
      ctx.save();
      ctx.fillStyle = `rgba(220, 56, 40, ${0.14 + Math.sin(elapsed * 10) * 0.06})`;
      ctx.strokeStyle = 'rgba(255, 152, 92, 0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      const vzA = this.viewPoint(0.62, 0.84);
      const vzB = this.viewPoint(0.86, 0.18);
      ctx.fillRect(vzA.x, vzA.y, vzB.x - vzA.x, vzB.y - vzA.y);
      ctx.strokeRect(vzA.x, vzA.y, vzB.x - vzA.x, vzB.y - vzA.y);
      ctx.restore();
    }

    // 2. Manual Ult Aim Telegraph
    if (this.aim.active && this.aim.unit) {
      const u = this.aim.unit;
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.26)';
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2.5;
      const aimFrom = this.viewPoint(u.nx, u.ny);
      const aimTo = this.viewPoint(this.aim.nx, this.aim.ny);
      if (u.cfg.ultType === 'line') {
        const ang = Math.atan2(aimTo.y - aimFrom.y, aimTo.x - aimFrom.x);
        const len = Math.max(160, Math.hypot(aimTo.x - aimFrom.x, aimTo.y - aimFrom.y) + 60);
        ctx.translate(aimFrom.x, aimFrom.y);
        ctx.rotate(ang);
        ctx.fillRect(0, -20, len, 40);
        ctx.strokeRect(0, -20, len, 40);
      } else {
        ctx.beginPath();
        const R = u.cfg.ultR * w * 0.95;
        ctx.ellipse(aimTo.x, aimTo.y, R, R * 0.68, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Foot Dust
    this.dust.forEach((d) => {
      const dp = this.viewPx(d.x, d.y);
      ctx.fillStyle = `rgba(226, 232, 240, ${(d.life / d.maxLife) * 0.45})`;
      ctx.beginPath();
      ctx.arc(dp.x, dp.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    });

    // 4. Depth-Sorted Units: в боковой сцене глубина — nx (нижние колонки поверх)
    [...this.units].sort((a, b) => a.nx - b.nx).forEach((u) => this.drawUnit(ctx, u, elapsed));

    // 5. Projectiles & Additive 2D VFX
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.projs.forEach((p) => {
      const pp = this.viewPx(p.x, p.y);
      const tp = this.viewPx(p.tgt.nx * this.w, p.tgt.ny * this.h - 26);
      const ang = Math.atan2(tp.y - pp.y, tp.x - pp.x);
      // Концы отрезка следа вдоль направления полёта: ax..bx (сзади → впереди).
      const along = (back: number, ahead: number) => ({
        ax: pp.x - Math.cos(ang) * back,
        ay: pp.y - Math.sin(ang) * back,
        bx: pp.x + Math.cos(ang) * ahead,
        by: pp.y + Math.sin(ang) * ahead,
      });
      // комета снаряда: светящийся хвост + ядро; форма зависит от kind (роль стрелка)
      const gr = p.kind === 'orb' ? 16 : 12;
      ctx.drawImage(glowSprite(p.color, gr), pp.x - gr, pp.y - gr, gr * 2, gr * 2);
      if (p.kind === 'arrow') {
        const l = along(22, 7);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(l.ax, l.ay);
        ctx.lineTo(l.bx, l.by);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(pp.x + Math.cos(ang) * 5, pp.y + Math.sin(ang) * 5, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'bolt') {
        const l = along(13, 5);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(l.ax, l.ay);
        ctx.lineTo(l.bx, l.by);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(pp.x, pp.y, 4.2, 2.6, ang, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    this.vfx.forEach((v) => {
      if (this.prog.lite && (v.type === 'spark' || v.type === 'slash')) return;
      const p = 1 - v.life / v.maxLife;
      ctx.globalAlpha = Math.max(0, 1 - p);

      if (v.type === 'crest' && v.x !== undefined && v.y !== undefined) {
        const cp = this.viewPx(v.x, v.y);
        ctx.save();
        ctx.translate(cp.x, cp.y - 30);
        ctx.fillStyle = v.color;
        ctx.strokeStyle = '#25445a';
        ctx.lineWidth = 3;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 19px serif';
        const cnt = this.prog.lite ? 1 : 5;
        for (let i = 0; i < cnt; i++) {
          const angle = (2 * Math.PI * i) / 5 + p - 0.5 * Math.PI;
          const rad = 28 + 28 * p;
          ctx.strokeText(v.symbol || '✦', Math.cos(angle) * rad, Math.sin(angle) * rad);
          ctx.fillText(v.symbol || '✦', Math.cos(angle) * rad, Math.sin(angle) * rad);
        }
        ctx.restore();
      } else if (v.type === 'ring' && v.nx !== undefined && v.ny !== undefined) {
        const rad = ((v.r || 10) + p * (v.maxR || 60)) * 1.25;
        const rp = this.viewPoint(v.nx, v.ny);
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, rad, rad * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (v.type === 'beam') {
        const b1 = this.viewPx(v.x1 || 0, v.y1 || 0);
        const b2 = this.viewPx(v.x2 || 0, v.y2 || 0);
        ctx.lineCap = 'round';
        // широкий полупрозрачный ореол + ядро
        ctx.strokeStyle = v.color;
        ctx.globalAlpha = Math.max(0, 0.35 * (1 - p));
        ctx.lineWidth = (v.width || 10) * 1.9 * (1 - p * 0.4);
        ctx.beginPath();
        ctx.moveTo(b1.x, b1.y);
        ctx.lineTo(b2.x, b2.y);
        ctx.stroke();
        ctx.globalAlpha = Math.max(0, 1 - p);
        ctx.lineWidth = (v.width || 10) * (1 - p * 0.4);
        ctx.beginPath();
        ctx.moveTo(b1.x, b1.y);
        ctx.lineTo(b2.x, b2.y);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = (v.width || 10) * 0.35;
        ctx.beginPath();
        ctx.moveTo(b1.x, b1.y);
        ctx.lineTo(b2.x, b2.y);
        ctx.stroke();
      } else if (v.type === 'hook') {
        const b1 = this.viewPx(v.x1 || 0, v.y1 || 0);
        const b2 = this.viewPx(v.x2 || 0, v.y2 || 0);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 4;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.moveTo(b1.x, b1.y);
        ctx.lineTo(b2.x, b2.y);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (v.type === 'slash' && v.x !== undefined && v.y !== undefined) {
        const sp = this.viewPx(v.x, v.y);
        ctx.save();
        ctx.translate(sp.x, sp.y);
        // Дуга «проезжает» по ходу жизни удара — читается как взмах, а не как
        // статичная скобка.
        ctx.rotate((v.ang || 0) + Math.PI / 2 + (p - 0.5) * 0.42);
        // Сочная дуга удара: широкий цветной ореол + светлая сердцевина.
        // Радиус/толщина масштабируются полем r (обычный удар 44, ульта 68).
        const rr = v.r || 44;
        const rk = rr / 44;
        ctx.lineCap = 'round';
        ctx.strokeStyle = v.color;
        ctx.globalAlpha = Math.max(0, 0.5 * (1 - p));
        ctx.lineWidth = 16 * rk;
        ctx.beginPath();
        ctx.arc(0, 0, rr, -1.15, 1.15);
        ctx.stroke();
        ctx.globalAlpha = Math.max(0, 1 - p);
        ctx.lineWidth = 8 * rk;
        ctx.beginPath();
        ctx.arc(0, 0, rr, -1.1, 1.1);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3 * rk;
        ctx.beginPath();
        ctx.arc(0, 0, rr, -0.95, 0.95);
        ctx.stroke();
        ctx.restore();
      } else if (v.type === 'cross' && v.x !== undefined && v.y !== undefined) {
        const xp = this.viewPx(v.x, v.y);
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(xp.x - 34, xp.y - 34);
        ctx.lineTo(xp.x + 34, xp.y + 34);
        ctx.moveTo(xp.x + 34, xp.y - 34);
        ctx.lineTo(xp.x - 34, xp.y + 34);
        ctx.stroke();
      } else if (v.type === 'lightning' && v.x !== undefined && v.y !== undefined) {
        const l1 = this.viewPx(v.x, 0);
        const l2 = this.viewPx(v.x, v.y);
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 6;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(l1.x, l1.y);
        ctx.lineTo((l1.x + l2.x) / 2 - 16, (l1.y + l2.y) / 2);
        ctx.lineTo((l1.x + l2.x) / 2 + 14, (l1.y + l2.y) / 2 + 12);
        ctx.lineTo(l2.x, l2.y);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      } else if (v.type === 'spark' && v.x !== undefined && v.y !== undefined) {
        // Искра-звезда: 6 разлетающихся лучей + белая сердцевина.
        const spk = this.viewPx(v.x, v.y);
        const k = Math.max(0, 1 - p);
        const R = 7 + 17 * (1 - k);
        ctx.save();
        ctx.translate(spk.x, spk.y);
        ctx.globalAlpha = Math.min(1, k * 1.7);
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 1.4 + 2.6 * k;
        ctx.lineCap = 'round';
        for (let i = 0; i < 6; i += 1) {
          const a = (i * Math.PI) / 3 + p * 0.9;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 4, Math.sin(a) * 4);
          ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R);
          ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 1.6 + 3.4 * k, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.globalAlpha = 1;
      }
    });
    ctx.restore();

    // 6. Floating Damage Numbers (с «попом» при появлении)
    this.floats.forEach((f) => {
      ctx.save();
      const lifeK = Math.max(0, Math.min(1, f.life / f.maxLife));
      ctx.globalAlpha = Math.min(1, lifeK * 1.5);
      const pop = (1 + 0.55 * Math.pow(Math.max(0, (lifeK - 0.72) / 0.28), 2)) * (f.crit ? 1.14 : 1);
      // Число всплывает над головой цели: viewPx(f.x, f.y + 46) возвращает
      // точку юнита (addFloat отнимал 46px «вверх» в старой оси), поднимаем
      // на высоту чиби-фигурки.
      const fp = this.viewPx(f.x, f.y + 46);
      // Высота всплытия привязана к масштабу фигурки и полосе ОЗ: при
      // уменьшенном строе фиксированные 188 px улетали под потолок экрана.
      const fsc = this.viewDepthScale(this.viewToNorm(fp.x, fp.y).nx) * SIDE_UNIT_SCALE;
      ctx.translate(fp.x, fp.y - (98 * fsc + 24) - (1 - lifeK) * (f.crit ? 28 : 20));
      ctx.scale(pop, pop);
      ctx.font = `800 ${f.size}px 'Plus Jakarta Sans', sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = f.crit ? 4 : 3.2;
      ctx.strokeStyle = f.crit ? '#3b1d02' : '#06101c';
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    });

    ctx.restore();

    // Анонс-баннер (ML-стиль): крупный текст с попом и затуханием.
    if (this.announce) {
      const an = this.announce;
      const k = an.life / an.max;
      const inK = Math.min(1, (an.max - an.life) / 0.18);
      ctx.save();
      ctx.globalAlpha = Math.min(1, k * 2.2);
      const scale = 0.82 + 0.18 * inK + 0.06 * Math.sin(inK * Math.PI);
      ctx.translate(this.w / 2, this.h * 0.3);
      ctx.scale(scale, scale);
      ctx.font = "900 34px 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = 'center';
      ctx.lineWidth = 6;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#160b2e';
      ctx.strokeText(an.text, 0, 0);
      const grd = ctx.createLinearGradient(0, -26, 0, 10);
      grd.addColorStop(0, '#fde047');
      grd.addColorStop(1, '#f97316');
      ctx.fillStyle = grd;
      ctx.fillText(an.text, 0, 0);
      ctx.restore();
    }
  }

  private drawUnit(ctx: CanvasRenderingContext2D, u: CombatUnit, elapsed: number) {
    if (!u.alive && u.deathTimer <= 0) return;
    const lp = lungeProfile(u.atkPhase);
    const vp = this.viewPoint(u.nx + u.lungeX * lp + u.knockX, u.ny + u.lungeY * lp + u.knockY);
    const x = vp.x;
    const y = vp.y;
    const sc = this.viewDepthScale(u.nx) * SIDE_UNIT_SCALE * (u.isBoss ? 1.48 : this.prog.format === 5 ? 0.84 : 1);
    // В боковой сцене герой смотрит на врага: вправо, если цель правее (ny меньше).
    const dirX: 1 | -1 = (u.faceY ?? (u.team === 'ally' ? -1 : 1)) < 0 ? 1 : -1;

    ctx.save();
    ctx.translate(x, y);

    if (u.alive) {
      const shSc = Math.max(0.45, 1 - u.z / 180);
      // мягкая контактная тень
      const sh = unitShadowSprite();
      ctx.drawImage(sh, -32 * sc * shSc, 2 - 12 * sc * shSc, 64 * sc * shSc, 24 * sc * shSc);

      // командный обод — тонкий и полупрозрачный, чтобы не мусорить под ногами
      ctx.strokeStyle = u.team === 'ally' ? '#38bdf8' : '#f43f5e';
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      ctx.ellipse(0, 2, 27 * sc, 11 * sc, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    if (u.revivingTimer > 0) {
      const p = 1 + Math.sin(elapsed * 12) * 0.1;
      ctx.fillStyle = 'rgba(254, 240, 138, 0.38)';
      ctx.strokeStyle = '#fff6c8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, -34 * sc, 20 * sc * p, 32 * sc * p, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (u.alive && u.polyTimer > 0) {
      const hop = Math.abs(Math.sin(elapsed * 12)) * 14;
      ctx.save();
      ctx.translate(0, -hop - u.z);
      ctx.fillStyle = '#f472b6';
      ctx.strokeStyle = '#831843';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -16 * sc, 15 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-10 * sc, -30 * sc, 5 * sc, 10 * sc, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(10 * sc, -30 * sc, 5 * sc, 10 * sc, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.restore();
      return;
    }

    let bobY = 0;
    let sx = 1;
    let sy = 1;
    let rot = u.hitTilt;
    let atkAp = -1;

    if (!u.alive) {
      const dp = 1 - u.deathTimer / 0.65;
      ctx.globalAlpha = Math.max(0, 1 - dp);
      rot = (dirX > 0 ? -1 : 1) * dp * 1.45;
    } else if (u.moving) {
      // Спокойный бег: небольшой подскок + наклон вперёд (раньше 11 px при
      // 13 рад/с читалось как дрожь «туда-сюда»).
      const hop = Math.abs(Math.sin(elapsed * 10 + u.nx * 10));
      bobY = -hop * 6.5;
      sx = 1 + (0.5 - hop) * 0.05;
      sy = 1 - (0.5 - hop) * 0.05;
      rot += dirX * 0.1;
    } else {
      const br = Math.sin(elapsed * 4 + u.nx * 8);
      if (u.cfg.levitate) bobY = -10 + br * 5;
      else {
        // Дыхание: медленный маленький подъём, без подскоков.
        const bounce = Math.abs(Math.sin(elapsed * 2.6 + u.nx * 9));
        bobY = -bounce * 2.5;
        sx = 1 - br * 0.025;
        sy = 1 + br * 0.03;
      }
    }

    if (u.atkPhase > 0) {
      // Четыре фазы удара (ap: 0 — начало замаха, 1 — конец): замах с приседом,
      // рывок с растяжением, проводка с инерцией, возврат в стойку. Читается
      // как «махнул оружием», а не как лёгкий наклон.
      const ap = 1 - u.atkPhase / ATK_PHASE_DUR;
      atkAp = ap;
      if (ap < 0.3) {
        // Замах: корпус назад, присед, сжатие — «натягивается пружина».
        const k = ap / 0.3;
        rot -= dirX * 0.46 * k;
        sx = 1 - 0.14 * k;
        sy = 1 + 0.11 * k;
        bobY += 4 * k;
      } else if (ap < 0.46) {
        // Рывок: сильный наклон вперёд, растяжение силуэта, прыжок к цели.
        const k = (ap - 0.3) / 0.16;
        rot += dirX * 0.54 * k;
        sx = 0.86 + 0.46 * k;
        sy = 1.11 - 0.27 * k;
        bobY -= 8 * k;
      } else if (ap < 0.8) {
        // Проводка: инерция ведёт корпус дальше, потом выравнивает.
        const k = (ap - 0.46) / 0.34;
        rot += dirX * (0.54 + 0.1 * k) * (1 - k * 0.55);
        sx = 1.32 - 0.32 * k;
        sy = 0.84 + 0.16 * k;
        bobY -= 8 * (1 - k);
      } else {
        const k = (ap - 0.8) / 0.2;
        rot += dirX * 0.288 * (1 - k);
      }
    }

    if (u.hitReact > 0) {
      // Отдача в момент попадания: короткое сжатие + подскок, чтобы удар
      // «толкал» цель, а не просто перекрашивал её.
      const hk = Math.min(1, u.hitReact / HIT_REACT_DUR);
      sx *= 1 + 0.06 * hk;
      sy *= 1 - 0.07 * hk;
      bobY += 2 * hk;
    }

    const spr = ArtStore.getUnitSprite(u.id);
    const face = ArtStore.getUnitPortraitImage(u.id);
    const flipX = dirX * u.cfg.baseFacing < 0 ? -1 : 1;

    ctx.save();
    ctx.translate(0, -u.z + bobY);
    ctx.rotate(rot);
    ctx.scale(flipX * sx, sy);

    if (spr) {
      const targetH = 88 * sc;
      const targetW = targetH * (spr.width / spr.height);
      // Послеобраз рывка: три призрачных силуэта позади на фазе удара.
      if (atkAp >= 0.26 && atkAp < 0.7) {
        const g = 1 - (atkAp - 0.26) / 0.44;
        for (let gi = 1; gi <= 3; gi += 1) {
          ctx.globalAlpha = (0.3 - gi * 0.07) * g;
          ctx.drawImage(spr, -targetW / 2 - gi * 12, -targetH + 6, targetW, targetH);
        }
        ctx.globalAlpha = 1;
      }
      ctx.drawImage(spr, -targetW / 2, -targetH + 6, targetW, targetH);
      if (u.hitFlash > 0) {
        // Белая вспышка без ctx.filter (он медленный на мобильных GPU):
        // заранее посчитанный белый силуэт поверх спрайта.
        ctx.globalAlpha = Math.min(1, u.hitFlash / 0.12) * 0.9;
        ctx.drawImage(whiteSilhouette(spr), -targetW / 2, -targetH + 6, targetW, targetH);
        ctx.globalAlpha = 1;
      }
      // Готовая ультимейта: аддитивный пульс-контур (читается мгновенно).
      if (u.alive && u.energy >= 100) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.1 + 0.07 * Math.sin(elapsed * 6 + u.nx * 9);
        ctx.drawImage(whiteSilhouette(spr), -targetW / 2, -targetH + 6, targetW, targetH);
        ctx.restore();
      }
    } else if (face) {
      // Чиби-фигурка: портрет-голова + процедурное тело/оружие по роли.
      ctx.scale(flipX * sc, sc);
      ctx.translate(0, 4);
      const awTier = u.awakened ?? 0;
      const tile = getHeroTile({
        key: `${u.id}_${u.team}_${u.isBoss ? 'b' : 'n'}_${awTier}`,
        face,
        color: u.cfg.color,
        accent: u.cfg.accent,
        role: u.cfg.role,
        team: u.team,
        isBoss: u.isBoss,
        emblem: u.cfg.emblem,
        lite: Boolean(this.prog.lite),
        awakened: awTier,
      });
      const tileH = 108;
      const tileW = tileH * (tile.width / tile.height);
      ctx.drawImage(tile, -tileW / 2, -tileH, tileW, tileH);
      if (u.hitFlash > 0) {
        ctx.globalAlpha = Math.min(1, u.hitFlash / 0.12) * 0.9;
        ctx.drawImage(whiteSilhouette(tile), -tileW / 2, -tileH, tileW, tileH);
        ctx.globalAlpha = 1;
      }
    } else {
      const hSz = 68 * sc;
      ctx.fillStyle = u.hitFlash > 0 ? '#fca5a5' : u.cfg.color;
      ctx.strokeStyle = u.cfg.accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -hSz);
      ctx.lineTo(24 * sc, -hSz + 12 * sc);
      ctx.lineTo(20 * sc, -18 * sc);
      ctx.lineTo(0, -2);
      ctx.lineTo(-20 * sc, -18 * sc);
      ctx.lineTo(-24 * sc, -hSz + 12 * sc);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.scale(flipX, 1);
      ctx.font = `${Math.round(24 * sc)}px serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(u.cfg.emblem, 0, -hSz * 0.52);
    }
    ctx.restore();

    // Target focus reticle
    if (this.focus === u && u.alive) {
      ctx.save();
      ctx.strokeStyle = '#ff6b4a';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([9, 5]);
      ctx.shadowColor = '#ffed79';
      ctx.shadowBlur = 4;
      ctx.lineDashOffset = -elapsed * 26;
      ctx.beginPath();
      ctx.arc(0, (face && !spr ? -44 : -33) * sc, (face && !spr ? 42 : 36) * sc, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Tide Lord column wave telegraph under targeted allies
    if (
      u.alive &&
      u.team === 'ally' &&
      this.units.some((e) => e.id === 'tide' && e.bossCasting > 0 && e.column === u.col)
    ) {
      ctx.save();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 32 * sc, 12 * sc, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Boss cast progress ring
    if (u.alive && u.bossCasting > 0) {
      ctx.save();
      ctx.strokeStyle = '#ff9e5b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, -33 * sc, 38 * sc, -Math.PI / 2, Math.PI * (1.5 - (u.bossCasting * 2) / 3));
      ctx.stroke();
      if (canTapInterrupt({ isBoss: u.isBoss, bossCasting: u.bossCasting, alive: u.alive, id: u.id })) {
        ctx.fillStyle = '#ffd28a';
        ctx.font = `800 ${Math.round(13 * sc)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('ПРЕРВИ!', 0, -80 * sc);
      }
      ctx.restore();
    }

    // Saber orbiting plasma blades
    if (!this.prog.lite && u.alive && u.id === 'kairo') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 5; k++) {
        const a = elapsed * 4.5 + (k * Math.PI * 2) / 5;
        const ox = Math.cos(a) * 32 * sc;
        const oy = Math.sin(a) * 11 * sc - 32 * sc;
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.ellipse(ox, oy, 6 * sc, 2 * sc, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Argus glowing emerald-gold Immortality aura & sigil
    if (u.alive && u.immortalTimer > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pulse = 0.65 + Math.sin(elapsed * 12) * 0.35;
      ctx.strokeStyle = `rgba(52, 211, 153, ${pulse})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, -34 * sc - u.z, 38 * sc, 0, Math.PI * 2);
      ctx.stroke();
      // Fallen angel wing arcs
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-20 * sc, -38 * sc - u.z, 22 * sc, Math.PI * 0.65, Math.PI * 1.45);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(20 * sc, -38 * sc - u.z, 22 * sc, -Math.PI * 0.45, Math.PI * 0.35);
      ctx.stroke();
      ctx.restore();
    }

    // Angela Heartguard rose-gold tether beam to shielded carry
    if (u.alive && u.id === 'lumen' && u.linkedAllyUid) {
      const target = this.units.find((a) => a.uid === u.linkedAllyUid && a.alive && a !== u);
      if (target) {
        // В боковой сцене связь идёт по экранным координатам цели.
        const tvp = this.viewPoint(target.nx, target.ny);
        const dx = tvp.x - x;
        const dy = tvp.y - y;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(251, 182, 206, 0.72)';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([6, 4]);
        ctx.lineDashOffset = -elapsed * 32;
        ctx.beginPath();
        ctx.moveTo(0, -32 * sc - u.z);
        ctx.quadraticCurveTo(dx * 0.5, dy * 0.5 - 52, dx, dy - 30 * sc);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Miya moonlight speed aura crescents
    if (!this.prog.lite && u.alive && u.id === 'talia' && u.spdBuffTimer > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 3; k++) {
        const a = elapsed * 6.2 + (k * Math.PI * 2) / 3;
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, -34 * sc - u.z, 35 * sc, a, a + 0.75);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Lunox dual orbiting Order (gold) & Chaos (violet) orbs
    if (!this.prog.lite && u.alive && u.id === 'aevira') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const a = elapsed * 3.6;
      const ox = Math.cos(a) * 33 * sc;
      const oy = Math.sin(a) * 12 * sc - 34 * sc;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(ox, oy, 5.2 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c084fc';
      ctx.beginPath();
      ctx.arc(-ox, -oy - 68 * sc, 5.2 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Shield dome
    if (u.alive && u.shield > 0) {
      ctx.fillStyle = 'rgba(168, 85, 247, 0.16)';
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.7)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, -34 * sc - u.z, 34 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Stun stars
    if (u.alive && u.stunTimer > 0) {
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde047';
      ctx.fillText('✦ ✦ ✦', Math.sin(elapsed * 8) * 6, -86 * sc - u.z);
    }

    // Статус-иконки над головой (в ML читаются мгновенно): горение,
    // кровотечение, метка, обращение. Мелкие глифы в ряд.
    if (u.alive) {
      const icons: string[] = [];
      if (this.burns.some((b) => b.tgt === u)) icons.push('🔥');
      if (u.bleedStacks > 0) icons.push('🩸');
      if (u.markStacks > 0) icons.push('☯');
      if (u.polyTimer > 0) icons.push('🐸');
      if (icons.length > 0) {
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        icons.forEach((ic, i) => {
          ctx.fillText(ic, (i - (icons.length - 1) / 2) * 12, -74 * sc - u.z);
        });
        ctx.textBaseline = 'alphabetic';
      }
    }

    // World HP & Energy bar — скруглённая, с тёмной подложкой и запасом
    if (u.alive && !u.isBoss) {
      const bw = this.prog.format === 5 ? 40 : 46;
      const bx = -bw / 2;
      // У чиби-фигурки (без загруженного спрайта) голова выше — полоса над ней.
      // Для спрайта 98: верх фигурки на 88*sc, полоса встаёт с зазором над головой.
      const barLift = face && !spr ? 112 : this.prog.format === 5 ? 92 : 98;
      const by = -barLift * sc - u.z;
      rrect(ctx, bx - 1.5, by - 1.5, bw + 3, 12, 4);
      ctx.fillStyle = 'rgba(5, 12, 22, 0.88)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();
      const ratio = Math.max(0, Math.min(1, u.hp / u.maxHp));
      // Ghost потерянного ОЗ (ML-стиль): белая полоса, медленно стекающая.
      const gr0 = Math.min(1, u.dispHp / u.maxHp);
      if (gr0 > ratio + 0.004) {
        rrect(ctx, bx + bw * ratio, by, bw * (gr0 - ratio), 5, 2);
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fill();
      }
      if (ratio > 0.002) {
        const fw = Math.max(2, bw * ratio);
        rrect(ctx, bx, by, fw, 5, 2.5);
        ctx.fillStyle = u.team === 'ally' ? '#16a34a' : '#dc2626';
        ctx.fill();
        // Плоский блик сверху вместо градиента на каждый кадр (мобильный FPS).
        rrect(ctx, bx, by, fw, 2.4, 2);
        ctx.fillStyle = u.team === 'ally' ? '#86efac' : '#fca5a5';
        ctx.fill();
      }
      if (u.shield > 0) {
        const sg2 = Math.min(1, u.shield / u.maxHp);
        ctx.fillStyle = 'rgba(125, 211, 252, 0.95)';
        ctx.fillRect(bx, by - 3, bw * sg2, 2);
      }
      if (u.energy > 0.5) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.95)';
        ctx.fillRect(bx, by + 6.5, bw * Math.min(1, u.energy / 100), 2);
      }
      // Эмблема роли слева от полосы (3D-паритет: та же буква и цвет в 3D-спрайте).
      const rb = roleBadge(u.cfg.role);
      const ex = bx - 8.5;
      const ey = by + 2.5;
      ctx.beginPath();
      ctx.arc(ex, ey, 6.4, 0, Math.PI * 2);
      ctx.fillStyle = rb.color;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(5, 12, 22, 0.9)';
      ctx.stroke();
      drawRoleIcon(ctx, roleIcon(u.cfg.role), ex, ey + 0.5, 4.2);
    }

    ctx.restore();
  }
}
