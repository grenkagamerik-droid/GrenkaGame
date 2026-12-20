import type {
  AssetSlotDef,
  BattleResultData,
  BattleSpellId,
  DailyMarketState,
  FactionId,
  GameProgress,
  HeroConfig,
  HeroRoleId,
  ItemId,
  LabyrinthRelicId,
  LabyrinthRunState,
  LeagueDraft,
  LeagueProgress,
  MarketOffer,
  OwnedHeroState,
  PlayableHeroId,
  PreBattleContext,
  SaveBackupEntry,
  StandardFactionId,
  UnitId,
} from './types';
import {
  MAX_SAVE_BACKUPS,
  configureStorageKeys,
  readBackupsSync,
  readProgressSync,
  writeBackupsSync,
  writeProgressSync,
} from './storage.ts';
import { resolveDmgType } from './combatRules.ts';
import {
  CAMPAIGN_DIFFICULTY_GP_MULT,
  CAMPAIGN_DIFFICULTY_MULT,
  CAMPAIGN_DIFFICULTY_NAME,
  createDefaultSeasonState,
  getDifficultyEnemyLevelBonus,
  getStageDifficultyRewards,
  syncSeasonState,
} from './season.ts';
import type { CampaignDifficulty } from './season.ts';

export const MAX_CAMPAIGN_STAGE = 20;
export const MAX_CAMPAIGN_CHAPTERS = 5;
export const GALLERY_REWARD_DIAMONDS = 150;
export const STANDARD_FACTIONS: StandardFactionId[] = ['light', 'tech', 'nature', 'dark'];

export const SAVE_KEY = 'mlbb_mla_25d_save_v2';
export const SAVE_BACKUPS_KEY = 'mlbb_mla_25d_backups_v1';

// Слой хранения живёт в отдельном модуле и не знает про реальные ключи.
// Без этого вызова он писал бы в дефолтные 'grenka_progress'/'grenka_backups',
// и localStorage оставался бы пустым — прогресс читался бы только из IndexedDB.
configureStorageKeys(SAVE_KEY, SAVE_BACKUPS_KEY);

export const FACTIONS: Record<FactionId, { name: string; color: string; bonus: string }> = {
  light: { name: 'Свет', color: '#f5b841', bonus: '+20% ОЗ' },
  tech: { name: 'Технологии', color: '#38bdf8', bonus: '+20% АТК' },
  nature: { name: 'Стихии', color: '#2ec492', bonus: '+20% Энергии' },
  dark: { name: 'Тьма', color: '#f45d78', bonus: '+20% Вампиризм' },
  order: { name: 'Порядок', color: '#fbbf24', bonus: 'Джокер фракций · +12% Энергии' },
  chaos: { name: 'Хаос', color: '#c084fc', bonus: '+14% АТК и пробитие' },
};

const GUARDIAN_BASE: HeroConfig = {
  id: 'guardian',
  name: 'Небесный Страж',
  role: 'Босс',
  faction: 'light',
  tier: 'UR',
  baseFacing: -1,
  isBoss: true,
  range: 0.2,
  hp: 13500,
  atk: 350,
  def: 72,
  spd: 0.15,
  atkInt: 1.35,
  ultName: 'Небесная Кара',
  ultType: 'aoe',
  ultR: 0.3,
  color: '#b45309',
  accent: '#fef08a',
  emblem: '👑',
};

export const HERO_DB: Record<UnitId, HeroConfig> = {
  tigreal: {
    id: 'tigreal',
    name: 'Тигрил',
    role: 'Танк',
    faction: 'light',
    tier: 'SR',
    baseFacing: 1,
    range: 0.14,
    hp: 3850,
    atk: 215,
    def: 88,
    spd: 0.2,
    atkInt: 1.05,
    ultName: 'Имплозия',
    ultType: 'aoe',
    ultR: 0.24,
    color: '#1d4ed8',
    accent: '#fbbf24',
    emblem: '🛡️',
    passiveName: 'Несокрушимый щит',
    passiveDesc: 'Стягивает врагов в центр и оглушает их на 1,5 с.',
  },
  layla: {
    id: 'layla',
    name: 'Лейла',
    role: 'Стрелок',
    faction: 'tech',
    tier: 'SR',
    baseFacing: 1,
    range: 0.52,
    hp: 2200,
    atk: 340,
    def: 34,
    spd: 0.2,
    atkInt: 0.85,
    ultName: 'Разрушительный Луч',
    ultType: 'line',
    ultR: 0.14,
    color: '#2563eb',
    accent: '#7dd3fc',
    emblem: '💠',
    passiveName: 'Магическая пушка',
    passiveDesc: 'Чем дальше цель, тем выше урон пробивающего луча.',
  },
  saber: {
    id: 'saber',
    name: 'Сабер',
    role: 'Убийца',
    faction: 'tech',
    tier: 'SR',
    baseFacing: 1,
    assassin: true,
    range: 0.14,
    hp: 2500,
    atk: 350,
    def: 44,
    spd: 0.26,
    atkInt: 0.85,
    ultName: 'Тройной Удар',
    ultType: 'aoe',
    ultR: 0.18,
    color: '#0284c7',
    accent: '#38bdf8',
    emblem: '⚔️',
    passiveName: 'Орбитальные клинки',
    passiveDesc: 'Прыгает к дальнему врагу и подбрасывает его в воздух.',
  },
  estes: {
    id: 'estes',
    name: 'Эстес',
    role: 'Поддержка',
    faction: 'nature',
    tier: 'SSR',
    baseFacing: 1,
    healer: true,
    range: 0.46,
    hp: 2550,
    atk: 210,
    def: 48,
    spd: 0.19,
    atkInt: 0.95,
    ultName: 'Благословение Луны',
    ultType: 'aoe',
    ultR: 0.28,
    color: '#059669',
    accent: '#34d399',
    emblem: '🌙',
    passiveName: 'Лунная связь',
    passiveDesc: 'Непрерывно исцеляет самого раненого союзника и весь отряд.',
  },
  alice: {
    id: 'alice',
    name: 'Алиса',
    role: 'Маг',
    faction: 'dark',
    tier: 'SSR',
    baseFacing: -1,
    levitate: true,
    range: 0.42,
    hp: 2700,
    atk: 300,
    def: 50,
    spd: 0.2,
    atkInt: 0.95,
    ultName: 'Ода Крови',
    ultType: 'aoe',
    ultR: 0.25,
    color: '#7e22ce',
    accent: '#f43f5e',
    emblem: '🩸',
    passiveName: 'Жатва крови',
    passiveDesc: 'Вытягивает ОЗ из врагов по области и накладывает ожог крови.',
  },
  balmond: {
    id: 'balmond',
    name: 'Бальмонд',
    role: 'Боец',
    faction: 'dark',
    tier: 'SR',
    baseFacing: -1,
    range: 0.15,
    hp: 3750,
    atk: 245,
    def: 76,
    spd: 0.21,
    atkInt: 1.05,
    ultName: 'Смертельный Ответ',
    ultType: 'line',
    ultR: 0.18,
    color: '#b91c1c',
    accent: '#f97316',
    emblem: '🪓',
    passiveName: 'Жажда битвы',
    passiveDesc: 'Добивает раненых врагов и восстанавливает силы от ударов.',
  },
  franco: {
    id: 'franco',
    name: 'Франко',
    role: 'Танк',
    faction: 'light',
    tier: 'SR',
    baseFacing: 1,
    range: 0.14,
    hp: 4100,
    atk: 220,
    def: 84,
    spd: 0.19,
    atkInt: 1.1,
    ultName: 'Кровавая Охота',
    ultType: 'line',
    ultR: 0.16,
    color: '#0f766e',
    accent: '#5eead4',
    emblem: '⚓',
    passiveName: 'Железный крюк',
    passiveDesc: 'Подтягивает дальнюю цель и подавляет врага серией ударов.',
  },
  nana: {
    id: 'nana',
    name: 'Нана',
    role: 'Маг',
    faction: 'nature',
    tier: 'SR',
    baseFacing: 1,
    range: 0.44,
    hp: 2250,
    atk: 275,
    def: 38,
    spd: 0.2,
    atkInt: 0.95,
    ultName: 'Блиц Молины',
    ultType: 'aoe',
    ultR: 0.24,
    color: '#db2777',
    accent: '#f472b6',
    emblem: '🐾',
    passiveName: 'Проказа Молины',
    passiveDesc: 'Превращает врагов в пушистиков, срывая опасные атаки.',
  },
  alucard: {
    id: 'alucard',
    name: 'Алукард',
    role: 'Боец',
    faction: 'light',
    tier: 'SSR',
    baseFacing: 1,
    assassin: true,
    range: 0.14,
    hp: 2800,
    atk: 330,
    def: 48,
    spd: 0.25,
    atkInt: 0.88,
    ultName: 'Волна Раскола',
    ultType: 'line',
    ultR: 0.16,
    color: '#1e40af',
    accent: '#60a5fa',
    emblem: '🗡️',
    passiveName: 'Охотник на демонов',
    passiveDesc: 'Прорывается в тыл и лечится от нанесённого урона волной.',
  },
  eudora: {
    id: 'eudora',
    name: 'Эйдора',
    role: 'Маг',
    faction: 'nature',
    tier: 'SR',
    baseFacing: 1,
    range: 0.46,
    hp: 2150,
    atk: 355,
    def: 34,
    spd: 0.19,
    atkInt: 0.92,
    ultName: 'Гнев Грома',
    ultType: 'aoe',
    ultR: 0.23,
    color: '#4338ca',
    accent: '#a5b4fc',
    emblem: '⚡',
    passiveName: 'Сверхпроводник',
    passiveDesc: 'Наносит сокрушительный грозовой урон по оглушённым целям.',
  },
  // === 6 NEW ICONIC MLBB/MLA SUMMONABLE HEROES ===
  angela: {
    id: 'angela',
    name: 'Ангела',
    role: 'Поддержка',
    faction: 'tech',
    tier: 'SSR',
    unlockShards: 30,
    baseFacing: 1,
    healer: true,
    range: 0.48,
    hp: 2680,
    atk: 255,
    def: 52,
    spd: 0.2,
    atkInt: 0.9,
    ultName: 'Сердечная Стража',
    ultType: 'aoe',
    ultR: 0.28,
    color: '#0d9488',
    accent: '#fde047',
    emblem: '💛',
    passiveName: 'Кукла-хранитель',
    passiveDesc: 'Окутывает сильнейшего союзника мощным щитом (35% ОЗ) и усиливает его АТК на +30%.',
  },
  miya: {
    id: 'miya',
    name: 'Мия',
    role: 'Стрелок',
    faction: 'nature',
    tier: 'SSR',
    unlockShards: 30,
    baseFacing: 1,
    range: 0.54,
    hp: 2380,
    atk: 375,
    def: 38,
    spd: 0.21,
    atkInt: 0.76,
    ultName: 'Лунная Тень',
    ultType: 'aoe',
    ultR: 0.26,
    color: '#0369a1',
    accent: '#7dd3fc',
    emblem: '🏹',
    passiveName: 'Благословение Луны',
    passiveDesc: 'Сбрасывает контроль, ускоряет атаки на +40% и выпускает залп лунных стрел по группе.',
  },
  guinevere: {
    id: 'guinevere',
    name: 'Гвиневра',
    role: 'Боец',
    faction: 'light',
    tier: 'SSR',
    unlockShards: 30,
    baseFacing: 1,
    range: 0.16,
    hp: 3250,
    atk: 345,
    def: 62,
    spd: 0.24,
    atkInt: 0.88,
    ultName: 'Фиолетовый Реквием',
    ultType: 'aoe',
    ultR: 0.24,
    color: '#7c3aed',
    accent: '#e879f9',
    emblem: '✨',
    passiveName: 'Пространственный скачок',
    passiveDesc: 'Прыгает в центр врагов и подбрасывает всю группу в воздух серией импульсов.',
  },
  gusion: {
    id: 'gusion',
    name: 'Госсен',
    role: 'Убийца',
    faction: 'dark',
    tier: 'SSR',
    unlockShards: 30,
    baseFacing: 1,
    assassin: true,
    range: 0.15,
    hp: 2620,
    atk: 395,
    def: 46,
    spd: 0.28,
    atkInt: 0.78,
    ultName: 'Безумие Кинжалов',
    ultType: 'line',
    ultR: 0.2,
    color: '#0f172a',
    accent: '#22d3ee',
    emblem: '💠',
    passiveName: 'Веер клинков',
    passiveDesc: 'Бросает 5 магических кинжалов в тыл и притягивает их обратно сквозь всех врагов.',
  },
  argus: {
    id: 'argus',
    name: 'Аргус',
    role: 'Боец',
    faction: 'chaos',
    tier: 'UR',
    unlockShards: 40,
    baseFacing: 1,
    range: 0.15,
    hp: 3650,
    atk: 420,
    def: 72,
    spd: 0.23,
    atkInt: 0.82,
    ultName: 'Вечное Зло',
    ultType: 'aoe',
    ultR: 0.24,
    color: '#065f46',
    accent: '#34d399',
    emblem: '🪽',
    passiveName: 'Бессмертный ангел',
    passiveDesc: 'При смертельном ударе и в ульте становится бессмертным на 3,5 с и лечится от всего урона.',
  },
  lunox: {
    id: 'lunox',
    name: 'Люнокс',
    role: 'Маг',
    faction: 'order',
    tier: 'UR',
    unlockShards: 40,
    baseFacing: 1,
    levitate: true,
    range: 0.48,
    hp: 2950,
    atk: 430,
    def: 56,
    spd: 0.21,
    atkInt: 0.84,
    ultName: 'Порядок и Хаос',
    ultType: 'aoe',
    ultR: 0.28,
    color: '#581c87',
    accent: '#fde047',
    emblem: '☯️',
    passiveName: 'Равновесие миров',
    passiveDesc: 'Джокер фракций! Исцеляет команду Светом и сжигает врагов и боссов уроном от их макс. ОЗ.',
  },
  // === 5 NEW LEGENDS: kaede / morveyn / selesta / torn / veil ===
  kaede: {
    id: 'kaede',
    name: 'Каэдэ',
    role: 'Убийца',
    faction: 'chaos',
    faction2: 'dark',
    tier: 'SSR',
    unlockShards: 30,
    baseFacing: 1,
    assassin: true,
    range: 0.15,
    hp: 2580,
    atk: 415,
    def: 46,
    spd: 0.29,
    atkInt: 0.76,
    ultName: 'Багровый крест',
    ultType: 'line',
    ultR: 0.18,
    color: '#991b1b',
    accent: '#fca5a5',
    emblem: '🩸',
    dmgType: 'phys',
    passiveName: 'Кровавый след',
    passiveDesc:
      'Атаки и ульта накладывают кровотечение (35% АТК/с, 4 с, до 2 стаков). Цель, погибшая от кровотечения, лечит Каэдэ на 15% макс. ОЗ.',
  },
  morveyn: {
    id: 'morveyn',
    name: 'Морвейн',
    role: 'Боец',
    faction: 'dark',
    tier: 'SSR',
    unlockShards: 30,
    baseFacing: 1,
    range: 0.15,
    hp: 3350,
    atk: 360,
    def: 64,
    spd: 0.23,
    atkInt: 0.9,
    ultName: 'Жатва',
    ultType: 'aoe',
    ultR: 0.25,
    color: '#312e81',
    accent: '#a78bfa',
    emblem: '☠️',
    dmgType: 'phys',
    passiveName: 'Казнь',
    passiveDesc:
      'По врагам ниже 25% ОЗ +60% урона. «Жатва» бьёт на 50% сильнее по врагам ниже 30% ОЗ, а убийство ультой возвращает 30 энергии.',
  },
  selesta: {
    id: 'selesta',
    name: 'Селеста',
    role: 'Маг',
    faction: 'tech',
    tier: 'SSR',
    unlockShards: 30,
    baseFacing: 1,
    range: 0.46,
    hp: 2650,
    atk: 380,
    def: 44,
    spd: 0.2,
    atkInt: 0.88,
    ultName: 'Звёздный дождь',
    ultType: 'aoe',
    ultR: 0.27,
    color: '#0369a1',
    accent: '#fde68a',
    emblem: '✨',
    dmgType: 'magic',
    passiveName: 'Звёздная метка',
    passiveDesc: 'Ульта вешает метку: враг получает +18% урона 4 с; 3 метки — оглушение 0,8 с.',
  },
  torn: {
    id: 'torn',
    name: 'Торн',
    role: 'Танк',
    faction: 'nature',
    tier: 'SSR',
    unlockShards: 30,
    baseFacing: 1,
    range: 0.14,
    hp: 4300,
    atk: 205,
    def: 90,
    spd: 0.19,
    atkInt: 1.1,
    ultName: 'Пробуждение корней',
    ultType: 'aoe',
    ultR: 0.24,
    color: '#14532d',
    accent: '#fbbf24',
    emblem: '🌳',
    dmgType: 'phys',
    passiveName: 'Древесная кора',
    passiveDesc:
      'Пока ОЗ выше 50% — входящий урон −18%; ниже 50% — лечится на 6% макс. ОЗ раз в 3 с. Ульта оглушает врагов в круге на 1,4 с и даёт щит 25% макс. ОЗ.',
  },
  veil: {
    id: 'veil',
    name: 'Вейл',
    role: 'Стрелок',
    faction: 'light',
    tier: 'SSR',
    unlockShards: 30,
    baseFacing: 1,
    range: 0.52,
    hp: 2360,
    atk: 385,
    def: 38,
    spd: 0.21,
    atkInt: 0.78,
    ultName: 'Пристрел',
    ultType: 'line',
    ultR: 0.15,
    color: '#92400e',
    accent: '#fde68a',
    emblem: '🏹',
    dmgType: 'phys',
    passiveName: 'Метка охотника',
    passiveDesc:
      'Фокусирует самого раненого врага: +25% урона по нему и +8 энергии за попадание. Ульта — пробивающий выстрел по линии.',
  },
  guardian: GUARDIAN_BASE,
  tide: { ...GUARDIAN_BASE, id: 'tide', name: 'Хозяин прилива', ultName: 'Девятый вал' },
  owl: { ...GUARDIAN_BASE, id: 'owl', name: 'Хранительница ночи', ultName: 'Лунное затмение' },
};

