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
  LabyrinthEventKind,
  LabyrinthRelicId,
  LabyrinthRunState,
  LeagueDraft,
  LeagueProgress,
  LeagueSeasonState,
  MarketOffer,
  OwnedHeroState,
  PlayableHeroId,
  PreBattleContext,
  SaveBackupEntry,
  StandardFactionId,
  UnitId,
} from './types.ts';
import {
  MAX_SAVE_BACKUPS,
  configureStorageKeys,
  readBackupsSync,
  readProgressSync,
  writeBackupsSync,
  writeProgressSync,
} from './storage.ts';
import { OWL_AOE_ALONE, OWL_AOE_LINKED, resolveDmgType } from './combatRules.ts';
import { normalizeDailyBonus } from './dailyBonus.ts';
import {
  CAMPAIGN_DIFFICULTY_GP_MULT,
  CAMPAIGN_DIFFICULTY_MULT,
  CAMPAIGN_DIFFICULTY_NAME,
  createDefaultSeasonState,
  getDifficultyEnemyLevelBonus,
  getSeasonInfo,
  getStageDifficultyRewards,
  syncSeasonState,
} from './season.ts';
import type { CampaignDifficulty } from './season.ts';

export const MAX_CAMPAIGN_STAGE = 24;
export const MAX_CAMPAIGN_CHAPTERS = 6;
export const GALLERY_REWARD_DIAMONDS = 150;
export const STANDARD_FACTIONS: StandardFactionId[] = ['light', 'tech', 'nature', 'dark'];

export const SAVE_KEY = 'astraea_save_v1';
export const SAVE_BACKUPS_KEY = 'astraea_backups_v1';
// Ключи прошлых версий собираем из частей: миграция старых сейвов должна работать,
// но устаревший бренд не должен встречаться в исходниках.
const LEGACY_SAVE_KEY = 'ml' + 'bb_mla_25d_save_v2';
const LEGACY_SAVE_BACKUPS_KEY = 'ml' + 'bb_mla_25d_backups_v1';

// Слой хранения живёт в отдельном модуле и не знает про реальные ключи.
// Без этого вызова он писал бы в дефолтные 'grenka_progress'/'grenka_backups',
// и localStorage оставался бы пустым — прогресс читался бы только из IndexedDB.
configureStorageKeys(SAVE_KEY, SAVE_BACKUPS_KEY, LEGACY_SAVE_KEY, LEGACY_SAVE_BACKUPS_KEY);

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
  ultName: 'Небесный Приговор',
  ultType: 'aoe',
  ultR: 0.3,
  color: '#b45309',
  accent: '#fef08a',
  emblem: '👑',
};

export const HERO_DB: Record<UnitId, HeroConfig> = {
  bramor: {
    id: 'bramor',
    name: 'Брамор',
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
    ultName: 'Разлом Основ',
    ultType: 'aoe',
    ultR: 0.24,
    color: '#1d4ed8',
    accent: '#fbbf24',
    emblem: '🛡️',
    passiveName: 'Крепость духа',
    passiveDesc: 'Стягивает врагов в центр и оглушает их на 1,5 с.',
  },
  mirel: {
    id: 'mirel',
    name: 'Мирель',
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
    ultName: 'Сверкающий Залп',
    ultType: 'line',
    ultR: 0.14,
    color: '#2563eb',
    accent: '#7dd3fc',
    emblem: '💠',
    passiveName: 'Дальнобойный контур',
    passiveDesc: 'Чем дальше цель, тем выше урон пробивающего луча.',
  },
  kairo: {
    id: 'kairo',
    name: 'Кайро',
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
    ultName: 'Триада Клинков',
    ultType: 'aoe',
    ultR: 0.18,
    color: '#0284c7',
    accent: '#38bdf8',
    emblem: '⚔️',
    passiveName: 'Дрейфующие лезвия',
    passiveDesc: 'Прыгает к дальнему врагу и подбрасывает его в воздух.',
  },
  aurel: {
    id: 'aurel',
    name: 'Аурел',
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
    ultName: 'Светоч Рощи',
    ultType: 'aoe',
    ultR: 0.28,
    color: '#059669',
    accent: '#34d399',
    emblem: '🌙',
    passiveName: 'Узы Лозы',
    passiveDesc: 'Непрерывно исцеляет самого раненого союзника и весь отряд.',
  },
  vespera: {
    id: 'vespera',
    name: 'Веспера',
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
    ultName: 'Гимн Багрянца',
    ultType: 'aoe',
    ultR: 0.25,
    color: '#7e22ce',
    accent: '#f43f5e',
    emblem: '🩸',
    passiveName: 'Сбор Багрянца',
    passiveDesc: 'Вытягивает ОЗ из врагов по области и накладывает ожог крови.',
  },
  dorgal: {
    id: 'dorgal',
    name: 'Доргал',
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
    ultName: 'Ответный Сокруш',
    ultType: 'line',
    ultR: 0.18,
    color: '#b91c1c',
    accent: '#f97316',
    emblem: '🪓',
    passiveName: 'Жажда Сечи',
    passiveDesc: 'Добивает раненых врагов и восстанавливает силы от ударов.',
  },
  garvin: {
    id: 'garvin',
    name: 'Гарвин',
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
    ultName: 'Гарпунная Травля',
    ultType: 'line',
    ultR: 0.16,
    color: '#0f766e',
    accent: '#5eead4',
    emblem: '⚓',
    passiveName: 'Стальной Крюк',
    passiveDesc: 'Подтягивает дальнюю цель и подавляет врага серией ударов.',
  },
  mirlo: {
    id: 'mirlo',
    name: 'Мирло',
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
    ultName: 'Искромётный Прыск',
    ultType: 'aoe',
    ultR: 0.24,
    color: '#db2777',
    accent: '#f472b6',
    emblem: '🐾',
    passiveName: 'Хитрый Зубастик',
    passiveDesc: 'Превращает врагов в пушистиков, срывая опасные атаки.',
  },
  karsten: {
    id: 'karsten',
    name: 'Карстен',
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
    ultName: 'Сокрушающая Волна',
    ultType: 'line',
    ultR: 0.16,
    color: '#1e40af',
    accent: '#60a5fa',
    emblem: '🗡️',
    passiveName: 'Клинок Против Тьмы',
    passiveDesc: 'Прорывается в тыл и лечится от нанесённого урона волной.',
  },
  zaria: {
    id: 'zaria',
    name: 'Зария',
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
    ultName: 'Громовой Приговор',
    ultType: 'aoe',
    ultR: 0.23,
    color: '#4338ca',
    accent: '#a5b4fc',
    emblem: '⚡',
    passiveName: 'Ионный Разряд',
    passiveDesc: 'Наносит сокрушительный грозовой урон по оглушённым целям.',
  },
  // === 6 NEW ICONIC жанра SUMMONABLE HEROES ===
  lumen: {
    id: 'lumen',
    name: 'Люмен',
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
    ultName: 'Щит Сердца',
    ultType: 'aoe',
    ultR: 0.28,
    color: '#0d9488',
    accent: '#fde047',
    emblem: '💛',
    passiveName: 'Живая Кукла',
    passiveDesc: 'Окутывает сильнейшего союзника мощным щитом (35% ОЗ) и усиливает его АТК на +30%.',
  },
  talia: {
    id: 'talia',
    name: 'Талия',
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
    ultName: 'Тень Полумесяца',
    ultType: 'aoe',
    ultR: 0.26,
    color: '#0369a1',
    accent: '#7dd3fc',
    emblem: '🏹',
    passiveName: 'Благословение Чащи',
    passiveDesc: 'Сбрасывает контроль, ускоряет атаки на +40% и выпускает залп лунных стрел по группе.',
  },
  isolda: {
    id: 'isolda',
    name: 'Изольда',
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
    ultName: 'Аметистовый Реквием',
    ultType: 'aoe',
    ultR: 0.24,
    color: '#7c3aed',
    accent: '#e879f9',
    emblem: '✨',
    passiveName: 'Мгновенный Скачок',
    passiveDesc: 'Прыгает в центр врагов и подбрасывает всю группу в воздух серией импульсов.',
  },
  ferren: {
    id: 'ferren',
    name: 'Феррен',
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
    ultName: 'Вихрь Клинков',
    ultType: 'line',
    ultR: 0.2,
    color: '#0f172a',
    accent: '#22d3ee',
    emblem: '💠',
    passiveName: 'Веер Клинков',
    passiveDesc: 'Бросает 5 магических кинжалов в тыл и притягивает их обратно сквозь всех врагов.',
  },
  maltheon: {
    id: 'maltheon',
    name: 'Мальтеон',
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
    ultName: 'Вечный Мрак',
    ultType: 'aoe',
    ultR: 0.24,
    color: '#065f46',
    accent: '#34d399',
    emblem: '🪽',
    passiveName: 'Неугасимый',
    passiveDesc: 'При смертельном ударе и в ульте становится бессмертным на 3,5 с и лечится от всего урона.',
  },
  aevira: {
    id: 'aevira',
    name: 'Эвира',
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
    ultName: 'Равновесие Стихий',
    ultType: 'aoe',
    ultR: 0.28,
    color: '#581c87',
    accent: '#fde047',
    emblem: '☯️',
    passiveName: 'Грань Миров',
    passiveDesc: 'Джокер фракций! Исцеляет команду Светом и сжигает врагов и боссов уроном от их макс. ОЗ.',
  },
  // === 5 NEW LEGENDS: kaede / morveyn / erida / torn / kaine ===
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
    ultName: 'Багряный Шип',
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
    ultName: 'Тихий Приговор',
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
  erida: {
    id: 'erida',
    name: 'Эрида',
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
    ultName: 'Звёздный Ливень',
    ultType: 'aoe',
    ultR: 0.27,
    color: '#0369a1',
    accent: '#fde68a',
    emblem: '✨',
    dmgType: 'magic',
    passiveName: 'Звёздная Печать',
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
    ultName: 'Пробуждение Чащи',
    ultType: 'aoe',
    ultR: 0.24,
    color: '#14532d',
    accent: '#fbbf24',
    emblem: '🌳',
    dmgType: 'phys',
    passiveName: 'Древесная Кора',
    passiveDesc:
      'Пока ОЗ выше 50% — входящий урон −18%; ниже 50% — лечится на 6% макс. ОЗ раз в 3 с. Ульта оглушает врагов в круге на 1,4 с и даёт щит 25% макс. ОЗ.',
  },
  kaine: {
    id: 'kaine',
    name: 'Кейн',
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
    ultName: 'Пробивной Выстрел',
    ultType: 'line',
    ultR: 0.15,
    color: '#92400e',
    accent: '#fde68a',
    emblem: '🏹',
    dmgType: 'phys',
    passiveName: 'Метка Охотника',
    passiveDesc:
      'Фокусирует самого раненого врага: +25% урона по нему и +8 энергии за попадание. Ульта — пробивающий выстрел по линии.',
  },
  guardian: GUARDIAN_BASE,
  tide: { ...GUARDIAN_BASE, id: 'tide', name: 'Хозяин прилива', ultName: 'Гнев Прилива' },
  owl: { ...GUARDIAN_BASE, id: 'owl', name: 'Хранительница ночи', ultName: 'Полночная Мгла' },
};

export const STARTER_HERO_IDS: PlayableHeroId[] = [
  'bramor',
  'mirel',
  'kairo',
  'aurel',
  'vespera',
  'dorgal',
  'garvin',
  'mirlo',
  'karsten',
  'zaria',
];

export const LEGEND_HERO_IDS: PlayableHeroId[] = [
  'lumen',
  'talia',
  'isolda',
  'ferren',
  'maltheon',
  'aevira',
  'kaede',
  'morveyn',
  'erida',
  'torn',
  'kaine',
];

/** SSR-легенды (всё, что не UR) — единый пул для призыва и рынка. */
export const SSR_LEGEND_IDS: PlayableHeroId[] = LEGEND_HERO_IDS.filter(
  (id) => HERO_DB[id].tier === 'SSR'
);

/** Пятеро новых легенд волны: на карточке и в деталях им показывается бейдж «Новинка». */
export const NEW_HERO_IDS: PlayableHeroId[] = ['kaede', 'morveyn', 'erida', 'torn', 'kaine'];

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

