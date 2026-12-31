import type { BattleReplay } from './rng.ts';
export type FactionId = 'light' | 'tech' | 'nature' | 'dark' | 'order' | 'chaos';
export type StandardFactionId = 'light' | 'tech' | 'nature' | 'dark';
export type HeroTier = 'SR' | 'SSR' | 'UR';
export type HeroRoleId = 'tank' | 'fighter' | 'assassin' | 'mage' | 'marksman' | 'support';

export interface MarketOffer {
  id: string;
  kind: 'shards' | 'scrolls' | 'gold';
  title: string;
  subtitle: string;
  heroId?: PlayableHeroId;
  amount: number;
  currency: 'gold' | 'diamonds';
  price: number;
  discountLabel?: string;
}

export interface DailyMarketState {
  dayKey: string;
  refreshCount: number;
  offers: MarketOffer[];
  purchasedIds: string[];
}

export type PlayableHeroId =
  | 'bramor'
  | 'mirel'
  | 'kairo'
  | 'aurel'
  | 'vespera'
  | 'dorgal'
  | 'garvin'
  | 'mirlo'
  | 'karsten'
  | 'zaria'
  | 'lumen'
  | 'talia'
  | 'maltheon'
  | 'aevira'
  | 'isolda'
  | 'ferren'
  | 'kaede'
  | 'morveyn'
  | 'erida'
  | 'torn'
  | 'kaine';

export type BossId = 'guardian' | 'tide' | 'owl';
export type UnitId = PlayableHeroId | BossId;
export type PortraitId = UnitId | 'drake';
export type ItemId =
  | 'ember_core'
  | 'bastion_shield'
  | 'twilight_edge'
  | 'blood_fangs'
  | 'astral_prism'
  | 'ironhide_cuirass'
  | 'gilded_scepter'
  | 'sovereign_plume';
export type BattleSpellId = 'aegis' | 'inspire' | 'execute' | 'purify';
export type HubScreen = 'home' | 'map' | 'heroes' | 'summon' | 'arena' | 'forge' | 'team' | 'more';

export type LabyrinthRelicId =
  | 'vamp_fang'
  | 'ember_wrath'
  | 'titan_aegis'
  | 'mana_spring'
  | 'eclipse_edge'
  | 'moon_blessing'
  | 'thunder_seal'
  | 'chrono_feather'
  | 'boss_bane'
  | 'guardian_heart';

export type LabyrinthEventKind = 'campfire' | 'merchant' | 'curse';

export interface LabyrinthRunState {
  room: number; // 1..7
  completed: boolean;
  clears: number;
  relics: LabyrinthRelicId[];
  pendingChoices: LabyrinthRelicId[];
  allyHpPct: Partial<Record<PlayableHeroId, number>>;
  healsLeft: number;
  branch?: 'standard' | 'elite';
  mercenaryId?: PlayableHeroId | null;
  mercenaryPool?: PlayableHeroId[];
  /** Комнаты-события (2 — костёр, 3 — торговец, 5 — проклятие), уже использованные в этом забеге. */
  eventsDone?: number[];
}

export type CampaignDifficulty = 'hard' | 'night';

export interface PreBattleContext {
  mode: 'campaign' | 'elite' | 'tower' | 'boss' | 'labyrinth' | 'faction_tower';
  /** Сложность кампании (героическая/кошмарная) — только для mode 'campaign'. */
  difficulty?: CampaignDifficulty;
  title: string;
  subtitle: string;
  stageNum?: number;
  towerFloor?: number;
  labyrinthRoom?: number;
  factionTowerFaction?: StandardFactionId;
  factionTowerFloor?: number;
  enemies: UnitId[];
  enemyLevel: number;
  enemyPower: number;
  enemyLayout: [number, number][];
  threats: string[];
  tip: string;
  modLabel?: string;
}

export interface HeroConfig {
  id: UnitId;
  name: string;
  role: string;
  faction: FactionId;
  /** Вторая фракция для гибрида (не получает бонуса контр-системы как защитник). */
  faction2?: FactionId;
  /** Тип урона: по умолчанию Маг/Поддержка → magic, остальные → phys. */
  dmgType?: 'phys' | 'magic';
  /** Магическая защита; по умолчанию defaultMdef(def). */
  mdef?: number;
  tier: HeroTier;
  baseFacing: 1 | -1;
  range: number;
  hp: number;
  atk: number;
  def: number;
  spd: number;
  atkInt: number;
  ultName: string;
  ultType: 'aoe' | 'line';
  ultR: number;
  color: string;
  accent: string;
  emblem: string;
  passiveName?: string;
  passiveDesc?: string;
  unlockShards?: number;
  assassin?: boolean;
  healer?: boolean;
  levitate?: boolean;
  isBoss?: boolean;
}