export const STARTER_HERO_IDS: PlayableHeroId[] = [
  'tigreal',
  'layla',
  'saber',
  'estes',
  'alice',
  'balmond',
  'franco',
  'nana',
  'alucard',
  'eudora',
];

export const LEGEND_HERO_IDS: PlayableHeroId[] = [
  'angela',
  'miya',
  'guinevere',
  'gusion',
  'argus',
  'lunox',
  'kaede',
  'morveyn',
  'selesta',
  'torn',
  'veil',
];

/** SSR-легенды (всё, что не UR) — единый пул для призыва и рынка. */
export const SSR_LEGEND_IDS: PlayableHeroId[] = LEGEND_HERO_IDS.filter(
  (id) => HERO_DB[id].tier === 'SSR'
);

/** Пятеро новых легенд волны: на карточке и в деталях им показывается бейдж «Новинка». */
export const NEW_HERO_IDS: PlayableHeroId[] = ['kaede', 'morveyn', 'selesta', 'torn', 'veil'];

export const PLAYABLE_IDS: PlayableHeroId[] = [...STARTER_HERO_IDS, ...LEGEND_HERO_IDS];

/** Все фракции героя: основная + вторая у гибрида (Каэдэ: chaos + dark), без дублей. */
export function getHeroFactions(id: UnitId): FactionId[] {
  const h = HERO_DB[id];
  if (!h) return [];
  return h.faction2 && h.faction2 !== h.faction ? [h.faction, h.faction2] : [h.faction];
}

/** Тип урона героя: dmgType, иначе Маг/Поддержка → magic, остальные → phys. */
export function getHeroDmgType(id: UnitId): 'phys' | 'magic' {
  const h = HERO_DB[id];
  if (!h) return 'phys';
  return resolveDmgType(h);
}

export const MLBB_ITEMS: { id: ItemId; name: string; desc: string; forgeBonus: string }[] = [
  {
    id: 'immortality',
    name: 'Бессмертие',
    desc: 'Воскрешает 1 раз за бой в золотом коконе (40% ОЗ)',
    forgeBonus: '+6% ОЗ при воскрешении и +4% к ОЗ за ур. заточки',
  },
  {
    id: 'athena',
    name: 'Щит Афины',
    desc: 'Фиолетовый купол щита (22% ОЗ) каждые 12 сек',
    forgeBonus: '+4% прочности купола и +4% защиты за ур. заточки',
  },
  {
    id: 'bod',
    name: 'Клинок Отчаяния',
    desc: '+30% АТК и добивание целей ниже 50% ОЗ',
    forgeBonus: '+5% к бонусу атаки за каждый уровень заточки',
  },
  {
    id: 'haas',
    name: 'Когти Хааса',
    desc: '+25% вампиризма от нанесённого урона',
    forgeBonus: '+4% вампиризма и +3% АТК за ур. заточки',
  },
  {
    id: 'crystal',
    name: 'Священный Кристалл',
    desc: '+30% урона ультимейта и +20% энергии',
    forgeBonus: '+6% к урону ультимейта за ур. заточки',
  },
  {
    id: 'brute_force',
    name: 'Кираса Грубой Силы',
    desc: '+25% ОЗ и отражение 20% урона в ближнем бою',
    forgeBonus: '+5% к здоровью и отражению за ур. заточки',
  },
  {
    id: 'golden_staff',
    name: 'Золотой Посох',
    desc: '+30% скорости атаки и +25% ускорения энергии',
    forgeBonus: '+5% скорости атаки и +3% АТК за ур. заточки',
  },
  {
    id: 'queens_wings',
    name: 'Крылья Королевы',
    desc: 'Ниже 45% ОЗ: −35% входящего урона и +30% вампиризма',
    forgeBonus: '+4% снижения урона и +4% ОЗ за ур. заточки',
  },
];

export const ITEM_MAP = Object.fromEntries(MLBB_ITEMS.map((i) => [i.id, i])) as Record<
  ItemId,
  (typeof MLBB_ITEMS)[number]
>;

export const ITEM_GLYPHS: Record<ItemId, { icon: string; short: string }> = {
  immortality: { icon: '∞', short: 'Бессм.' },
  athena: { icon: '🛡', short: 'Афина' },
  bod: { icon: '⚔', short: 'Клинок' },
  haas: { icon: '🩸', short: 'Когти' },
  crystal: { icon: '💎', short: 'Крист.' },
  brute_force: { icon: '⛨', short: 'Кираса' },
  golden_staff: { icon: '⚡', short: 'Посох' },
  queens_wings: { icon: '🪽', short: 'Крылья' },
};

export const MAX_ITEM_TIER = 5;
export const MAX_SOUL_VESSEL = 20;

export function getItemTier(prog: GameProgress, itemId: ItemId | null): number {
  if (!itemId) return 0;
  return Math.min(MAX_ITEM_TIER, Math.max(0, prog.itemTiers?.[itemId] ?? 0));
}

export function getItemUpgradeCost(currentTier: number): number {
  const costs = [450, 950, 1650, 2600, 3900];
  return costs[Math.min(costs.length - 1, Math.max(0, currentTier))] ?? 3900;
}

export function getSoulVesselCost(currentLvl: number): number {
  return 260 + currentLvl * 210;
}

// === ПРОБУЖДЕНИЕ ГЕРОЯ (AWAKENING) ===
// Три ступени после 3★: +8% ко всем статам и +6% урона ультимейта за ступень,
// золотая аура в бою. Требования растут по уровню и цене (см. docs/BALANCE.md).
export const AWAKEN_MAX = 3;
export const AWAKEN_STAT_PER_TIER = 0.08;
export const AWAKEN_ULT_PER_TIER = 0.06;
export const AWAKEN_MIN_STARS = 3;
/** Минимальный уровень героя для ступени 1/2/3 (индекс = ступень). */
export const AWAKEN_TIER_LEVEL_REQ = [0, 20, 40, 60] as const;
/** Цена в золоте для ступени 1/2/3. */
export const AWAKEN_TIER_GOLD_COST = [0, 12000, 24000, 40000] as const;
/** Цена в осколках героя для ступени 1/2/3. */
export const AWAKEN_TIER_SHARD_COST = [0, 15, 30, 50] as const;

export function clampAwakenTier(tier: unknown): number {
  const n = Math.floor(Number(tier ?? 0));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(AWAKEN_MAX, n);
}

export function getAwakenedTier(own: Pick<OwnedHeroState, 'awakened'> | undefined): number {
  return clampAwakenTier(own?.awakened);
}

export function getAwakenStatMult(tier: number): number {
  return 1 + clampAwakenTier(tier) * AWAKEN_STAT_PER_TIER;
}

export function getAwakenUltMult(tier: number): number {
  return 1 + clampAwakenTier(tier) * AWAKEN_ULT_PER_TIER;
}

export interface AwakenCheck {
  /** Можно ли пробудить сейчас (ступень tier). */
  ok: boolean;
  /** Следующая ступень (1..AWAKEN_MAX); при максимуме — AWAKEN_MAX. */
  tier: number;
  /** Текущая ступень героя. */
  current: number;
  maxed: boolean;
  /** Причина отказа ('' если ok). */
  reason: string;
  needLevel: number;
  needStars: number;
  gold: number;
  shards: number;
  haveShards: number;
}

export function getAwakenCheck(prog: GameProgress, id: PlayableHeroId): AwakenCheck {
  const own = prog.owned[id];
  const current = getAwakenedTier(own);
  const maxed = current >= AWAKEN_MAX;
  const tier = maxed ? AWAKEN_MAX : current + 1;
  const needLevel = AWAKEN_TIER_LEVEL_REQ[tier];
  const needStars = AWAKEN_MIN_STARS;
  const gold = AWAKEN_TIER_GOLD_COST[tier];
  const shards = AWAKEN_TIER_SHARD_COST[tier];
  const haveShards = own?.shards ?? 0;

  let reason = '';
  if (!own || !isHeroUnlocked(prog, id)) reason = 'Герой не открыт';
  else if (maxed) reason = 'Максимальное пробуждение';
  else if (own.stars < needStars) reason = `Нужно ${needStars}★`;
  else if (own.level < needLevel) reason = `Нужен уровень ${needLevel}`;
  else if (prog.gold < gold) reason = 'Недостаточно золота';
  else if (haveShards < shards) reason = `Не хватает осколков (${haveShards}/${shards})`;

  return { ok: reason === '', tier, current, maxed, reason, needLevel, needStars, gold, shards, haveShards };
}

export const BATTLE_SPELLS: { id: BattleSpellId; name: string; cd: number; desc: string }[] = [
  { id: 'aegis', name: 'Эгида', cd: 16, desc: 'Щит (26% макс. ОЗ) всем союзникам и защита от кары босса.' },
  { id: 'inspire', name: 'Вдохновение', cd: 15, desc: '+50% скорости атаки и +25% вампиризма на 5 с.' },
  { id: 'execute', name: 'Кара', cd: 14, desc: 'Мощный добивающий удар по самому слабому врагу или Боссу.' },
  { id: 'purify', name: 'Очищение', cd: 15, desc: 'Снимает оглушение/полиморф и лечит отряд на 20% ОЗ.' },
];

export const SPELL_MAP = Object.fromEntries(BATTLE_SPELLS.map((s) => [s.id, s])) as Record<
  BattleSpellId,
  (typeof BATTLE_SPELLS)[number]
>;

export const TACTICAL_PLANS = [
  { id: 0 as const, name: 'Натиск', bonus: '+10% к атаке отряда' },
  { id: 1 as const, name: 'Бастион', bonus: '+15% к здоровью отряда' },
  { id: 2 as const, name: 'Импульс', bonus: '+25 энергии в начале боя' },
];

export const HERO_TACTICS: Record<PlayableHeroId, [string, string]> = {
  tigreal: [
    'Стягивает и оглушает врагов. Подставляет цели под луч Лейлы.',
    'Медленный, без поддержки не успевает за тылом.',
  ],
  layla: [
    'Бьёт лучом по прямой. Сразу после Тигрила задевает всех стянутых и наносит им на 55% больше урона.',
    'Без защиты уязвима для прыжка в тыл.',
  ],
  saber: [
    'Прыгает к дальнему врагу. Ульта подбрасывает одну цель. Хорош с Эйдорой.',
    'Вдали от команды легко попасть под фокус.',
  ],
  estes: [
    'Лечит самого раненого, ультой восстанавливает всю команду. Поддержит Алису.',
    'Мало урона, нужен стойкий фронт.',
  ],
  alice: [
    'Вытягивает здоровье из группы и ещё 4 секунды наносит периодический урон. Хороша с Эстесом.',
    'Против одной цели лечится слабее.',
  ],
  balmond: [
    'Кружит в ближнем бою. Ультой добивает раненых рядом с целью. Франко подтащит их ближе.',
    'Тяжело добраться до дальних магов.',
  ],
  franco: [
    'Подтягивает дальнего врага. Ультой удерживает одного врага и прикрывает раненого. Хорош с Наной.',
    'Контролирует одну цель, но не всю группу.',
  ],
  nana: [
    'Превращает врага в зверька, ультой оглушает группу. Дополняет Франко.',
    'Урон ниже, чем у Эйдоры.',
  ],
  alucard: [
    'Прыгает в тыл, лечится от урона волны. С Сабером быстро разбирает стрелков.',
    'Оглушение лишает его лечения от атак.',
  ],
  eudora: [
    'Удар молнии по группе сильнее против оглушённых. Попробуй с Сабером.',
    'Без защиты быстро теряет здоровье.',
  ],
  angela: [
    'Привязывается щитом к сильнейшему дамагеру (Лейла, Мия, Госсен или Люнокс) и разгоняет его урон.',
    'Сама хрупкая — держи её в заднем ряду.',
  ],
  miya: [
    'Стремительно разгоняет скорость атаки и накрывает группу стрелами. Идеальна с Гвиневрой.',
    'Раскрывается при защите фронта и Золотом Посохе.',
  ],
  guinevere: [
    'Врывается в толпу и подбрасывает врагов Фиолетовым Реквиемом, открывая комбо для Мии.',
    'Нуждается в щите Ангелы или Эгиде в затяжных боях.',
  ],
  gusion: [
    'Мгновенно вырезает вражеского лекаря или мага веером кинжалов. Блестяще работает с Ангелой.',
    'Боится жёсткого контроля — выбирай момент для ульты.',
  ],
  argus: [
    'Неубиваемый передовой дуэлянт Хаоса: 3,5 секунды бессмертия переворачивают любой бой!',
    'Усиливает весь отряд Хаосом; с Люнокс открывает Затмение Эонов.',
  ],
  lunox: [
    'Универсальный маг Порядка: считается джокером любой фракции и сжигает боссов процентом от ОЗ.',
    'Главный козырь против Мирового Лорда и верхних этажей Башни Зари.',
  ],
  kaede: [
    'Гибрид Хаоса и Тьмы: кровотечение добивает бегущих врагов и лечит саму Каэдэ. Прыгает в тыл как убийца.',
    'Хрупкая против фокуса — заходи после контроля союзников.',
  ],
  morveyn: [
    'Жнец казнит раненых: «Жатва» добивает цель ниже 30% ОЗ и возвращает энергию для новой ульты.',
    'Против здоровых целей урон средний — нужна подготовка.',
  ],
  selesta: [
    '«Звёздный дождь» метит группу врагов: +18% получаемого урона, а третья метка оглушает.',
    'Уязвима для прыжков в тыл — прикрой щитом или контролем.',
  ],
  torn: [
    'Корневой танк: кора режет входящий урон, пока жив, а ульта оглушает круг и даёт щит.',
    'Мало урона — полагается на команду.',
  ],
  veil: [
    'Стрелок-охотник: метит самого раненого врага и копит энергию каждым попаданием по нему.',
    'Ульта бьёт по линии — ставь Вейл так, чтобы враги выстроились.',
  ],
};

export const PRESET_SQUADS: { name: string; ids: PlayableHeroId[] }[] = [
  { name: 'Защита и контроль', ids: ['tigreal', 'franco', 'nana', 'estes', 'layla'] },
  { name: 'Быстрый фокус', ids: ['alucard', 'saber', 'eudora', 'franco', 'layla'] },
  { name: 'Истощение и лечение', ids: ['balmond', 'alice', 'estes', 'nana', 'tigreal'] },
  { name: 'Лунный шквал (SSR)', ids: ['guinevere', 'miya', 'angela', 'gusion', 'tigreal'] },
  { name: 'Порядок и Хаос (UR)', ids: ['argus', 'lunox', 'angela', 'miya', 'guinevere'] },
];

// P3-4: связки и старые составы (MISSIONS/RIVALS/TOWER_PRESETS/rivals/rosters) намеренно
// оставлены на базовых 16 героях — новые легенды живут в руках игрока и в призыве.
// Если заказчик захочет их в боях/связках, это отдельная задача по балансу.
export const COMBO_PAIRS: {
  from: PlayableHeroId;
  to: PlayableHeroId;
  name: string;
  desc: string;
}[] = [
  {
    from: 'tigreal',
    to: 'layla',
    name: 'Рассветный луч',
    desc: 'После стяжки луч наносит на 55% больше урона пойманным целям.',
  },
  {
    from: 'franco',
    to: 'estes',
    name: 'Прилив',
    desc: 'После захвата Эстес даёт всем союзникам щит на 18% здоровья.',
  },
  {
    from: 'saber',
    to: 'eudora',
    name: 'Грозовая сеть',
    desc: 'После подброса молния оглушает всех противников на 1,2 с.',
  },
  {
    from: 'nana',
    to: 'balmond',
    name: 'Свирепая охота',
    desc: 'После блица Молины Бальмонд получает щит 18% ОЗ и бьёт по области на 35% сильнее.',
  },
  {
    from: 'alucard',
    to: 'alice',
    name: 'Кровавый резонанс',
    desc: 'После волны раскола Алиса мгновенно исцеляет весь отряд на 14% ОЗ и сжигает врагов.',
  },
  {
    from: 'guinevere',
    to: 'miya',
    name: 'Звёздный вихрь',
    desc: 'По подброшенным Гвиневрой врагам шквал Мии наносит критические +65% урона!',
  },
  {
    from: 'gusion',
    to: 'angela',
    name: 'Сердце клинка',
    desc: 'После рывка Госсена Ангела даёт ему щит 38% ОЗ, +40 энергии и взрывает врагов вокруг.',
  },
  {
    from: 'lunox',
    to: 'argus',
    name: 'Затмение Эонов',
    desc: 'Порядок и Хаос сливаются: Аргус продлевает бессмертие, а по всем врагам бьёт чистый импульс.',
  },
];

export const CHAPTER_THEMES = [
  {
    outerBg: 'bg-[#0d242c]',
    headerBg: 'bg-[#f7eed8]',
    ribbonBg: 'bg-[#154c5f]',
    accentLabel: 'Солнечный перевал',
  },
  {
    outerBg: 'bg-[#0a1f30]',
    headerBg: 'bg-[#f4f1e3]',
    ribbonBg: 'bg-[#114561]',
    accentLabel: 'Морской маяк',
  },
  {
    outerBg: 'bg-[#141d33]',
    headerBg: 'bg-[#f6efe4]',
    ribbonBg: 'bg-[#22395c]',
    accentLabel: 'Облачные сады',
  },
  {
    outerBg: 'bg-[#221329]',
    headerBg: 'bg-[#f6ece4]',
    ribbonBg: 'bg-[#4b1f54]',
    accentLabel: 'Пепельные врата',
  },
  {
    outerBg: 'bg-[#1a1834]',
    headerBg: 'bg-[#f8f1df]',
    ribbonBg: 'bg-[#3b2a68]',
    accentLabel: 'Трон Вечности',
  },
] as const;