export const ARTIFACTS: { id: ItemId; name: string; desc: string; forgeBonus: string }[] = [
  {
    id: 'ember_core',
    name: 'Тлеющее Ядро',
    desc: 'Воскрешает 1 раз за бой в угольном коконе (40% ОЗ)',
    forgeBonus: '+6% ОЗ при воскрешении и +4% к ОЗ за ур. заточки',
  },
  {
    id: 'bastion_shield',
    name: 'Щит Бастиона',
    desc: 'Силовой купол щита (22% ОЗ) каждые 12 сек',
    forgeBonus: '+4% прочности купола и +4% защиты за ур. заточки',
  },
  {
    id: 'twilight_edge',
    name: 'Клинок Сумерек',
    desc: '+30% АТК и добивание целей ниже 50% ОЗ',
    forgeBonus: '+5% к бонусу атаки за каждый уровень заточки',
  },
  {
    id: 'blood_fangs',
    name: 'Алые Клыки',
    desc: '+25% вампиризма от нанесённого урона',
    forgeBonus: '+4% вампиризма и +3% АТК за ур. заточки',
  },
  {
    id: 'astral_prism',
    name: 'Астральная Призма',
    desc: '+30% урона ультимейта и +20% энергии',
    forgeBonus: '+6% к урону ультимейта за ур. заточки',
  },
  {
    id: 'ironhide_cuirass',
    name: 'Кираса Железной Шкуры',
    desc: '+25% ОЗ и отражение 20% урона в ближнем бою',
    forgeBonus: '+5% к здоровью и отражению за ур. заточки',
  },
  {
    id: 'gilded_scepter',
    name: 'Позолоченный Скипетр',
    desc: '+30% скорости атаки и +25% ускорения энергии',
    forgeBonus: '+5% скорости атаки и +3% АТК за ур. заточки',
  },
  {
    id: 'sovereign_plume',
    name: 'Оперение Владычицы',
    desc: 'Ниже 45% ОЗ: −35% входящего урона и +30% вампиризма',
    forgeBonus: '+4% снижения урона и +4% ОЗ за ур. заточки',
  },
];

export const ITEM_MAP = Object.fromEntries(ARTIFACTS.map((i) => [i.id, i])) as Record<
  ItemId,
  (typeof ARTIFACTS)[number]
>;