export interface OwnedHeroState {
  level: number;
  stars: number;
  item: ItemId | null;
  unlocked?: boolean;
  shards?: number;
  soulVessel?: number;
  /** Пробуждение (0..AWAKEN_MAX): +stats и золотая аура. */
  awakened?: number;
}

export interface SavedTeamPreset {
  format: 3 | 5;
  ids: PlayableHeroId[];
  layout: [number, number][];
}

export interface LeagueLogEntry {
  id: number;
  win: boolean;
  text: string;
}

export type LeagueSeasonStatus = 'active' | 'playoff' | 'promoted' | 'champion' | 'finished';

export interface LeagueSeasonState {
  seasonKey: number;
  /** Сыграно туров регулярного сезона (0..10). */
  tour: number;
  wins: number;
  losses: number;
  status: LeagueSeasonStatus;
  titleEarned?: string;
}

export interface LeagueProgress {
  log: LeagueLogEntry[];
  wins: number[];
  rounds: number[];
  order: 0 | 1 | 2;
  season?: LeagueSeasonState;
}

export type SummonBannerMode = 'ember' | 'faction' | 'wish' | 'sacred';
export type SummonRarity = 'standard' | 'radiant' | 'mythic';

export interface SummonPullResult {
  id: PlayableHeroId;
  rarity: SummonRarity;
  tier: HeroTier;
  isNewUnlock: boolean;
  starsBefore: number;
  starsAfter: number;
  starsGained: number;
  shardsGained: number;
  bonusGold: number;
  isPity: boolean;
}

export interface BattleHistoryEntry {
  ts: number;
  title: string;
  mode:
    | 'campaign'
    | 'elite'
    | 'league'
    | 'trial'
    | 'training'
    | 'tower'
    | 'boss'
    | 'labyrinth'
    | 'faction_tower';
  win: boolean;
  mvpId?: UnitId;
  mvpName?: string;
  totalDmg: number;
  combos: number;
}

export interface AccountStats {
  battles: number;
  wins: number;
  combosTriggered: number;
  bossInterrupts: number;
  discoveredCombos: string[];
  heroUsage: Partial<Record<PlayableHeroId, number>>;
}

export interface DailyQuestState {
  dayKey: string;
  battlesWon: number;
  summonsDone: number;
  upgradesOrCombos: number;
  claimed: [boolean, boolean, boolean];
}