export const HERO_GREETINGS: Record<PlayableHeroId, [string, string]> = {
  tigreal: [
    'Щит наготове, командир. Поставь меня в первый ряд — и я приму удар на себя.',
    'Стяну врагов в одну точку, а дальше дело за лучом Лейлы.',
  ],
  layla: [
    'Оптика откалибрована! Выведи меня в задний ряд ради бонуса к атаке.',
    'Дай мне три секунды после ульты Тигрила — и мост станет свободным.',
  ],
  saber: [
    'Их стрелки в тылу думают, что в безопасности. Я уже наметил цель.',
    'Подброшу самого опасного врага, а Эйдора добьёт его грозой.',
  ],
  estes: [
    'Лунный свет хранит наш отряд. Не торопи ульту, пока все здоровы.',
    'После захвата Франко я смогу укрыть щитом каждого союзника.',
  ],
  alice: [
    'Чем теснее строй врага, тем слаще жатва. Собирай их вместе.',
    'В паре с Алукардом мы удержим любой затяжной бой.',
  ],
  balmond: [
    'Раненый враг — уже поверженный враг. Дай мне прорваться в центр!',
    'Когда Нана оглушит толпу, мой топор завершит дело одним взмахом.',
  ],
  franco: [
    'Мой якорь достанет любого мага за чужими спинами.',
    'Если враги прыгают в тыл — поставь меня сзади, я их встречу.',
  ],
  nana: [
    'Молина уже готова к шалостям! Кого превратим в пушистика первым?',
    'Мой блиц отлично подготавливает цели для Бальмонда.',
  ],
  alucard: [
    'Свет клинка не знает преград. Врываюсь в тыл по твоему сигналу.',
    'Волна раскола открывает путь для Кровавого резонанса с Алисой.',
  ],
  eudora: [
    'Воздух уже пахнет грозой. По оглушённым целям молния бьёт в полную силу.',
    'Прикрой меня щитом, и я разберусь со всей их командой.',
  ],
  angela: [
    'Папи-папи-пум! Я прикрою нашего сильнейшего героя золотым сердцем!',
    'В связке с Госсеном или Люнокс мы станем неудержимыми.',
  ],
  miya: [
    'Мои лунные стрелы никогда не промахиваются. Дай мне секунду на разгон!',
    'Подбрось врагов Гвиневрой — и Звёздный вихрь сметёт их за мгновение.',
  ],
  guinevere: [
    'Элегантность и сила — вот истинная магия дома Барокко!',
    'Один прыжок в гущу врагов, и Мия завершит представление.',
  ],
  gusion: [
    'Кинжалы быстрее тени. Их лекарь даже не успеет моргнуть.',
    'С щитом Ангелы я могу спокойно резать весь вражеский тыл.',
  ],
  argus: [
    'Смерть не властна надо мной. Пока горит клинок Хаоса — я стою!',
    'Призови Люнокс рядом со мной, и враги познают Затмение Эонов.',
  ],
  lunox: [
    'Свет и Тьма сплетаются в равновесии. Я усилю любую твою фракцию, командир.',
    'Даже древние боссы не устоят перед мощью Порядка и Хаоса.',
  ],
  kaede: [
    'Один порез — и след крови приведёт меня к жертве.',
    'Тьма и Хаос в одном клинке. Командир, веди — остальное сделает кровь.',
  ],
  morveyn: [
    'Жатва начинается там, где враг уже боится умереть.',
    'Раненых я не оставляю. Даже если придётся забрать их сам.',
  ],
  selesta: [
    'Звёзды падают туда, куда я укажу. Считай метки, командир.',
    'Три знака на враге — и небо заговорит за меня.',
  ],
  torn: [
    'Корни держат землю. Я — её продолжение.',
    'Пока кора цела, я выстою. А если треснет — лес меня подлечит.',
  ],
  veil: [
    'Охотник всегда выбирает самую слабую цель. Я уже её вижу.',
    'Один выстрел, одна линия, и в строю врага больше нет пустого места.',
  ],
};

export const WORLDS: {
  place: string;
  goal: string;
  intro: string;
  epilogue: string;
  speaker: PlayableHeroId;
}[] = [
  {
    place: 'Долина ветров',
    goal: 'Верни свет на перевал.',
    intro: 'За мельницей погас маяк. Доставим искру к Стражу до заката.',
    epilogue: 'Страж опустил меч. Его искра зажгла огни в гавани!',
    speaker: 'layla',
  },
  {
    place: 'Лазурные острова',
    goal: 'Открой морской путь.',
    intro: 'Волны отрезали острова. Найдём того, кто раскачивает море.',
    epilogue: 'Прибой стих, а луч маяка открыл дорогу в облака.',
    speaker: 'franco',
  },
  {
    place: 'Сады облаков',
    goal: 'Освободи утреннее небо.',
    intro: 'Сова прячет рассвет под крыльями. Сначала разорвём её чары!',
    epilogue: 'Ночь рассеялась, но за горизонтом открылся разлом Хаоса!',
    speaker: 'estes',
  },
  {
    place: 'Пепельные врата',
    goal: 'Удержи натиск клинков Хаоса.',
    intro: 'За вратами правят Госсен и бессмертный Аргус. Подготовь контроль и щиты!',
    epilogue: 'Врата выстояли! Аргус склонил клинок перед твоим отрядом.',
    speaker: 'guinevere',
  },
  {
    place: 'Трон Вечности',
    goal: 'Пройди испытание Порядка и Хаоса.',
    intro: 'На вершине времён ждёт сама Люнокс. Покажи гармонию своих связок!',
    epilogue: 'Равновесие восстановлено! Земли Рассвета сияют под твоим знаменем.',
    speaker: 'lunox',
  },
];

// Составы кампании (см. комментарий P3-4 у COMBO_PAIRS): только базовые 16 героев.
export const MISSIONS: {
  name: string;
  roster: UnitId[];
  tip: string;
}[] = [
  {
    name: 'Мост рассвета',
    roster: ['balmond', 'alice', 'alucard', 'eudora', 'nana'],
    tip: 'Золотая рамка? Нажми на героя. После Тигрила попробуй ульту Лейлы!',
  },
  {
    name: 'У старой мельницы',
    roster: ['alice', 'alucard', 'eudora', 'nana', 'balmond'],
    tip: 'Справа будет залп! Переставь героев влево или в центр.',
  },
  {
    name: 'Каменные ворота',
    roster: ['franco', 'layla', 'balmond', 'nana', 'alice'],
    tip: 'Франко притянет дальнего героя. Дай ему щит или выбери Франко целью.',
  },
  {
    name: 'Небесный Страж',
    roster: ['guardian'],
    tip: 'Прерви замах оглушением или включи Эгиду перед ударом.',
  },
  {
    name: 'Солнечный причал',
    roster: ['franco', 'alucard', 'layla', 'saber', 'estes'],
    tip: 'Враг прыгает в тыл. Оставь там крепкого героя.',
  },
  {
    name: 'Висячий мост',
    roster: ['saber', 'layla', 'eudora', 'franco', 'nana'],
    tip: 'Сосредоточь атаки на стрелке или оглуши убийцу.',
  },
  {
    name: 'Остров парусов',
    roster: ['balmond', 'estes', 'franco', 'layla', 'alice'],
    tip: 'Эстес лечит защитников. Выбери его целью или бей сразу по всем.',
  },
  {
    name: 'Хозяин прилива',
    roster: ['tide'],
    tip: 'Волна накроет самую занятую вертикаль. Разведи отряд по трём линиям.',
  },
  {
    name: 'Уступ звёзд',
    roster: ['alice', 'nana', 'estes', 'eudora', 'saber'],
    tip: 'Прерви лечение Эстеса или прибереги мощный удар по группе.',
  },
  {
    name: 'Цветущие сады',
    roster: ['saber', 'alucard', 'nana', 'estes', 'alice'],
    tip: 'Два прыжка в тыл. Поставь туда танка или приготовь Эгиду.',
  },
  {
    name: 'Лунная лестница',
    roster: ['tigreal', 'eudora', 'alice', 'nana', 'estes'],
    tip: 'Эйдора бьёт по группе. Выбери её целью до первой грозы.',
  },
  {
    name: 'Хранительница ночи',
    roster: ['owl', 'estes', 'nana'],
    tip: 'Спутники защищают Сову. Коснись Эстеса, затем Наны.',
  },
  // Chapter 4: Пепельные врата
  {
    name: 'Багровый каньон',
    roster: ['gusion', 'balmond', 'miya', 'nana', 'franco'],
    tip: 'Госсен мгновенно режет тыл! Поставь сзади танка или используй Эгиду.',
  },
  {
    name: 'Алтарь кинжалов',
    roster: ['guinevere', 'miya', 'angela', 'saber', 'tigreal'],
    tip: 'Гвиневра и Мия готовят «Звёздный вихрь». Сфокусируй Мию первой.',
  },
  {
    name: 'Разлом Хаоса',
    roster: ['argus', 'alice', 'gusion', 'angela', 'estes'],
    tip: 'Аргус становится бессмертным на 3,5 с — не трать добивающую ульту в его ауру.',
  },
  {
    name: 'Владыка Пепла',
    roster: ['guardian', 'argus', 'alice'],
    tip: 'Босс Главы 4: Небесный Страж под прикрытием Аргуса и Алисы!',
  },
  // Chapter 5: Трон Вечности
  {
    name: 'Зеркало Эонов',
    roster: ['lunox', 'guinevere', 'angela', 'tigreal', 'miya'],
    tip: 'Люнокс усиливает весь вражеский строй. Пробивай её лучом или убийцами.',
  },
  {
    name: 'Сумерки Зари',
    roster: ['argus', 'lunox', 'gusion', 'estes', 'nana'],
    tip: 'Опасайся связки «Затмение Эонов» (Люнокс → Аргус). Очищение снимет контроль.',
  },
  {
    name: 'Зал Бесконечности',
    roster: ['lunox', 'miya', 'guinevere', 'tigreal', 'angela'],
    tip: 'Разведи героев от волны Хозяина прилива и не дай Люнокс накопить ульту.',
  },
  {
    name: 'Трон Вечности',
    roster: ['owl', 'lunox', 'angela'],
    tip: 'Финальный босс кампании! Сбей защиту Совы, одолев Люнокс и Ангелу.',
  },
];

export const TRIALS = [
  {
    name: 'В нужный миг',
    level: 4,
    duration: 15,
    goal: 'Сбей первый замах Стража. Прибереги оглушение.',
    fail: 'Замах не прерван. Выключи АВТО и дождись красной полосы.',
  },
  {
    name: 'Прикрытие',
    level: 10,
    duration: 14,
    goal: 'Продержись 14 секунд. Все герои заднего ряда должны выжить.',
    fail: 'Тыл пал. Поставь в задний ряд танка со щитом.',
  },
  {
    name: 'Снять чары',
    level: 12,
    duration: 20,
    goal: 'За 20 секунд одолей обоих спутников Совы.',
    fail: 'Не хватило времени. Направь атаки на Эстеса и Нану.',
  },
];

export const AI_ORDERS = ['Беречь тыл', 'Фокусировать лекаря', 'Копить ульты для связки'] as const;

// Соперники лиги (см. комментарий P3-4 у COMBO_PAIRS): только базовые 16 героев.
export const RIVALS: {
  name: string;
  ids: PlayableHeroId[];
  order: 0 | 1 | 2;
  style: string;
  weak: string;
  line: string;
  again: string;
}[] = [
  {
    name: 'Кай',
    ids: ['saber', 'gusion', 'eudora', 'balmond', 'alice'],
    order: 1,
    style: 'Два прыжка в тыл',
    weak: 'Поставь танка в последний ряд. Без лечения Кай уязвим.',
    line: 'Я уже за спиной!',
    again: 'Смотри на фланги.',
  },
  {
    name: 'Мира',
    ids: ['franco', 'angela', 'estes', 'balmond', 'miya'],
    order: 0,
    style: 'Щиты и лунное исцеление',
    weak: 'Сосредоточь атаки на Эстесе и Ангеле, пока они держат щиты.',
    line: 'Спешить некуда.',
    again: 'Терпение тоже оружие.',
  },
  {
    name: 'Соль',
    ids: ['tigreal', 'layla', 'guinevere', 'miya', 'estes'],
    order: 2,
    style: 'Стяжка, подброс и луч',
    weak: 'Разведи отряд по краям или оглуши Лейлу и Мию.',
    line: 'Лови солнечный зайчик!',
    again: 'В этот раз точнее.',
  },
  {
    name: 'Юна',
    ids: ['saber', 'eudora', 'lunox', 'nana', 'tigreal'],
    order: 2,
    style: 'Контроль и мощь Порядка',
    weak: 'Прикрой тыл от Сабера и не дай Люнокс накопить ульту.',
    line: 'Гроза уже над тобой.',
    again: 'Повторим урок.',
  },
  {
    name: 'Иво',
    ids: ['argus', 'estes', 'alice', 'nana', 'franco'],
    order: 0,
    style: 'Бессмертие и долгий бой',
    weak: 'Выбей лекаря первым и переживи 3,5 с бессмертия Аргуса.',
    line: 'Выдержишь ли темп?',
    again: 'Мой строй ещё крепче.',
  },
  {
    name: 'Рин',
    ids: ['gusion', 'alucard', 'miya', 'angela', 'balmond'],
    order: 1,
    style: 'Охота на тыл под щитом',
    weak: 'Поставь Франко сзади, чтобы перехватить Госсена.',
    line: 'Стрелки падают первыми.',
    again: 'Слишком медленно.',
  },
  {
    name: 'Лис',
    ids: ['guinevere', 'nana', 'lunox', 'argus', 'angela'],
    order: 0,
    style: 'Звёздный баланс Эонов',
    weak: 'Сфокусируй Люнокс до активации связки с Аргусом.',
    line: 'Каждый шаг просчитан.',
    again: 'Интересный ход.',
  },
];

// === TOWER OF DAWN (40 FLOORS — LONG-GAME MLA PROGRESSION) ===
export const TOWER_MAX_FLOOR = 40;

export interface TowerFloorDef {
  floor: number;
  title: string;
  isBoss: boolean;
  enemyLevel: number;
  enemies: UnitId[];
  modTitle: string;
  modDesc: string;
  modKey: 'none' | 'mana_surge' | 'fury' | 'aegis_wall';
  goldReward: number;
  diamondReward: number;
  scrollReward: number;
  chapterSceneIdx: number;
}

const TOWER_PRESETS: UnitId[][] = [
  ['tigreal', 'layla', 'nana', 'balmond', 'estes'],
  ['guinevere', 'miya', 'franco', 'eudora', 'angela'],
  ['gusion', 'saber', 'alice', 'balmond', 'nana'],
  ['argus', 'alucard', 'estes', 'layla', 'angela'],
  ['lunox', 'tigreal', 'miya', 'guinevere', 'angela'],
  ['argus', 'lunox', 'gusion', 'estes', 'franco'],
];

const TOWER_MODS: { key: TowerFloorDef['modKey']; title: string; desc: string }[] = [
  { key: 'none', title: 'Честный бой', desc: 'Классические правила Башни Зари без модификаторов.' },
  { key: 'mana_surge', title: 'Поток Маны', desc: 'Все герои получают +35% к скорости набора энергии.' },
  { key: 'fury', title: 'Ярость Рассвета', desc: 'Атака всех бойцов на арене повышена на +20%.' },
  { key: 'aegis_wall', title: 'Кристальный Щит', desc: 'В начале боя все отряды получают щит 18% ОЗ.' },
];

// Награды яруса — фиксированная доля от силы яруса. Раньше золото росло линейно
// (420 + 120f), а сила — геометрически, поэтому золото на единицу силы падало
// с 0.146 на 5-м ярусе до 0.072 на 40-м. Доля сохраняет порядок величин
// на первом и последнем ярусах (579 и 5323 золота) и даёт боссу +3% через силу.
const TOWER_GOLD_PER_POWER = 0.065;
const TOWER_DIAMOND_PER_POWER = 0.01;

export function getTowerFloorDef(floor: number): TowerFloorDef {
  // Первые 40 ярусов — классическая Башня Зари, выше — бесконечное восхождение.
  const f = Math.max(1, Math.floor(floor));
  const isBoss = f % 5 === 0;
  const power = getTowerTargetPower(f);
  const enemyLevel = Math.max(2, Math.round(1 + f * 0.72));
  const mod = isBoss ? TOWER_MODS[(f / 5) % TOWER_MODS.length] : TOWER_MODS[f % TOWER_MODS.length];
  const bossUnits: UnitId[][] = [
    ['guardian', 'angela', 'miya'],
    ['tide', 'guinevere', 'estes'],
    ['owl', 'lunox', 'gusion'],
    ['guardian', 'argus', 'lunox'],
  ];
  const enemies = isBoss
    ? bossUnits[(Math.floor(f / 5) - 1) % bossUnits.length]
    : TOWER_PRESETS[(f - 1) % TOWER_PRESETS.length];

  return {
    floor: f,
    title: isBoss ? `Страж ${f}-го яруса` : `Ярус Башни #${f}`,
    isBoss,
    enemyLevel,
    enemies,
    modTitle: mod.title,
    modDesc: mod.desc,
    modKey: mod.key,
    goldReward: Math.round(power * TOWER_GOLD_PER_POWER),
    diamondReward: Math.round(power * TOWER_DIAMOND_PER_POWER),
    scrollReward: isBoss ? (f >= 20 ? 2 : 1) : f % 3 === 0 ? 1 : 0,
    chapterSceneIdx: Math.floor((f - 1) / 10) % 3,
  };
}

// Сила яруса башни растёт геометрически от номера яруса, а ростер её только
// распределяет. Раньше сила складывалась из статов врагов: боссовые ярусы (каждый
// 5-й) набирали 3 юнита, обычные — 5, из-за чего кривая пилила от 44.6% провалов
// до 2.02x скачков. Теперь: START * GROWTH^(f-1) * (босс ? 1.03 : 1).
const TOWER_START_POWER = 8900;
const TOWER_END_POWER = 79500;
const TOWER_GROWTH = Math.pow(TOWER_END_POWER / TOWER_START_POWER, 1 / (TOWER_MAX_FLOOR - 1));
const TOWER_BOSS_MULT = 1.03;