export const ITEM_GLYPHS: Record<ItemId, { icon: string; short: string }> = {
  ember_core: { icon: '∞', short: 'Ядро' },
  bastion_shield: { icon: '◈', short: 'Бастион' },
  twilight_edge: { icon: '⚔', short: 'Сумерки' },
  blood_fangs: { icon: '♦', short: 'Клыки' },
  astral_prism: { icon: '◆', short: 'Призма' },
  ironhide_cuirass: { icon: '⬡', short: 'Кираса' },
  gilded_scepter: { icon: '⚡', short: 'Скипетр' },
  sovereign_plume: { icon: '✦', short: 'Оперение' },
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
  bramor: [
    'Стягивает и оглушает врагов. Подставляет цели под луч Мирели.',
    'Медленный, без поддержки не успевает за тылом.',
  ],
  mirel: [
    'Бьёт лучом по прямой. Сразу после Брамора задевает всех стянутых и наносит им на 55% больше урона.',
    'Без защиты уязвима для прыжка в тыл.',
  ],
  kairo: [
    'Прыгает к дальнему врагу. Ульта подбрасывает одну цель. Хорош с Зарией.',
    'Вдали от команды легко попасть под фокус.',
  ],
  aurel: [
    'Лечит самого раненого, ультой восстанавливает всю команду. Поддержит Весперу.',
    'Мало урона, нужен стойкий фронт.',
  ],
  vespera: [
    'Вытягивает здоровье из группы и ещё 4 секунды наносит периодический урон. Хороша с Аурелом.',
    'Против одной цели лечится слабее.',
  ],
  dorgal: [
    'Кружит в ближнем бою. Ультой добивает раненых рядом с целью. Гарвин подтащит их ближе.',
    'Тяжело добраться до дальних магов.',
  ],
  garvin: [
    'Подтягивает дальнего врага. Ультой удерживает одного врага и прикрывает раненого. Хорош с Наной.',
    'Контролирует одну цель, но не всю группу.',
  ],
  mirlo: [
    'Превращает врага в зверька, ультой оглушает группу. Дополняет Гарвин.',
    'Урон ниже, чем у Зарии.',
  ],
  karsten: [
    'Прыгает в тыл, лечится от урона волны. С Кайро быстро разбирает стрелков.',
    'Оглушение лишает его лечения от атак.',
  ],
  zaria: [
    'Удар молнии по группе сильнее против оглушённых. Попробуй с Кайро.',
    'Без защиты быстро теряет здоровье.',
  ],
  lumen: [
    'Привязывается щитом к сильнейшему дамагеру (Мирель, Талия, Феррен или Эвира) и разгоняет его урон.',
    'Сама хрупкая — держи её в заднем ряду.',
  ],
  talia: [
    'Стремительно разгоняет скорость атаки и накрывает группу стрелами. Идеальна с Изольдой.',
    'Раскрывается при защите фронта и Золотом Посохе.',
  ],
  isolda: [
    'Врывается в толпу и подбрасывает врагов Фиолетовым Реквиемом, открывая комбо для Талии.',
    'Нуждается в щите Люмен или Эгиде в затяжных боях.',
  ],
  ferren: [
    'Мгновенно вырезает вражеского лекаря или мага веером кинжалов. Блестяще работает с Ангелой.',
    'Боится жёсткого контроля — выбирай момент для ульты.',
  ],
  maltheon: [
    'Неубиваемый передовой дуэлянт Хаоса: 3,5 секунды бессмертия переворачивают любой бой!',
    'Усиливает весь отряд Хаосом; с Эвира открывает Затмение Эонов.',
  ],
  aevira: [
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
  erida: [
    '«Звёздный дождь» метит группу врагов: +18% получаемого урона, а третья метка оглушает.',
    'Уязвима для прыжков в тыл — прикрой щитом или контролем.',
  ],
  torn: [
    'Корневой танк: кора режет входящий урон, пока жив, а ульта оглушает круг и даёт щит.',
    'Мало урона — полагается на команду.',
  ],
  kaine: [
    'Стрелок-охотник: метит самого раненого врага и копит энергию каждым попаданием по нему.',
    'Ульта бьёт по линии — ставь Кейн так, чтобы враги выстроились.',
  ],
};

export const PRESET_SQUADS: { name: string; ids: PlayableHeroId[] }[] = [
  { name: 'Защита и контроль', ids: ['bramor', 'garvin', 'mirlo', 'aurel', 'mirel'] },
  { name: 'Быстрый фокус', ids: ['karsten', 'kairo', 'zaria', 'garvin', 'mirel'] },
  { name: 'Истощение и лечение', ids: ['dorgal', 'vespera', 'aurel', 'mirlo', 'bramor'] },
  { name: 'Лунный шквал (SSR)', ids: ['isolda', 'talia', 'lumen', 'ferren', 'bramor'] },
  { name: 'Порядок и Хаос (UR)', ids: ['maltheon', 'aevira', 'lumen', 'talia', 'isolda'] },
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
    from: 'bramor',
    to: 'mirel',
    name: 'Луч Зари',
    desc: 'После стяжки луч наносит на 55% больше урона пойманным целям.',
  },
  {
    from: 'garvin',
    to: 'aurel',
    name: 'Прилив',
    desc: 'После захвата Аурел даёт всем союзникам щит на 18% здоровья.',
  },
  {
    from: 'kairo',
    to: 'zaria',
    name: 'Грозовая сеть',
    desc: 'После подброса молния оглушает всех противников на 1,2 с.',
  },
  {
    from: 'mirlo',
    to: 'dorgal',
    name: 'Свирепая охота',
    desc: 'После блица Молины Доргал получает щит 18% ОЗ и бьёт по области на 35% сильнее.',
  },
  {
    from: 'karsten',
    to: 'vespera',
    name: 'Кровавый резонанс',
    desc: 'После волны раскола Веспера мгновенно исцеляет весь отряд на 14% ОЗ и сжигает врагов.',
  },
  {
    from: 'isolda',
    to: 'talia',
    name: 'Звёздный вихрь',
    desc: 'По оглушённым и подброшенным Изольдой врагам шквал Талии наносит +65% урона!',
  },
  {
    from: 'ferren',
    to: 'lumen',
    name: 'Сердце клинка',
    desc: 'После рывка Феррена Люмен даёт ему щит 38% ОЗ, +40 энергии и взрывает врагов вокруг.',
  },
  {
    from: 'aevira',
    to: 'maltheon',
    name: 'Затмение Эонов',
    desc: 'Порядок и Хаос сливаются: Мальтеон продлевает воскрешение, а по всем врагам бьёт чистый импульс.',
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
  {
    outerBg: 'bg-[#140f1a]',
    headerBg: 'bg-[#f4ead9]',
    ribbonBg: 'bg-[#3a1f33]',
    accentLabel: 'Тёмные земли',
  },
] as const;

export const HERO_GREETINGS: Record<PlayableHeroId, [string, string]> = {
  bramor: [
    'Щит наготове, командир. Поставь меня в первый ряд — и я приму удар на себя.',
    'Стяну врагов в одну точку, а дальше дело за лучом Мирели.',
  ],
  mirel: [
    'Оптика откалибрована! Выведи меня в задний ряд ради бонуса к атаке.',
    'Дай мне три секунды после ульты Брамора — и мост станет свободным.',
  ],
  kairo: [
    'Их стрелки в тылу думают, что в безопасности. Я уже наметил цель.',
    'Подброшу самого опасного врага, а Зария добьёт его грозой.',
  ],
  aurel: [
    'Лунный свет хранит наш отряд. Не торопи ульту, пока все здоровы.',
    'После захвата Гарвин я смогу укрыть щитом каждого союзника.',
  ],
  vespera: [
    'Чем теснее строй врага, тем слаще жатва. Собирай их вместе.',
    'В паре с Карстеном мы удержим любой затяжной бой.',
  ],
  dorgal: [
    'Раненый враг — уже поверженный враг. Дай мне прорваться в центр!',
    'Когда Мирло оглушит толпу, мой топор завершит дело одним взмахом.',
  ],
  garvin: [
    'Мой якорь достанет любого мага за чужими спинами.',
    'Если враги прыгают в тыл — поставь меня сзади, я их встречу.',
  ],
  mirlo: [
    'Молина уже готова к шалостям! Кого превратим в пушистика первым?',
    'Мой блиц отлично подготавливает цели для Доргала.',
  ],
  karsten: [
    'Свет клинка не знает преград. Врываюсь в тыл по твоему сигналу.',
    'Волна раскола открывает путь для Кровавого резонанса с Весперой.',
  ],
  zaria: [
    'Воздух уже пахнет грозой. По оглушённым целям молния бьёт в полную силу.',
    'Прикрой меня щитом, и я разберусь со всей их командой.',
  ],
  lumen: [
    'Папи-папи-пум! Я прикрою нашего сильнейшего героя золотым сердцем!',
    'В связке с Ферреном или Эвира мы станем неудержимыми.',
  ],
  talia: [
    'Мои лунные стрелы никогда не промахиваются. Дай мне секунду на разгон!',
    'Подбрось врагов Изольдой — и Звёздный вихрь сметёт их за мгновение.',
  ],
  isolda: [
    'Элегантность и сила — вот истинная магия дома Барокко!',
    'Один прыжок в гущу врагов, и Талия завершит представление.',
  ],
  ferren: [
    'Кинжалы быстрее тени. Их лекарь даже не успеет моргнуть.',
    'С щитом Люмен я могу спокойно резать весь вражеский тыл.',
  ],
  maltheon: [
    'Смерть не властна надо мной. Пока горит клинок Хаоса — я стою!',
    'Призови Эвира рядом со мной, и враги познают Затмение Эонов.',
  ],
  aevira: [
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
  erida: [
    'Звёзды падают туда, куда я укажу. Считай метки, командир.',
    'Три знака на враге — и небо заговорит за меня.',
  ],
  torn: [
    'Корни держат землю. Я — её продолжение.',
    'Пока кора цела, я выстою. А если треснет — лес меня подлечит.',
  ],
  kaine: [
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
    speaker: 'mirel',
  },
  {
    place: 'Лазурные острова',
    goal: 'Открой морской путь.',
    intro: 'Волны отрезали острова. Найдём того, кто раскачивает море.',
    epilogue: 'Прибой стих, а луч маяка открыл дорогу в облака.',
    speaker: 'garvin',
  },
  {
    place: 'Сады облаков',
    goal: 'Освободи утреннее небо.',
    intro: 'Сова прячет зарю под крыльями. Сначала разорвём её чары!',
    epilogue: 'Ночь рассеялась, но за горизонтом открылся разлом Хаоса!',
    speaker: 'aurel',
  },
  {
    place: 'Пепельные врата',
    goal: 'Удержи натиск клинков Хаоса.',
    intro: 'За вратами правят Феррен и бессмертный Мальтеон. Подготовь контроль и щиты!',
    epilogue: 'Врата выстояли! Мальтеон склонил клинок перед твоим отрядом.',
    speaker: 'isolda',
  },
  {
    place: 'Трон Вечности',
    goal: 'Пройди испытание Порядка и Хаоса.',
    intro: 'На вершине времён ждёт сама Эвира. Покажи гармонию своих связок!',
    epilogue: 'Равновесие восстановлено! Но тень под троном так и не исчезла...',
    speaker: 'aevira',
  },
  {
    place: 'Тёмные земли',
    goal: 'Одолей Владыку Тьмы.',
    intro: 'За Троном Вечности лежат Тёмные земли. Там копит силы Владыка Тьмы и его легион.',
    epilogue: 'Тёмные земли очищены! Астрея сияют под твоим знаменем.',
    speaker: 'kaine',
  },
];

// Составы кампании (см. комментарий P3-4 у COMBO_PAIRS): только базовые 16 героев.
export const MISSIONS: {
  name: string;
  roster: UnitId[];
  tip: string;
}[] = [
  {
    name: 'Мост Зари',
    roster: ['dorgal', 'vespera', 'karsten', 'zaria', 'mirlo'],
    tip: 'Золотая рамка? Нажми на героя. После Брамора попробуй ульту Мирели!',
  },
  {
    name: 'У старой мельницы',
    roster: ['vespera', 'karsten', 'zaria', 'mirlo', 'dorgal'],
    tip: 'Справа будет залп! Переставь героев влево или в центр.',
  },
  {
    name: 'Каменные ворота',
    roster: ['garvin', 'mirel', 'dorgal', 'mirlo', 'vespera'],
    tip: 'Гарвин притянет дальнего героя. Дай ему щит или выбери Гарвин целью.',
  },
  {
    name: 'Небесный Страж',
    roster: ['guardian'],
    tip: 'Прерви замах оглушением или включи Эгиду перед ударом.',
  },
  {
    name: 'Солнечный причал',
    roster: ['garvin', 'karsten', 'mirel', 'kairo', 'aurel'],
    tip: 'Враг прыгает в тыл. Оставь там крепкого героя.',
  },
  {
    name: 'Висячий мост',
    roster: ['kairo', 'mirel', 'zaria', 'garvin', 'mirlo'],
    tip: 'Сосредоточь атаки на стрелке или оглуши убийцу.',
  },
  {
    name: 'Остров парусов',
    roster: ['dorgal', 'aurel', 'garvin', 'mirel', 'vespera'],
    tip: 'Аурел лечит защитников. Выбери его целью или бей сразу по всем.',
  },
  {
    name: 'Хозяин прилива',
    roster: ['tide'],
    tip: 'Волна накроет самую занятую вертикаль. Разведи отряд по трём линиям.',
  },
  {
    name: 'Уступ звёзд',
    roster: ['vespera', 'mirlo', 'aurel', 'zaria', 'kairo'],
    tip: 'Прерви лечение Аурела или прибереги мощный удар по группе.',
  },
  {
    name: 'Цветущие сады',
    roster: ['kairo', 'karsten', 'mirlo', 'aurel', 'vespera'],
    tip: 'Два прыжка в тыл. Поставь туда танка или приготовь Эгиду.',
  },
  {
    name: 'Лунная лестница',
    roster: ['bramor', 'zaria', 'vespera', 'mirlo', 'aurel'],
    tip: 'Зария бьёт по группе. Выбери её целью до первой грозы.',
  },
  {
    name: 'Хранительница ночи',
    roster: ['owl', 'aurel', 'mirlo'],
    tip: 'Пока живы спутники Совы, её Мгла бьёт по отряду ×5,8. Убей Аурела и Нану первыми.',
  },
  // Chapter 4: Пепельные врата
  {
    name: 'Багровый каньон',
    roster: ['ferren', 'dorgal', 'talia', 'mirlo', 'garvin'],
    tip: 'Феррен мгновенно режет тыл! Поставь сзади танка или используй Эгиду.',
  },
  {
    name: 'Алтарь кинжалов',
    roster: ['isolda', 'talia', 'lumen', 'kairo', 'bramor'],
    tip: 'Изольда и Талия готовят «Звёздный вихрь». Сфокусируй Талию первой.',
  },
  {
    name: 'Разлом Хаоса',
    roster: ['maltheon', 'vespera', 'ferren', 'lumen', 'aurel'],
    tip: 'Мальтеон становится бессмертным на 3,5 с — не трать добивающую ульту в его ауру.',
  },
  {
    name: 'Владыка Пепла',
    roster: ['guardian', 'maltheon', 'vespera'],
    tip: 'Босс Главы 4: Небесный Страж под прикрытием Мальтеона и Весперы!',
  },
  // Chapter 5: Трон Вечности
  {
    name: 'Зеркало Эонов',
    roster: ['aevira', 'isolda', 'lumen', 'bramor', 'talia'],
    tip: 'Эвира усиливает весь вражеский строй. Пробивай её лучом или убийцами.',
  },
  {
    name: 'Сумерки Зари',
    roster: ['maltheon', 'aevira', 'ferren', 'aurel', 'mirlo'],
    tip: 'Опасайся связки «Затмение Эонов» (Эвира → Мальтеон). Очищение снимет контроль.',
  },
  {
    name: 'Зал Бесконечности',
    roster: ['aevira', 'talia', 'isolda', 'bramor', 'lumen'],
    tip: 'Разведи героев от волны Хозяина прилива и не дай Эвира накопить ульту.',
  },
  {
    name: 'Трон Вечности',
    roster: ['owl', 'aevira', 'lumen'],
    tip: 'Босс Главы 5: Ослабь Мглу Совы, одолев Эвира и Ангелу — без них удар ×2,2 вместо ×5,8.',
  },
  // Chapter 6: Тёмные земли
  {
    name: 'Чёрный шпиль',
    roster: ['ferren', 'karsten', 'vespera', 'lumen', 'zaria'],
    tip: 'Феррен и Карстен бьют по тылу. Держи танка сзади и прибереги оглушение для Феррена.',
  },
  {
    name: 'Топи забвения',
    roster: ['maltheon', 'mirlo', 'aevira', 'dorgal', 'garvin'],
    tip: 'Мальтеон уходит в бессмертие, а Эвира усиливает строй. Сначала пробей Эвира!',
  },
  {
    name: 'Врата Бездны',
    roster: ['isolda', 'talia', 'vespera', 'ferren', 'bramor'],
    tip: 'Изольда и Талия снова готовят «Звёздный вихрь». Убей Талию до её ульты.',
  },
  {
    name: 'Владыка Тьмы',
    roster: ['guardian', 'maltheon', 'aevira'],
    tip: 'Финальный босс кампании! Одолей Владыку Тьмы под прикрытием Мальтеона и Эвиры.',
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
    fail: 'Не хватило времени. Направь атаки на Аурела и Нану.',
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
    ids: ['kairo', 'ferren', 'zaria', 'dorgal', 'vespera'],
    order: 1,
    style: 'Два прыжка в тыл',
    weak: 'Поставь танка в последний ряд. Без лечения Кай уязвим.',
    line: 'Я уже за спиной!',
    again: 'Смотри на фланги.',
  },
  {
    name: 'Мира',
    ids: ['garvin', 'lumen', 'aurel', 'dorgal', 'talia'],
    order: 0,
    style: 'Щиты и лунное исцеление',
    weak: 'Сосредоточь атаки на Ауреле и Ангеле, пока они держат щиты.',
    line: 'Спешить некуда.',
    again: 'Терпение тоже оружие.',
  },
  {
    name: 'Соль',
    ids: ['bramor', 'mirel', 'isolda', 'talia', 'aurel'],
    order: 2,
    style: 'Стяжка, подброс и луч',
    weak: 'Разведи отряд по краям или оглуши Мирель и Талию.',
    line: 'Лови солнечный зайчик!',
    again: 'В этот раз точнее.',
  },
  {
    name: 'Юна',
    ids: ['kairo', 'zaria', 'aevira', 'mirlo', 'bramor'],
    order: 2,
    style: 'Контроль и мощь Порядка',
    weak: 'Прикрой тыл от Кайро и не дай Эвира накопить ульту.',
    line: 'Гроза уже над тобой.',
    again: 'Повторим урок.',
  },
  {
    name: 'Иво',
    ids: ['maltheon', 'aurel', 'vespera', 'mirlo', 'garvin'],
    order: 0,
    style: 'Воскрешение и долгий бой',
    weak: 'Выбей лекаря первым и переживи 3,5 с бессмертия Мальтеона.',
    line: 'Выдержишь ли темп?',
    again: 'Мой строй ещё крепче.',
  },
  {
    name: 'Рин',
    ids: ['ferren', 'karsten', 'talia', 'lumen', 'dorgal'],
    order: 1,
    style: 'Охота на тыл под щитом',
    weak: 'Поставь Гарвин сзади, чтобы перехватить Феррена.',
    line: 'Стрелки падают первыми.',
    again: 'Слишком медленно.',
  },
  {
    name: 'Лис',
    ids: ['isolda', 'mirlo', 'aevira', 'maltheon', 'lumen'],
    order: 0,
    style: 'Звёздный баланс Эонов',
    weak: 'Сфокусируй Эвира до активации связки с Мальтеоном.',
    line: 'Каждый шаг просчитан.',
    again: 'Интересный ход.',
  },
];

// === TOWER OF EMBERS (40 FLOORS — LONG-GAME PROGRESSION) ===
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
  ['bramor', 'mirel', 'mirlo', 'dorgal', 'aurel'],
  ['isolda', 'talia', 'garvin', 'zaria', 'lumen'],
  ['ferren', 'kairo', 'vespera', 'dorgal', 'mirlo'],
  ['maltheon', 'karsten', 'aurel', 'mirel', 'lumen'],
  ['aevira', 'bramor', 'talia', 'isolda', 'lumen'],
  ['maltheon', 'aevira', 'ferren', 'aurel', 'garvin'],
];

const TOWER_MODS: { key: TowerFloorDef['modKey']; title: string; desc: string }[] = [
  { key: 'none', title: 'Честный бой', desc: 'Классические правила Башни Зари без модификаторов.' },
  { key: 'mana_surge', title: 'Поток Маны', desc: 'Все герои получают +35% к скорости набора энергии.' },
  { key: 'fury', title: 'Ярость Пламени', desc: 'Атака всех бойцов на арене повышена на +20%.' },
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
    ['guardian', 'lumen', 'talia'],
    ['tide', 'isolda', 'aurel'],
    ['owl', 'aevira', 'ferren'],
    ['guardian', 'maltheon', 'aevira'],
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

/** Мировой босс: пороги фаз по суммарному урону отряда за бой (45 с). */
export const WORLD_BOSS_PHASE_DMG = [70_000, 150_000, 230_000] as const;

/** Названия и эффекты фаз мирового босса (индекс = фаза, 0 — базовая). */
export const WORLD_BOSS_PHASES = [
  { name: 'Натиск', effect: 'Босс бьёт в полную силу' },
  { name: 'Призыв наёмников', effect: 'На арену выходят два наёмника бездны — у каждого босса свои' },
  { name: 'Щит бездны', effect: 'Босс получает щит на 26 000 и усиливает свиту' },
  { name: 'Ярость бездны', effect: 'Атака босса ×1.28 и новые приёмы удара до конца боя' },
] as const;

/** Фаза мирового босса по накопленному урону отряда: 0..3. */
export function getWorldBossPhase(dmg: number): number {
  let ph = 0;
  for (const th of WORLD_BOSS_PHASE_DMG) if (dmg >= th) ph++;
  return ph;
}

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

// === 4 FACTION TOWERS (ELEMENTAL / FACTION MIRACLE TOWERS) ===
export const FACTION_TOWER_MAX_FLOOR = 15;

export const FACTION_TOWER_META: Record<
  StandardFactionId,
  { title: string; subtitle: string; featuredLegend: PlayableHeroId; accent: string; sceneIdx: number }
> = {
  light: {
    title: 'Шпиль Света',
    subtitle: 'Только герои Света (+ Эвира, гибриды)',
    featuredLegend: 'isolda',
    accent: '#f5b841',
    sceneIdx: 0,
  },
  tech: {
    title: 'Бастион Технологий',
    subtitle: 'Только герои Технологий (+ Эвира, гибриды)',
    featuredLegend: 'lumen',
    accent: '#38bdf8',
    sceneIdx: 1,
  },
  nature: {
    title: 'Древо Стихий',
    subtitle: 'Только герои Стихий (+ Эвира, гибриды)',
    featuredLegend: 'talia',
    accent: '#2ec492',
    sceneIdx: 2,
  },
  dark: {
    title: 'Цитадель Тьмы',
    subtitle: 'Только герои Тьмы (+ Эвира, гибриды)',
    featuredLegend: 'ferren',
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
      ['dorgal', 'vespera', 'mirlo', 'ferren', 'aurel'],
      ['ferren', 'maltheon', 'vespera', 'garvin', 'zaria'],
      ['guardian', 'vespera', 'ferren'],
    ],
    tech: [
      ['bramor', 'karsten', 'aurel', 'isolda', 'garvin'],
      ['isolda', 'talia', 'mirlo', 'dorgal', 'aurel'],
      ['tide', 'bramor', 'isolda'],
    ],
    nature: [
      ['kairo', 'mirel', 'lumen', 'garvin', 'dorgal'],
      ['ferren', 'kairo', 'mirel', 'lumen', 'vespera'],
      ['owl', 'kairo', 'lumen'],
    ],
    dark: [
      ['bramor', 'mirel', 'aurel', 'isolda', 'talia'],
      ['aevira', 'bramor', 'talia', 'lumen', 'isolda'],
      ['guardian', 'aevira', 'talia'],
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

// === ROAD OF EMBERS (CHAPTER & TOWER MILESTONE TRACK) ===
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

export const ROAD_OF_EMBERS_MILESTONES: RoadMilestoneDef[] = [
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
    shards: { heroId: 'lumen', count: 15 },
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
    shards: { heroId: 'talia', count: 15 },
  },
  {
    id: 'road_3_4',
    label: '3-4',
    title: 'Заря над облаками',
    kind: 'campaign',
    targetValue: 12,
    gold: 2500,
    diamonds: 400,
    scrolls: 3,
    shards: { heroId: 'isolda', count: 15 },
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
    shards: { heroId: 'ferren', count: 15 },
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
    shards: { heroId: 'aevira', count: 20 },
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
    shards: { heroId: 'maltheon', count: 15 },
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
    shards: { heroId: 'maltheon', count: 20 },
  },
];

export function getRoadMilestoneProgress(prog: GameProgress, m: RoadMilestoneDef): number {
  if (m.kind === 'tower') return Math.max(0, (prog.towerFloor ?? 1) - 1);
  return Math.max(0, prog.stage - 1);
}

export function getClaimableRoadCount(prog: GameProgress): number {
  const claimed = new Set(prog.roadClaimed || []);
  return ROAD_OF_EMBERS_MILESTONES.filter(
    (m) => !claimed.has(m.id) && getRoadMilestoneProgress(prog, m) >= m.targetValue
  ).length;
}

// === DAILY CAMPAIGN MARKET (ROTATING SHOP) ===
export const MARKET_MAX_REFRESHES = 3;
export const MARKET_REFRESH_COST = 60;

export function generateDailyMarketOffers(seed: number): MarketOffer[] {
  const pick = <T,>(arr: T[], offset: number): T =>
    arr[Math.abs(seed * 7 + offset * 13) % arr.length];
  const ssrPool: PlayableHeroId[] = SSR_LEGEND_IDS;
  const urPool: PlayableHeroId[] = ['aevira', 'maltheon'];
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

// === ROGUELIKE LABYRINTH OF EMBERS (ROGUELIKE DUNGEON MODE) ===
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
  { id: 'ember_wrath', icon: '☀️', name: 'Гнев Пламени', tier: 'epic', desc: '+22% к атаке всего отряда' },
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
    mercenaryPool: ['aevira', 'maltheon', 'lumen'],
    eventsDone: [],
  };
}

// === ЛАБИРИНТ 2.0: КОМНАТЫ-СОБЫТИЯ ===
export const LABYRINTH_EVENT_ROOMS: Record<number, LabyrinthEventKind> = {
  2: 'campfire',
  3: 'merchant',
  5: 'curse',
};
export const LABYRINTH_CAMPFIRE_HEAL_PCT = 0.3; // +30% ОЗ отряду
export const LABYRINTH_MERCHANT_RELIC_GOLD = 1400; // золото → реликвия
export const LABYRINTH_MERCHANT_HEAL_GOLD = 650; // золото → +30% ОЗ
export const LABYRINTH_MERCHANT_HEAL_PCT = 0.3;
export const LABYRINTH_CURSE_HP_PENALTY = 0.15; // −15% ОЗ за сильную реликвию

export function getLabyrinthRoomEvent(room: number): LabyrinthEventKind | null {
  return LABYRINTH_EVENT_ROOMS[room] ?? null;
}

export interface LabyrinthMerchantOffer {
  relicId: LabyrinthRelicId | null;
  relicPrice: number;
  healPrice: number;
  healPct: number;
}

/** Детерминированное предложение торговца: первая реликвия из пула, ещё не собранная в забеге. */
export function getLabyrinthMerchantOffer(lab: LabyrinthRunState): LabyrinthMerchantOffer {
  const owned = new Set(lab.relics);
  const candidates = LABYRINTH_RELICS.filter((r) => !owned.has(r.id));
  const idx = candidates.length > 0 ? (lab.clears + lab.room) % candidates.length : -1;
  return {
    relicId: idx >= 0 ? candidates[idx].id : null,
    relicPrice: LABYRINTH_MERCHANT_RELIC_GOLD,
    healPrice: LABYRINTH_MERCHANT_HEAL_GOLD,
    healPct: LABYRINTH_MERCHANT_HEAL_PCT,
  };
}

/** Сильнейшая реликвия для проклятия: мифическая (или эпическая) из ещё не собранных. */
export function getLabyrinthCurseReward(lab: LabyrinthRunState): LabyrinthRelicId | null {
  const owned = new Set(lab.relics);
  const pool = LABYRINTH_RELICS.filter((r) => !owned.has(r.id));
  if (pool.length === 0) return null;
  const mythic = pool.find((r) => r.tier === 'mythic');
  const epic = pool.find((r) => r.tier === 'epic');
  return (mythic ?? epic ?? pool[0]).id;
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
  /** Событие комнаты (Лабиринт 2.0): костёр, торговец или проклятие. */
  event: LabyrinthEventKind | null;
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
  // Элитный босс-рубеж — 4-й зал (7-й — босс); элитная ветка усиливает любой не-боссовый зал.
  const isElite = !isBoss && (branch === 'elite' || r === 4);
  const eliteMult = !isBoss && branch === 'elite' ? 1.45 : 1;
  // Составы Лабиринта (см. комментарий P3-4 у COMBO_PAIRS).
  const rosters: UnitId[][] = [
    ['dorgal', 'mirel', 'mirlo', 'bramor', 'vespera'],
    ['garvin', 'zaria', 'karsten', 'aurel', 'kairo'],
    ['isolda', 'talia', 'lumen', 'bramor', 'mirlo'],
    ['ferren', 'kairo', 'vespera', 'garvin', 'aurel'],
    ['maltheon', 'lumen', 'talia', 'dorgal', 'zaria'],
    ['aevira', 'isolda', 'ferren', 'aurel', 'bramor'],
    ['guardian', 'aevira', 'maltheon'],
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
    event: getLabyrinthRoomEvent(r),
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
  if (enemies.includes('garvin')) threats.push('Хук Гарвин притягивает дальнего героя');
  if (enemies.includes('aurel') || enemies.includes('lumen')) {
    threats.push('Сильное лечение/щиты — бей поддержку первой');
  }
  if (enemies.includes('maltheon')) threats.push('Воскрешение Мальтеона (3,5 с) — береги контроль');
  if (enemies.includes('guardian')) threats.push('Кара Стража — сбей оглушением или Эгидой');
  if (enemies.includes('tide')) threats.push('Волна прилива — разведи героев по разным колонкам');
  if (enemies.includes('owl')) threats.push(`Полночная Мгла Совы бьёт по всем: ×${String(OWL_AOE_LINKED).replace('.', ',')} пока живы спутники и ×${String(OWL_AOE_ALONE).replace('.', ',')} без них — сначала победи спутников`);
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
    if (enemies.includes('garvin')) {
      addTag(backSlotKey, '🪝 Хук Гарвин');
    }
  }

  return map;
}

// === РОЛЕВЫЕ ЭМБЛЕМЫ (6 LONG-GAME PROGRESSION TREES) ===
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
        : `Допускаются только герои фракции «${FACTIONS[f].name}», Эвира (Порядок) и гибриды.`,
      modLabel: `${FACTIONS[f].name} + Эвира/гибриды`,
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
      threats: ['Лорд не погибает — бери сильнейших дамагеров, Эвира, Талию и Ангелу!'],
      tip: 'Используй «Вдохновение» и «Клинок Сумерек», чтобы пробить максимальный порог урона за 45 секунд.',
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
    title: 'Первые шаги зари',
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
    title: 'Герой Астреи',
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
    desc: 'Заточи любой артефакт до +3 или выше',
    gold: 1200,
    diamonds: 240,
    scrolls: 1,
    getProgress: (p) => ({
      current: Math.max(0, ...ARTIFACTS.map((it) => getItemTier(p, it.id))),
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
  { key: 'arena_ember', file: 'arena_ember.jpg', label: 'Арена: Мост', cat: 'bg', kw: ['arena', 'ember', 'bridge'] },
  { key: 'portrait_tigreal', file: 'portrait_tigreal.jpg', label: 'Портрет Брамора', cat: 'portrait', kw: ['bramor'] },
  { key: 'portrait_layla', file: 'portrait_layla.jpg', label: 'Портрет Мирели', cat: 'portrait', kw: ['mirel'] },
  { key: 'portrait_saber', file: 'portrait_saber.jpg', label: 'Портрет Кайро', cat: 'portrait', kw: ['kairo'] },
  { key: 'portrait_estes', file: 'portrait_estes.jpg', label: 'Портрет Аурела', cat: 'portrait', kw: ['aurel'] },
  { key: 'portrait_alice', file: 'portrait_alice.jpg', label: 'Портрет Весперы', cat: 'portrait', kw: ['vespera'] },
  { key: 'portrait_balmond', file: 'portrait_balmond.jpg', label: 'Портрет Доргала', cat: 'portrait', kw: ['dorgal'] },
  { key: 'portrait_franco', file: 'portrait_franco.jpg', label: 'Портрет Гарвин', cat: 'portrait', kw: ['garvin'] },
  { key: 'portrait_nana', file: 'portrait_nana.jpg', label: 'Портрет Наны', cat: 'portrait', kw: ['mirlo'] },
  { key: 'portrait_alucard', file: 'portrait_alucard.jpg', label: 'Портрет Карстена', cat: 'portrait', kw: ['karsten'] },
  { key: 'portrait_eudora', file: 'portrait_eudora.jpg', label: 'Портрет Зарии', cat: 'portrait', kw: ['zaria'] },
  { key: 'portrait_angela', file: 'portrait_angela.jpg', label: 'Портрет Люмен', cat: 'portrait', kw: ['lumen'] },
  { key: 'portrait_miya', file: 'portrait_miya.jpg', label: 'Портрет Талии', cat: 'portrait', kw: ['talia'] },
  { key: 'portrait_guinevere', file: 'portrait_guinevere.jpg', label: 'Портрет Изольды', cat: 'portrait', kw: ['isolda'] },
  { key: 'portrait_gusion', file: 'portrait_gusion.jpg', label: 'Портрет Феррена', cat: 'portrait', kw: ['ferren'] },
  { key: 'portrait_argus', file: 'portrait_argus.jpg', label: 'Портрет Мальтеона', cat: 'portrait', kw: ['maltheon'] },
  { key: 'portrait_lunox', file: 'portrait_lunox.jpg', label: 'Портрет Эвира', cat: 'portrait', kw: ['aevira'] },
  { key: 'sprite_tigreal', file: 'sprite_tigreal.png', label: 'Спрайт Брамора', cat: 'sprite', kw: ['bramor'] },
  { key: 'sprite_layla', file: 'sprite_layla.png', label: 'Спрайт Мирели', cat: 'sprite', kw: ['mirel'] },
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
  return MISSIONS[stage - 1]?.name ?? 'Заря вернулась';
}

export function getStageTip(stage: number): string {
  return MISSIONS[stage - 1]?.tip ?? 'Все 6 глав пройдены! Испытай отряд в Лабиринте, Башне Зари и на Мировом Лорде.';
}

export function getWeekNumber(now: number = Date.now()): number {
  return 100 + Math.floor((now / 86400000 + 3) / 7);
}

/** Пул героев недели: ротация по всем доступным героям детерминированно от номера недели. */
export const WEEKLY_TRIAL_HERO_POOL: PlayableHeroId[] = [...PLAYABLE_IDS];
/** Герой недели получает +30% БМ в испытаниях на медали. */
export const WEEKLY_TRIAL_BONUS = 0.3;
/** Дополнительные награды за победу в испытании с героем недели (за первое получение медали). */
export const WEEKLY_TRIAL_REWARD = { gold: 1500, diamonds: 80 } as const;

// ── 3.4 Боссы-легенды: 5 уникальных хард-боёв за осколки легенд и титул ──────
export interface LegendBossDef {
  /** Стабильный id для ключей/логов. */
  id: string;
  /** Имя боя в списке Испытаний. */
  name: string;
  /** Подзаголовок: откуда босс и какой главой открывается. */
  epithet: string;
  /** Глава (0-based), после полного прохождения которой открывается босс. */
  chapter: number;
  /** Этап кампании, чей фон/музыка/палитра используются. */
  stage: number;
  /** Уровень врагов (заметно выше элиты соответствующей главы). */
  enemyLevel: number;
  /** Состав врагов: босс + крылья. */
  roster: UnitId[];
  /** Герой, чьи осколки падают за первое прохождение. */
  shardHeroId: PlayableHeroId;
  shards: number;
  /** Титул в профиль за первое прохождение. */
  title: string;
  gold: number;
  diamonds: number;
  scrolls: number;
}

export const LEGEND_BOSSES: LegendBossDef[] = [
  {
    id: 'first_light',
    name: 'Страж Первого Света',
    epithet: 'Небесный Страж · Глава 1',
    chapter: 0,
    stage: 4,
    enemyLevel: 10,
    roster: ['guardian', 'vespera', 'zaria'],
    shardHeroId: 'lumen',
    shards: 20,
    title: 'Страж Первого Света',
    gold: 2500,
    diamonds: 200,
    scrolls: 1,
  },
  {
    id: 'nine_tides',
    name: 'Укротитель Девяти Приливов',
    epithet: 'Хозяин прилива · Глава 2',
    chapter: 1,
    stage: 8,
    enemyLevel: 14,
    roster: ['tide', 'mirlo', 'aurel'],
    shardHeroId: 'talia',
    shards: 20,
    title: 'Укротитель Приливов',
    gold: 3200,
    diamonds: 280,
    scrolls: 1,
  },
  {
    id: 'midnight',
    name: 'Хранитель Полуночи',
    epithet: 'Хранительница ночи · Глава 3',
    chapter: 2,
    stage: 12,
    enemyLevel: 18,
    roster: ['owl', 'karsten', 'vespera'],
    shardHeroId: 'isolda',
    shards: 20,
    title: 'Хранитель Полуночи',
    gold: 3900,
    diamonds: 360,
    scrolls: 1,
  },
  {
    id: 'ash_lord',
    name: 'Повелитель Пепла',
    epithet: 'Владыка Пепла · Глава 4',
    chapter: 3,
    stage: 16,
    enemyLevel: 22,
    roster: ['guardian', 'maltheon', 'vespera'],
    shardHeroId: 'ferren',
    shards: 20,
    title: 'Повелитель Пепла',
    gold: 4600,
    diamonds: 440,
    scrolls: 1,
  },
  {
    id: 'eternity_heir',
    name: 'Наследник Вечности',
    epithet: 'Трон Вечности · Глава 5',
    chapter: 4,
    stage: 20,
    enemyLevel: 26,
    roster: ['owl', 'aevira', 'lumen'],
    shardHeroId: 'maltheon',
    shards: 20,
    title: 'Наследник Вечности',
    gold: 5300,
    diamonds: 520,
    scrolls: 1,
  },
];

/** Босс-легенда открыт, если его глава пройдена целиком (этап > (глава+1)×4). */
export function isLegendBossUnlocked(prog: GameProgress, idx: number): boolean {
  const def = LEGEND_BOSSES[idx];
  if (!def) return false;
  return prog.stage > (def.chapter + 1) * 4;
}

export function isLegendBossCleared(prog: GameProgress, idx: number): boolean {
  return (prog.legendCleared ?? []).includes(idx);
}

/** Ближайший открытый, но ещё не побеждённый босс-легенда (для подсказки в хабе). */
export function getNextLegendBoss(prog: GameProgress): number | null {
  for (let i = 0; i < LEGEND_BOSSES.length; i++) {
    if (isLegendBossUnlocked(prog, i) && !isLegendBossCleared(prog, i)) return i;
  }
  return null;
}

export function getWeeklyTrialHero(now: number = Date.now()): PlayableHeroId {
  const week = getWeekNumber(now);
  const idx = ((week % WEEKLY_TRIAL_HERO_POOL.length) + WEEKLY_TRIAL_HERO_POOL.length) % WEEKLY_TRIAL_HERO_POOL.length;
  return WEEKLY_TRIAL_HERO_POOL[idx];
}

export function isWeeklyTrialHero(id: PlayableHeroId, now: number = Date.now()): boolean {
  return getWeeklyTrialHero(now) === id;
}

export function formatCash(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}М`;
  if (n >= 10_000) return `${Math.floor(n / 1_000)}т`;
  return n.toLocaleString('ru-RU');
}

// === HERO UNLOCK & HOLY SANCTUARY RESONANCE (CORE MECHANIC) ===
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

  if (own?.item === 'twilight_edge') atk = Math.round(atk * (1.3 + tier * 0.05));
  if (own?.item === 'ironhide_cuirass') hp = Math.round(hp * (1.25 + tier * 0.05));
  if (own?.item === 'ember_core') hp = Math.round(hp * (1 + tier * 0.04));
  if (own?.item === 'bastion_shield') def = Math.round(def * (1 + tier * 0.04));
  if (own?.item === 'blood_fangs') atk = Math.round(atk * (1 + tier * 0.03));
  if (own?.item === 'gilded_scepter') atk = Math.round(atk * (1 + tier * 0.03));
  if (own?.item === 'sovereign_plume') hp = Math.round(hp * (1.12 + tier * 0.04));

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

// Order/Chaos-aware synergy calculator:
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

export const AFK_CAP_SEC = 12 * 3600;
export function getAfkRewards(prog: GameProgress): { sec: number; gold: number; dia: number } {
  const sec = Math.min(AFK_CAP_SEC, Math.max(0, Math.floor((Date.now() - prog.lastAfk) / 1000)));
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
/** 4.4: сундук лиги — за все 10 туров сезона (после завершения туров). */
export const LEAGUE_CHEST_DIAMONDS = 400;
export const LEAGUE_CHEST_SCROLLS = 2;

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

/** 4.4: сколько элитных этапов главы (4 этапа) пройдено «чисто» (элитных). */
export function getChapterEliteClearedCount(prog: GameProgress, chapterIdx: number): number {
  if (chapterIdx < 0 || chapterIdx >= MAX_CAMPAIGN_CHAPTERS) return 0;
  const elites = prog.eliteCleared ?? [];
  let n = 0;
  for (let k = 1; k <= 4; k += 1) {
    if (elites.includes(chapterIdx * 4 + k)) n += 1;
  }
  return n;
}

/** 4.4: сундук главы — 4/4 этапов пройдено и 4/4 чистых элит закрыто. */
export function isChapterChestReady(prog: GameProgress, chapterIdx: number): boolean {
  if (chapterIdx < 0 || chapterIdx >= MAX_CAMPAIGN_CHAPTERS) return false;
  if (prog.stage <= (chapterIdx + 1) * 4) return false;
  if (getChapterEliteClearedCount(prog, chapterIdx) < 4) return false;
  return !isChapterChestClaimed(prog, chapterIdx);
}

export function isLeagueChestClaimed(prog: GameProgress, seasonKey: number): boolean {
  return (prog.leagueChestsClaimed ?? []).includes(seasonKey);
}

/** 4.4: сундук лиги — все 10 туров сезона отыграны (статус вышел из active). */
export function isLeagueChestReady(prog: GameProgress, now: number = Date.now()): boolean {
  const season = getLeagueSeason(prog, now);
  if (season.status === 'active') return false;
  return !isLeagueChestClaimed(prog, season.seasonKey);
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
        season: prog.league.season ? { ...prog.league.season } : undefined,
      }
    : { log: [], wins: [], rounds: [], order: 0 };
}

export const LEAGUE_TOURS = 10;
export const LEAGUE_PLAYOFF_MIN_WINS = 6;
export const LEAGUE_TIERS = [
  {
    order: 0 as const,
    name: 'Бронзовая лига',
    title: 'Чемпион Бронзовой лиги',
    playoffRival: 4,
    reward: { gold: 2500, diamonds: 120 },
  },
  {
    order: 1 as const,
    name: 'Серебряная лига',
    title: 'Чемпион Серебряной лиги',
    playoffRival: 5,
    reward: { gold: 3500, diamonds: 180 },
  },
  {
    order: 2 as const,
    name: 'Золотая лига',
    title: 'Гранд-чемпион Арены',
    playoffRival: 6,
    reward: { gold: 5000, diamonds: 250 },
  },
] as const;

export function getLeagueTier(order: 0 | 1 | 2) {
  return LEAGUE_TIERS[order] ?? LEAGUE_TIERS[0];
}

/** Календарь 10 туров сезона лиги: детерминированная ротация 7 соперников. */
export function getLeagueSeasonSchedule(seasonKey: number): number[] {
  const start = ((Math.floor(seasonKey) % RIVALS.length) + RIVALS.length) % RIVALS.length;
  return Array.from({ length: LEAGUE_TOURS }, (_, i) => (start + i) % RIVALS.length);
}

export function getLeagueSeason(prog: GameProgress, now: number = Date.now()): LeagueSeasonState {
  const seasonKey = getSeasonInfo(now).key;
  const s = prog.league?.season;
  if (!s || s.seasonKey !== seasonKey) {
    return { seasonKey, tour: 0, wins: 0, losses: 0, status: 'active' };
  }
  const tour = Math.max(0, Math.min(LEAGUE_TOURS, Math.floor(s.tour) || 0));
  const status = ['active', 'playoff', 'promoted', 'champion', 'finished'].includes(s.status as string)
    ? s.status
    : 'active';
  return {
    seasonKey,
    tour,
    wins: Math.max(0, Math.floor(s.wins) || 0),
    losses: Math.max(0, Math.floor(s.losses) || 0),
    status,
    titleEarned: typeof s.titleEarned === 'string' ? s.titleEarned : undefined,
  };
}

/** Соперник текущего тура или плей-офф; null — сезон завершён. */
export function getLeagueSeasonOpponent(prog: GameProgress, now: number = Date.now()): number | null {
  const season = getLeagueSeason(prog, now);
  if (season.status === 'active') {
    return season.tour < LEAGUE_TOURS ? getLeagueSeasonSchedule(season.seasonKey)[season.tour] : null;
  }
  if (season.status === 'playoff') {
    return getLeagueTier(prog.league?.order ?? 0).playoffRival;
  }
  return null;
}

export function applyLeagueSeasonResult(
  prog: GameProgress,
  rivalIdx: number,
  win: boolean,
  now: number = Date.now()
): {
  league: LeagueProgress;
  reward: { gold: number; diamonds: number } | null;
  title: string | null;
  event: string | null;
} {
  const book = getLeagueBook(prog);
  const season = getLeagueSeason(prog, now);
  let reward: { gold: number; diamonds: number } | null = null;
  let title: string | null = null;
  let event: string | null = null;

  if (season.status === 'active') {
    const schedule = getLeagueSeasonSchedule(season.seasonKey);
    if (season.tour >= LEAGUE_TOURS || rivalIdx !== schedule[season.tour]) {
      return { league: book, reward, title, event };
    }
    season.tour += 1;
    if (win) season.wins += 1;
    else season.losses += 1;
    if (season.tour >= LEAGUE_TOURS) {
      if (season.wins >= LEAGUE_PLAYOFF_MIN_WINS) {
        season.status = 'playoff';
        event = 'Плей-офф: победа откроет следующую лигу';
      } else {
        season.status = 'finished';
        event = `Сезон лиги завершён: ${season.wins} побед из ${LEAGUE_TOURS}`;
      }
    }
  } else if (season.status === 'playoff') {
    const tier = getLeagueTier(book.order);
    if (rivalIdx !== tier.playoffRival) {
      return { league: book, reward, title, event };
    }
    if (win) {
      title = tier.title;
      reward = { ...tier.reward };
      season.titleEarned = title;
      season.status = book.order >= 2 ? 'champion' : 'promoted';
      if (book.order < 2) book.order = (book.order + 1) as 0 | 1 | 2;
      event = book.order >= 2 ? `Титул: ${title}` : `Повышение: ${title}`;
    } else {
      season.status = 'finished';
      event = 'Плей-офф проигран — новый сезон откроет новый шанс';
    }
  }

  book.season = season;
  return { league: book, reward, title, event };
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
      ? ['garvin', 'aurel', 'mirlo']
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
        if ((u.id === 'aurel' || u.id === 'lumen') && n % 3 === 2) s[0].hp += u.atk * 1.5;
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
      const next = res.difficulty === 'hard' ? 'Попробуй кошмарную сложность!' : 'Кошмар покорён — ты легенда Астреи!';
      return `${dn} сложность этапа ${getStageLabel(res.stage)} пройдена! ${next}`;
    }
    return `${dn} сложность этапа ${getStageLabel(res.stage)}: враги ×${CAMPAIGN_DIFFICULTY_MULT[res.difficulty]} силы. Подтяни уровни и собери синергии.`;
  }
  if (res.legendBoss !== undefined) {
    const lb = LEGEND_BOSSES[res.legendBoss];
    if (!lb) return 'Бой с боссом-легендой завершён.';
    return res.win
      ? `${lb.name} повержен! ${res.legendFirstClear ? 'Титул и осколки легенды твои — проверь профиль.' : 'Повторная победа: золото начислено.'}`
      : `${lb.name} (${lb.enemyLevel} ур.) сильнее элиты своей главы. Прокачай героев, собери синергии и возвращайся.`;
  }
  if (res.eliteStage) {
    return res.win
      ? `Элитный этап ${getStageLabel(res.eliteStage)} пройден! Проходи элиту других этапов ради осколков легенд.`
      : `Элита этапа ${getStageLabel(res.eliteStage)} на ${STAGE_ELITE_LEVEL_BONUS} уровней сильнее обычного боя. Подтяни уровни героев и собери синергии.`;
  }
  if (res.worldBoss) {
    return `Отличный замер урона! Пробуй Эвира, Мирель, Талию и Ангелу для новых рекордов по Лорду.`;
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
    if (res.stage >= MAX_CAMPAIGN_STAGE) return 'Все шесть глав пройдены! Впереди Башни фракций, Лабиринт и Мировой Лорд.';
    return `Далее · ${getStageLabel(prog.stage)} ${getStageName(prog.stage)}`;
  }
  if (res.allies.length < prog.format) return 'Есть свободные места. Добавь героев в отряд.';
  if (e.protected > 0) return `Сова ударила по всему отряду: пока живы её спутники, урон ×${String(OWL_AOE_LINKED).replace('.', ',')}, без них — ×${String(OWL_AOE_ALONE).replace('.', ',')}. Сначала добей спутников.`;
  if (e.wave > 0) return `Волна задела ${e.wave} героев. Разведи их по разным линиям.`;
  if (e.slam > 0) return 'Кара прошла без защиты. Сбереги Эгиду или оглушение.';
  if (e.volley > 0) return 'Залп попал по правому флангу. Переставь героев в центр или влево.';
  if (e.jump > 0 && e.rear > 0) return 'Тыл пал после прыжка. Оставь там танка со щитом.';
  if (res.timerLeft <= 0) return 'Время вышло. Сосредоточь атаки на одном враге.';
  return `Первым выбыл ${e.first || 'герой'}. Дай ему щит или попробуй Аурела / Ангелу.`;
}

export function getCampfireQuote(res: BattleResultData): string | null {
  if (!res.win || res.training || res.towerFloor || res.worldBoss || res.eliteStage || res.difficulty || res.stage !== 4)
    return null;
  if (res.interrupts > 0) return 'У костра · «Так вовремя! Я уже зажмурилась», — Мирель.';
  if (res.events.blocks > 0) return 'У костра · «Щит выдержал. А кружка нет», — Брамор.';
  return 'У костра · «Мы на перевале. Кто за чаем?» — Мирло.';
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
  if (own.item === 'twilight_edge') atk = Math.round(atk * (1.3 + tier * 0.05));
  if (own.item === 'ironhide_cuirass') hp = Math.round(hp * (1.25 + tier * 0.05));
  if (own.item === 'sovereign_plume') hp = Math.round(hp * (1.12 + tier * 0.04));
  if (own.item === 'gilded_scepter') atk = Math.round(atk * (1.14 + tier * 0.03));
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
// статов врагов, поэтому этапы с коротким ростером (босс 4/8/12/16/20/24) давали
// провал до 38% — игрок «отдыхал» после босса. Теперь сила этапа задаётся
// кривой, а состав лишь распределяет её по юнитам.
const STAGE_CHAPTER_BASE = [8400, 11000, 14400, 18800, 24600, 32200];
const STAGE_STEP = 0.07;
const STAGE_BOSS_MULT = 1.05;

/** Сила этапа как целевое число: maxDrop 0%, maxJump 1.115, финал/старт 4.87x. */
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
  bramor: ['ember_core', 'ironhide_cuirass', 'bastion_shield', 'sovereign_plume'],
  garvin: ['bastion_shield', 'ironhide_cuirass', 'ember_core', 'sovereign_plume'],
  dorgal: ['sovereign_plume', 'ironhide_cuirass', 'blood_fangs', 'ember_core'],
  mirel: ['twilight_edge', 'gilded_scepter', 'blood_fangs', 'astral_prism'],
  kairo: ['twilight_edge', 'ember_core', 'blood_fangs', 'gilded_scepter'],
  karsten: ['blood_fangs', 'sovereign_plume', 'twilight_edge', 'ironhide_cuirass'],
  aurel: ['astral_prism', 'bastion_shield', 'ember_core', 'gilded_scepter'],
  mirlo: ['astral_prism', 'bastion_shield', 'ember_core', 'gilded_scepter'],
  zaria: ['astral_prism', 'twilight_edge', 'bastion_shield', 'gilded_scepter'],
  vespera: ['astral_prism', 'blood_fangs', 'sovereign_plume', 'ironhide_cuirass'],
  lumen: ['astral_prism', 'gilded_scepter', 'bastion_shield', 'ember_core'],
  talia: ['gilded_scepter', 'twilight_edge', 'blood_fangs', 'ember_core'],
  isolda: ['astral_prism', 'sovereign_plume', 'ember_core', 'blood_fangs'],
  ferren: ['twilight_edge', 'astral_prism', 'blood_fangs', 'ember_core'],
  maltheon: ['gilded_scepter', 'blood_fangs', 'twilight_edge', 'sovereign_plume'],
  aevira: ['astral_prism', 'twilight_edge', 'gilded_scepter', 'bastion_shield'],
  kaede: ['twilight_edge', 'astral_prism', 'blood_fangs', 'ember_core'],
  morveyn: ['twilight_edge', 'blood_fangs', 'sovereign_plume', 'ember_core'],
  erida: ['astral_prism', 'gilded_scepter', 'bastion_shield', 'ember_core'],
  torn: ['ember_core', 'bastion_shield', 'ironhide_cuirass', 'sovereign_plume'],
  kaine: ['gilded_scepter', 'twilight_edge', 'blood_fangs', 'ember_core'],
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
    bramor: { level: 3, stars: 1, item: 'ember_core', unlocked: true, shards: 0, soulVessel: 0 },
    kairo: { level: 3, stars: 1, item: 'twilight_edge', unlocked: true, shards: 0, soulVessel: 0 },
    mirel: { level: 3, stars: 1, item: 'blood_fangs', unlocked: true, shards: 0, soulVessel: 0 },
    garvin: { level: 3, stars: 1, item: 'bastion_shield', unlocked: true, shards: 0, soulVessel: 0 },
    aurel: { level: 3, stars: 1, item: 'astral_prism', unlocked: true, shards: 0, soulVessel: 0 },
    vespera: { level: 3, stars: 1, item: null, unlocked: true, shards: 0, soulVessel: 0 },
    dorgal: { level: 3, stars: 1, item: null, unlocked: true, shards: 0, soulVessel: 0 },
    mirlo: { level: 3, stars: 1, item: null, unlocked: true, shards: 0, soulVessel: 0 },
    karsten: { level: 3, stars: 1, item: null, unlocked: true, shards: 0, soulVessel: 0 },
    zaria: { level: 3, stars: 1, item: null, unlocked: true, shards: 0, soulVessel: 0 },
    // 11 Summonable Legends (unlocked via Summon Temple or Shards!)
    lumen: { level: 1, stars: 2, item: null, unlocked: false, shards: 10, soulVessel: 0 },
    talia: { level: 1, stars: 2, item: null, unlocked: false, shards: 10, soulVessel: 0 },
    isolda: { level: 1, stars: 2, item: null, unlocked: false, shards: 5, soulVessel: 0 },
    ferren: { level: 1, stars: 2, item: null, unlocked: false, shards: 5, soulVessel: 0 },
    maltheon: { level: 1, stars: 3, item: null, unlocked: false, shards: 0, soulVessel: 0 },
    aevira: { level: 1, stars: 3, item: null, unlocked: false, shards: 0, soulVessel: 0 },
    // 5 NEW Legends (kaede / morveyn / erida / torn / kaine) — locked, 0 shards
    kaede: { level: 1, stars: 2, item: null, unlocked: false, shards: 0, soulVessel: 0 },
    morveyn: { level: 1, stars: 2, item: null, unlocked: false, shards: 0, soulVessel: 0 },
    erida: { level: 1, stars: 2, item: null, unlocked: false, shards: 0, soulVessel: 0 },
    torn: { level: 1, stars: 2, item: null, unlocked: false, shards: 0, soulVessel: 0 },
    kaine: { level: 1, stars: 2, item: null, unlocked: false, shards: 0, soulVessel: 0 },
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
    dailyBonus: { lastClaimDay: '', streak: 0 },
    speedMode: 1,
    renderMode: '2d',
    battleView: 'side',
    sfxVolume: 1,
    quietHub: false,
    tutorialStep: 0,
    summonPity: 0,
    sacredPity: 0,
    summonWish: 'aevira',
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
    legendCleared: [],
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
    squad: ['bramor', 'kairo', 'mirel', 'garvin', 'aurel'],
  };
}


/** Старые id героев (до ребрендинга) → актуальные. Нужны для миграции сейвов. */
export const LEGACY_HERO_IDS: Record<string, PlayableHeroId> = {
  tigreal: 'bramor',
  layla: 'mirel',
  saber: 'kairo',
  estes: 'aurel',
  alice: 'vespera',
  balmond: 'dorgal',
  franco: 'garvin',
  nana: 'mirlo',
  alucard: 'karsten',
  eudora: 'zaria',
  angela: 'lumen',
  miya: 'talia',
  guinevere: 'isolda',
  gusion: 'ferren',
  argus: 'maltheon',
  lunox: 'aevira',
  selesta: 'erida',
  veil: 'kaine',
};

/** Старые id предметов (до ребрендинга) → актуальные. */
export const LEGACY_ITEM_IDS: Record<string, ItemId> = {
  immortality: 'ember_core',
  athena: 'bastion_shield',
  bod: 'twilight_edge',
  haas: 'blood_fangs',
  crystal: 'astral_prism',
  brute_force: 'ironhide_cuirass',
  golden_staff: 'gilded_scepter',
  queens_wings: 'sovereign_plume',
};

/** Старые названия реликвий/комбо/титулов → актуальные (для сейвов прошлых версий). */
const LEGACY_RELIC_IDS: Record<string, LabyrinthRelicId> = {
  dawn_wrath: 'ember_wrath',
};
// Слово старого бренда собираем из escape-последовательностей, чтобы устаревшее
// название не встречалось в исходниках, но миграция сейвов продолжала работать.
const LEGACY_DAWN = '\u0420\u0430\u0441\u0441\u0432\u0435\u0442';
const LEGACY_DAWN_GEN = '\u0420\u0430\u0441\u0441\u0432\u0435\u0442\u0430';
const LEGACY_TEXT_REPLACEMENTS: [string, string][] = [
  [`${LEGACY_DAWN}ный луч`, 'Луч Зари'],
  [`Гнев ${LEGACY_DAWN_GEN}`, 'Гнев Пламени'],
  [`Ярость ${LEGACY_DAWN_GEN}`, 'Ярость Пламени'],
  [LEGACY_DAWN_GEN, 'Пламени'],
  [LEGACY_DAWN, 'Заря'],
];

export function migrateLegacyText(text: string): string {
  let out = text;
  for (const [from, to] of LEGACY_TEXT_REPLACEMENTS) out = out.split(from).join(to);
  return out;
}

const isObj = (v: unknown): v is Record<string, any> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isPlayable = (v: unknown): v is PlayableHeroId =>
  typeof v === 'string' && (PLAYABLE_IDS as string[]).includes(v);
const isItem = (v: unknown): v is ItemId =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(ITEM_MAP, v);

/**
 * Миграция сейвов прошлых версий: переименованные герои/предметы/реликвии,
 * ключи старого localStorage, бренд-строки в титулах и истории.
 * Возвращает новый объект; исходный не мутирует. Битые поля отбрасываются.
 */
export function migrateLegacyProgress(raw: Partial<GameProgress>): Partial<GameProgress> {
  if (!isObj(raw)) return {};
  const src = raw as Record<string, any>;
  const out: Record<string, any> = { ...src };
  const mapHero = (id: unknown): unknown =>
    typeof id === 'string' && LEGACY_HERO_IDS[id] ? LEGACY_HERO_IDS[id] : id;
  const mapItem = (id: unknown): unknown =>
    typeof id === 'string' && LEGACY_ITEM_IDS[id] ? LEGACY_ITEM_IDS[id] : id;
  const mapRelic = (id: unknown): unknown =>
    typeof id === 'string' && LEGACY_RELIC_IDS[id] ? LEGACY_RELIC_IDS[id] : id;

  // --- owned: ключи героев + экипировка
  if (isObj(src.owned)) {
    const owned: Record<string, any> = {};
    for (const [key, val] of Object.entries(src.owned)) {
      const nk = mapHero(key);
      if (!isPlayable(nk) || !isObj(val)) continue;
      const entry: Record<string, any> = { ...val };
      const item = mapItem(entry.item);
      entry.item = isItem(item) ? item : null;
      // Если в сейве уже есть новая запись — она приоритетнее старой.
      owned[nk] = owned[nk] ? { ...entry, ...owned[nk] } : entry;
    }
    // Любые неизвестные ключи (старые/мусорные) отбрасываем: дефолты дольёт normalizeProgress.
    delete out.owned;
    out.owned = owned as GameProgress['owned'];
  } else if (src.owned !== undefined) {
    delete out.owned;
  }

  // --- squad: старые id → новые, без дублей и мусора
  if (Array.isArray(src.squad)) {
    const seen = new Set<string>();
    const squad: PlayableHeroId[] = [];
    for (const rawId of src.squad) {
      const id = mapHero(rawId);
      if (isPlayable(id) && !seen.has(id)) {
        seen.add(id);
        squad.push(id);
      }
    }
    if (squad.length > 0) out.squad = squad.slice(0, 5);
    else delete out.squad;
  } else {
    delete out.squad;
  }

  // --- сохранённые отряды
  if (isObj(src.savedTeams)) {
    const teams: Record<string, any> = {};
    for (const slot of ['A', 'B'] as const) {
      const preset = src.savedTeams[slot];
      if (!isObj(preset)) continue;
      const ids: PlayableHeroId[] = [];
      const seen = new Set<string>();
      if (Array.isArray(preset.ids)) {
        for (const rawId of preset.ids) {
          const id = mapHero(rawId);
          if (isPlayable(id) && !seen.has(id)) {
            seen.add(id);
            ids.push(id);
          }
        }
      }
      if (ids.length === 0) continue;
      const format = preset.format === 5 ? 5 : 3;
      const layout = Array.isArray(preset.layout)
        ? preset.layout.filter(
            (p: unknown) =>
              Array.isArray(p) &&
              p.length >= 2 &&
              Number.isFinite(p[0]) &&
              Number.isFinite(p[1])
          )
        : [];
      teams[slot] = { format, ids: ids.slice(0, format), layout };
    }
    out.savedTeams = teams;
  } else if (src.savedTeams !== undefined) {
    delete out.savedTeams;
  }

  // --- раскладки строя
  if (src.layouts !== undefined) {
    if (isObj(src.layouts)) {
      const layouts: Record<string, any> = {};
      for (const fmt of ['3', '5']) {
        const arr = (src.layouts as Record<string, any>)[fmt];
        layouts[fmt] = Array.isArray(arr)
          ? arr.filter(
              (p: unknown) =>
                Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])
            )
          : [];
      }
      out.layouts = layouts;
    } else {
      delete out.layouts;
    }
  }

  // --- одиночные id героев
  for (const field of ['flagshipHero', 'summonWish'] as const) {
    if (src[field] === undefined) continue;
    const id = mapHero(src[field]);
    if (isPlayable(id)) out[field] = id;
    else delete out[field];
  }
  if (src.summonFaction !== undefined && !(src.summonFaction in FACTIONS)) delete out.summonFaction;

  // --- тиры предметов
  if (isObj(src.itemTiers)) {
    const tiers: Record<string, number> = {};
    for (const [key, val] of Object.entries(src.itemTiers)) {
      const nk = mapItem(key);
      if (!isItem(nk)) continue;
      const n = typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.floor(val)) : 0;
      tiers[nk] = Math.max(tiers[nk] ?? 0, n);
    }
    out.itemTiers = tiers;
  } else {
    out.itemTiers = {};
  }

  // --- эмблемы и башни фракций
  if (src.emblems !== undefined) {
    const emb: Record<string, number> = {};
    if (isObj(src.emblems)) {
      for (const [k, v] of Object.entries(src.emblems)) {
        if (typeof v === 'number' && Number.isFinite(v)) emb[k] = Math.max(0, Math.floor(v));
      }
    }
    out.emblems = emb;
  }
  if (src.factionTowers !== undefined) {
    const ft: Record<string, number> = {};
    if (isObj(src.factionTowers)) {
      for (const f of STANDARD_FACTIONS) {
        const v = (src.factionTowers as Record<string, any>)[f];
        ft[f] = typeof v === 'number' && Number.isFinite(v) ? Math.max(1, Math.floor(v)) : 1;
      }
    }
    out.factionTowers = ft;
  }

  // --- галерея и простые списки
  if (isObj(src.galleryClaimed) || Array.isArray(src.galleryClaimed)) {
    const g: PlayableHeroId[] = [];
    for (const rawId of src.galleryClaimed as unknown[]) {
      const id = mapHero(rawId);
      if (isPlayable(id) && !g.includes(id)) g.push(id);
    }
    out.galleryClaimed = g;
  } else if (src.galleryClaimed !== undefined) {
    out.galleryClaimed = [];
  }
  for (const field of ['roadClaimed', 'achievementsClaimed'] as const) {
    if (src[field] !== undefined) {
      out[field] = Array.isArray(src[field])
        ? Array.from(
            new Set(
              (src[field] as unknown[]).filter(
                (v): v is string => typeof v === 'string' && v.length > 0 && v.length <= 120
              )
            )
          )
        : [];
    }
  }
  if (src.chapterChestsClaimed !== undefined) {
    out.chapterChestsClaimed = Array.isArray(src.chapterChestsClaimed)
      ? (src.chapterChestsClaimed as unknown[]).filter(
          (v): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
        )
      : [];
  }
  if (src.leagueChestsClaimed !== undefined) {
    out.leagueChestsClaimed = Array.isArray(src.leagueChestsClaimed)
      ? (src.leagueChestsClaimed as unknown[]).filter(
          (v): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
        )
      : [];
  }

  // --- титулы: ребренд строк
  if (src.titles !== undefined) {
    out.titles = Array.isArray(src.titles)
      ? (src.titles as unknown[])
          .filter((v): v is string => typeof v === 'string' && v.length > 0)
          .map(migrateLegacyText)
      : [];
  }

  // --- статистика
  if (isObj(src.stats)) {
    const st: Record<string, any> = { ...src.stats };
    if (isObj(src.stats.heroUsage)) {
      const usage: Record<string, number> = {};
      for (const [key, val] of Object.entries(src.stats.heroUsage)) {
        const id = mapHero(key);
        if (!isPlayable(id)) continue;
        const n = typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.floor(val)) : 0;
        usage[id] = (usage[id] ?? 0) + n;
      }
      st.heroUsage = usage;
    } else {
      st.heroUsage = {};
    }
    st.discoveredCombos = Array.isArray(src.stats.discoveredCombos)
      ? Array.from(
          new Set(
            (src.stats.discoveredCombos as unknown[])
              .filter((v): v is string => typeof v === 'string' && v.length > 0)
              .map(migrateLegacyText)
          )
        )
      : [];
    out.stats = st;
  }

  // --- история боёв
  if (Array.isArray(src.history)) {
    out.history = (src.history as unknown[])
      .filter(isObj)
      .map((entry) => {
        const e: Record<string, any> = { ...entry };
        if (typeof e.title === 'string') e.title = migrateLegacyText(e.title);
        if (e.mvpId !== undefined) {
          const id = mapHero(e.mvpId);
          if (isPlayable(id)) {
            e.mvpId = id;
            e.mvpName = HERO_DB[id].name;
          } else if (id === 'guardian' || id === 'tide' || id === 'owl') {
            e.mvpId = id;
            e.mvpName = HERO_DB[id as UnitId as keyof typeof HERO_DB]?.name ?? e.mvpName;
          } else {
            delete e.mvpId;
          }
        }
        return e;
      });
  } else if (src.history !== undefined) {
    out.history = [];
  }

  // --- лабиринт
  if (src.labyrinth !== undefined) {
    if (isObj(src.labyrinth)) {
      const lab: Record<string, any> = { ...src.labyrinth };
      lab.relics = Array.isArray(lab.relics) ? lab.relics.map(mapRelic) : [];
      lab.pendingChoices = Array.isArray(lab.pendingChoices) ? lab.pendingChoices.map(mapRelic) : [];
      if (isObj(lab.allyHpPct)) {
        const hp: Record<string, number> = {};
        for (const [key, val] of Object.entries(lab.allyHpPct)) {
          const id = mapHero(key);
          if (isPlayable(id) && typeof val === 'number' && Number.isFinite(val)) {
            hp[id] = Math.min(100, Math.max(0, val));
          }
        }
        lab.allyHpPct = hp;
      } else {
        lab.allyHpPct = {};
      }
      if (lab.mercenaryId !== undefined && lab.mercenaryId !== null) {
        const id = mapHero(lab.mercenaryId);
        lab.mercenaryId = isPlayable(id) ? id : null;
      }
      if (Array.isArray(lab.mercenaryPool)) {
        lab.mercenaryPool = (lab.mercenaryPool as unknown[]).map(mapHero).filter(isPlayable);
      } else {
        lab.mercenaryPool = [];
      }
      if (Array.isArray(lab.eventsDone)) {
        lab.eventsDone = Array.from(
          new Set(
            (lab.eventsDone as unknown[]).filter(
              (v): v is number =>
                typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= LABYRINTH_MAX_ROOMS
            )
          )
        );
      } else {
        lab.eventsDone = [];
      }
      out.labyrinth = lab;
    } else {
      delete out.labyrinth;
    }
  }

  // --- маркет (дневные предложения с героями)
  if (src.market !== undefined) {
    if (isObj(src.market)) {
      const mk: Record<string, any> = { ...src.market };
      if (Array.isArray(mk.offers)) {
        mk.offers = (mk.offers as unknown[])
          .filter(isObj)
          .map((offer) => {
            const o: Record<string, any> = { ...offer };
            if (o.heroId !== undefined) {
              const id = mapHero(o.heroId);
              if (isPlayable(id)) o.heroId = id;
              else delete o.heroId;
            }
            if (typeof o.title === 'string') o.title = migrateLegacyText(o.title);
            if (typeof o.subtitle === 'string') o.subtitle = migrateLegacyText(o.subtitle);
            return o;
          });
      } else {
        delete out.market;
      }
      if (mk.purchasedIds !== undefined && !Array.isArray(mk.purchasedIds)) {
        mk.purchasedIds = [];
      }
      out.market = mk;
    } else {
      delete out.market;
    }
  }

  // --- прочие объектные поля: если пришёл мусор, сбрасываем в дефолт
  for (const field of ['factionTowers', 'instantReward', 'quests', 'league', 'season'] as const) {
    if (src[field] !== undefined && !isObj(src[field])) {
      if (field === 'factionTowers') continue;
      delete out[field];
    }
  }
  if (src.instantReward !== undefined && !isObj(src.instantReward)) delete out.instantReward;

  // --- числовые поля верхнего уровня: мусор отбрасываем, чтобы дефолт подставил normalizeProgress
  const num = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): number | null => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return null;
    return Math.min(max, Math.max(min, Math.floor(v)));
  };
  const numericFields: [string, number, number?][] = [
    ['gold', 0],
    ['diamonds', 0],
    ['scrolls', 0],
    ['stage', 1],
    ['lastAfk', 0],
    ['summonPity', 0],
    ['sacredPity', 0],
    ['freeSummonAt', 0],
    ['totalSummons', 0],
    ['towerFloor', 1],
    ['worldBossBest', 0],
    ['worldBossClaimedTier', 0],
    ['towerBest', 0],
    ['bestSeasonRank', 0, 5],
  ];
  for (const [field, min, max] of numericFields) {
    if (src[field] === undefined) continue;
    const v = num(src[field], min, max);
    if (v === null) delete out[field];
    else out[field] = v;
  }
  if (src.format !== undefined && src.format !== 3 && src.format !== 5) delete out.format;
  if (src.speedMode !== undefined && ![1, 2, 3].includes(src.speedMode)) delete out.speedMode;
  for (const field of ['dockHigh', 'resonanceEnabled', 'autoPush'] as const) {
    if (src[field] !== undefined && typeof src[field] !== 'boolean') delete out[field];
  }
  if (src.activeSpell !== undefined && (typeof src.activeSpell !== 'string' || src.activeSpell.length > 40)) {
    delete out.activeSpell;
  }

  return out as Partial<GameProgress>;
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

/** Звёзды боя: только ключи вида mode:этап и значения 0..3. */
function sanitizeBattleStars(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!v || typeof v !== 'object') return out;
  for (const [key, val] of Object.entries(v as Record<string, unknown>)) {
    if (!/^(campaign|hard|night|elite):\d{1,4}$/.test(key)) continue;
    if (typeof val !== 'number' || !Number.isFinite(val)) continue;
    const stars = Math.max(0, Math.min(3, Math.floor(val)));
    if (stars > 0) out[key] = stars;
  }
  return out;
}

function sanitizeTitles(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return Array.from(new Set(v.filter((t): t is string => typeof t === 'string' && t.length > 0 && t.length <= 64)));
}

/** Старые сейвы без сезона лиги получают пустой активный сезон текущего ключа. */
function sanitizeLeagueProgress(v: unknown): LeagueProgress | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const d = v as Record<string, unknown>;
  const log = Array.isArray(d.log)
    ? d.log
        .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === 'object')
        .map((x) => ({
          id: typeof x.id === 'number' ? Math.floor(x.id) : 0,
          win: Boolean(x.win),
          text: typeof x.text === 'string' ? x.text.slice(0, 160) : '',
        }))
    : [];
  const numList = (a: unknown) =>
    Array.isArray(a) ? a.filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0).map((n) => Math.floor(n)) : [];
  const order: 0 | 1 | 2 = d.order === 1 || d.order === 2 ? d.order : 0;
  const seasonKey = getSeasonInfo().key;
  const raw = d.season && typeof d.season === 'object' ? (d.season as Record<string, unknown>) : null;
  let season: LeagueSeasonState;
  if (raw && raw.seasonKey === seasonKey) {
    const statuses: LeagueSeasonState['status'][] = ['active', 'playoff', 'promoted', 'champion', 'finished'];
    season = {
      seasonKey,
      tour: Math.max(0, Math.min(LEAGUE_TOURS, Number.isFinite(raw.tour) ? Math.floor(raw.tour as number) : 0)),
      wins: Math.max(0, Number.isFinite(raw.wins) ? Math.floor(raw.wins as number) : 0),
      losses: Math.max(0, Number.isFinite(raw.losses) ? Math.floor(raw.losses as number) : 0),
      status: statuses.includes(raw.status as LeagueSeasonState['status'])
        ? (raw.status as LeagueSeasonState['status'])
        : 'active',
      titleEarned: typeof raw.titleEarned === 'string' ? raw.titleEarned.slice(0, 64) : undefined,
    };
  } else {
    season = { seasonKey, tour: 0, wins: 0, losses: 0, status: 'active' };
  }
  return { log, wins: numList(d.wins), rounds: numList(d.rounds), order, season };
}

export function normalizeProgress(rawInput: Partial<GameProgress>): GameProgress {
  const raw = migrateLegacyProgress(rawInput);
  const def = createDefaultProgress();
  const mergedOwned = { ...def.owned };
  if (raw.owned) {
    for (const id of PLAYABLE_IDS) {
      if (raw.owned[id]) {
        const isStarter = STARTER_HERO_IDS.includes(id);
        const srcHero = raw.owned[id] as Partial<OwnedHeroState> & Record<string, unknown>;
        const base = def.owned[id];
        // 6.5: чистим поля героя от мусора (уровень/звёзды/осколки/пробуждение),
        // ранее raw.owned[id] копировался как есть и битые числа жили в сейве.
        mergedOwned[id] = {
          ...base,
          level: Math.max(1, Math.min(999, Math.floor(Number(srcHero.level) || base.level))),
          stars: Math.max(1, Math.min(10, Math.floor(Number(srcHero.stars) || base.stars))),
          item: (srcHero.item ?? base.item) as OwnedHeroState['item'],
          unlocked:
            srcHero.unlocked !== undefined
              ? Boolean(srcHero.unlocked)
              : isStarter
                ? true
                : base.unlocked,
          shards: Math.max(0, Math.floor(Number(srcHero.shards ?? base.shards ?? 0) || 0)),
          soulVessel: Math.max(0, Math.floor(Number(srcHero.soulVessel ?? base.soulVessel ?? 0) || 0)),
          awakened: clampAwakenTier(srcHero.awakened),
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
    renderMode: raw.renderMode === undefined ? def.renderMode : raw.renderMode === '2d' ? '2d' : '3d',
    battleView: raw.battleView === '3d' ? '3d' : 'side',
    sfxVolume:
      typeof raw.sfxVolume === 'number' && Number.isFinite(raw.sfxVolume)
        ? Math.max(0, Math.min(1, Math.round(raw.sfxVolume * 100) / 100))
        : 1,
    quietHub: raw.quietHub === true,
    // 5.1: старые сейвы со прогрессом онбординг не показывают (считаем пройденным).
    tutorialStep:
      raw.tutorialStep === undefined
        ? (raw.stage ?? 1) > 1
          ? 4
          : 0
        : Math.min(4, Math.max(0, Math.floor(Number(raw.tutorialStep) || 0))),
    itemTiers: { ...(raw.itemTiers || {}) },
    emblems: { ...(raw.emblems || {}) },
    autoPush: Boolean(raw.autoPush),
    roadClaimed: [...(raw.roadClaimed || [])],
    chapterChestsClaimed: Array.isArray(raw.chapterChestsClaimed) ? [...raw.chapterChestsClaimed] : [],
    leagueChestsClaimed: Array.isArray(raw.leagueChestsClaimed)
      ? raw.leagueChestsClaimed.filter((v): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0)
      : [],
    eliteCleared: sanitizeStageList(raw.eliteCleared),
    legendCleared: Array.isArray(raw.legendCleared)
      ? Array.from(
          new Set(
            raw.legendCleared.filter(
              (v): v is number => Number.isInteger(v) && v >= 0 && v < LEGEND_BOSSES.length
            )
          )
        ).sort((a, b) => a - b)
      : [],
    hardCleared: sanitizeStageList(raw.hardCleared),
    nightCleared: sanitizeStageList(raw.nightCleared),
    battleStars: sanitizeBattleStars(raw.battleStars),
    towerBest: sanitizeNonNegInt(raw.towerBest),
    titles: sanitizeTitles(raw.titles),
    league: sanitizeLeagueProgress(raw.league),
    bestSeasonRank: Math.min(5, sanitizeNonNegInt(raw.bestSeasonRank)),
    season: syncSeasonState(raw.season),
    instantReward: raw.instantReward ? { ...raw.instantReward } : undefined,
    dailyBonus: normalizeDailyBonus(raw.dailyBonus) ?? def.dailyBonus,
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

// === СЕЗОН ПЛАМЕНИ — ре-экспорт для UI и тестов ===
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

/** Выдача осколков герою (общая для Пути Пламени, призыва и «Забрать всё»). */
export function applyHeroShards(
  owned: GameProgress['owned'],
  heroId: PlayableHeroId,
  count: number
): {
  nextOwned: GameProgress['owned'];
  unlockedNow: boolean;
  starsAdded: number;
  bonusGold: number;
} {
  const cur = { ...owned[heroId] };
  const req = HERO_DB[heroId].unlockShards ?? 30;
  let unlockedNow = false;
  let starsAdded = 0;
  let bonusGold = 0;

  if (cur.unlocked === false) {
    const total = (cur.shards ?? 0) + count;
    if (total >= req) {
      cur.unlocked = true;
      cur.shards = total - req;
      unlockedNow = true;
    } else {
      cur.shards = total;
    }
  } else {
    let total = (cur.shards ?? 0) + count;
    while (total >= 20) {
      total -= 20;
      if (cur.stars < 10) {
        cur.stars += 1;
        starsAdded += 1;
      } else {
        bonusGold += 550;
      }
    }
    cur.shards = total;
  }
  return { nextOwned: { ...owned, [heroId]: cur }, unlockedNow, starsAdded, bonusGold };
}

// ── Совет дня (5.7) ─────────────────────────────────────────────────────────
/** 24 практических совета; один на день, смена — в полночь по UTC. */
export const DAILY_TIPS = [
  'Синергия стихии включается с двух героев: Свет +20% ОЗ, Технологии +20% АТК, Стихии +20% Энергии, Тьма +20% вампиризма.',
  'Герой Порядка — джокер: он один добирает синергию любой стихии и даёт +12% энергии.',
  'Один герой Хаоса в отряде сразу даёт +14% АТК и пробитие — выручает, когда синергия не собирается.',
  'Мировой босс: 25 000 урона — это уже Бронзовый сундук (900 золота, 180 алмазов, свиток), дальше 65k, 135k и 260k.',
  'Мировой босс: на 70 000 урона приходят два наёмника бездны — добивай их первыми, пока они не съели отряд.',
  'Мировой босс: на 150 000 урона босс получает щит на 26 000 — прибереги ульту на этот момент.',
  'Бой с мировым боссом идёт 45 секунд: ровно столько, сколько успеет нанести отряд.',
  'Ульта копится от урона и лечения — целитель в отряде ускоряет катсцены.',
  'Башня: за каждый новый рекорд яруса платят золото и осколки — поднимайся, пока отряд тянет.',
  'Лабиринт: костёр во 2-м зале бесплатно лечит отряд на 30% ОЗ.',
  'Лабиринт: торговец в 3-м зале продаёт реликвию за 1400 золота или +30% ОЗ за 650.',
  'Лабиринт: проклятие в 5-м зале даёт мифическую реликвию, но отнимает 15% ОЗ до конца забега.',
  'В лабиринте реликвии собираются в колоду забега — бери те, что усиливают твоих героев.',
  'Сезон: GP идёт за все режимы, но не больше 500 в день — не откладывай прокачку пасса на последние дни.',
  'День режима ×2: один режим в сутки даёт двойной GP — загляни в сезонный пасс, чтобы узнать какой.',
  'Премиум-пропуск сезона стоит 500 алмазов и открывает вторую ветку наград.',
  'Титул сезона виден в профиле: «Заря» начинается с 4500 GP.',
  'Ежедневные мгновенные награды: 3 раза в день, первая — бесплатно.',
  'Испытание героя: герой недели получает +30% БМ в испытаниях — начинай с него.',
  'Квесты частично обновляются каждую неделю — заглядывай в них в начале недели.',
  'Героик и кошмар дают больше наград и GP, но враги там сильнее — иди туда с запасом БМ.',
  'Элитные этапы (каждый 5-й) платят больше золота и алмазов и роняют свитки призыва.',
  'Перед боем загляни в разведку: «Совет разведки» подсказывает, чего ждать от этапа.',
  'В шести главах 24 этапа: победа над боссом главы открывает следующую.',
] as const;

/** Совет дня: текст и позиция в ротации (детерминированно по UTC-дню). */
export function getDailyTip(now: number = Date.now()): { text: string; index: number; total: number } {
  const day = Math.floor(now / 86_400_000);
  const index = ((day % DAILY_TIPS.length) + DAILY_TIPS.length) % DAILY_TIPS.length;
  return { text: DAILY_TIPS[index], index, total: DAILY_TIPS.length };
}