export interface GameProgress {
  gold: number;
  diamonds: number;
  scrolls?: number;
  stage: number;
  format: 3 | 5;
  activeSpell: BattleSpellId;
  dockHigh: boolean;
  lastAfk: number;
  dailyBonus?: { lastClaimDay: string; streak: number };
  owned: Record<PlayableHeroId, OwnedHeroState>;
  squad: PlayableHeroId[];
  layouts?: Partial<Record<3 | 5, [number, number][]>>;
  plan?: 0 | 1 | 2;
  auto?: boolean;
  fast?: boolean;
  speedMode?: 1 | 2 | 3;
  muted?: boolean;
  lite?: boolean;
  /** Режим боя: 3D-арена (WebGL) или классический Canvas 2D. */
  renderMode?: '2d' | '3d';
  /** Вид боя: 'side' — новая 2D-сцена боком (по умолчанию), '3d' — 3D-арена. */
  battleView?: 'side' | '3d';
  /** Онбординг (5.1): 0 — карта, 1 — бой, 2 — герои, 3 — призыв, 4 — пройден. */
  tutorialStep?: number;
  /** 5.3: громкость звуковых эффектов 0..1 (общий усилитель, 1 — как раньше). */
  sfxVolume?: number;
  /** 5.3: тихий хаб — без кликов/экипировки/апгрейдов в меню, бой звучит как обычно. */
  quietHub?: boolean;
  medals?: [boolean, boolean, boolean];
  savedTeams?: Partial<Record<'A' | 'B', SavedTeamPreset>>;
  forkL?: 1 | 2;
  flagshipHero?: PlayableHeroId;
  summonPity?: number;
  sacredPity?: number;
  summonWish?: PlayableHeroId;
  summonFaction?: FactionId;
  freeSummonAt?: number;
  totalSummons?: number;
  resonanceEnabled?: boolean;
  itemTiers?: Partial<Record<ItemId, number>>;
  towerFloor?: number;
  worldBossBest?: number;
  worldBossClaimedTier?: number;
  achievementsClaimed?: string[];
  galleryClaimed?: PlayableHeroId[];
  emblems?: Partial<Record<HeroRoleId, number>>;
  autoPush?: boolean;
  labyrinth?: LabyrinthRunState;
  factionTowers?: Partial<Record<StandardFactionId, number>>;
  roadClaimed?: string[];
  chapterChestsClaimed?: number[];
  /** 4.4: сезоны лиги, за сундук которых награда уже забрана (seasonKey). */
  leagueChestsClaimed?: number[];
  /** Номера этапов кампании (1..MAX_CAMPAIGN_STAGE), чей элитный вариант пройден. */
  eliteCleared?: number[];
  /** Индексы побеждённых боссов-легенд (0..LEGEND_BOSSES.length-1). */
  legendCleared?: number[];
  /** Этапы, пройденные на героической сложности. */
  hardCleared?: number[];
  /** Этапы, пройденные на кошмарной сложности. */
  nightCleared?: number[];
  /**
   * Лучшие звёзды боя по ключу режима (см. battleStarKey): 'campaign:5',
   * 'hard:5', 'night:5', 'elite:5'. Значение 0..3.
   */
  battleStars?: Record<string, number>;
  /** Рекорд высоты Башни Зари (для бесконечной башни). */
  towerBest?: number;
  /** Титулы сезона (сохраняются при смене сезона). */
  titles?: string[];
  /** Лучший достигнутый ранг сезона (tier 0..5). */
  bestSeasonRank?: number;
  /** Сезон Пламени: прогресс текущего сезона. */
  season?: SeasonState;
  instantReward?: { dayKey: string; count: number };
  market?: DailyMarketState;
  stats?: AccountStats;
  history?: BattleHistoryEntry[];
  quests?: DailyQuestState;
  league?: LeagueProgress;
}

export interface SeasonState {
  key: number;
  gp: number;
  claimedFree: number[];
  claimedPremium: number[];
  premium: boolean;
  weekly: { weekKey: number; progress: Record<string, number>; claimed: string[] };
  missions: { progress: Record<string, number>; claimed: string[] };
  dailyGp: { dayKey: string; got: number };
  ranksClaimed: number[];
}

export interface SaveBackupEntry {
  id: string;
  ts: number;
  reason: string;
  stageLabel: string;
  towerFloor: number;
  power: number;
  progress: GameProgress;
}

export interface LeagueDraft {
  i: number;
  name: string;
  kind: 'duel' | 'cup' | 'week';
  style: string;
  weak: string;
  mine: PlayableHeroId[];
  order: 0 | 1 | 2;
  foeOrder: 0 | 1 | 2;
  enemy: PlayableHeroId[];
  layout: [number, number][];
  formation: [number, number][];
  change: string;
  open?: boolean;
  swapped?: boolean;
  events: { t: string; s: string; key: boolean }[];
  ray?: { targets: CombatUnit[]; end: number } | null;
  extra?: { from: UnitId; to: UnitId; name: string; until: number } | null;
  champion?: boolean;
  winner?: string;
}