/** Целевая сила яруса: maxDrop 0%, maxJump 1.09, финал/старт 9.20x. */
export function getTowerTargetPower(floor: number): number {
  const f = Math.max(1, Math.floor(floor));
  const base = TOWER_START_POWER * Math.pow(TOWER_GROWTH, f - 1);
  return Math.round(base * (f % 5 === 0 ? TOWER_BOSS_MULT : 1));
}

export function getTowerFloorPower(floor: number, format: 3 | 5): number {
  void format;
  return getTowerTargetPower(floor);
}

// === WORLD BOSS DAMAGE TRIAL ===
export const WORLD_BOSS_TIERS = [
  { tier: 1, name: 'Бронзовый сундук', threshold: 25_000, gold: 900, diamonds: 180, scrolls: 1 },
  { tier: 2, name: 'Серебряный сундук', threshold: 65_000, gold: 1800, diamonds: 320, scrolls: 2 },
  { tier: 3, name: 'Золотой сундук', threshold: 135_000, gold: 3200, diamonds: 550, scrolls: 3 },
  { tier: 4, name: 'Мифический сундук', threshold: 260_000, gold: 5500, diamonds: 900, scrolls: 5 },
] as const;

export interface WorldBossClaimSummary {
  /** Максимальный взятый tier после получения (worldBossClaimedTier). */
  tier: number;
  /** Сундуки, награды которых реально начисляются этим получением. */
  tiers: number[];
  gold: number;
  diamonds: number;
  scrolls: number;
}

/** Взятые сундуки Мирового Лорда: все tier <= worldBossClaimedTier. */
export function getClaimedWorldBossTiers(prog: GameProgress): number[] {
  const maxTier = prog.worldBossClaimedTier ?? 0;
  return WORLD_BOSS_TIERS.filter((t) => t.tier <= maxTier).map((t) => t.tier);
}

/**
 * Что именно даст «Забрать» у сундука `tier`: награды ВСЕХ ещё не взятых
 * сундуков с tier <= tier (чтобы взятие старшего не теряло младшие).
 * null — сундук ещё недоступен или уже взят.
 */
export function getWorldBossClaimSummary(
  prog: GameProgress,
  tier: number
): WorldBossClaimSummary | null {
  const def = WORLD_BOSS_TIERS.find((t) => t.tier === tier);
  if (!def) return null;
  const best = prog.worldBossBest ?? 0;
  const maxTier = prog.worldBossClaimedTier ?? 0;
  if (tier <= maxTier || best < def.threshold) return null;
  const pending = WORLD_BOSS_TIERS.filter(
    (t) => t.tier > maxTier && t.tier <= tier && best >= t.threshold
  );
  if (pending.length === 0) return null;
  return {
    tier: Math.max(maxTier, tier),
    tiers: pending.map((t) => t.tier),
    gold: pending.reduce((sum, t) => sum + t.gold, 0),
    diamonds: pending.reduce((sum, t) => sum + t.diamonds, 0),
    scrolls: pending.reduce((sum, t) => sum + t.scrolls, 0),
  };
}

// === DAILY FACTION BLESSING (ROTATES EVERY DAY) ===
export interface DailyBlessingInfo {
  faction: StandardFactionId;
  name: string;
  color: string;
  bonusText: string;
  atkMult: number;
  energyMult: number;
}

export function getDailyBlessing(): DailyBlessingInfo {
  const dayIndex = Math.floor(Date.now() / 86_400_000);
  const faction = STANDARD_FACTIONS[dayIndex % STANDARD_FACTIONS.length];
  const f = FACTIONS[faction];
  return {
    faction,
    name: f.name,
    color: f.color,
    bonusText: '+15% АТК и +15% Энергии в испытаниях',
    atkMult: 1.15,
    energyMult: 1.15,
  };
}

export function isHeroBlessedToday(id: UnitId): boolean {
  const h = HERO_DB[id];
  if (!h) return false;
  const blessing = getDailyBlessing();
  // Гибрид получает благословение любой своей фракции; Порядок — джокер.
  return getHeroFactions(id).some((f) => f === blessing.faction || f === 'order');
}

// === 4 FACTION TOWERS (MLA ELEMENTAL / FACTION MIRACLE TOWERS) ===
export const FACTION_TOWER_MAX_FLOOR = 15;

export const FACTION_TOWER_META: Record<
  StandardFactionId,
  { title: string; subtitle: string; featuredLegend: PlayableHeroId; accent: string; sceneIdx: number }
> = {
  light: {
    title: 'Шпиль Света',
    subtitle: 'Только герои Света (+ Люнокс, гибриды)',
    featuredLegend: 'guinevere',
    accent: '#f5b841',
    sceneIdx: 0,
  },
  tech: {
    title: 'Бастион Технологий',
    subtitle: 'Только герои Технологий (+ Люнокс, гибриды)',
    featuredLegend: 'angela',
    accent: '#38bdf8',
    sceneIdx: 1,
  },
  nature: {
    title: 'Древо Стихий',
    subtitle: 'Только герои Стихий (+ Люнокс, гибриды)',
    featuredLegend: 'miya',
    accent: '#2ec492',
    sceneIdx: 2,
  },
  dark: {
    title: 'Цитадель Тьмы',
    subtitle: 'Только герои Тьмы (+ Люнокс, гибриды)',
    featuredLegend: 'gusion',
    accent: '#f45d78',
    sceneIdx: 3,
  },
};

export interface FactionTowerFloorDef {
  faction: StandardFactionId;
  floor: number;
  title: string;
  isBoss: boolean;
  enemyLevel: number;
  enemies: UnitId[];
  goldReward: number;
  diamondReward: number;
  scrollReward: number;
  shardReward: { heroId: PlayableHeroId; count: number } | null;
}

export function getFactionTowerFloor(prog: GameProgress, faction: StandardFactionId): number {
  return Math.max(1, prog.factionTowers?.[faction] ?? 1);
}

export function getFactionTowerEligibleIds(prog: GameProgress, faction: StandardFactionId): PlayableHeroId[] {
  return getUnlockedHeroIds(prog).filter((id) =>
    getHeroFactions(id).some((f) => f === faction || f === 'order')
  );
}

export function getFactionTowerSquadIds(prog: GameProgress, faction: StandardFactionId): PlayableHeroId[] {
  const eligible = getFactionTowerEligibleIds(prog, faction);
  // Keep user's current squad ordering for eligible heroes first, then fill with highest power eligible
  const inSquad = prog.squad.filter((id) => eligible.includes(id));
  const rest = eligible
    .filter((id) => !inSquad.includes(id))
    .sort((a, b) => getHeroPower(prog, b) - getHeroPower(prog, a));
  return [...inSquad, ...rest].slice(0, Math.min(prog.format, Math.max(1, eligible.length)));
}

export function getFactionTowerFloorDef(
  faction: StandardFactionId,
  floor: number
): FactionTowerFloorDef {
  const f = Math.min(FACTION_TOWER_MAX_FLOOR, Math.max(1, floor));
  const isBoss = f % 5 === 0;
  const enemyLevel = Math.max(2, Math.round(2 + f * 0.85));
  const meta = FACTION_TOWER_META[faction];
  // Порядок соперников башни фракций (см. комментарий P3-4 у COMBO_PAIRS).
  const rivalOrder: Record<StandardFactionId, UnitId[][]> = {
    light: [
      ['balmond', 'alice', 'nana', 'gusion', 'estes'],
      ['gusion', 'argus', 'alice', 'franco', 'eudora'],
      ['guardian', 'alice', 'gusion'],
    ],
    tech: [
      ['tigreal', 'alucard', 'estes', 'guinevere', 'franco'],
      ['guinevere', 'miya', 'nana', 'balmond', 'estes'],
      ['tide', 'tigreal', 'guinevere'],
    ],
    nature: [
      ['saber', 'layla', 'angela', 'franco', 'balmond'],
      ['gusion', 'saber', 'layla', 'angela', 'alice'],
      ['owl', 'saber', 'angela'],
    ],
    dark: [
      ['tigreal', 'layla', 'estes', 'guinevere', 'miya'],
      ['lunox', 'tigreal', 'miya', 'angela', 'guinevere'],
      ['guardian', 'lunox', 'miya'],
    ],
  };
  const pool = rivalOrder[faction];
  const enemies = isBoss ? pool[2] : pool[(f - 1) % 2];
  const shardReward =
    f % 3 === 0 ? { heroId: meta.featuredLegend, count: isBoss ? 10 : 6 } : null;

  return {
    faction,
    floor: f,
    title: isBoss ? `${meta.title} · Страж #${f}` : `${meta.title} · Этаж ${f}`,
    isBoss,
    enemyLevel,
    enemies,
    goldReward: 500 + f * 150 + (isBoss ? 700 : 0),
    diamondReward: 90 + f * 15 + (isBoss ? 200 : 0),
    scrollReward: isBoss ? 2 : f % 3 === 0 ? 1 : 0,
    shardReward,
  };
}

export function getFactionTowerPower(
  faction: StandardFactionId,
  floor: number,
  format: 3 | 5
): number {
  const def = getFactionTowerFloorDef(faction, floor);
  const roster = def.isBoss ? def.enemies : def.enemies.slice(0, format);
  const mult = 1 + (def.enemyLevel - 1) * 0.14;
  return roster.reduce((sum, id) => {
    const h = HERO_DB[id];
    const bossHp = h.isBoss ? (format === 5 ? 1.45 : 1.1) : 1;
    return (
      sum +
      Math.round(h.hp * mult * bossHp * 0.45 + h.atk * mult * 4.2 + h.def * mult * 3.5)
    );
  }, 0);
}

// === ROAD OF DAWN (CHAPTER & TOWER MILESTONE TRACK) ===
export interface RoadMilestoneDef {
  id: string;
  label: string;
  title: string;
  kind: 'campaign' | 'tower';
  targetValue: number; // stage cleared (prog.stage - 1) or tower floors cleared (towerFloor - 1)
  gold: number;
  diamonds: number;
  scrolls: number;
  shards?: { heroId: PlayableHeroId; count: number };
}

export const ROAD_OF_DAWN_MILESTONES: RoadMilestoneDef[] = [
  {
    id: 'road_1_2',
    label: '1-2',
    title: 'Первый перевал',
    kind: 'campaign',
    targetValue: 2,
    gold: 1000,
    diamonds: 150,
    scrolls: 1,
  },
  {
    id: 'road_1_4',
    label: '1-4',
    title: 'Победа над Стражем',
    kind: 'campaign',
    targetValue: 4,
    gold: 1200,
    diamonds: 220,
    scrolls: 2,
    shards: { heroId: 'angela', count: 15 },
  },
  {
    id: 'road_2_4',
    label: '2-4',
    title: 'Покоритель морей',
    kind: 'campaign',
    targetValue: 8,
    gold: 1800,
    diamonds: 300,
    scrolls: 2,
    shards: { heroId: 'miya', count: 15 },
  },
  {
    id: 'road_3_4',
    label: '3-4',
    title: 'Рассвет над облаками',
    kind: 'campaign',
    targetValue: 12,
    gold: 2500,
    diamonds: 400,
    scrolls: 3,
    shards: { heroId: 'guinevere', count: 15 },
  },
  {
    id: 'road_4_4',
    label: '4-4',
    title: 'Владыка Пепла',
    kind: 'campaign',
    targetValue: 16,
    gold: 3400,
    diamonds: 500,
    scrolls: 3,
    shards: { heroId: 'gusion', count: 15 },
  },
  {
    id: 'road_5_4',
    label: '5-4',
    title: 'Трон Вечности',
    kind: 'campaign',
    targetValue: 20,
    gold: 5000,
    diamonds: 800,
    scrolls: 5,
    shards: { heroId: 'lunox', count: 20 },
  },
  {
    id: 'road_tower_10',
    label: 'Башня 10',
    title: 'Десятый ярус',
    kind: 'tower',
    targetValue: 10,
    gold: 2200,
    diamonds: 350,
    scrolls: 2,
    shards: { heroId: 'argus', count: 15 },
  },
  {
    id: 'road_tower_20',
    label: 'Башня 20',
    title: 'Вершина шпиля',
    kind: 'tower',
    targetValue: 20,
    gold: 4000,
    diamonds: 600,
    scrolls: 4,
    shards: { heroId: 'argus', count: 20 },
  },
];

export function getRoadMilestoneProgress(prog: GameProgress, m: RoadMilestoneDef): number {
  if (m.kind === 'tower') return Math.max(0, (prog.towerFloor ?? 1) - 1);
  return Math.max(0, prog.stage - 1);
}

export function getClaimableRoadCount(prog: GameProgress): number {
  const claimed = new Set(prog.roadClaimed || []);
  return ROAD_OF_DAWN_MILESTONES.filter(
    (m) => !claimed.has(m.id) && getRoadMilestoneProgress(prog, m) >= m.targetValue
  ).length;
}

// === DAILY CAMPAIGN MARKET (MLA ROTATING SHOP) ===
export const MARKET_MAX_REFRESHES = 3;
export const MARKET_REFRESH_COST = 60;

export function generateDailyMarketOffers(seed: number): MarketOffer[] {
  const pick = <T,>(arr: T[], offset: number): T =>
    arr[Math.abs(seed * 7 + offset * 13) % arr.length];
  const ssrPool: PlayableHeroId[] = SSR_LEGEND_IDS;
  const urPool: PlayableHeroId[] = ['lunox', 'argus'];
  const ssr1 = pick(ssrPool, 1);
  const ssr2 = ssrPool[(ssrPool.indexOf(ssr1) + 1 + (seed % 3)) % ssrPool.length];
  const urHero = pick(urPool, 2);

  return [
    {
      id: `m_scroll_gold_${seed}`,
      kind: 'scrolls',
      title: 'Свиток призыва ×1',
      subtitle: 'Редкий лот за золото',
      amount: 1,
      currency: 'gold',
      price: 1800,
      discountLabel: 'За золото',
    },
    {
      id: `m_shards_ssr1_${seed}`,
      kind: 'shards',
      title: `${HERO_DB[ssr1].name} · 10 осколков`,
      subtitle: 'Ускорь открытие или звёзды SSR',
      heroId: ssr1,
      amount: 10,
      currency: 'gold',
      price: 1500,
      discountLabel: 'SSR',
    },
    {
      id: `m_shards_ssr2_${seed}`,
      kind: 'shards',
      title: `${HERO_DB[ssr2].name} · 10 осколков`,
      subtitle: 'Пополни коллекцию героев',
      heroId: ssr2,
      amount: 10,
      currency: 'gold',
      price: 1500,
      discountLabel: 'SSR',
    },
    {
      id: `m_shards_ur_${seed}`,
      kind: 'shards',
      title: `${HERO_DB[urHero].name} · 8 осколков`,
      subtitle: 'Осколки Эона Порядка/Хаоса',
      heroId: urHero,
      amount: 8,
      currency: 'diamonds',
      price: 260,
      discountLabel: 'UR −20%',
    },
    {
      id: `m_scroll_pack_${seed}`,
      kind: 'scrolls',
      title: 'Набор свитков ×2',
      subtitle: 'Вместо 600 алмазов',
      amount: 2,
      currency: 'diamonds',
      price: 450,
      discountLabel: '−25%',
    },
    {
      id: `m_gold_chest_${seed}`,
      kind: 'gold',
      title: 'Сундук казны · 2 400 зол.',
      subtitle: 'Выгодный курс для прокачки',
      amount: 2400,
      currency: 'diamonds',
      price: 150,
      discountLabel: 'Выгода',
    },
  ];
}

export function getDailyMarket(prog: GameProgress): DailyMarketState {
  const today = getTodayKey();
  if (prog.market && prog.market.dayKey === today && prog.market.offers.length > 0) {
    return prog.market;
  }
  const daySeed = Math.floor(Date.now() / 86_400_000);
  return {
    dayKey: today,
    refreshCount: 0,
    offers: generateDailyMarketOffers(daySeed),
    purchasedIds: [],
  };
}

// === ROGUELIKE LABYRINTH OF DAWN (MLA DUNGEON MODE) ===
export const LABYRINTH_MAX_ROOMS = 7;

export interface LabyrinthRelicDef {
  id: LabyrinthRelicId;
  icon: string;
  name: string;
  tier: 'rare' | 'epic' | 'mythic';
  desc: string;
}

export const LABYRINTH_RELICS: LabyrinthRelicDef[] = [
  { id: 'vamp_fang', icon: '🩸', name: 'Клык Ночи', tier: 'rare', desc: '+18% вампиризма от всех атак союзников' },
  { id: 'dawn_wrath', icon: '☀️', name: 'Гнев Рассвета', tier: 'epic', desc: '+22% к атаке всего отряда' },
  { id: 'titan_aegis', icon: '🛡️', name: 'Эгида Титана', tier: 'rare', desc: 'Щит 24% макс. ОЗ всему отряду в начале боя' },
  { id: 'mana_spring', icon: '💧', name: 'Источник Маны', tier: 'epic', desc: '+35 стартовой энергии и +20% к набору маны' },
  { id: 'eclipse_edge', icon: '🌘', name: 'Клинок Затмения', tier: 'mythic', desc: '+30% к урону всех ультимейтов' },
  { id: 'moon_blessing', icon: '🌙', name: 'Дар Луны', tier: 'rare', desc: 'Отряд восстанавливает +18% ОЗ после победы и получает щит 10% в начале боя' },
  { id: 'thunder_seal', icon: '⚡', name: 'Печать Грозы', tier: 'epic', desc: 'Атака +15% и ускорение ударов отряда на +18%' },
  { id: 'chrono_feather', icon: '🪶', name: 'Перо Времени', tier: 'mythic', desc: 'Оглушённые враги получают +35% урона, защита отряда +25%' },
  { id: 'boss_bane', icon: '🗡️', name: 'Охотник на Титанов', tier: 'mythic', desc: 'Атаки дополнительно снимают 2,5% макс. ОЗ боссов и элиты' },
  { id: 'guardian_heart', icon: '💎', name: 'Сердце Стража', tier: 'epic', desc: '+25% макс. здоровья и -12% входящего урона' },
];

export const LABYRINTH_RELIC_MAP = Object.fromEntries(
  LABYRINTH_RELICS.map((r) => [r.id, r])
) as Record<LabyrinthRelicId, LabyrinthRelicDef>;

export function createDefaultLabyrinthRun(clears = 0): LabyrinthRunState {
  return {
    room: 1,
    completed: false,
    clears,
    relics: [],
    pendingChoices: [],
    allyHpPct: {},
    healsLeft: 1,
    branch: 'standard',
    mercenaryId: null,
    mercenaryPool: ['lunox', 'argus', 'angela'],
  };
}

export function getLabyrinthMercenaryPool(prog: GameProgress): PlayableHeroId[] {
  const lockedLegends = LEGEND_HERO_IDS.filter((id) => !isHeroUnlocked(prog, id));
  const candidates = [...lockedLegends, ...LEGEND_HERO_IDS.filter((id) => isHeroUnlocked(prog, id))];
  return Array.from(new Set(candidates)).slice(0, 3);
}

export function rollRelicChoices(owned: LabyrinthRelicId[], preferRare = false): LabyrinthRelicId[] {
  const pool = LABYRINTH_RELICS.filter((r) => !owned.includes(r.id));
  const preferred = preferRare ? pool.filter((r) => r.tier !== 'rare') : [];
  const src =
    preferred.length >= 3
      ? preferred.map((r) => r.id)
      : pool.length >= 3
        ? pool.map((r) => r.id)
        : LABYRINTH_RELICS.map((r) => r.id);
  const picked: LabyrinthRelicId[] = [];
  while (picked.length < 3 && src.length > 0) {
    const idx = Math.floor(Math.random() * src.length);
    picked.push(src.splice(idx, 1)[0]);
  }
  return picked;
}

export interface LabyrinthRoomDef {
  room: number;
  title: string;
  kind: 'normal' | 'elite' | 'boss';
  isBoss: boolean;
  enemies: UnitId[];
  enemyLevel: number;
  goldReward: number;
  diamondReward: number;
  scrollReward: number;
}

export function getLabyrinthRoomDef(
  room: number,
  prog?: GameProgress,
  branch: 'standard' | 'elite' = 'standard'
): LabyrinthRoomDef {
  const r = Math.min(LABYRINTH_MAX_ROOMS, Math.max(1, room));
  const avgLvl = prog
    ? Math.max(
        2,
        Math.round(
          getActiveSquadIds(prog).reduce((s, id) => s + getEffectiveHeroLevel(prog, id), 0) /
            Math.max(1, prog.format)
        )
      )
    : Math.max(3, 2 + r * 2);
  const isBoss = r === LABYRINTH_MAX_ROOMS;
  const isElite = !isBoss && (branch === 'elite' || r === 3 || r === 5);
  const eliteMult = !isBoss && branch === 'elite' ? 1.45 : 1;
  // Составы Лабиринта (см. комментарий P3-4 у COMBO_PAIRS).
  const rosters: UnitId[][] = [
    ['balmond', 'layla', 'nana', 'tigreal', 'alice'],
    ['franco', 'eudora', 'alucard', 'estes', 'saber'],
    ['guinevere', 'miya', 'angela', 'tigreal', 'nana'],
    ['gusion', 'saber', 'alice', 'franco', 'estes'],
    ['argus', 'angela', 'miya', 'balmond', 'eudora'],
    ['lunox', 'guinevere', 'gusion', 'estes', 'tigreal'],
    ['guardian', 'lunox', 'argus'],
  ];
  const scaleDelta = r - 4 + (!isBoss && branch === 'elite' ? 1 : 0);
  return {
    room: r,
    title: isBoss
      ? 'Зал Стража Лабиринта'
      : isElite
        ? `Элитная палата #${r}`
        : `Комната Лабиринта #${r}`,
    kind: isBoss ? 'boss' : isElite ? 'elite' : 'normal',
    isBoss,
    enemies: rosters[r - 1],
    enemyLevel: Math.max(2, avgLvl + scaleDelta),
    goldReward: Math.round((380 + r * 140 + (isBoss ? 800 : isElite ? 260 : 0)) * eliteMult),
    diamondReward: Math.round((65 + r * 20 + (isBoss ? 220 : isElite ? 60 : 0)) * eliteMult),
    scrollReward: isBoss ? 2 : isElite || branch === 'elite' ? 1 : 0,
  };
}

export function getEnemyDefaultLayout(enemies: UnitId[]): [number, number][] {
  const slots: [number, number][] = [
    [1, 0],
    [0, 1],
    [2, 2],
    [2, 0],
    [0, 2],
  ];
  if (enemies.length === 1) return [[1, 1]];
  if (enemies.length === 3 && HERO_DB[enemies[0]]?.isBoss) {
    return [
      [1, 1],
      [0, 2],
      [2, 2],
    ];
  }
  return enemies.map((_, i) => slots[i % slots.length]);
}

export function analyzeEnemyThreats(enemies: UnitId[], stageNum?: number): string[] {
  const threats: string[] = [];
  if (stageNum === 2) threats.push('Залп по правому флангу — уведи героев влево/в центр');
  const assassins = enemies.filter((id) => HERO_DB[id]?.assassin);
  if (assassins.length > 0) {
    threats.push(`Прыжок в тыл: ${assassins.map((id) => HERO_DB[id].name).join(', ')}`);
  }
  if (enemies.includes('franco')) threats.push('Хук Франко притягивает дальнего героя');
  if (enemies.includes('estes') || enemies.includes('angela')) {
    threats.push('Сильное лечение/щиты — бей поддержку первой');
  }
  if (enemies.includes('argus')) threats.push('Бессмертие Аргуса (3,5 с) — береги контроль');
  if (enemies.includes('guardian')) threats.push('Кара Стража — сбей оглушением или Эгидой');
  if (enemies.includes('tide')) threats.push('Волна прилива — разведи героев по разным колонкам');
  if (enemies.includes('owl')) threats.push('Щит Совы — сначала победи её спутников');
  return threats.slice(0, 3);
}

// Compute exact player 3x3 cells targeted by enemy assassins, Franco hook, or Stage-2 volley
export function computeEnemyThreatTargets(
  enemies: UnitId[],
  squadIds: PlayableHeroId[],
  playerLayout: [number, number][],
  stageNum?: number
): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  const addTag = (key: string, label: string) => {
    if (!map[key]) map[key] = [];
    if (!map[key].includes(label)) map[key].push(label);
  };

  if (stageNum === 2) {
    addTag('2-0', '☄️ Залп');
    addTag('2-1', '☄️ Залп');
    addTag('2-2', '☄️ Залп');
  }

  // Find farthest backline player slot (highest row, then rightmost col)
  let backSlotKey: string | null = null;
  let bestBackScore = -1;
  squadIds.forEach((_, idx) => {
    const pos = playerLayout[idx];
    if (!pos) return;
    const score = pos[1] * 10 + pos[0];
    if (score > bestBackScore) {
      bestBackScore = score;
      backSlotKey = `${pos[0]}-${pos[1]}`;
    }
  });

  if (backSlotKey) {
    const assassins = enemies.filter((id) => HERO_DB[id]?.assassin);
    // Короткая метка: в узкой клетке 3×3 полная фраза «Прыжок: …» обрезается.
    assassins.forEach((aid) => addTag(backSlotKey!, `⚡ ${HERO_DB[aid].name}`));
    if (enemies.includes('franco')) {
      addTag(backSlotKey, '🪝 Хук Франко');
    }
  }

  return map;
}

// === MLBB ROLE EMBLEMS (6 LONG-GAME PROGRESSION TREES) ===
export const MAX_EMBLEM_LEVEL = 10;

export interface EmblemDef {
  id: HeroRoleId;
  roleLabel: string;
  title: string;
  icon: string;
  desc: string;
  hpPerLvl: number;
  atkPerLvl: number;
  defPerLvl: number;
  energyPerLvl: number;
  drainPerLvl: number;
}

export const EMBLEM_DEFS: EmblemDef[] = [
  {
    id: 'tank',
    roleLabel: 'Танк',
    title: 'Эмблема Танка',
    icon: '🛡️',
    desc: '+4% ОЗ, +1% АТК и +3% защиты за уровень всем Танкам',
    hpPerLvl: 0.04,
    atkPerLvl: 0.01,
    defPerLvl: 0.03,
    energyPerLvl: 0,
    drainPerLvl: 0,
  },
  {
    id: 'fighter',
    roleLabel: 'Боец',
    title: 'Эмблема Бойца',
    icon: '⚔️',
    desc: '+3% АТК, +2,5% ОЗ, +1,5% защиты и +1% вампиризма за уровень всем Бойцам',
    hpPerLvl: 0.025,
    atkPerLvl: 0.03,
    defPerLvl: 0.015,
    energyPerLvl: 0,
    drainPerLvl: 0.01,
  },
  {
    id: 'assassin',
    roleLabel: 'Убийца',
    title: 'Эмблема Убийцы',
    icon: '🗡️',
    desc: '+4% АТК, +2% энергии, +1% ОЗ и защиты, +0,8% вампиризма за уровень всем Убийцам',
    hpPerLvl: 0.01,
    atkPerLvl: 0.04,
    defPerLvl: 0.01,
    energyPerLvl: 0.02,
    drainPerLvl: 0.008,
  },
  {
    id: 'mage',
    roleLabel: 'Маг',
    title: 'Эмблема Мага',
    icon: '🔮',
    desc: '+3,5% АТК, +2,5% энергии и +1% ОЗ и защиты за уровень всем Магам',
    hpPerLvl: 0.01,
    atkPerLvl: 0.035,
    defPerLvl: 0.01,
    energyPerLvl: 0.025,
    drainPerLvl: 0,
  },
  {
    id: 'marksman',
    roleLabel: 'Стрелок',
    title: 'Эмблема Стрелка',
    icon: '🏹',
    desc: '+4% АТК, +1,5% вампиризма, +1% ОЗ, защиты и энергии за уровень всем Стрелкам',
    hpPerLvl: 0.01,
    atkPerLvl: 0.04,
    defPerLvl: 0.01,
    energyPerLvl: 0.01,
    drainPerLvl: 0.015,
  },
  {
    id: 'support',
    roleLabel: 'Поддержка',
    title: 'Эмблема Поддержки',
    icon: '💚',
    desc: '+3% ОЗ, +2% АТК/лечения и защиты, +3% энергии за уровень всей Поддержке',
    hpPerLvl: 0.03,
    atkPerLvl: 0.02,
    defPerLvl: 0.02,
    energyPerLvl: 0.03,
    drainPerLvl: 0,
  },
];

export const EMBLEM_MAP = Object.fromEntries(EMBLEM_DEFS.map((e) => [e.id, e])) as Record<
  HeroRoleId,
  EmblemDef
>;

export function getHeroRoleId(id: UnitId): HeroRoleId {
  const role = HERO_DB[id]?.role || '';
  if (role === 'Танк') return 'tank';
  if (role === 'Боец') return 'fighter';
  if (role === 'Убийца') return 'assassin';
  if (role === 'Маг') return 'mage';
  if (role === 'Стрелок') return 'marksman';
  return 'support';
}

export function getEmblemLevel(prog: GameProgress, roleId: HeroRoleId): number {
  return Math.min(MAX_EMBLEM_LEVEL, Math.max(0, prog.emblems?.[roleId] ?? 0));
}

export function getEmblemUpgradeCost(currentLevel: number): number {
  return 320 + currentLevel * 260;
}

export function getHeroEmblemBonuses(prog: GameProgress, id: UnitId) {
  const roleId = getHeroRoleId(id);
  const lvl = getEmblemLevel(prog, roleId);
  const def = EMBLEM_MAP[roleId];
  return {
    roleId,
    level: lvl,
    hpMult: 1 + lvl * def.hpPerLvl,
    atkMult: 1 + lvl * def.atkPerLvl,
    defMult: 1 + lvl * def.defPerLvl,
    energyMult: 1 + lvl * def.energyPerLvl,
    drainAdd: lvl * def.drainPerLvl,
  };
}

export function buildPreBattleContext(
  mode: 'campaign' | 'elite' | 'tower' | 'faction_tower' | 'boss' | 'labyrinth',
  prog: GameProgress,
  targetNum?: number,
  faction?: StandardFactionId,
  difficulty?: CampaignDifficulty
): PreBattleContext {
  if (mode === 'elite') {
    const st = Math.min(MAX_CAMPAIGN_STAGE, Math.max(1, targetNum ?? prog.stage));
    const enemies = getStageEnemyIds(st, prog.format);
    const enemyLevel = getStageEliteLevel(st);
    const firstClear = !(prog.eliteCleared ?? []).includes(st);
    const rw = getEliteRewards(st, firstClear);
    return {
      mode: 'elite',
      title: `Элита · Этап ${getStageLabel(st)}`,
      subtitle: `${getStageName(st)} · ур. врагов ${enemyLevel}`,
      stageNum: st,
      enemies,
      enemyLevel,
      enemyPower: getStageElitePower(st, prog.format),
      enemyLayout: getEnemyDefaultLayout(enemies),
      threats: analyzeEnemyThreats(enemies, st),
      tip: firstClear
        ? `Элитный вариант этапа: враги на ${STAGE_ELITE_LEVEL_BONUS} уровней сильнее. Первая победа: +${rw.gold} зол., +${rw.diamonds} алм., +${rw.shards} оск. ${HERO_DB[rw.shardHeroId].name}.`
        : `Элита этапа ${getStageLabel(st)}: враги на ${STAGE_ELITE_LEVEL_BONUS} уровней сильнее. Повторная победа приносит только золото (+${rw.gold}).`,
      modLabel: firstClear
        ? `Элита · ур. +${STAGE_ELITE_LEVEL_BONUS} · награда за первое прохождение`
        : `Элита · ур. +${STAGE_ELITE_LEVEL_BONUS}`,
    };
  }

  if (mode === 'faction_tower') {
    const f: StandardFactionId = faction ?? 'light';
    const floor = Math.min(FACTION_TOWER_MAX_FLOOR, Math.max(1, targetNum ?? getFactionTowerFloor(prog, f)));
    const def = getFactionTowerFloorDef(f, floor);
    const meta = FACTION_TOWER_META[f];
    const enemies = def.isBoss ? def.enemies : def.enemies.slice(0, prog.format);
    return {
      mode: 'faction_tower',
      title: `${meta.title} · Этаж ${def.floor}`,
      subtitle: meta.subtitle,
      factionTowerFaction: f,
      factionTowerFloor: def.floor,
      enemies,
      enemyLevel: def.enemyLevel,
      enemyPower: getFactionTowerPower(f, def.floor, prog.format),
      enemyLayout: getEnemyDefaultLayout(enemies),
      threats: analyzeEnemyThreats(enemies),
      tip: def.shardReward
        ? `Награда за этаж: +${def.shardReward.count} осколков ${HERO_DB[def.shardReward.heroId].name} и ${def.diamondReward} алмазов!`
        : `Допускаются только герои фракции «${FACTIONS[f].name}», Люнокс (Порядок) и гибриды.`,
      modLabel: `${FACTIONS[f].name} + Люнокс/гибриды`,
    };
  }
  if (mode === 'tower') {
    const floor = Math.max(1, Math.floor(targetNum ?? prog.towerFloor ?? 1));
    const def = getTowerFloorDef(floor);
    const enemies = def.isBoss ? def.enemies : def.enemies.slice(0, prog.format);
    return {
      mode: 'tower',
      title: `Башня Зари · Ярус ${def.floor}`,
      subtitle: def.title,
      towerFloor: def.floor,
      enemies,
      enemyLevel: def.enemyLevel,
      enemyPower: getTowerFloorPower(def.floor, prog.format),
      enemyLayout: getEnemyDefaultLayout(enemies),
      threats: analyzeEnemyThreats(enemies),
      tip: `${def.modTitle}: ${def.modDesc}`,
      modLabel: `${def.modTitle}: ${def.modDesc}`,
    };
  }
  if (mode === 'boss') {
    return {
      mode: 'boss',
      title: 'Мировой Лорд · 45 секунд',
      subtitle: 'Максимизируй урон ради 4 сундуков с алмазами и свитками',
      enemies: ['guardian'],
      enemyLevel: Math.max(8, Math.round(getSquadPower(prog) / 450)),
      enemyPower: 0,
      enemyLayout: [[1, 1]],
      threats: ['Лорд не погибает — бери сильнейших дамагеров, Люнокс, Мию и Ангелу!'],
      tip: 'Используй «Вдохновение» и «Клинок Отчаяния», чтобы пробить максимальный порог урона за 45 секунд.',
    };
  }
  if (mode === 'labyrinth') {
    const room = Math.min(LABYRINTH_MAX_ROOMS, Math.max(1, targetNum ?? prog.labyrinth?.room ?? 1));
    const branch = prog.labyrinth?.branch ?? 'standard';
    const def = getLabyrinthRoomDef(room, prog, branch);
    const enemies = def.isBoss ? def.enemies : def.enemies.slice(0, prog.format);
    const mult = 1 + (def.enemyLevel - 1) * 0.14;
    const enemyPower = enemies.reduce((sum, id) => {
      const h = HERO_DB[id];
      const bossHp = h.isBoss ? (prog.format === 5 ? 1.45 : 1.1) : 1;
      return sum + Math.round(h.hp * mult * bossHp * 0.45 + h.atk * mult * 4.2 + h.def * mult * 3.5);
    }, 0);
    return {
      mode: 'labyrinth',
      title: `Лабиринт Зари · Зал ${def.room}/${LABYRINTH_MAX_ROOMS}`,
      subtitle: def.title + (!def.isBoss && branch === 'elite' ? ' · Элитный путь (+45%)' : ''),
      labyrinthRoom: def.room,
      enemies,
      enemyLevel: def.enemyLevel,
      enemyPower,
      enemyLayout: getEnemyDefaultLayout(enemies),
      threats: analyzeEnemyThreats(enemies),
      tip: 'Здоровье союзников переносится между залами. Меняй раненых героев на свежих из запаса и собирай синергии реликвий!',
      modLabel:
        !def.isBoss && branch === 'elite'
          ? 'Элитный вызов · +45% наград · Реликвии активны'
          : 'Здоровье переносится · Реликвии Лабиринта активны',
    };
  }

  const st = Math.min(MAX_CAMPAIGN_STAGE, Math.max(1, targetNum ?? prog.stage));
  const enemies = getStageEnemyIds(st, prog.format);
  const enemyLevel = getStageEnemyLevel(st);
  if (difficulty) {
    const rw = getStageDifficultyRewards(st, difficulty);
    const diffName = CAMPAIGN_DIFFICULTY_NAME[difficulty];
    return {
      mode: 'campaign',
      difficulty,
      title: `${diffName} сложность · Этап ${getStageLabel(st)}`,
      subtitle: `${getStageName(st)} · ур. врагов ${enemyLevel + getDifficultyEnemyLevelBonus(difficulty)}`,
      stageNum: st,
      enemies,
      enemyLevel: enemyLevel + getDifficultyEnemyLevelBonus(difficulty),
      enemyPower: Math.round(getStageEnemyPower(st, prog.format) * CAMPAIGN_DIFFICULTY_MULT[difficulty]),
      enemyLayout: getEnemyDefaultLayout(enemies),
      threats: analyzeEnemyThreats(enemies, st),
      tip: `${diffName} сложность: враги ×${CAMPAIGN_DIFFICULTY_MULT[difficulty]} силы. Награда: ${rw.gold} зол., ${rw.diamonds} алм., GP ×${CAMPAIGN_DIFFICULTY_GP_MULT[difficulty]}.`,
      modLabel: `${diffName} · ×${CAMPAIGN_DIFFICULTY_MULT[difficulty]} сила · ×${CAMPAIGN_DIFFICULTY_GP_MULT[difficulty]} GP`,
    };
  }
  return {
    mode: 'campaign',
    title: `Кампания · Этап ${getStageLabel(st)}`,
    subtitle: getStageName(st),
    stageNum: st,
    enemies,
    enemyLevel,
    enemyPower: getStageEnemyPower(st, prog.format),
    enemyLayout: getEnemyDefaultLayout(enemies),
    threats: analyzeEnemyThreats(enemies, st),
    tip: getStageTip(st),
  };
}