export interface CombatUnit {
  uid: string;
  id: UnitId;
  cfg: HeroConfig;
  team: 'ally' | 'enemy';
  isBoss: boolean;
  col: number;
  row: number;
  nx: number;
  ny: number;
  facing: 1 | -1;
  hp: number;
  /** Отображаемое ОЗ для ghost-полосы урона (плавно сливает потерянное ОЗ). */
  dispHp: number;
  maxHp: number;
  atk: number;
  def: number;
  shield: number;
  athenaCd: number;
  itemId: ItemId | null;
  itemTier: number;
  soulVessel: number;
  /** Ступень пробуждения героя (0..3) — для ауры и бонусов. */
  awakened?: number;
  hasImmortality: boolean;
  revivingTimer: number;
  immortalTimer: number;
  argusPassiveUsed?: boolean;
  linkedAllyUid?: string;
  atkBuffTimer: number;
  atkBuffMult: number;
  spdBuffTimer: number;
  spdBuffMult: number;
  energy: number;
  energyRate: number;
  drain: number;
  alive: boolean;
  deathTimer: number;
  z: number;
  vz: number;
  stunTimer: number;
  polyTimer: number;
  hitFlash: number;
  hitTilt: number;
  atkCd: number;
  skillCd: number;
  atkPhase: number;
  /** Выпад атаки в нормализованных единицах nx/ny (пик — на кадре удара). */
  lungeX: number;
  lungeY: number;
  /** Отдача от попадания (норм. единицы nx/ny), гаснет за ~0.25 с. */
  knockX: number;
  knockY: number;
  /** Таймер реакции на удар (клип Hit_A). */
  hitReact: number;
  /** Направление на текущую цель в изотропной метрике (для разворота 3D-рига). */
  faceX: number;
  faceY: number;
  moving: boolean;
  didDash: boolean;
  bossRage: number;
  bossCasting: number;
  column?: number;
  mass?: number;
  guardedUntil?: number;
  holdL?: number;
  lastShieldFloat: number;
  dmgDealt: number;
  dmgTaken: number;
  healDone: number;
  kills: number;
  /** Магическая защита (щит от magic-урона). */
  mdef: number;
  /** Тип урона юнита: phys или magic. */
  dmgType: 'phys' | 'magic';
  /** Кровотечение Каэдэ: стаки, урон за стак, срок жизни и источник. */
  bleedStacks: number;
  bleedDmg: number;
  bleedUntil: number;
  bleedNextTick: number;
  bleedSrcId: string;
  /** Метка Эриды: стаки уязвимости и срок жизни. */
  markStacks: number;
  markUntil: number;
  /** Торн: время следующей регенерации. */
  tornRegenAt: number;
  /** Кейн: uid помеченной цели. */
  veilTargetId: string;
  /** uid текущей цели (рендер: к кому боец подходит вплотную). */
  tgtUid: string;
  /** Цель в пределах досягаемости (ближний бой) — рендер ставит бойца в контакт. */
  engaged: boolean;
}

export interface CombatEventsSummary {
  combo: number;
  slam: number;
  wave: number;
  jump: number;
  blocks: number;
  protected: number;
  volley: number;
  first: string;
  rear: number;
}

export interface CombatCardSnapshot {
  uid: string;
  id: UnitId;
  name: string;
  hp: number;
  maxHp: number;
  energy: number;
  alive: boolean;
  stunned: boolean;
  poly: boolean;
  ready: boolean;
  linked: boolean;
  itemId: ItemId | null;
  hasImmortality: boolean;
  shieldPct: number;
  immortalTimer: number;
  atkBuffed: boolean;
  blessed: boolean;
}

export interface CombatHudSnapshot {
  timer: number;
  duration: number;
  stageTitle: string;
  allyCrystals: boolean[];
  enemyCrystals: boolean[];
  /** Счёт убийств команд (ML-стиль, чип в центре HUD). */
  allyKills: number;
  enemyKills: number;
  boss: {
    id: UnitId;
    name: string;
    hpPct: number;
    ragePct: number;
    castLabel: string;
    casting: boolean;
  } | null;
  signalText: string;
  signalWarn: boolean;
  spellCd: number;
  spellMaxCd: number;
  cards: CombatCardSnapshot[];
  linkPair: [string, string] | null;
  linkTimerRatio: number;
  aimActive: boolean;
  cancelHot: boolean;
  lastCastUid: string | null;
  lastCastSeq: number;
  comboBanner: {
    from: UnitId;
    to: UnitId;
    name: string;
    seq: number;
  } | null;
  /** Баннер-анонс события боя («ПЕРВАЯ КРОВЬ»): текст + доля жизни k=life/max
   *  для попом-затухания. Бой всегда 3D-слой, 2D-путь движка с рисованием
   *  баннера не вызывается — оверлей живёт в DOM по этому полю. */
  announce?: { text: string; k: number } | null;
  /** Kill-фид: последние убийства (killer → victim); age в секундах для затухания
   *  (жизнь записи 4 с). Дает MOBA-читаемость событий без открывания логов. */
  killFeed?: { killer: string; victim: string; killerAlly: boolean; age: number }[];
  /** Юниты для миникарты: норм. позиция, доля HP, команда, жив, ульта готова (energy ≥ 100). */
  minimap?: { nx: number; ny: number; hp: number; team: 'ally' | 'enemy'; alive: boolean; ult: boolean }[];
  ultCutIn: {
    id: UnitId;
    name: string;
    ultName: string;
    accent: string;
    seq: number;
    /** «Идеальная ульта»: босс в телеграфе или цель <30% ОЗ (+30% урона). */
    perfect?: boolean;
  } | null;
  worldBossDmg?: number;
  /** Фаза мирового босса 0..3 (см. WORLD_BOSS_PHASES). */
  worldBossPhase?: number;
  /** Состав врагов (для заставки «VS» в начале боя). */
  enemyLineup?: { id: UnitId; name: string; isBoss: boolean }[];
  labyrinthRelics?: LabyrinthRelicId[];
  dailyBlessingLabel?: string;
}