// === COMMANDER ACHIEVEMENTS (12 LONG-GAME MILESTONES) ===
export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  diamonds: number;
  scrolls: number;
  gold: number;
  getProgress: (prog: GameProgress) => { current: number; target: number };
}

export const ACHIEVEMENT_DEFS: AchievementDef[] = [
  {
    id: 'first_blood',
    title: 'Первые шаги рассвета',
    desc: 'Одержи 3 победы в любых боях',
    gold: 600,
    diamonds: 150,
    scrolls: 1,
    getProgress: (p) => ({ current: getAccountStats(p).wins, target: 3 }),
  },
  {
    id: 'chapter_1',
    title: 'Хранитель Долины ветров',
    desc: 'Победи Небесного Стража (этап 1-4)',
    gold: 1000,
    diamonds: 250,
    scrolls: 2,
    getProgress: (p) => ({ current: Math.min(4, Math.max(0, p.stage - 1)), target: 4 }),
  },
  {
    id: 'campaign_clear',
    title: 'Герой Земель Рассвета',
    desc: `Пройди все ${MAX_CAMPAIGN_STAGE} этапов кампании`,
    gold: 2500,
    diamonds: 600,
    scrolls: 3,
    getProgress: (p) => ({
      current: Math.min(MAX_CAMPAIGN_STAGE, Math.max(0, p.stage - 1)),
      target: MAX_CAMPAIGN_STAGE,
    }),
  },
  {
    id: 'unlock_legend',
    title: 'Первый зов легенды',
    desc: 'Открой 11 или более героев в коллекции',
    gold: 800,
    diamonds: 200,
    scrolls: 1,
    getProgress: (p) => ({ current: getUnlockedHeroIds(p).length, target: 11 }),
  },
  {
    id: 'unlock_all',
    title: 'Великий пантеон',
    desc: `Собери всех ${PLAYABLE_IDS.length} героев (включая Порядок и Хаос)`,
    gold: 5000,
    diamonds: 1200,
    scrolls: 5,
    getProgress: (p) => ({ current: getUnlockedHeroIds(p).length, target: PLAYABLE_IDS.length }),
  },
  {
    id: 'summoner_15',
    title: 'Искатель знамений',
    desc: 'Соверши 15 призывов в Храме Призыва',
    gold: 1200,
    diamonds: 300,
    scrolls: 2,
    getProgress: (p) => ({ current: p.totalSummons ?? 0, target: 15 }),
  },
  {
    id: 'combo_master',
    title: 'Дирижёр связок',
    desc: 'Активируй 5 командных связок ультимейтов',
    gold: 900,
    diamonds: 220,
    scrolls: 1,
    getProgress: (p) => ({ current: getAccountStats(p).combosTriggered, target: 5 }),
  },
  {
    id: 'tower_5',
    title: 'Восхождение в Башню',
    desc: 'Пройди 5-й босс-ярус Башни Зари',
    gold: 1400,
    diamonds: 300,
    scrolls: 2,
    getProgress: (p) => ({ current: Math.max(0, (p.towerFloor ?? 1) - 1), target: 5 }),
  },
  {
    id: 'tower_15',
    title: 'Покоритель шпилей',
    desc: 'Достигни 15-го яруса Башни Зари',
    gold: 2800,
    diamonds: 600,
    scrolls: 3,
    getProgress: (p) => ({ current: Math.max(0, (p.towerFloor ?? 1) - 1), target: 15 }),
  },
  {
    id: 'boss_hunter',
    title: 'Гроза Мирового Лорда',
    desc: 'Нанеси 50 000+ урона Мировому Лорду за один бой',
    gold: 1600,
    diamonds: 350,
    scrolls: 2,
    getProgress: (p) => ({ current: p.worldBossBest ?? 0, target: 50_000 }),
  },
  {
    id: 'blacksmith',
    title: 'Мастер Кузницы',
    desc: 'Заточи любой артефакт MLBB до +3 или выше',
    gold: 1200,
    diamonds: 240,
    scrolls: 1,
    getProgress: (p) => ({
      current: Math.max(0, ...MLBB_ITEMS.map((it) => getItemTier(p, it.id))),
      target: 3,
    }),
  },
  {
    id: 'star_collector',
    title: 'Звёздный отряд',
    desc: 'Набери 30 суммарных звёзд среди всех героев',
    gold: 2000,
    diamonds: 450,
    scrolls: 2,
    getProgress: (p) => ({
      current: PLAYABLE_IDS.reduce((s, id) => s + (isHeroUnlocked(p, id) ? p.owned[id].stars : 0), 0),
      target: 30,
    }),
  },
];

export function getClaimableAchievementCount(prog: GameProgress): number {
  const claimed = new Set(prog.achievementsClaimed || []);
  return ACHIEVEMENT_DEFS.filter((a) => {
    if (claimed.has(a.id)) return false;
    const pr = a.getProgress(prog);
    return pr.current >= pr.target;
  }).length;
}

export const ASSET_SLOTS: AssetSlotDef[] = [
  { key: 'arena_dawn', file: 'arena_dawn.jpg', label: 'Арена: Мост', cat: 'bg', kw: ['arena', 'dawn', 'bridge'] },
  { key: 'portrait_tigreal', file: 'portrait_tigreal.jpg', label: 'Портрет Тигрила', cat: 'portrait', kw: ['tigreal'] },
  { key: 'portrait_layla', file: 'portrait_layla.jpg', label: 'Портрет Лейлы', cat: 'portrait', kw: ['layla'] },
  { key: 'portrait_saber', file: 'portrait_saber.jpg', label: 'Портрет Сабера', cat: 'portrait', kw: ['saber'] },
  { key: 'portrait_estes', file: 'portrait_estes.jpg', label: 'Портрет Эстеса', cat: 'portrait', kw: ['estes'] },
  { key: 'portrait_alice', file: 'portrait_alice.jpg', label: 'Портрет Алисы', cat: 'portrait', kw: ['alice'] },
  { key: 'portrait_balmond', file: 'portrait_balmond.jpg', label: 'Портрет Бальмонда', cat: 'portrait', kw: ['balmond'] },
  { key: 'portrait_franco', file: 'portrait_franco.jpg', label: 'Портрет Франко', cat: 'portrait', kw: ['franco'] },
  { key: 'portrait_nana', file: 'portrait_nana.jpg', label: 'Портрет Наны', cat: 'portrait', kw: ['nana'] },
  { key: 'portrait_alucard', file: 'portrait_alucard.jpg', label: 'Портрет Алукарда', cat: 'portrait', kw: ['alucard'] },
  { key: 'portrait_eudora', file: 'portrait_eudora.jpg', label: 'Портрет Эйдоры', cat: 'portrait', kw: ['eudora'] },
  { key: 'portrait_angela', file: 'portrait_angela.jpg', label: 'Портрет Ангелы', cat: 'portrait', kw: ['angela'] },
  { key: 'portrait_miya', file: 'portrait_miya.jpg', label: 'Портрет Мии', cat: 'portrait', kw: ['miya'] },
  { key: 'portrait_guinevere', file: 'portrait_guinevere.jpg', label: 'Портрет Гвиневры', cat: 'portrait', kw: ['guinevere'] },
  { key: 'portrait_gusion', file: 'portrait_gusion.jpg', label: 'Портрет Госсена', cat: 'portrait', kw: ['gusion'] },
  { key: 'portrait_argus', file: 'portrait_argus.jpg', label: 'Портрет Аргуса', cat: 'portrait', kw: ['argus'] },
  { key: 'portrait_lunox', file: 'portrait_lunox.jpg', label: 'Портрет Люнокс', cat: 'portrait', kw: ['lunox'] },
  { key: 'sprite_tigreal', file: 'sprite_tigreal.png', label: 'Спрайт Тигрила', cat: 'sprite', kw: ['tigreal'] },
  { key: 'sprite_layla', file: 'sprite_layla.png', label: 'Спрайт Лейлы', cat: 'sprite', kw: ['layla'] },
  { key: 'sprite_guardian', file: 'sprite_guardian.png', label: 'Спрайт Стража (Босс)', cat: 'sprite', kw: ['guardian', 'boss', 'lord'] },
];

export const DEFAULT_SLOTS: [number, number][] = [
  [1, 0],
  [0, 1],
  [2, 2],
  [2, 0],
  [0, 2],
];

const BASE_GRID = [1, 3, 8, 2, 6];
const WIDE_GRID = [0, 2, 7, 6, 8];
const gridCoords = (arr: number[]): [number, number][] => arr.map((i) => [i % 3, Math.floor(i / 3)]);

export function getChapterIndex(stage: number): number {
  return Math.min(MAX_CAMPAIGN_CHAPTERS - 1, Math.max(0, Math.floor((stage - 1) / 4)));
}

export function getStageLabel(stage: number): string {
  return stage > MAX_CAMPAIGN_STAGE
    ? 'Финал'
    : `${getChapterIndex(stage) + 1}-${((stage - 1) % 4) + 1}`;
}

export function getStageName(stage: number): string {
  return MISSIONS[stage - 1]?.name ?? 'Рассвет вернулся';
}

export function getStageTip(stage: number): string {
  return MISSIONS[stage - 1]?.tip ?? 'Все 5 глав пройдены! Испытай отряд в Лабиринте, Башне Зари и на Мировом Лорде.';
}

export function getWeekNumber(): number {
  return 100 + Math.floor((Date.now() / 86400000 + 3) / 7);
}

export function formatCash(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}М`;
  if (n >= 10_000) return `${Math.floor(n / 1_000)}т`;
  return n.toLocaleString('ru-RU');
}

// === HERO UNLOCK & HOLY SANCTUARY RESONANCE (MLA CORE MECHANIC) ===
export function isHeroUnlocked(prog: GameProgress, id: PlayableHeroId): boolean {
  const own = prog.owned[id];
  if (!own) return false;
  return own.unlocked !== false;
}

export function getUnlockedHeroIds(prog: GameProgress): PlayableHeroId[] {
  return PLAYABLE_IDS.filter((id) => isHeroUnlocked(prog, id));
}

export function getResonanceLevel(prog: GameProgress): number {
  if (prog.resonanceEnabled === false) return 1;
  const levels = getUnlockedHeroIds(prog)
    .map((id) => prog.owned[id]?.level ?? 1)
    .sort((a, b) => b - a);
  if (levels.length === 0) return 1;
  const topFive = levels.slice(0, Math.min(5, levels.length));
  return topFive[topFive.length - 1] || 1;
}

export function getEffectiveHeroLevel(prog: GameProgress, id: PlayableHeroId): number {
  const own = prog.owned[id];
  if (!own) return 1;
  if (!isHeroUnlocked(prog, id)) return own.level;
  const res = getResonanceLevel(prog);
  return prog.resonanceEnabled === false ? own.level : Math.max(own.level, res);
}

export function getHeroStat(
  id: PlayableHeroId,
  key: 'hp' | 'atk' | 'def',
  level: number,
  stars: number,
  soulVessel = 0,
  awakened = 0
): number {
  const h = HERO_DB[id];
  const svMult = 1 + soulVessel * 0.025;
  return Math.round(h[key] * (1 + (level - 1) * 0.14) * (1 + (stars - 1) * 0.2) * svMult * getAwakenStatMult(awakened));
}

export function getHeroEffectiveStatsAtLevel(
  prog: GameProgress,
  id: PlayableHeroId,
  level: number
): { hp: number; atk: number; def: number } {
  const own = prog.owned[id];
  const stars = own?.stars ?? 1;
  const sv = own?.soulVessel ?? 0;
  const aw = getAwakenedTier(own);
  const emb = getHeroEmblemBonuses(prog, id);
  const tier = getItemTier(prog, own?.item ?? null);

  let hp = Math.round(getHeroStat(id, 'hp', level, stars, sv, aw) * emb.hpMult);
  let atk = Math.round(getHeroStat(id, 'atk', level, stars, sv, aw) * emb.atkMult);
  let def = Math.round(getHeroStat(id, 'def', level, stars, sv, aw) * emb.defMult);

  if (own?.item === 'bod') atk = Math.round(atk * (1.3 + tier * 0.05));
  if (own?.item === 'brute_force') hp = Math.round(hp * (1.25 + tier * 0.05));
  if (own?.item === 'immortality') hp = Math.round(hp * (1 + tier * 0.04));
  if (own?.item === 'athena') def = Math.round(def * (1 + tier * 0.04));
  if (own?.item === 'haas') atk = Math.round(atk * (1 + tier * 0.03));
  if (own?.item === 'golden_staff') atk = Math.round(atk * (1 + tier * 0.03));
  if (own?.item === 'queens_wings') hp = Math.round(hp * (1.12 + tier * 0.04));

  return { hp, atk, def };
}

export function getActiveSquadIds(prog: GameProgress): PlayableHeroId[] {
  const valid = prog.squad.filter((id) => isHeroUnlocked(prog, id));
  if (valid.length >= prog.format) return valid.slice(0, prog.format);
  const pool = getUnlockedHeroIds(prog);
  const merged = [...valid];
  for (const id of pool) {
    if (!merged.includes(id)) merged.push(id);
    if (merged.length >= prog.format) break;
  }
  return merged.slice(0, prog.format);
}

export function getSquadLayout(prog: GameProgress): [number, number][] {
  const saved = prog.layouts?.[prog.format];
  const base = DEFAULT_SLOTS.slice(0, prog.format).map((p) => [...p] as [number, number]);
  if (saved && saved.length === prog.format) {
    return saved.map((p) => [p[0], p[1]] as [number, number]);
  }
  return base;
}

// MLA Order/Chaos-aware synergy calculator:
// Order acts as a wildcard for the most numerous standard faction AND grants +12% energy.
// Chaos grants +14% ATK & penetration on its own.
// Having both Order + Chaos triggers Twilight Eclipse (+15% ult power).
export function getActiveSynergies(ids: PlayableHeroId[]): FactionId[] {
  const counts: Record<FactionId, number> = {
    light: 0,
    tech: 0,
    nature: 0,
    dark: 0,
    order: 0,
    chaos: 0,
  };
  ids.forEach((id) => {
    const h = HERO_DB[id];
    if (!h) return;
    // Гибрид считается в ОБЕИХ фракциях (Каэдэ: chaos + dark).
    if (h.faction) counts[h.faction]++;
    if (h.faction2) counts[h.faction2]++;
  });

  const active: FactionId[] = [];
  let topStd: FactionId = 'light';
  let topCount = 0;
  for (const f of STANDARD_FACTIONS) {
    if (counts[f] > topCount) {
      topCount = counts[f];
      topStd = f;
    }
  }

  for (const f of STANDARD_FACTIONS) {
    const effective = counts[f] + (f === topStd && topCount > 0 ? counts.order : 0);
    if (effective >= 2) active.push(f);
  }
  if (counts.order >= 1) active.push('order');
  if (counts.chaos >= 1) active.push('chaos');
  return active;
}

export function hasEclipseResonance(ids: PlayableHeroId[]): boolean {
  const hasFaction = (f: FactionId) => ids.some((id) => getHeroFactions(id).includes(f));
  return hasFaction('order') && hasFaction('chaos');
}

export function getAfkRewards(prog: GameProgress): { sec: number; gold: number; dia: number } {
  const sec = Math.min(3600 * 12, Math.max(0, Math.floor((Date.now() - prog.lastAfk) / 1000)));
  const towerBonus = Math.max(0, (prog.towerFloor ?? 1) - 1) * 0.8;
  return {
    sec,
    gold: Math.floor(sec * (6 + prog.stage * 2 + towerBonus)),
    dia: Math.floor(sec / 8),
  };
}

export const INSTANT_REWARD_COSTS = [0, 50, 100] as const;
export const INSTANT_REWARD_MAX_DAILY = INSTANT_REWARD_COSTS.length;
export const CHAPTER_CHEST_DIAMONDS = 300;
export const CHAPTER_CHEST_SCROLLS = 1;

export function getInstantRewardState(prog: GameProgress): {
  dayKey: string;
  count: number;
  remaining: number;
  nextCost: number;
  gold: number;
  dia: number;
} {
  const dayKey = getTodayKey();
  const count = prog.instantReward?.dayKey === dayKey ? prog.instantReward.count : 0;
  const remaining = Math.max(0, INSTANT_REWARD_MAX_DAILY - count);
  const nextCost = remaining > 0 ? INSTANT_REWARD_COSTS[count] : 0;
  const towerFloor = Math.max(1, prog.towerFloor ?? 1);
  return {
    dayKey,
    count,
    remaining,
    nextCost,
    gold: Math.round(900 + prog.stage * 420 + (towerFloor - 1) * 90),
    dia: Math.round(60 + prog.stage * 8),
  };
}

export function isChapterChestClaimed(prog: GameProgress, chapterIdx: number): boolean {
  return (prog.chapterChestsClaimed || []).includes(chapterIdx);
}

export function isChapterChestReady(prog: GameProgress, chapterIdx: number): boolean {
  if (chapterIdx < 0 || chapterIdx >= MAX_CAMPAIGN_CHAPTERS) return false;
  return prog.stage > (chapterIdx + 1) * 4 && !isChapterChestClaimed(prog, chapterIdx);
}

export function hasAnyClaimableChapterChest(prog: GameProgress): boolean {
  for (let i = 0; i < MAX_CAMPAIGN_CHAPTERS; i++) {
    if (isChapterChestReady(prog, i)) return true;
  }
  return false;
}

export function getLeagueBook(prog: GameProgress): LeagueProgress {
  return prog.league
    ? {
        log: [...prog.league.log],
        wins: [...prog.league.wins],
        rounds: [...prog.league.rounds],
        order: prog.league.order,
      }
    : { log: [], wins: [], rounds: [], order: 0 };
}

export function createLeagueDraft(
  prog: GameProgress,
  rivalIdx: number,
  kind: 'duel' | 'cup' | 'week' = 'duel'
): LeagueDraft {
  const rival = RIVALS[rivalIdx];
  const size: 3 | 5 = kind === 'duel' ? prog.format : 3;
  const book = getLeagueBook(prog);
  const prev = book.log.find((x) => x.id === rivalIdx);
  const spread = kind === 'duel' && Boolean(prev) && !prev!.text.startsWith('Края');
  const unlocked = getUnlockedHeroIds(prog);
  const mine: PlayableHeroId[] =
    kind === 'week'
      ? ['franco', 'estes', 'nana']
      : ([...new Set([...prog.squad.filter((id) => isHeroUnlocked(prog, id)), ...unlocked])].slice(
          0,
          size
        ) as PlayableHeroId[]);
  const layout =
    kind === 'week'
      ? gridCoords(BASE_GRID.slice(0, 3))
      : prog.layouts?.[size]
        ? prog.layouts[size]!.map((p) => [p[0], p[1]] as [number, number])
        : gridCoords(BASE_GRID.slice(0, size));

  return {
    i: rivalIdx,
    name: rival.name,
    kind,
    style: rival.style,
    weak: rival.weak,
    mine,
    order: book.order,
    foeOrder: rival.order,
    enemy: rival.ids.slice(0, size),
    layout,
    formation: gridCoords((spread ? WIDE_GRID : BASE_GRID).slice(0, size)),
    change: spread
      ? 'Края · теперь передняя пара разошлась по флангам.'
      : kind === 'duel' && prev
        ? 'Центр · вернул одного героя в авангард.'
        : 'Центр · один герой впереди.',
    open: false,
    swapped: false,
    events: [],
  };
}

export function simulateQuickAiMatch(x: number, y: number): number {
  const makeTeam = (idx: number) =>
    RIVALS[idx].ids.slice(0, 3).map((id) => ({ ...HERO_DB[id], hp: HERO_DB[id].hp }));
  const a = makeTeam(x);
  const b = makeTeam(y);
  for (let n = 0; n < 100 && a.length && b.length; n++) {
    const turns: [typeof a, typeof b][] = n % 2 ? [[a, b], [b, a]] : [[b, a], [a, b]];
    for (const [s, t] of turns) {
      for (const u of s) {
        if (!t.length) break;
        if ((u.id === 'estes' || u.id === 'angela') && n % 3 === 2) s[0].hp += u.atk * 1.5;
        const k = u.assassin ? t.length - 1 : 0;
        t[k].hp -= (u.atk * (n % 4 === 3 ? 2.5 : 1) * 100) / (100 + t[k].def);
        if (t[k].hp <= 0) t.splice(k, 1);
      }
    }
  }
  const sumHp = (arr: typeof a) => arr.reduce((v, u) => v + u.hp, 0);
  return sumHp(a) >= sumHp(b) ? x : y;
}

export function getBattleAdvice(res: BattleResultData, prog: GameProgress): string {
  if (res.difficulty) {
    const dn = CAMPAIGN_DIFFICULTY_NAME[res.difficulty];
    if (res.win) {
      const next = res.difficulty === 'hard' ? 'Попробуй кошмарную сложность!' : 'Кошмар покорён — ты легенда Рассвета!';
      return `${dn} сложность этапа ${getStageLabel(res.stage)} пройдена! ${next}`;
    }
    return `${dn} сложность этапа ${getStageLabel(res.stage)}: враги ×${CAMPAIGN_DIFFICULTY_MULT[res.difficulty]} силы. Подтяни уровни и собери синергии.`;
  }
  if (res.eliteStage) {
    return res.win
      ? `Элитный этап ${getStageLabel(res.eliteStage)} пройден! Проходи элиту других этапов ради осколков легенд.`
      : `Элита этапа ${getStageLabel(res.eliteStage)} на ${STAGE_ELITE_LEVEL_BONUS} уровней сильнее обычного боя. Подтяни уровни героев и собери синергии.`;
  }
  if (res.worldBoss) {
    return `Отличный замер урона! Пробуй Люнокс, Лейлу, Мию и Ангелу для новых рекордов по Лорду.`;
  }
  if (res.factionTower) {
    const meta = FACTION_TOWER_META[res.factionTower.faction];
    return res.win
      ? `${meta.title}: этаж ${res.factionTower.floor} пройден! Впереди новые осколки легенд и алмазы.`
      : `Подними уровень героев фракции «${FACTIONS[res.factionTower.faction].name}» или включи Резонанс перед штурмом этажа ${res.factionTower.floor}.`;
  }
  if (res.towerFloor) {
    return res.win
      ? `Ярус ${res.towerFloor} покорен! Башня Зари открывает следующий этаж.`
      : `Усиль артефакты в Кузнице или активируй синергию Порядка/Хаоса для прорыва яруса ${res.towerFloor}.`;
  }
  const e = res.events;
  if (res.trial >= 0) return res.win ? 'Условие испытания выполнено!' : TRIALS[res.trial].fail;
  if (res.win) {
    if (res.training) return 'Практика завершена.';
    if (res.stage >= MAX_CAMPAIGN_STAGE) return 'Все пять глав пройдены! Впереди Башни фракций, Лабиринт и Мировой Лорд.';
    return `Далее · ${getStageLabel(prog.stage)} ${getStageName(prog.stage)}`;
  }
  if (res.allies.length < prog.format) return 'Есть свободные места. Добавь героев в отряд.';
  if (e.protected > 0) return 'Сова поглотила часть урона. Сначала выбери её спутников.';
  if (e.wave > 0) return `Волна задела ${e.wave} героев. Разведи их по разным линиям.`;
  if (e.slam > 0) return 'Кара прошла без защиты. Сбереги Эгиду или оглушение.';
  if (e.volley > 0) return 'Залп попал по правому флангу. Переставь героев в центр или влево.';
  if (e.jump > 0 && e.rear > 0) return 'Тыл пал после прыжка. Оставь там танка со щитом.';
  if (res.timerLeft <= 0) return 'Время вышло. Сосредоточь атаки на одном враге.';
  return `Первым выбыл ${e.first || 'герой'}. Дай ему щит или попробуй Эстеса / Ангелу.`;
}

export function getCampfireQuote(res: BattleResultData): string | null {
  if (!res.win || res.training || res.towerFloor || res.worldBoss || res.eliteStage || res.difficulty || res.stage !== 4)
    return null;
  if (res.interrupts > 0) return 'У костра · «Так вовремя! Я уже зажмурилась», — Лейла.';
  if (res.events.blocks > 0) return 'У костра · «Щит выдержал. А кружка нет», — Тигрил.';
  return 'У костра · «Мы на перевале. Кто за чаем?» — Нана.';
}

export const FREE_SUMMON_COOLDOWN_MS = 5 * 60 * 1000;
export const SUMMON_PITY_MAX = 10;
export const SACRED_PITY_MAX = 8;

export function getFreeSummonRemainingMs(prog: GameProgress): number {
  if (!prog.freeSummonAt) return 0;
  return Math.max(0, prog.freeSummonAt + FREE_SUMMON_COOLDOWN_MS - Date.now());
}

export function getHeroPower(prog: GameProgress, id: PlayableHeroId): number {
  const own = prog.owned[id];
  if (!own) return 0;
  const effLevel = getEffectiveHeroLevel(prog, id);
  const sv = own.soulVessel ?? 0;
  const aw = getAwakenedTier(own);
  const emb = getHeroEmblemBonuses(prog, id);
  let hp = Math.round(getHeroStat(id, 'hp', effLevel, own.stars, sv, aw) * emb.hpMult);
  let atk = Math.round(getHeroStat(id, 'atk', effLevel, own.stars, sv, aw) * emb.atkMult);
  const def = Math.round(getHeroStat(id, 'def', effLevel, own.stars, sv, aw) * emb.defMult);
  const tier = getItemTier(prog, own.item);
  const tierMult = 1 + tier * 0.14;
  if (own.item === 'bod') atk = Math.round(atk * (1.3 + tier * 0.05));
  if (own.item === 'brute_force') hp = Math.round(hp * (1.25 + tier * 0.05));
  if (own.item === 'queens_wings') hp = Math.round(hp * (1.12 + tier * 0.04));
  if (own.item === 'golden_staff') atk = Math.round(atk * (1.14 + tier * 0.03));
  const itemScore = own.item ? Math.round(210 * tierMult) : 0;
  const embScore = emb.level * 55;
  return Math.round(hp * 0.45 + atk * 4.2 + def * 3.5 + itemScore + embScore);
}

/** Множитель БМ отряда от фракционных синергий (общий для getSquadPower и pickBestSquad). */
export function getSquadSynergyMultiplier(ids: PlayableHeroId[]): number {
  const syns = getActiveSynergies(ids);
  const eclipseBonus = hasEclipseResonance(ids) ? 0.1 : 0;
  return 1 + syns.length * 0.08 + eclipseBonus;
}

export function getSquadPower(prog: GameProgress): number {
  const ids = getActiveSquadIds(prog);
  const base = ids.reduce((sum, id) => sum + getHeroPower(prog, id), 0);
  return Math.round(base * getSquadSynergyMultiplier(ids));
}

/**
 * Лучший состав под текущий формат (3 или 5): перебирает сочетания открытых
 * героев и максимизирует getSquadPower с учётом синергий. Сила героя от состава
 * не зависит, поэтому считается один раз; C(21,5) = 20349 вариантов.
 */
export function pickBestSquad(prog: GameProgress): PlayableHeroId[] {
  const unlocked = getUnlockedHeroIds(prog);
  const size = prog.format === 5 ? 5 : 3;
  if (unlocked.length <= size) return unlocked;

  const powerById = new Map<PlayableHeroId, number>();
  for (const id of unlocked) powerById.set(id, getHeroPower(prog, id));

  let best: PlayableHeroId[] = unlocked.slice(0, size);
  let bestScore = -1;
  let bestBase = -1;
  const combo: PlayableHeroId[] = new Array(size);

  const consider = (base: number) => {
    const score = Math.round(base * getSquadSynergyMultiplier(combo));
    if (score > bestScore || (score === bestScore && base > bestBase)) {
      bestScore = score;
      bestBase = base;
      best = combo.slice();
    }
  };

  const walk = (start: number, depth: number, base: number) => {
    if (depth === size) {
      consider(base);
      return;
    }
    const last = unlocked.length - (size - depth);
    for (let i = start; i <= last; i++) {
      const id = unlocked[i];
      combo[depth] = id;
      walk(i + 1, depth + 1, base + (powerById.get(id) ?? 0));
    }
  };

  walk(0, 0, 0);
  return best;
}

/**
 * Единый источник правды по составу врагов кампании (UI, разведка и движок).
 * Боссовые этапы (каждый 4-й) возвращают полный ростер из MISSIONS: первый
 * элемент — босс, остальные — его крылья (у этапов 4 и 8 крыльев нет).
 */
export function getStageEnemyIds(stageNum: number, format: 3 | 5): UnitId[] {
  const clamped = Math.min(MAX_CAMPAIGN_STAGE, Math.max(1, stageNum));
  const mission = MISSIONS[clamped - 1];
  if (clamped % 4 === 0) {
    return mission.roster;
  }
  return mission.roster.slice(0, format);
}

/** Уровень врагов кампании — один для движка, разведки и превью подготовки. */
export function getStageEnemyLevel(stageNum: number): number {
  const clamped = Math.min(MAX_CAMPAIGN_STAGE, Math.max(1, stageNum));
  return 1 + Math.floor((clamped - 1) * 0.52);
}

// Базовые точки глав и шаг внутри главы. Раньше сила этапа складывалась из
// статов врагов, поэтому этапы с коротким ростером (босс 4/8/12/16/20) давали
// провал до 38% — игрок «отдыхал» после босса. Теперь сила этапа задаётся
// кривой, а состав лишь распределяет её по юнитам.
const STAGE_CHAPTER_BASE = [8400, 11000, 14400, 18800, 24600];
const STAGE_STEP = 0.07;
const STAGE_BOSS_MULT = 1.05;

/** Сила этапа как целевое число: maxDrop 0%, maxJump 1.11, финал/старт 3.78x. */
export function getStageTargetPower(stageNum: number): number {
  const clamped = Math.min(MAX_CAMPAIGN_STAGE, Math.max(1, stageNum));
  const chapter = Math.floor((clamped - 1) / 4);
  const pos = (clamped - 1) % 4;
  const base = STAGE_CHAPTER_BASE[chapter] * (1 + STAGE_STEP * pos);
  return Math.round(base * (clamped % 4 === 0 ? STAGE_BOSS_MULT : 1));
}

// Награды этапа — фиксированная доля от силы этапа, симметрично башне
// (TOWER_GOLD_PER_POWER / TOWER_DIAMOND_PER_POWER). Раньше формула была зашита
// в engine.ts (босс 1500/280, обычный этап 600+90*(s-1) / 85), из-за чего
// золото на единицу силы падало с 0.1406 на боссе 4 до 0.0480 на боссе 20,
// а алмазы — с 0.0262 до 0.0090. Боссовый бонус остался только через силу
// этапа (+5% в STAGE_BOSS_MULT), без отдельной надбавки к награде.
const STAGE_GOLD_PER_POWER = 0.065;
const STAGE_DIAMOND_PER_POWER = 0.01;

export function getStageRewards(stageNum: number): { goldReward: number; diamondReward: number } {
  const power = getStageTargetPower(stageNum);
  return {
    goldReward: Math.round(power * STAGE_GOLD_PER_POWER),
    diamondReward: Math.round(power * STAGE_DIAMOND_PER_POWER),
  };
}

export function getStageEnemyPower(stageNum: number, format: 3 | 5): number {
  const clamped = Math.min(MAX_CAMPAIGN_STAGE, Math.max(1, stageNum));
  const enemies = getStageEnemyIds(clamped, format);
  const target = getStageTargetPower(clamped);

  // Вес юнита — его «сырые» статы, те же коэффициенты, что и в отображении силы.
  const weights = enemies.map((id) => {
    const h = HERO_DB[id];
    const bossHpBoost = h.isBoss && format === 5 ? 1.5 : 1;
    return Math.round(h.hp * bossHpBoost) * 0.45 + h.atk * 4.2 + h.def * 3.5;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  // Распределяем целевое число по ростеру; остаток уходит последнему юниту,
  // чтобы сумма совпадала с целевой ровно (важно для тестов на монотонность).
  let acc = 0;
  enemies.forEach((_, i) => {
    acc += i === enemies.length - 1 ? target - acc : Math.round((target * weights[i]) / totalWeight);
  });
  return target;
}

// ── Элитные этапы кампании ───────────────────────────────────────────────────
// Элита этапа открывается после обычного прохождения (stage < prog.stage):
// те же враги, но на STAGE_ELITE_LEVEL_BONUS уровней выше и с усиленными
// наградами за первое прохождение (осколки легенды, алмазы, двойное золото).

/** Прибавка к уровню врагов на элитном этапе. */
export const STAGE_ELITE_LEVEL_BONUS = 5;
/** Множитель золота этапа за первое прохождение элиты. */
export const ELITE_FIRST_CLEAR_GOLD_MULT = 2;
/** Алмазы за первое прохождение элиты: база + шаг за номер главы (0-based). */
export const ELITE_FIRST_CLEAR_DIAMONDS_BASE = 60;
export const ELITE_FIRST_CLEAR_DIAMONDS_PER_CHAPTER = 10;
/** Осколков легенды за первое прохождение элитного этапа. */
export const ELITE_FIRST_CLEAR_SHARDS = 10;

/** Доступен ли элитный вариант этапа: только для уже пройденных этапов кампании. */
export function isStageEliteUnlocked(prog: GameProgress, stageNum: number): boolean {
  if (!Number.isInteger(stageNum) || stageNum < 1 || stageNum > MAX_CAMPAIGN_STAGE) return false;
  return stageNum < prog.stage;
}

/** Пройден ли элитный вариант этапа (для галочки на карте). */
export function isStageEliteCleared(prog: GameProgress, stageNum: number): boolean {
  return (prog.eliteCleared ?? []).includes(stageNum);
}

/** Уровень врагов элитного этапа — обычный уровень этапа + STAGE_ELITE_LEVEL_BONUS. */
export function getStageEliteLevel(stageNum: number): number {
  return getStageEnemyLevel(stageNum) + STAGE_ELITE_LEVEL_BONUS;
}

/**
 * Превью БМ элитного этапа для экрана подготовки: сила обычного этапа,
 * пересчитанная на прирост статов от +5 уровней (в createUnit статы растут
 * как 1 + (уровень − 1) × 0.14).
 */
export function getStageElitePower(stageNum: number, format: 3 | 5): number {
  const base = getStageEnemyPower(stageNum, format);
  const baseLvl = getStageEnemyLevel(stageNum);
  const eliteLvl = getStageEliteLevel(stageNum);
  const ratio = (1 + (eliteLvl - 1) * 0.14) / (1 + (baseLvl - 1) * 0.14);
  return Math.round(base * ratio);
}

export interface EliteRewards {
  gold: number;
  diamonds: number;
  shards: number;
  shardHeroId: PlayableHeroId;
}

/**
 * Награды элитного этапа. Первое прохождение: золото ×2 от этапа, алмазы
 * 60 + 10×глава, 10 осколков LEGEND_HERO_IDS[(stage−1) % len]. Повтор — только золото этапа.
 */
export function getEliteRewards(stageNum: number, firstClear: boolean): EliteRewards {
  const st = Math.min(MAX_CAMPAIGN_STAGE, Math.max(1, Math.floor(stageNum)));
  const base = getStageRewards(st);
  const shardHeroId = LEGEND_HERO_IDS[(st - 1) % LEGEND_HERO_IDS.length];
  if (!firstClear) {
    return { gold: base.goldReward, diamonds: 0, shards: 0, shardHeroId };
  }
  const chapter = getChapterIndex(st);
  return {
    gold: base.goldReward * ELITE_FIRST_CLEAR_GOLD_MULT,
    diamonds: ELITE_FIRST_CLEAR_DIAMONDS_BASE + ELITE_FIRST_CLEAR_DIAMONDS_PER_CHAPTER * chapter,
    shards: ELITE_FIRST_CLEAR_SHARDS,
    shardHeroId,
  };
}

export function getHeroResetRefund(level: number): number {
  if (level <= 1) return 0;
  let total = 0;
  for (let l = 1; l < level; l++) {
    total += l * 180;
  }
  return total;
}

export const RECOMMENDED_ITEMS: Record<PlayableHeroId, ItemId[]> = {
  tigreal: ['immortality', 'brute_force', 'athena', 'queens_wings'],
  franco: ['athena', 'brute_force', 'immortality', 'queens_wings'],
  balmond: ['queens_wings', 'brute_force', 'haas', 'immortality'],
  layla: ['bod', 'golden_staff', 'haas', 'crystal'],
  saber: ['bod', 'immortality', 'haas', 'golden_staff'],
  alucard: ['haas', 'queens_wings', 'bod', 'brute_force'],
  estes: ['crystal', 'athena', 'immortality', 'golden_staff'],
  nana: ['crystal', 'athena', 'immortality', 'golden_staff'],
  eudora: ['crystal', 'bod', 'athena', 'golden_staff'],
  alice: ['crystal', 'haas', 'queens_wings', 'brute_force'],
  angela: ['crystal', 'golden_staff', 'athena', 'immortality'],
  miya: ['golden_staff', 'bod', 'haas', 'immortality'],
  guinevere: ['crystal', 'queens_wings', 'immortality', 'haas'],
  gusion: ['bod', 'crystal', 'haas', 'immortality'],
  argus: ['golden_staff', 'haas', 'bod', 'queens_wings'],
  lunox: ['crystal', 'bod', 'golden_staff', 'athena'],
  kaede: ['bod', 'crystal', 'haas', 'immortality'],
  morveyn: ['bod', 'haas', 'queens_wings', 'immortality'],
  selesta: ['crystal', 'golden_staff', 'athena', 'immortality'],
  torn: ['immortality', 'athena', 'brute_force', 'queens_wings'],
  veil: ['golden_staff', 'bod', 'haas', 'immortality'],
};

export function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export const DAILY_QUEST_DEFS = [
  {
    id: 0 as const,
    title: 'Боевая победа',
    desc: 'Одержи победу в кампании, Башне Зари или лиге',
    target: 1,
    gold: 700,
    diamonds: 150,
    scrolls: 1,
  },
  {
    id: 1 as const,
    title: 'Зов Храма',
    desc: 'Выполни 1 призыв в Храме Призыва',
    target: 1,
    gold: 600,
    diamonds: 180,
    scrolls: 0,
  },
  {
    id: 2 as const,
    title: 'Мастер тактики',
    desc: 'Улучши героя, артефакт или активируй связку ульт в бою',
    target: 1,
    gold: 850,
    diamonds: 200,
    scrolls: 1,
  },
] as const;

export function getDailyQuests(prog: GameProgress) {
  const today = getTodayKey();
  if (prog.quests && prog.quests.dayKey === today) {
    return prog.quests;
  }
  return {
    dayKey: today,
    battlesWon: 0,
    summonsDone: 0,
    upgradesOrCombos: 0,
    claimed: [false, false, false] as [boolean, boolean, boolean],
  };
}

export function getClaimableQuestCount(prog: GameProgress): number {
  const q = getDailyQuests(prog);
  const progress = [q.battlesWon, q.summonsDone, q.upgradesOrCombos];
  return DAILY_QUEST_DEFS.filter((def, idx) => !q.claimed[idx] && progress[idx] >= def.target).length;
}

export function getAccountStats(prog: GameProgress) {
  return (
    prog.stats || {
      battles: 0,
      wins: 0,
      combosTriggered: 0,
      bossInterrupts: 0,
      discoveredCombos: [],
      heroUsage: {},
    }
  );
}

export function getEffectiveSpeed(prog: GameProgress): 1 | 2 | 3 {
  if (prog.speedMode === 1 || prog.speedMode === 2 || prog.speedMode === 3) return prog.speedMode;
  return prog.fast ? 2 : 1;
}

function makeDefaultOwned(): Record<PlayableHeroId, OwnedHeroState> {
  return {
    tigreal: { level: 3, stars: 1, item: 'immortality', unlocked: true, shards: 0, soulVessel: 0 },
    saber: { level: 3, stars: 1, item: 'bod', unlocked: true, shards: 0, soulVessel: 0 },
    layla: { level: 3, stars: 1, item: 'haas', unlocked: true, shards: 0, soulVessel: 0 },
    franco: { level: 3, stars: 1, item: 'athena', unlocked: true, shards: 0, soulVessel: 0 },
    estes: { level: 3, stars: 1, item: 'crystal', unlocked: true, shards: 0, soulVessel: 0 },
    alice: { level: 3, stars: 1, item: null, unlocked: true, shards: 0, soulVessel: 0 },
    balmond: { level: 3, stars: 1, item: null, unlocked: true, shards: 0, soulVessel: 0 },
    nana: { level: 3, stars: 1, item: null, unlocked: true, shards: 0, soulVessel: 0 },
    alucard: { level: 3, stars: 1, item: null, unlocked: true, shards: 0, soulVessel: 0 },
    eudora: { level: 3, stars: 1, item: null, unlocked: true, shards: 0, soulVessel: 0 },
    // 11 Summonable Legends (unlocked via Summon Temple or Shards!)
    angela: { level: 1, stars: 2, item: null, unlocked: false, shards: 10, soulVessel: 0 },
    miya: { level: 1, stars: 2, item: null, unlocked: false, shards: 10, soulVessel: 0 },
    guinevere: { level: 1, stars: 2, item: null, unlocked: false, shards: 5, soulVessel: 0 },
    gusion: { level: 1, stars: 2, item: null, unlocked: false, shards: 5, soulVessel: 0 },
    argus: { level: 1, stars: 3, item: null, unlocked: false, shards: 0, soulVessel: 0 },
    lunox: { level: 1, stars: 3, item: null, unlocked: false, shards: 0, soulVessel: 0 },
    // 5 NEW Legends (kaede / morveyn / selesta / torn / veil) — locked, 0 shards
    kaede: { level: 1, stars: 2, item: null, unlocked: false, shards: 0, soulVessel: 0 },
    morveyn: { level: 1, stars: 2, item: null, unlocked: false, shards: 0, soulVessel: 0 },
    selesta: { level: 1, stars: 2, item: null, unlocked: false, shards: 0, soulVessel: 0 },
    torn: { level: 1, stars: 2, item: null, unlocked: false, shards: 0, soulVessel: 0 },
    veil: { level: 1, stars: 2, item: null, unlocked: false, shards: 0, soulVessel: 0 },
  };
}

export function createDefaultProgress(): GameProgress {
  return {
    gold: 4200,
    diamonds: 3600,
    scrolls: 5,
    stage: 1,
    format: 3,
    activeSpell: 'aegis',
    dockHigh: false,
    lastAfk: Date.now() - 85_000,
    speedMode: 1,
    renderMode: '2d',
    battleView: 'side',
    summonPity: 0,
    sacredPity: 0,
    summonWish: 'lunox',
    summonFaction: 'light',
    freeSummonAt: 0,
    totalSummons: 0,
    resonanceEnabled: true,
    itemTiers: {},
    towerFloor: 1,
    factionTowers: { light: 1, tech: 1, nature: 1, dark: 1 },
    worldBossBest: 0,
    worldBossClaimedTier: 0,
    eliteCleared: [],
    hardCleared: [],
    nightCleared: [],
    towerBest: 0,
    titles: [],
    bestSeasonRank: 0,
    season: createDefaultSeasonState(),
    achievementsClaimed: [],
    roadClaimed: [],
    galleryClaimed: [],
    labyrinth: createDefaultLabyrinthRun(0),
    stats: {
      battles: 0,
      wins: 0,
      combosTriggered: 0,
      bossInterrupts: 0,
      discoveredCombos: [],
      heroUsage: {},
    },
    history: [],
    quests: {
      dayKey: getTodayKey(),
      battlesWon: 0,
      summonsDone: 0,
      upgradesOrCombos: 0,
      claimed: [false, false, false],
    },
    owned: makeDefaultOwned(),
    squad: ['tigreal', 'saber', 'layla', 'franco', 'estes'],
  };
}

function sanitizeStageList(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  return Array.from(
    new Set(
      v.filter(
        (n): n is number =>
          typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= MAX_CAMPAIGN_STAGE
      )
    )
  ).sort((a, b) => a - b);
}

function sanitizeNonNegInt(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
}

function sanitizeTitles(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return Array.from(new Set(v.filter((t): t is string => typeof t === 'string' && t.length > 0 && t.length <= 64)));
}

export function normalizeProgress(raw: Partial<GameProgress>): GameProgress {
  const def = createDefaultProgress();
  const mergedOwned = { ...def.owned };
  if (raw.owned) {
    for (const id of PLAYABLE_IDS) {
      if (raw.owned[id]) {
        const isStarter = STARTER_HERO_IDS.includes(id);
        mergedOwned[id] = {
          ...def.owned[id],
          ...raw.owned[id],
          awakened: clampAwakenTier(raw.owned[id].awakened),
          unlocked:
            raw.owned[id].unlocked !== undefined
              ? raw.owned[id].unlocked
              : isStarter
                ? true
                : def.owned[id].unlocked,
        };
      }
    }
  }
  // Пробуждение нормализуем у всех героев (в т.ч. у дефолтных из старого сейва).
  for (const id of PLAYABLE_IDS) {
    const cur = mergedOwned[id];
    if (cur) mergedOwned[id] = { ...cur, awakened: clampAwakenTier(cur.awakened) };
  }
  return {
    ...def,
    ...raw,
    scrolls: raw.scrolls ?? def.scrolls,
    towerFloor: Math.max(1, typeof raw.towerFloor === 'number' && Number.isFinite(raw.towerFloor) ? Math.floor(raw.towerFloor) : 1),
    factionTowers: {
      light: raw.factionTowers?.light ?? 1,
      tech: raw.factionTowers?.tech ?? 1,
      nature: raw.factionTowers?.nature ?? 1,
      dark: raw.factionTowers?.dark ?? 1,
    },
    resonanceEnabled: raw.resonanceEnabled ?? true,
    renderMode: raw.renderMode === '2d' ? '2d' : '3d',
    battleView: raw.battleView === '3d' ? '3d' : 'side',
    itemTiers: { ...(raw.itemTiers || {}) },
    emblems: { ...(raw.emblems || {}) },
    autoPush: Boolean(raw.autoPush),
    roadClaimed: [...(raw.roadClaimed || [])],
    chapterChestsClaimed: Array.isArray(raw.chapterChestsClaimed) ? [...raw.chapterChestsClaimed] : [],
    eliteCleared: sanitizeStageList(raw.eliteCleared),
    hardCleared: sanitizeStageList(raw.hardCleared),
    nightCleared: sanitizeStageList(raw.nightCleared),
    towerBest: sanitizeNonNegInt(raw.towerBest),
    titles: sanitizeTitles(raw.titles),
    bestSeasonRank: Math.min(5, sanitizeNonNegInt(raw.bestSeasonRank)),
    season: syncSeasonState(raw.season),
    instantReward: raw.instantReward ? { ...raw.instantReward } : undefined,
    galleryClaimed: [...(raw.galleryClaimed || [])],
    labyrinth: raw.labyrinth
      ? {
          ...createDefaultLabyrinthRun(0),
          ...raw.labyrinth,
          pendingChoices: Array.isArray(raw.labyrinth.pendingChoices) ? raw.labyrinth.pendingChoices : [],
          relics: Array.isArray(raw.labyrinth.relics) ? raw.labyrinth.relics : [],
        }
      : createDefaultLabyrinthRun(0),
    owned: mergedOwned,
  };
}

export function loadProgress(): GameProgress {
  const result = readProgressSync();
  if (!result.value) return createDefaultProgress();
  try {
    return normalizeProgress(result.value as Partial<GameProgress>);
  } catch {
    return createDefaultProgress();
  }
}

export function saveProgress(prog: GameProgress): boolean {
  return writeProgressSync(prog);
}

// === SAVE VAULT (AUTO-ROTATED LOCAL BACKUPS) ===
export function loadSaveBackups(): SaveBackupEntry[] {
  return readBackupsSync();
}

export function createSaveBackup(prog: GameProgress, reason: string): SaveBackupEntry[] {
  const existing = loadSaveBackups();
  const entry: SaveBackupEntry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    ts: Date.now(),
    reason,
    stageLabel: getStageLabel(prog.stage),
    towerFloor: prog.towerFloor ?? 1,
    power: getSquadPower(prog),
    progress: JSON.parse(JSON.stringify(prog)),
  };
  const next = [entry, ...existing].slice(0, MAX_SAVE_BACKUPS);
  return writeBackupsSync(next);
}

export function validateImportedProgress(raw: unknown): GameProgress {
  const check = (ok: unknown) => {
    if (!ok) throw new Error('invalid');
  };
  const int = (n: unknown, min = 0, max = 1e12): n is number =>
    typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max;

  check(raw && typeof raw === 'object');
  const d = raw as Record<string, unknown>;
  check(d.format === 3 || d.format === 5);
  check(int(d.stage, 1, 1e7) && int(d.gold) && int(d.diamonds) && int(d.lastAfk, 0, 9e15));
  check(typeof d.activeSpell === 'string' && Object.prototype.hasOwnProperty.call(SPELL_MAP, d.activeSpell));
  check(
    Array.isArray(d.squad) &&
      d.squad.length > 0 &&
      d.squad.length <= 5 &&
      d.squad.every((id) => typeof id === 'string' && PLAYABLE_IDS.includes(id as PlayableHeroId)) &&
      new Set(d.squad).size === d.squad.length
  );
  check(d.plan === undefined || int(d.plan, 0, 2));
  check(d.forkL === undefined || d.forkL === 1 || d.forkL === 2);

  const owned = d.owned as Record<string, { level: unknown; stars: unknown; item: unknown }>;
  check(owned && typeof owned === 'object');
  // Validate starter 10 required; allow older saves without the 5 new legends (normalizeProgress fills them)
  for (const id of STARTER_HERO_IDS) {
    const h = owned[id];
    check(
      h &&
        int(h.level, 1, 1e7) &&
        int(h.stars, 1, 10) &&
        (h.item === null || (typeof h.item === 'string' && Object.prototype.hasOwnProperty.call(ITEM_MAP, h.item)))
    );
  }

  return normalizeProgress(d as Partial<GameProgress>);
}

// === СЕЗОН РАССВЕТА — ре-экспорт для UI и тестов ===
export {
  addSeasonGp,
  applySeasonMissionProgress,
  buySeasonPremium,
  claimSeasonMission,
  claimSeasonRanks,
  claimSeasonRewards,
  getClaimableSeasonCounts,
  getDailyBonusMode,
  getSeasonInfo,
  getSeasonKey,
  getSeasonLevel,
  getSeasonLevelProgress,
  getSeasonMissionStatus,
  getSeasonPassReward,
  getSeasonPassStatus,
  getSeasonRank,
  getWeeklyMissionStatus,
  getWeeklyMissions,
  isStageHardCleared,
  isStageHardUnlocked,
  isStageNightCleared,
  isStageNightUnlocked,
  syncSeasonState,
  DAILY_BONUS_LABELS,
  DAILY_BONUS_MODES,
  SEASON_EPOCH,
  SEASON_LENGTH_MS,
  SEASON_DAILY_GP_CAP,
  SEASON_LEVEL_THRESHOLDS,
  SEASON_MISSIONS,
  SEASON_PASS_LEVELS,
  SEASON_PASS_REWARDS,
  SEASON_PREMIUM_COST,
  SEASON_RANKS,
  WEEKLY_MISSION_POOL,
  CAMPAIGN_DIFFICULTY_GP_MULT,
  CAMPAIGN_DIFFICULTY_MULT,
  CAMPAIGN_DIFFICULTY_NAME,
  getBaseGpForEvent,
  getDifficultyFirstClearReward,
  getTowerRecordReward,
  getStageDifficultyRewards,
} from './season.ts';
export type {
  CampaignDifficulty,
  DailyBonusMode,
  SeasonInfo,
  SeasonMissionDef,
  SeasonPassLevelReward,
  SeasonRankDef,
  SeasonRewardBundle,
  SeasonState,
} from './season.ts';