/**
 * Конфиг запуска боя из оболочки. Раньше жил в legacy-движке
 * (archive/legacy-engine/engine.ts), теперь это общий тип моста с Blood.
 */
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
  /** Номер этапа кампании для обычного/усложнённого боя (если не текущий этап прогресса). */
  stage?: number;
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
  /** V07: настройки звука оболочки, передаваемые в Blood-бой. */
  sfxVolume?: number;
  musicEnabled?: boolean;
  /** 6.3: сид ГПСЧ боя (без него выбирается случайный; результат несёт его в replay). */
  seed?: number;
  /** 6.3: воспроизвести бой по записи (сид + ввод игрока) — «Повтор боя». */
  replay?: BattleReplay;
}

export interface BattleResultData {
  win: boolean;
  stage: number;
  training: boolean;
  trial: number;
  practice: number;
  towerFloor?: number;
  factionTower?: { faction: StandardFactionId; floor: number };
  worldBoss?: boolean;
  bossDamageDealt?: number;
  labyrinthRoom?: number;
  /** Номер этапа, чей элитный вариант играется (undefined — обычный бой). */
  eliteStage?: number;
  /** Индекс босса-легенды (3.4; undefined — обычный бой). */
  legendBoss?: number;
  /** Босс-легенда побеждён впервые (для бейджа «Новый титул» в результате). */
  legendFirstClear?: boolean;
  /** Сложность кампании (героическая/кошмарная). */
  difficulty?: CampaignDifficulty;
  /** 6.3: запись боя для «Повтора» (сид ГПСЧ + ввод игрока). */
  replay?: BattleReplay;
  /** 6.3: этот результат — просмотр реплея (награды/прогресс не начисляются). */
  isReplay?: boolean;
  survivingHpPct?: Partial<Record<PlayableHeroId, number>>;
  trialHeroId?: PlayableHeroId;
  goldEarned: number;
  diamondsEarned: number;
  scrollsEarned?: number;
  shardsEarned?: { heroId: PlayableHeroId; count: number };
  interrupts: number;
  /** Звёзды боя 0..3 (только бои кампании/сложностей/элиты; см. battleStars). */
  stars?: number;
  /** Длительность боя, сек (для подсказок по звёздам). */
  elapsedSec?: number;
  /** Сколько союзников осталось лежать на конец боя (для подсказок по звёздам). */
  allyDeaths?: number;
  /** V12: лучшее созвучие связок за бой (0..3). */
  maxComboChain?: number;
  /** V12: достигнутая фаза босса (0 — первая), если в бою был босс. */
  bossPhaseReached?: number;
  /** V12: очки Blood за бой. */
  score?: number;
  /** V12: итоговый строй отряда (0 вольный, 1 строй, 2 натиск). */
  orderMode?: number;
  /** V12: доля ОЗ союзников на конец боя (по всем режимам). */
  allyHpPct?: Partial<Record<PlayableHeroId, number>>;
  /** Разовый бонус GP за первое 3★ (проставляется при зачислении результата). */
  starBonus?: number;
  events: CombatEventsSummary;
  timerLeft: number;
  allies: {
    id: UnitId;
    name: string;
    dmgDealt: number;
    dmgTaken?: number;
    healDone: number;
    kills: number;
  }[];
  enemies: {
    id: UnitId;
    name: string;
    dmgDealt: number;
    healDone: number;
    /** V12: полученный врагом урон и добивания (для разбора боя). */
    dmgTaken?: number;
    kills?: number;
    alive?: boolean;
    isBoss?: boolean;
  }[];
  leagueMatch?: LeagueDraft | null;
  improvedHero?: PlayableHeroId;
}

export interface AssetSlotDef {
  key: string;
  file: string;
  label: string;
  cat: 'bg' | 'portrait' | 'sprite' | 'ui';
  kw: string[];
}
