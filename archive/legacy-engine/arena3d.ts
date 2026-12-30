/**
 * Three.js 3D-арена для боя.
 *
 * Слой только ЧИТАЕТ состояние симуляции (getRenderState из CombatEngine)
 * и рисует его в WebGL: перспективный пол, тени, billboard-юниты, полосы
 * здоровья, всплывающие числа урона, телеграф прицела. Симуляция не
 * затрагивается, 2D-полотно при активном 3D-слое движок не рисует.
 *
 * Раньше у юнитов не было спрайтов по умолчанию (ArtStore.getUnitSprite
 * отдаёт только пользовательские загрузки), и Sprite без map рисовался
 * сплошным прямоугольником во весь размер юнита, а 2D-слой просвечивал
 * сквозь прозрачное полотно. Теперь:
 *   - сцена непрозрачная: фон-задник из арены главы + процедурный пол;
 *   - юнит — спрайт (если пользователь загрузил картинку); иначе —
 *     процедурная low-poly 3D-фигурка бойца (Танк/Боец/Стрелок/Убийца/
 *     Маг/Поддержка/Босс) с оружием и анимациями (idle, шаг, замах,
 *     хит-флеш, стан, каст, левитация). Круглый медальон-портрет остался
 *     только как fallback, если 3D-риг не собрался;
 *   - полосы здоровья и числа урона рисуются в 3D.
 */
import * as THREE from 'three';
import { HERO_DB } from '../../src/game/data';
import type { HeroConfig } from '../../src/game/types';
import { buildFighter, fightersStatus, preloadFighters } from '../../src/game/fighters';
import { deformSprite, spritePose, SPRITE_ATK_DUR } from '../../src/game/spriteAnim';
import { isMeleeRange, lungeProfile } from '../../src/game/combatSpace';
import { pickBoxAt, roleBadge } from '../../src/game/combatRules';
import { drawRoleIcon, roleIcon, type RoleIcon } from '../../src/game/roleIcon';
import type { FighterRig } from '../../src/game/fighters';
import { Arena3DVfx } from '../../src/game/arena3dVfx';
import type { Arena3DVfxItem, Arena3DProjItem } from '../../src/game/arena3dVfx';

export interface Arena3DUnit {
  uid: string;
  id: string;
  team: 'ally' | 'enemy';
  isBoss: boolean;
  /** Роль героя (для эмблемы над полосой ОЗ). */
  role?: string;
  awakened?: number;
  nx: number;
  ny: number;
  z: number;
  facing: 1 | -1;
  alive: boolean;
  hp: number;
  maxHp: number;
  shield: number;
  moving: boolean;
  atkPhase: number;
  hitFlash: number;
  hitTilt: number;
  /** Остаток анимации смерти (0.65 → 0); пока > 0, спрайт падает, а не исчезает. */
  deathTimer?: number;
  lungeX: number;
  lungeY: number;
  /** Отдача от попадания (норм. nx/ny), гаснет сама. */
  knockX?: number;
  knockY?: number;
  /** Таймер реакции на удар (клип Hit_A). */
  hitReact?: number;
  /** Направление на цель (изотропная метрика) — для разворота рига. */
  faceX?: number;
  faceY?: number;
  stunTimer: number;
  polyTimer: number;
  bossCasting: number;
  levitate: boolean;
  /** Кровотечение Каэдэ: число стаков (0/undefined — эффекта нет). */
  bleedStacks?: number;
  /** Метка Эриды: число стаков (0/undefined — эффекта нет). */
  markStacks?: number;
  /** Цель под меткой Кейна: по ней повышенный урон и возврат энергии. */
  veilMarked?: boolean;
  /** uid цели (для подхода в контакт в боковом виде). */
  tgtUid?: string;
  /** Цель в пределах досягаемости — боец стоит вплотную к ней. */
  engaged?: boolean;
  /** Дальность атаки героя (для раскладки строя: ближники впереди, стрелки сзади). */
  range?: number;
}

export interface Arena3DFloat {
  /** Экранные координаты 2D-слоя, нормализованные 0..1 (от левого верхнего угла). */
  nx: number;
  ny: number;
  text: string;
  color: string;
  size?: number;
  /** 1 — только что появилось, 0 — погасло. */
  life: number;
  /** Крит: число крупнее и вспрыгивает сильнее. */
  crit?: boolean;
  /** Исходные nx/ny юнита (без 2D-смещения и джиттера) — якорь для 3D-слоя. */
  rnx?: number;
  rny?: number;
}

export interface Arena3DAim {
  nx: number;
  ny: number;
  unitNx: number;
  unitNy: number;
  ultType: 'aoe' | 'line';
  ultR: number;
}

export interface Arena3DRenderState {
  w: number;
  h: number;
  format: number;
  lite: boolean;
  shake: number;
  units: Arena3DUnit[];
  floats?: Arena3DFloat[];
  aim?: Arena3DAim | null;
  volley?: boolean;
  /** Боевые эффекты и снаряды из движка (нормализованные координаты). */
  vfx?: Arena3DVfxItem[];
  projs?: Arena3DProjItem[];
  /** Кинематографический наезд камеры на момент ультимейта (p 0..1). */
  cine?: { nx: number; ny: number; team: 'ally' | 'enemy'; p: number } | null;
}

export interface Arena3DOptions {
  /** Картинка арены главы: идёт на задник сцены. */
  arenaTexture?: HTMLImageElement | HTMLCanvasElement | null;
  /** Номер главы кампании (0..4) — палитра света, тумана и эмиссии. */
  chapter?: number;
  /** Полнотелый спрайт юнита (только пользовательские загрузки). */
  getSprite: (id: string) => HTMLImageElement | HTMLCanvasElement | undefined;
  /** Портрет для медальона (встроенные атласы/загрузки). */
  getPortrait?: (id: string) => HTMLImageElement | HTMLCanvasElement | undefined;
  /**
   * Ракурс арены: 'top' — вид из-за спин союзников (классический 3D),
   * 'side' — бой «сбоку», как в MLA: союзники слева, враги справа, глубина — колонки.
   */
  view?: 'top' | 'side';
}

// --- Кадрирование ------------------------------------------------------------
// Мир строится от видимой ширины кадра: nx 0..1 (как в 2D) -> X мира, ny 0..1
// -> Z мира. Реальная боевая сетка — 3×3 (col/row 0..2): nx 0.27..0.73,
// ny 0.196..0.736 (см. gridToNorm в engine.ts и DEFAULT_SLOTS в data.ts).
// Камера «за спинами союзников»: ~31° вниз вместо прежних 51° (вид сверху),
// фигурки ~20% высоты кадра. Палуба с бортами, перилами, жаровнями и водой
// остаётся в кадре: задник рисуется в makeBackdrop(aspect).
const CAM_POS = new THREE.Vector3(0, 7.2, 12.6);
const CAM_LOOK = new THREE.Vector3(0, 1.05, -0.4);
const CAM_FOV = 37;
const BATTLE_DEPTH = 17.5;
const WIDTH_K_NARROW = 0.74;
const WIDTH_K_WIDE = 0.7;
const FOG_COLOR = '#0a1b24';
const FOG_NEAR = 16;
const FOG_FAR = 38;
// Палуба уже боевой сетки: край на 0.36*worldW (внешние колонки 0.23*worldW),
// полотно пола шире палубы — вода видна по бокам даже на узком 390×844.
const DECK_HALF_K = 0.36;
const GROUND_WIDTH_K = 2.5;
const GROUND_FAR_Z = -8.2;
const GROUND_NEAR_Z = 6.6;
// Боковой ракурс ('side'): экранный X строится из ny движка, а nx (колонки
// 3×3) уходит в глубину. Коэффициенты подобраны по проекции камеры так, чтобы
// три союзника и три врага не обрезались краями кадра (420×651: запас ≥18 px)
// и почти не перекрывались; глубина колонок даёт вертикальную «лесенку» как
// в MLA. Всё масштабируется от floorW(), поэтому работает и в широком кадре.
const SIDE_SPAN_X = 1.15;  // разнос по X на единицу ny (доли floorW)
const SIDE_SHIFT_X = 0.04;  // сдвиг составов к центру (доли floorW)
const SIDE_DEPTH = 1.25;    // глубина колонок на единицу nx (доли floorW)
const SIDE_MAX_X = 0.36;    // предел |x| в долях floorW — страховка от обрезки
/** Сдвиг строя к камере (доли floorW): фигуры ниже в кадре и крупнее. */
const SIDE_Z_SHIFT = 0.2;
// Слоты строя в боковом ракурсе (доли floorW от центра): движок в бою
// перешагивает юнитов между клетками, и при «сыром» ny враг заходил в тыл
// союзникам (перекрытие боксов до 70%). Поэтому X бойца берём из его места в
// строю своей команды: ряд 0 — передний (ближе к центру), дальше к краю.
// Передний ряд стоит на ±0.125 floorW — зазор между передними силуэтами ~10 px,
// чтобы шаг в контакт (sideEngage) был видимым движением; шаг рядов 0.07 —
// вплотную к размаху 3 фигур (0.125 + 2·0.07 = 0.265 < SIDE_MAX_X 0.34).
const SIDE_LANE0 = 0.135;
// 0.07 давал экранные наложения клинков в тела соседей (billboard-квады ~1.4 мира
// при шаге 0.07·fw); 0.10 разводит ранги по горизонтали сильнее при том же пределе
// SIDE_MAX_X (0.135 + 2·0.10 = 0.335 < 0.36).
const SIDE_LANE_STEP = 0.1;
// Ряды стоят «лесенкой» в глубину: передний ряд ближе к камере (ниже и крупнее),
// задние — выше. 0.4fw / шаг 0.26fw дают соседям по строю ~32 px по X и ~51 px
// по Y — диагональ ~60 px при полуширине плотного силуэта ~30 px, поэтому
// каждый боец читается отдельно (vision sheet_q: 4 отдельных силуэта, 7/10).
// Обязательное условие: в контакте боец выравнивается по глубине ЦЕЛИ
// (sideEngage, ось z), иначе удар «через ряд» уходит на 40–80 px по вертикали
// мимо силуэта (замер overlapYmin падал до −10 px при шаге 0.2fw).
const SIDE_RANK_Z0 = 0.66;
// См. выше: было 0.12fw (~23 px по экрану — меньше полуширины силуэта,
// два мечника сливались), 0.2fw (39 px) — уже читаемо, 0.26fw — уверенно.
const SIDE_RANK_DZ = 0.62;
// Сбоку фигурки меньше: 3 бойца в ряд на 390 px иначе перекрывались на 50–80%
// (замер по unitBoxes: ширина 145–155 px при шаге рядов ~50 px).
const SIDE_UNIT_K = 0.78;
/** Высота всплытия чисел урона сбоку (мировые единицы): над головой уменьшенной фигурки. */
const SIDE_FLOAT_Y = 1.75 * SIDE_UNIT_K * 1.5;
// Пропорционально мельче полоса ОЗ, иначе она шире самой фигурки.
const SIDE_BAR_W = 0.5;
// Ближний контакт (боковой вид). Полуширина обычного спрайта ≈ 0.74 мира
// (visW = min(spriteW, sBase*0.92) ≈ 1.48, у босса — в 1.27 раза шире).
const SIDE_CONTACT_HALF = 0.74;
const SIDE_BOSS_HW = 1.27;
// K=0.85: ведущие края тел перекрываются на 15% ((1−K)·(leadA+leadT) ≈ 0.1
// мира = 7 px). Раньше K считался от квада спрайта (0.8·1.48 = 1.18 мира),
// и «сведённые» бойцы стояли в 30 px друг от друга — vision видел «удар по
// воздуху» с зазором 8–12 px между клинком и телом.
const SIDE_CONTACT_K = 0.85;
/** Мёртвая зона у контакта (доли floorW): ближе — не дёргаемся. */
const SIDE_CONTACT_EPS = 0.004;
/** Предел X центра бойца (доли floorW): 0.285fw = 1.86 мира → центр ≤ 327 px,
 *  рамка спрайта (53 px) остаётся в кадре 390 px. Раньше шаг в контакт был
 *  ограничен 0.18fw — ближник, чья цель стояла в дальнем ряду (стрелок),
 *  не доходил ~100 px и бил воздух; теперь ограничен только край кадра. */
const SIDE_FIELD_X = 0.27;
const SIDE_ENGAGE_SPD = 0.45;
/** Шаг очереди: второй ближник на ту же цель стоит на 0.2 мира (~14 px)
 *  позади первого по X + уходит по глубине на 0.12fw за ранг
 *  (SIDE_CONTACT_QUEUE_Z). Раньше 0.18 мира без глубины: при 3–4 ближниках
 *  на одной цели силуэты ложились друг на друга (vision: «кулак, не понять,
 *  кто бьёт»). Чистый сдвиг по X на 29 px ломал бы контакт (удар второго
 *  приходился бы в спину первому), поэтому основа разведения — глубина. */
const SIDE_CONTACT_QUEUE = 0.55;
/** Предел |z| центра бойца в контакте (доли floorW): не уходим с подмостков. */
const SIDE_FIELD_Z = 0.75;
/** Второй ближник — дальше от камеры на 0.2fw (~39 px вверх по экрану),
 *  третий — ещё на столько же: очередь идёт крутой диагональю «веером», и
 *  каждый следующий силуэт читается отдельно (при 0.12fw розовая мечница
 *  ложилась на синего мечника — vision: «слиты в один силуэт»). */
const SIDE_CONTACT_QUEUE_Z = -0.34;

const ALLY_RING = '#67e8f9';
const ENEMY_RING = '#fb7185';

/** Длительность каста босса (синхронно с engine.ts: u.bossCasting = 3.0). */
const BOSS_CAST_TIME = 3.0;

interface ArenaTheme {
  fog: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  rimColor: string;
  rimIntensity: number;
  fireColor: string;
  fireIntensity: number;
  bowlColor: string;
  bowlEmissive: string;
  bowlEmissiveIntensity: number;
  floorEmissive: string;
  floorEmissiveIntensity: number;
  dustColor: string;
  dustOpacity: number;
  /** Размер частиц пыли (world-единицы): угли мельче, листва крупнее. */
  dustSize: number;
  /** Боковой снос частиц: амплитуда синуса (world/с) — «ветер» темы. */
  dustSway: number;
  /** Множитель скорости подъёма: искры взлетают быстрее, пепел почти висит. */
  dustRise: number;
  /** Основной акцент темы (дуги/частицы). */
  accent: string;
}

/** 6 палитр арены под главы кампании (см. CHAPTER_THEMES в data.ts). */
const ARENA_THEMES: ArenaTheme[] = [
  {
    // 0. Солнечный перевал — тёплый закат.
    fog: '#241a14',
    hemiSky: '#ffe2b8',
    hemiGround: '#3a2a1c',
    hemiIntensity: 0.85,
    keyColor: '#ffd9a0',
    keyIntensity: 1.95,
    rimColor: '#ff9b5c',
    rimIntensity: 0.5,
    fireColor: '#ffb35c',
    fireIntensity: 3.4,
    bowlColor: '#f0c06a',
    bowlEmissive: '#ff8a3d',
    bowlEmissiveIntensity: 1.9,
    floorEmissive: '#3a1f0a',
    floorEmissiveIntensity: 0.16,
    dustColor: '#ffe9c4',
    dustOpacity: 0.4,
    dustSize: 0.085,
    dustSway: 0.05,
    dustRise: 1.05,
    accent: '#fbbf24',
  },
  {
    // 1. Морской маяк — холодная ночь на воде (базовая палитра).
    fog: '#0a1b24',
    hemiSky: '#cfe9ff',
    hemiGround: '#26323a',
    hemiIntensity: 0.78,
    keyColor: '#ffe7c2',
    keyIntensity: 1.8,
    rimColor: '#6fc8ff',
    rimIntensity: 0.55,
    fireColor: '#ffb35c',
    fireIntensity: 3.4,
    bowlColor: '#e8b45c',
    bowlEmissive: '#ff9a3d',
    bowlEmissiveIntensity: 1.7,
    floorEmissive: '#03141c',
    floorEmissiveIntensity: 0.12,
    dustColor: '#dff3ff',
    dustOpacity: 0.34,
    dustSize: 0.07,
    dustSway: 0.09,
    dustRise: 0.8,
    accent: '#38bdf8',
  },
  {
    // 2. Облачные сады — прохладный воздух и зелень.
    fog: '#0f2622',
    hemiSky: '#e6ffe9',
    hemiGround: '#20362f',
    hemiIntensity: 0.88,
    keyColor: '#f4ffe0',
    keyIntensity: 1.8,
    rimColor: '#7ef0c0',
    rimIntensity: 0.62,
    fireColor: '#ffd27a',
    fireIntensity: 3.0,
    bowlColor: '#d7d08a',
    bowlEmissive: '#ffc857',
    bowlEmissiveIntensity: 1.5,
    floorEmissive: '#08261b',
    floorEmissiveIntensity: 0.14,
    dustColor: '#e8ffe0',
    dustOpacity: 0.36,
    dustSize: 0.1,
    dustSway: 0.16,
    dustRise: 0.72,
    accent: '#34d399',
  },
  {
    // 3. Пепельные врата — багровая тьма и угли.
    fog: '#1a0f1c',
    hemiSky: '#d8c2e8',
    hemiGround: '#2a1a2a',
    hemiIntensity: 0.72,
    keyColor: '#ffb6c2',
    keyIntensity: 1.75,
    rimColor: '#c084fc',
    rimIntensity: 0.68,
    fireColor: '#ff6b4a',
    fireIntensity: 3.8,
    bowlColor: '#c98a6a',
    bowlEmissive: '#ff5a2d',
    bowlEmissiveIntensity: 2.1,
    floorEmissive: '#240814',
    floorEmissiveIntensity: 0.18,
    dustColor: '#d9c2ff',
    dustOpacity: 0.4,
    dustSize: 0.09,
    dustSway: 0.04,
    dustRise: 0.52,
    accent: '#f472b6',
  },
  {
    // 4. Трон Вечности — финальная индиго-ночь с золотом.
    fog: '#12102e',
    hemiSky: '#d6d2ff',
    hemiGround: '#1e1a3a',
    hemiIntensity: 0.78,
    keyColor: '#ffe08a',
    keyIntensity: 1.95,
    rimColor: '#a78bfa',
    rimIntensity: 0.72,
    fireColor: '#ffcf6b',
    fireIntensity: 3.6,
    bowlColor: '#e8c87a',
    bowlEmissive: '#ffd166',
    bowlEmissiveIntensity: 2.0,
    floorEmissive: '#120c34',
    floorEmissiveIntensity: 0.2,
    dustColor: '#ffe9a8',
    dustOpacity: 0.42,
    dustSize: 0.095,
    dustSway: 0.09,
    dustRise: 1.25,
    accent: '#a78bfa',
  },
  {
    // 5. Тёмные земли — угольная ночь, багровый контровой свет, пепел в воздухе.
    // Раньше шестая глава брала палитру «Трона Вечности» (clamp по длине массива),
    // и финальная глава выглядела так же, как предыдущая.
    fog: '#170d16',
    hemiSky: '#c9a9b8',
    hemiGround: '#1c1218',
    hemiIntensity: 0.66,
    keyColor: '#ffc4a8',
    keyIntensity: 1.7,
    rimColor: '#e0457b',
    rimIntensity: 0.62,
    fireColor: '#ff5d3a',
    fireIntensity: 3.9,
    bowlColor: '#b06a5a',
    bowlEmissive: '#ff4a2a',
    bowlEmissiveIntensity: 2.2,
    floorEmissive: '#2a0c12',
    floorEmissiveIntensity: 0.16,
    dustColor: '#ffb0a0',
    dustOpacity: 0.42,
    dustSize: 0.09,
    dustSway: 0.07,
    dustRise: 1.1,
    accent: '#fb7185',
  },
];

interface TexEntry {
  key: string;
  tex: THREE.Texture;
  aspect: number;
  kind: 'sprite' | 'token';
  spriteSrc: HTMLImageElement | HTMLCanvasElement | undefined;
  portraitSrc: HTMLImageElement | HTMLCanvasElement | undefined;
  /** Полуширина «корпуса» спрайта в долях ширины квада (0..0.5).
   *  Квад заполнен целиком (меч, плащ, ореол), но плотное тело — ~0.2–0.3:
   *  по нему и сводим бойцов в контакте, иначе клинок не доходит до цели. */
  coreHalf: number;
  /** Смещение центра корпуса от центра квада, доли ширины (−0.5..0.5). */
  coreOff: number;
}

interface UnitNode {
  /** Спрайт-ветка: деформируемый билборд (встроенные/кастомные спрайты, fallback-медальон). */
  sprite?: THREE.Mesh;
  /** Обычная текстура, пока на меше кадры удара. */
  idleMap?: THREE.Texture | null;
  /** Призрак-шлейф за атакующим в момент выпада (общая геометрия со спрайтом). */
  ghost?: THREE.Mesh;
  /** Спрайт-материал призрака-шлейфа (свой, чтобы менять opacity/color). */
  ghostMat?: THREE.MeshBasicMaterial;
  /** База вершин плоскости спрайта (x0,y0) — для процедурного изгиба (spriteAnim). */
  basePos?: Float32Array;
  /** Рабочий буфер деформации (та же длина, что basePos). */
  workBuf?: Float32Array;
  /** Номер последнего касания земли (для пыли из-под ног). */
  lastStep?: number;
  /** Прозрачность спрайта из позы (смерть). */
  fade?: number;
  /** 3D-фигурка для юнитов без пользовательского спрайта (kind === 'token'). */
  rig?: FighterRig;
  shadow: THREE.Mesh;
  aura: THREE.Mesh;
  barBg: THREE.Sprite;
  barFill: THREE.Sprite;
  /** Голубая надстройка щита поверх полосы ОЗ (2D-паритет). */
  barShield: THREE.Sprite;
  /** Эмблема роли слева от полосы ОЗ (буква в цвете роли, 2D-паритет). */
  roleBadge: THREE.Sprite;
  /** Текущая роль, для которой собран спрайт эмблемы. */
  roleKey?: string;
  /** Статус-индикаторы над полосой здоровья (общие материалы из statusMats). */
  statusBleed: THREE.Sprite;
  statusMark: THREE.Sprite;
  statusVeil: THREE.Sprite;
  texKey: string;
  kind: 'sprite' | 'token';
  aspect: number;
}

interface FloatNode {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
  text: string;
  color: string;
}

/**
 * Полуширина плотного «корпуса» спрайта в долях ширины квада: считаем по
 * столбцам, где доля непрозрачных пикселей > 35% высоты (тело, а не тонкий
 * клинок/плащ/ореол). У всех 24 встроенных спрайтов — 0.21..0.30.
 */
function measureCore(src: HTMLImageElement | HTMLCanvasElement): { half: number; off: number } {
  try {
    const N = 128;
    const c = document.createElement('canvas');
    c.width = N;
    c.height = N;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return { half: 0.25, off: 0 };
    g.drawImage(src, 0, 0, N, N);
    const d = g.getImageData(0, 0, N, N).data;
    let lo = -1;
    let hi = -1;
    for (let x = 0; x < N; x++) {
      let cnt = 0;
      for (let y = 0; y < N; y++) if (d[(y * N + x) * 4 + 3] > 60) cnt++;
      if (cnt / N > 0.35) {
        if (lo < 0) lo = x;
        hi = x;
      }
    }
    if (hi < 0) return { half: 0.25, off: 0 };
    return {
      half: Math.min(0.5, Math.max(0.12, (hi - lo + 1) / (2 * N))),
      off: (lo + hi + 1) / (2 * N) - 0.5,
    };
  } catch {
    return { half: 0.25, off: 0 };
  }
}

function imgSize(src: HTMLImageElement | HTMLCanvasElement): { w: number; h: number } {
  if (src instanceof HTMLImageElement) {
    return { w: src.naturalWidth || src.width || 1, h: src.naturalHeight || src.height || 1 };
  }
  return { w: src.width || 1, h: src.height || 1 };
}

function heroLook(id: string): { color: string; accent: string; emblem: string; role: string } {
  const h = (HERO_DB as Record<string, HeroConfig | undefined>)[id];
  if (h) return { color: h.color, accent: h.accent, emblem: h.emblem, role: h.role };
  return { color: '#31506a', accent: '#a5d8ef', emblem: '⚔', role: '' };
}

// --- Встроенные полноростовые MLA-спрайты (public/assets/sprites/*.webp) ---
const BUILTIN_SPRITE_IDS = [
  'bramor', 'mirel', 'kairo', 'aurel', 'vespera',
  'dorgal', 'garvin', 'mirlo', 'karsten', 'zaria',
  'lumen', 'talia', 'isolda', 'ferren', 'maltheon',
  'aevira', 'kaede', 'morveyn', 'erida', 'torn',
  'kaine', 'guardian', 'tide', 'owl',
] as const;
const builtinSprites = new Map<string, HTMLImageElement>();
const builtinFlipped = new Map<string, HTMLCanvasElement>();
let builtinSpritesPromise: Promise<void> | null = null;
let builtinSpritesReady = false;

function preloadBuiltinSprites(baseUrl: string): Promise<void> {
  if (builtinSpritesPromise) return builtinSpritesPromise;
  builtinSpritesPromise = Promise.allSettled(
    BUILTIN_SPRITE_IDS.map(
      (id) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            builtinSprites.set(id, img);
            // Горизонтальный флип для вражеской стороны (спрайты смотрят вправо).
            const c = document.createElement('canvas');
            c.width = img.naturalWidth || img.width;
            c.height = img.naturalHeight || img.height;
            const g = c.getContext('2d');
            if (g) {
              g.translate(c.width, 0);
              g.scale(-1, 1);
              g.drawImage(img, 0, 0);
              builtinFlipped.set(id, c);
            }
            resolve();
          };
          img.onerror = () => resolve();
          img.src = `${baseUrl}assets/sprites/${id}.webp`;
        })
    )
  ).then(() => {
    builtinSpritesReady = true;
  });
  return builtinSpritesPromise;
}

/** Запечённые кадры удара из частей персонажа: сетка 4×3, кадр 744×572 при спрайте 484×512. */
const ATTACK_SHEETS: Record<string, { cols: number; rows: number; fw: number; fh: number; w: number; h: number; foot: number }> = {
  kairo: { cols: 4, rows: 3, fw: 744, fh: 572, w: 484, h: 512, foot: 30 },
};
const attackTextures = new Map<string, THREE.Texture>();
/** Своя текстура на юнита (у каждого свой кадр); для врага — зеркально. */
function attackTexture(uid: string, id: string): THREE.Texture {
  let tex = attackTextures.get(uid + id);
  if (!tex) {
    tex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/sprites/${id}_attack.webp`);
    tex.colorSpace = THREE.SRGBColorSpace;
    attackTextures.set(uid + id, tex);
  }
  return tex;
}

function getBuiltinSprite(id: string, team: string): HTMLImageElement | HTMLCanvasElement | undefined {
  if (team === 'enemy') return builtinFlipped.get(id) ?? builtinSprites.get(id);
  return builtinSprites.get(id);
}

/**
 * 3D-сцена арены. Создаётся один раз на бой, обновляется каждый кадр.
 */
export class Arena3D {

  /** Экранные рамки фигур последнего кадра (для авто-проверок раскладки). */
  private unitBoxes: { uid: string; team: string; x0: number; x1: number; y0: number; y1: number }[] = [];

  /** Рамки фигур в пикселях кадра — читают QA-скрипты (scripts/smoke-battle.mjs). */
  public getUnitBoxes() {
    return this.unitBoxes;
  }

  /**
   * Тап по юниту в 3D: точка окна (clientX/clientY) переводится в пиксели кадра
   * и сравнивается с экранными рамками юнитов последнего кадра.
   * Возвращает uid верхнего (наименьшего по площади) юнита под точкой или null.
   */
  public pickUnit(clientX: number, clientY: number): string | null {
    const el = this.renderer.domElement;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = ((clientX - rect.left) / rect.width) * this.canvasW;
    const y = ((clientY - rect.top) / rect.height) * this.canvasH;
    return pickBoxAt(this.unitBoxes, x, y);
  }
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private opts: Arena3DOptions;
  private nodes = new Map<string, UnitNode>();
  private texCache = new Map<string, TexEntry>();
  private dust: THREE.Points;
  private dustData: Float32Array;
  private dustSpeed: Float32Array;
  private ground: THREE.Mesh;
  private floorMat: THREE.MeshStandardMaterial;
  private floorTex: THREE.CanvasTexture | null = null;
  private backdropTex: THREE.CanvasTexture | null = null;
  private props = new THREE.Group();
  // Жаровни у бортов палубы: два дальних и два ближних (x — доля worldW, z — мир).
  private brazierSlots = [
    { x: -0.37, z: -4.4 },
    { x: 0.37, z: -4.4 },
    { x: -0.37, z: 3.2 },
    { x: 0.37, z: 3.2 },
  ];
  private brazierGroups: THREE.Group[] = [];
  private fireLights: THREE.PointLight[] = [];
  // Ссылки на источники света и материалы для тематических палитр глав.
  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private bowlMat!: THREE.MeshStandardMaterial;
  private dustMat!: THREE.PointsMaterial;
  private themeIndex = -1;
  // Телеграф каста босса: заполняющийся круг + подпись «ПРЕРВИ!».
  private castDisc!: THREE.Mesh;
  private castDiscMat!: THREE.MeshBasicMaterial;
  private castRing!: THREE.Mesh;
  private castRingMat!: THREE.MeshBasicMaterial;
  private castLabel!: THREE.Sprite;
  private castLabelTex!: THREE.CanvasTexture;
  private aimGroup = new THREE.Group();
  private aimDisc: THREE.Mesh;
  private aimRing: THREE.Mesh;
  private aimStrip: THREE.Mesh;
  private volleyMesh: THREE.Mesh;
  private volleyMat: THREE.MeshBasicMaterial;
  private floatPool: FloatNode[] = [];
  private vfxLayer: Arena3DVfx;
  private barBgTex: THREE.CanvasTexture;
  /** Кэш текстур эмблем ролей: «буква|цвет» → CanvasTexture. */
  private roleTexCache = new Map<string, THREE.CanvasTexture>();
  private barFillTex: THREE.CanvasTexture;
  /** Общие спрайт-материалы статус-индикаторов: «вид:стаки» -> материал. */
  private statusMats = new Map<string, THREE.SpriteMaterial>();
  /** Пыль из-под ног: короткоживущие спрайты (касание земли на шаге). */
  private puffTex: THREE.Texture | null = null;
  private puffs: { s: THREE.Sprite; mat: THREE.SpriteMaterial; life: number; max: number; size: number }[] = [];
  private puffCursor = 0;
  private elapsed = 0;
  private canvasW = 420;
  private canvasH = 760;
  private worldW = 6.2;
  private worldD = BATTLE_DEPTH;

  private constructor(canvas: HTMLCanvasElement, opts: Arena3DOptions) {
    this.opts = opts;
    // Модели бойцов (KayKit, CC0) грузим один раз на модуль; пока не готовы,
    // render() не создаёт юнитов, чтобы не мелькали заглушки-медальоны.
    void preloadFighters(import.meta.env.BASE_URL);
    void preloadBuiltinSprites(import.meta.env.BASE_URL);
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(FOG_COLOR, FOG_NEAR, FOG_FAR);

    this.camera = new THREE.PerspectiveCamera(CAM_FOV, this.canvasW / this.canvasH, 0.1, 120);
    this.camera.position.copy(CAM_POS);
    this.camera.lookAt(CAM_LOOK);

    // --- Свет ---
    // Мягкий заполняющий свет + тёплый ключевой + холодный контровой.
    // Суммарная интенсивность снижена, чтобы камень не выбеливался ACES.
    this.hemiLight = new THREE.HemisphereLight('#cfe9ff', '#26323a', 0.78);
    this.scene.add(this.hemiLight);

    const key = new THREE.DirectionalLight('#ffe7c2', 1.8);
    key.position.set(-6, 16, 10);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -12;
    key.shadow.camera.right = 12;
    key.shadow.camera.top = 12;
    key.shadow.camera.bottom = -12;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 48;
    key.shadow.bias = -0.0009;
    this.scene.add(key);
    this.keyLight = key;

    const rim = new THREE.DirectionalLight('#6fc8ff', 0.55);
    rim.position.set(8, 6, -9);
    this.scene.add(rim);
    this.rimLight = rim;

    // --- Пол арены: юнит-плоскость, размеры задаются в resize ---
    const floorGeo = new THREE.PlaneGeometry(1, 1);
    floorGeo.rotateX(-Math.PI / 2);
    this.floorMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.9,
      metalness: 0.04,
    });
    this.ground = new THREE.Mesh(floorGeo, this.floorMat);
    this.ground.receiveShadow = true;
    this.ground.position.y = 0;
    this.scene.add(this.ground);

    // --- Жаровни по краям арены ---
    const pillarGeo = new THREE.CylinderGeometry(0.11, 0.19, 1.25, 8);
    const pillarMat = new THREE.MeshStandardMaterial({
      color: '#8f7748',
      emissive: '#2a1c0a',
      emissiveIntensity: 0.45,
      roughness: 0.6,
      metalness: 0.5,
    });
    const bowlGeo = new THREE.SphereGeometry(0.19, 12, 10);
    const bowlMat = new THREE.MeshStandardMaterial({
      color: '#e8b45c',
      emissive: '#ff9a3d',
      emissiveIntensity: 1.7,
      roughness: 0.45,
    });
    this.bowlMat = bowlMat;
    for (let i = 0; i < this.brazierSlots.length; i++) {
      const g = new THREE.Group();
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.y = 0.63;
      pillar.castShadow = true;
      const bowl = new THREE.Mesh(bowlGeo, bowlMat);
      bowl.position.y = 1.34;
      g.add(pillar, bowl);
      this.brazierGroups.push(g);
      this.props.add(g);
    }
    // Два общих тёплых источника по бортам вместо четырёх дорогих PointLight:
    // один свет на пару жаровен достаточно для блика на перилах и воде.
    for (const sx of [-0.37, 0.37]) {
      const glow = new THREE.PointLight('#ffb35c', 3.4, 9, 2);
      glow.position.set(sx, 1.5, -0.6);
      this.fireLights.push(glow);
      this.props.add(glow);
    }
    this.scene.add(this.props);

    // --- Пыль в воздухе (нормированные координаты, домножаются в кадре) ---
    const dustCount = 140;
    this.dustData = new Float32Array(dustCount * 3);
    this.dustSpeed = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i++) {
      this.dustData[i * 3] = (Math.random() - 0.5) * 2;
      this.dustData[i * 3 + 1] = Math.random() * 5.5;
      this.dustData[i * 3 + 2] = (Math.random() - 0.5) * 2;
      this.dustSpeed[i] = 0.1 + Math.random() * 0.3;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustData, 3));
    const dustMat = new THREE.PointsMaterial({
      color: '#ffe9c4',
      size: 0.085,
      map: this.softDotTex(),
      alphaTest: 0.01,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.dustMat = dustMat;
    this.dust = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.dust);

    // --- Телеграф каста босса: круг под боссом + вспышка «ПРЕРВИ!» ---
    const castDiscGeo = new THREE.CircleGeometry(1, 48);
    castDiscGeo.rotateX(-Math.PI / 2);
    this.castDiscMat = new THREE.MeshBasicMaterial({
      color: '#f97316',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.castDisc = new THREE.Mesh(castDiscGeo, this.castDiscMat);
    const castRingGeo = new THREE.RingGeometry(0.92, 1, 56);
    castRingGeo.rotateX(-Math.PI / 2);
    this.castRingMat = new THREE.MeshBasicMaterial({
      color: '#fdba74',
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.castRing = new THREE.Mesh(castRingGeo, this.castRingMat);
    this.castDisc.visible = false;
    this.castRing.visible = false;
    this.scene.add(this.castDisc, this.castRing);
    const castCanvas = document.createElement('canvas');
    castCanvas.width = 320;
    castCanvas.height = 96;
    const castCtx = castCanvas.getContext('2d')!;
    castCtx.font = "800 54px 'Plus Jakarta Sans', system-ui, sans-serif";
    castCtx.textAlign = 'center';
    castCtx.textBaseline = 'middle';
    castCtx.lineWidth = 12;
    castCtx.strokeStyle = 'rgba(24,4,2,0.95)';
    castCtx.strokeText('ПРЕРВИ!', 160, 52);
    castCtx.fillStyle = '#fed7aa';
    castCtx.fillText('ПРЕРВИ!', 160, 52);
    this.castLabelTex = new THREE.CanvasTexture(castCanvas);
    this.castLabelTex.colorSpace = THREE.SRGBColorSpace;
    this.castLabel = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.castLabelTex,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        fog: false,
        toneMapped: false,
      })
    );
    this.castLabel.renderOrder = 31;
    this.castLabel.visible = false;
    this.scene.add(this.castLabel);

    // --- Телеграф прицела ульты ---
    const discGeo = new THREE.CircleGeometry(1, 48);
    discGeo.rotateX(-Math.PI / 2);
    this.aimDisc = new THREE.Mesh(
      discGeo,
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.2, depthWrite: false })
    );
    const ringGeo = new THREE.RingGeometry(0.9, 1, 56);
    ringGeo.rotateX(-Math.PI / 2);
    this.aimRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.85, depthWrite: false })
    );
    const stripGeo = new THREE.PlaneGeometry(1, 1);
    stripGeo.rotateX(-Math.PI / 2);
    this.aimStrip = new THREE.Mesh(
      stripGeo,
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.24, depthWrite: false })
    );
    this.aimGroup.add(this.aimDisc, this.aimRing, this.aimStrip);
    this.aimGroup.visible = false;
    this.scene.add(this.aimGroup);

    // --- Зона залпа 2-й стадии ---
    const volleyGeo = new THREE.PlaneGeometry(1, 1);
    volleyGeo.rotateX(-Math.PI / 2);
    this.volleyMat = new THREE.MeshBasicMaterial({
      color: '#ef4444',
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.volleyMesh = new THREE.Mesh(volleyGeo, this.volleyMat);
    this.volleyMesh.visible = false;
    this.scene.add(this.volleyMesh);

    // --- Общие текстуры полос здоровья ---
    this.barBgTex = this.makeRoundRectTexture(128, 24, 'rgba(5,14,26,0.88)', 'rgba(255,255,255,0.26)');
    this.barFillTex = this.makeRoundRectTexture(128, 24, '#ffffff', null);

    // --- Боевые эффекты (удары, лучи, кольца, искры) ---
    this.vfxLayer = new Arena3DVfx(this.scene);
    this.applyTheme(opts.chapter ?? 0);
  }

  /** Применяет палитру освещения/тумана/эмиссии под главу кампании. */
  private applyTheme(chapter: number) {
    const raw = Number.isFinite(chapter) ? Math.floor(chapter) : 0;
    const idx = Math.max(0, Math.min(ARENA_THEMES.length - 1, raw));
    if (idx === this.themeIndex) return;
    this.themeIndex = idx;
    const th = ARENA_THEMES[idx];
    const fog = this.scene.fog as THREE.Fog | null;
    if (fog) fog.color.set(th.fog);
    this.hemiLight.color.set(th.hemiSky);
    this.hemiLight.groundColor.set(th.hemiGround);
    this.hemiLight.intensity = th.hemiIntensity;
    this.keyLight.color.set(th.keyColor);
    this.keyLight.intensity = th.keyIntensity;
    this.rimLight.color.set(th.rimColor);
    this.rimLight.intensity = th.rimIntensity;
    this.bowlMat.color.set(th.bowlColor);
    this.bowlMat.emissive.set(th.bowlEmissive);
    this.bowlMat.emissiveIntensity = th.bowlEmissiveIntensity;
    this.floorMat.emissive.set(th.floorEmissive);
    this.floorMat.emissiveIntensity = th.floorEmissiveIntensity;
    this.fireLights.forEach((light) => {
      light.color.set(th.fireColor);
      light.intensity = th.fireIntensity;
    });
    this.dustMat.color.set(th.dustColor);
    this.dustMat.opacity = th.dustOpacity;
    this.dustMat.size = th.dustSize;
  }

  /** Создаёт сцену; null, если WebGL недоступен. */
  static create(canvas: HTMLCanvasElement, opts: Arena3DOptions): Arena3D | null {
    try {
      const probe = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (!probe) return null;
      return new Arena3D(canvas, opts);
    } catch {
      return null;
    }
  }

  /** Круглая мягкая точка для частиц (32×32, радиальный градиент); живёт до dispose(). */
  private softDot: THREE.CanvasTexture | null = null;
  private softDotTex(): THREE.CanvasTexture {
    if (this.softDot) return this.softDot;
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.softDot = tex;
    return tex;
  }

  /** Текстура эмблемы роли (64×64, круг цвета роли + белая буква); кэшируется до dispose(). */
  private roleTex(color: string, icon: RoleIcon): THREE.CanvasTexture {
    const key = `${icon}|${color}`;
    const hit = this.roleTexCache.get(key);
    if (hit) return hit;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d')!;
    g.beginPath();
    g.arc(32, 32, 28, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(5, 12, 22, 0.92)';
    g.stroke();
    drawRoleIcon(g, icon, 32, 32, 15);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.roleTexCache.set(key, tex);
    return tex;
  }

  private makeRoundRectTexture(w: number, h: number, fill: string, stroke: string | null): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    const r = h * 0.42;
    const path = () => {
      g.beginPath();
      g.moveTo(r, 1);
      g.lineTo(w - r, 1);
      g.arcTo(w - 1, 1, w - 1, h - 1, r);
      g.lineTo(r, h - 1);
      g.arcTo(1, h - 1, 1, 1, r);
      g.closePath();
    };
    path();
    g.fillStyle = fill;
    g.fill();
    if (stroke) {
      g.lineWidth = 2.5;
      g.strokeStyle = stroke;
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * Текстура статус-индикатора: тёмный медальон с иконкой эффекта и цифрой
   * стаков. key = «bleed:1..N» | «mark:1..N» | «kaine:1».
   */
  private makeStatusTexture(key: string): THREE.CanvasTexture {
    const [kind, numStr] = key.split(':');
    const stacks = Math.max(1, parseInt(numStr, 10) || 1);
    const S = 96;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    const cx = S / 2;
    const cy = S / 2;
    const R = S * 0.42;
    const ring =
      kind === 'bleed' ? 'rgba(248,113,113,0.92)' : kind === 'mark' ? 'rgba(250,204,21,0.92)' : 'rgba(196,181,253,0.92)';

    // Подложка-медальон и цветной обод: иконка читается на любом фоне полотна.
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.fillStyle = 'rgba(5,14,26,0.86)';
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = ring;
    g.stroke();

    if (kind === 'bleed') {
      // Красная капля крови.
      g.fillStyle = '#f87171';
      g.beginPath();
      g.moveTo(cx, cy - R * 0.62);
      g.bezierCurveTo(cx + R * 0.5, cy - R * 0.04, cx + R * 0.42, cy + R * 0.52, cx, cy + R * 0.52);
      g.bezierCurveTo(cx - R * 0.42, cy + R * 0.52, cx - R * 0.5, cy - R * 0.04, cx, cy - R * 0.62);
      g.fill();
    } else if (kind === 'mark') {
      // Жёлтая четырёхлучевая звезда-метка.
      g.fillStyle = '#facc15';
      g.beginPath();
      g.moveTo(cx, cy - R * 0.64);
      g.lineTo(cx + R * 0.2, cy - R * 0.18);
      g.lineTo(cx + R * 0.64, cy);
      g.lineTo(cx + R * 0.2, cy + R * 0.18);
      g.lineTo(cx, cy + R * 0.64);
      g.lineTo(cx - R * 0.2, cy + R * 0.18);
      g.lineTo(cx - R * 0.64, cy);
      g.lineTo(cx - R * 0.2, cy - R * 0.18);
      g.closePath();
      g.fill();
    } else {
      // Фиолетовый ромб-глаз метки Кейна.
      g.fillStyle = '#c4b5fd';
      g.beginPath();
      g.moveTo(cx, cy - R * 0.56);
      g.lineTo(cx + R * 0.46, cy);
      g.lineTo(cx, cy + R * 0.56);
      g.lineTo(cx - R * 0.46, cy);
      g.closePath();
      g.fill();
      g.fillStyle = '#2e1065';
      g.beginPath();
      g.arc(cx, cy, R * 0.16, 0, Math.PI * 2);
      g.fill();
    }

    // Цифра стаков в нижнем правом углу (у метки Кейна стаков нет).
    if (kind !== 'kaine') {
      const bx = cx + R * 0.62;
      const by = cy + R * 0.6;
      g.beginPath();
      g.arc(bx, by, R * 0.46, 0, Math.PI * 2);
      g.fillStyle = 'rgba(5,14,26,0.96)';
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = ring;
      g.stroke();
      g.font = "900 40px 'Plus Jakarta Sans', system-ui, sans-serif";
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#ffffff';
      g.fillText(String(Math.min(9, stacks)), bx, by + 2);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /** Общий материал статус-индикатора; создаётся лениво и живёт до dispose(). */
  private statusMaterial(key: string): THREE.SpriteMaterial {
    let mat = this.statusMats.get(key);
    if (!mat) {
      mat = new THREE.SpriteMaterial({
        map: this.makeStatusTexture(key),
        transparent: true,
        depthWrite: false,
        depthTest: false,
        fog: false,
        toneMapped: false,
      });
      this.statusMats.set(key, mat);
    }
    return mat;
  }

  /**
   * Пол арены: каменный настил «Моста Зари» в обрамлении бирюзовой воды,
   * с золотыми перилами и солнечной эмблемой в центре — в палитре арта главы,
   * чтобы 3D-пол не спорил с живописным задником.
   */
  private makeFloorTexture(deckFrac: number, tileRows: number): THREE.CanvasTexture {
    const S = 1024;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    const hsh = (i: number, j: number) => {
      const x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
      return x - Math.floor(x);
    };

    // 1. Вода: к горизонту (верх полотна) глубже, у камеры (низ) — насыщеннее.
    const water = g.createLinearGradient(0, 0, 0, S);
    water.addColorStop(0, '#0e4b59');
    water.addColorStop(0.35, '#167282');
    water.addColorStop(0.72, '#2097a6');
    water.addColorStop(1, '#2bb4c0');
    g.fillStyle = water;
    g.fillRect(0, 0, S, S);

    // Волны и блики на всей воде (палуба потом перекроет центр).
    for (let k = 0; k < 46; k++) {
      const y = (k * 137.9) % S;
      const light = k % 3 === 0;
      g.strokeStyle = light ? 'rgba(175,236,242,0.16)' : 'rgba(3,28,38,0.26)';
      g.lineWidth = light ? 2.5 : 3.5;
      g.beginPath();
      for (let x = 0; x <= S; x += 24) {
        const yy = y + Math.sin(x * 0.021 + k * 1.9) * (7 + (k % 4) * 3);
        if (x === 0) g.moveTo(x, yy);
        else g.lineTo(x, yy);
      }
      g.stroke();
    }
    for (let k = 0; k < 120; k++) {
      const px = hsh(k, 11) * S;
      const py = hsh(k, 12) * S;
      g.fillStyle = `rgba(190,244,248,${(0.05 + hsh(k, 13) * 0.12).toFixed(3)})`;
      g.beginPath();
      g.ellipse(px, py, 5 + hsh(k, 14) * 12, 1.2 + hsh(k, 15) * 1.8, 0, 0, Math.PI * 2);
      g.fill();
    }

    // 2. Палуба-мост по центру полотна (deckFrac — доля ширины пола).
    const dx0 = (S * (1 - deckFrac)) / 2;
    const dw = S * deckFrac;
    const dx1 = dx0 + dw;

    // Тёмная вода/тень вдоль бортов.
    const sideShadow = Math.max(10, dw * 0.055);
    g.fillStyle = 'rgba(3,20,27,0.45)';
    g.fillRect(dx0 - sideShadow, 0, sideShadow, S);
    g.fillRect(dx1, 0, sideShadow, S);

    // Каменный настил: тёмные края, светлее к центру.
    const deck = g.createLinearGradient(dx0, 0, dx1, 0);
    deck.addColorStop(0, '#5f5b4e');
    deck.addColorStop(0.12, '#898371');
    deck.addColorStop(0.5, '#a49c86');
    deck.addColorStop(0.88, '#898371');
    deck.addColorStop(1, '#5f5b4e');
    g.fillStyle = deck;
    g.fillRect(dx0, 0, dw, S);

    // Плиты: ряды со смещением, выраженная вариация тона.
    const rows = Math.max(8, Math.round(tileRows));
    const rh = S / rows;
    const colsN = 5;
    const cw = dw / colsN;
    const tileGap = Math.max(2.5, S * 0.0035);
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * cw * 0.5;
      for (let k = -1; k <= colsN; k++) {
        const x = dx0 + k * cw + off;
        const x0 = Math.max(dx0, x + tileGap);
        const x1 = Math.min(dx1, x + cw - tileGap);
        const wTile = x1 - x0;
        if (wTile < 6) continue;
        const v = hsh(k + 17, r + 5);
        const v2 = hsh(k * 5 + 3, r * 7 + 1);
        if (v > 0.5) {
          g.fillStyle = `rgba(244,226,190,${(0.05 + (v - 0.5) * 0.34).toFixed(3)})`;
        } else {
          g.fillStyle = `rgba(24,22,16,${(0.07 + (0.5 - v) * 0.36).toFixed(3)})`;
        }
        g.fillRect(x0, r * rh + tileGap, wTile, rh - tileGap * 2);
        if (v2 > 0.62) {
          g.fillStyle = `rgba(255,240,210,${(0.04 + (v2 - 0.62) * 0.22).toFixed(3)})`;
          g.fillRect(x0 + wTile * 0.12, r * rh + rh * 0.18, wTile * 0.5, rh * 0.34);
        } else if (v2 < 0.22) {
          g.fillStyle = `rgba(16,14,10,${(0.08 + (0.22 - v2) * 0.3).toFixed(3)})`;
          g.fillRect(x0 + wTile * 0.25, r * rh + rh * 0.46, wTile * 0.55, rh * 0.28);
        }
      }
    }
    // Швы между плитами.
    g.strokeStyle = 'rgba(14,12,8,0.86)';
    g.lineWidth = Math.max(3, S * 0.004);
    for (let r = 0; r <= rows; r++) {
      const y = Math.min(S - 1, Math.max(1, r * rh));
      g.beginPath();
      g.moveTo(dx0, y);
      g.lineTo(dx1, y);
      g.stroke();
    }
    g.lineWidth = Math.max(2, S * 0.0028);
    g.strokeStyle = 'rgba(18,15,10,0.60)';
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * cw * 0.5;
      for (let k = 0; k <= colsN; k++) {
        const x = dx0 + k * cw + off;
        if (x <= dx0 + 1 || x >= dx1 - 1) continue;
        g.beginPath();
        g.moveTo(x, r * rh + 1);
        g.lineTo(x, (r + 1) * rh - 1);
        g.stroke();
      }
    }
    // Трещины на камне.
    for (let k = 0; k < 5; k++) {
      const cxp = dx0 + dw * (0.15 + 0.7 * hsh(k + 31, 2));
      const cyp = S * (0.08 + 0.84 * hsh(k + 32, 3));
      g.strokeStyle = 'rgba(18,15,10,0.45)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(cxp, cyp);
      g.lineTo(cxp + (hsh(k, 4) - 0.5) * cw * 0.5, cyp + rh * 0.35);
      g.lineTo(cxp + (hsh(k, 5) - 0.5) * cw * 0.7, cyp + rh * 0.75);
      g.stroke();
    }

    // Внутренняя тень под перилами.
    const railIn = Math.max(9, dw * 0.06);
    g.fillStyle = 'rgba(8,10,8,0.42)';
    g.fillRect(dx0, 0, railIn, S);
    g.fillRect(dx1 - railIn, 0, railIn, S);

    // Каменный борт снаружи перил.
    const lip = Math.max(8, dw * 0.035);
    g.fillStyle = '#2f2c22';
    g.fillRect(dx0 - lip, 0, lip, S);
    g.fillRect(dx1, 0, lip, S);
    g.fillStyle = 'rgba(190,176,140,0.30)';
    g.fillRect(dx0 - lip, 0, 2, S);
    g.fillRect(dx1 + lip - 2, 0, 2, S);

    // Золотые перила.
    const railW = Math.max(10, dw * 0.032);
    g.fillStyle = '#b9852b';
    g.fillRect(dx0, 0, railW, S);
    g.fillRect(dx1 - railW, 0, railW, S);
    g.fillStyle = '#e8bd63';
    g.fillRect(dx0 + railW * 0.18, 0, railW * 0.34, S);
    g.fillRect(dx1 - railW + railW * 0.48, 0, railW * 0.34, S);
    // Стойки перил.
    for (let y = 14; y < S; y += Math.max(34, rh * 0.85)) {
      g.fillStyle = '#4d3612';
      g.beginPath();
      g.arc(dx0 + railW * 0.5, y, Math.max(5, railW * 0.42), 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(dx1 - railW * 0.5, y, Math.max(5, railW * 0.42), 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#d8ab4f';
      g.beginPath();
      g.arc(dx0 + railW * 0.5, y - 2, Math.max(2, railW * 0.16), 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(dx1 - railW * 0.5, y - 2, Math.max(2, railW * 0.16), 0, Math.PI * 2);
      g.fill();
    }

    // Опавшие лепестки сакуры.
    for (let k = 0; k < 34; k++) {
      const px = dx0 + railIn + 6 + hsh(k, 21) * (dw - railIn * 2 - 12);
      const py = hsh(k, 22) * S;
      g.fillStyle = `rgba(238,${142 + Math.floor(hsh(k, 23) * 54)},${170 + Math.floor(hsh(k, 24) * 44)},${0.26 + hsh(k, 25) * 0.28})`;
      g.beginPath();
      g.ellipse(px, py, 4.0, 2.2, hsh(k, 26) * 3, 0, Math.PI * 2);
      g.fill();
    }

    // 3. Солнечная эмблема в центре боевой зоны (чуть ниже центра полотна).
    const cx = S / 2;
    const cy = S * 0.514;
    const R = dw * 0.22;
    g.save();
    g.strokeStyle = 'rgba(160,112,36,0.85)';
    g.lineWidth = Math.max(5, dw * 0.018);
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(214,166,72,0.55)';
    g.lineWidth = Math.max(2, dw * 0.008);
    g.beginPath();
    g.arc(cx, cy, R * 0.78, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = 'rgba(176,124,42,0.62)';
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      g.save();
      g.translate(cx + Math.cos(a) * R * 1.16, cy + Math.sin(a) * R * 1.16);
      g.rotate(a);
      g.beginPath();
      g.moveTo(-R * 0.09, 0);
      g.lineTo(0, -R * 0.042);
      g.lineTo(R * 0.09, 0);
      g.lineTo(0, R * 0.042);
      g.closePath();
      g.fill();
      g.restore();
    }
    const sun = g.createRadialGradient(cx, cy, 3, cx, cy, R * 0.78);
    sun.addColorStop(0, 'rgba(244,196,102,0.72)');
    sun.addColorStop(0.6, 'rgba(196,140,52,0.34)');
    sun.addColorStop(1, 'rgba(196,140,52,0)');
    g.fillStyle = sun;
    g.beginPath();
    g.arc(cx, cy, R * 0.78, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // 4. Мягкая виньетка (не гасит воду у краёв).
    const vig = g.createRadialGradient(cx, cy, S * 0.36, cx, cy, S * 0.86);
    vig.addColorStop(0, 'rgba(4,12,16,0)');
    vig.addColorStop(1, 'rgba(4,12,16,0.32)');
    g.fillStyle = vig;
    g.fillRect(0, 0, S, S);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  /** Фон сцены: арена главы «обложкой» на весь кадр + затемнение и туман снизу. */
  private makeBackdrop(aspect: number): THREE.CanvasTexture {
    const W = 640;
    const H = Math.max(240, Math.round(W / aspect));
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;

    const src = this.opts.arenaTexture;
    if (src) {
      const { w: iw, h: ih } = imgSize(src);
      const s = Math.max(W / iw, H / ih);
      g.drawImage(src, (W - iw * s) / 2, (H - ih * s) / 2, iw * s, ih * s);
      g.fillStyle = 'rgba(5, 18, 26, 0.34)';
      g.fillRect(0, 0, W, H);
    } else {
      const grd = g.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, '#123243');
      grd.addColorStop(0.55, '#1d4558');
      grd.addColorStop(1, FOG_COLOR);
      g.fillStyle = grd;
      g.fillRect(0, 0, W, H);
    }

    // Сверху — затемнение под HUD, снизу — туман в цвет пола
    const top = g.createLinearGradient(0, 0, 0, H * 0.22);
    top.addColorStop(0, 'rgba(9, 25, 34, 0.52)');
    top.addColorStop(1, 'rgba(9, 25, 34, 0)');
    g.fillStyle = top;
    g.fillRect(0, 0, W, H * 0.22);

    const bot = g.createLinearGradient(0, H * 0.2, 0, H * 0.38);
    bot.addColorStop(0, 'rgba(10, 27, 36, 0)');
    bot.addColorStop(1, FOG_COLOR);
    g.fillStyle = bot;
    g.fillRect(0, H * 0.2, W, H * 0.8);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /** Текстура-медальон юнита (fallback, если 3D-риг не собрался): портрет/эмблема в кольце. */
  private makeTokenTexture(id: string, team: string, portrait: HTMLImageElement | HTMLCanvasElement | undefined): THREE.CanvasTexture {
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    const cx = S / 2;
    const cy = S / 2;
    const R = 104;
    const ring = team === 'ally' ? ALLY_RING : ENEMY_RING;
    const look = heroLook(id);

    // внешнее свечение командного кольца
    g.save();
    g.beginPath();
    g.arc(cx, cy, R - 2, 0, Math.PI * 2);
    g.shadowColor = ring;
    g.shadowBlur = 12;
    g.strokeStyle = ring;
    g.lineWidth = 9;
    g.stroke();
    g.restore();

    // диск
    g.save();
    g.beginPath();
    g.arc(cx, cy, R - 12, 0, Math.PI * 2);
    g.clip();
    if (portrait) {
      const { w: iw, h: ih } = imgSize(portrait);
      const sc = Math.max((R * 2) / iw, (R * 2) / ih);
      g.imageSmoothingQuality = 'high';
      g.drawImage(portrait, cx - (iw * sc) / 2, cy - (ih * sc) / 2, iw * sc, ih * sc);
    } else {
      const grd = g.createRadialGradient(cx, cy - 44, 8, cx, cy, R * 1.08);
      grd.addColorStop(0, look.accent);
      grd.addColorStop(0.55, look.color);
      grd.addColorStop(1, '#0a141d');
      g.fillStyle = grd;
      g.fillRect(0, 0, S, S);
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.beginPath();
      g.ellipse(cx, cy - 58, 66, 30, 0, 0, Math.PI * 2);
      g.fill();
      g.font = '118px serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.shadowColor = 'rgba(0,0,0,0.45)';
      g.shadowBlur = 10;
      g.fillStyle = '#ffffff';
      g.fillText(look.emblem, cx, cy + 6);
      g.shadowBlur = 0;
    }
    g.restore();

    // золотой внутренний обод
    g.beginPath();
    g.arc(cx, cy, R - 16, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(255,223,150,0.86)';
    g.lineWidth = 3.5;
    g.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private unitArt(id: string, team: string): TexEntry {
    const customSrc = this.opts.getSprite(id);
    const builtinSrc = !customSrc ? getBuiltinSprite(id, team) : undefined;
    const spriteSrc = customSrc ?? builtinSrc;
    const portraitSrc = this.opts.getPortrait?.(id);
    const kind: 'sprite' | 'token' = spriteSrc ? 'sprite' : 'token';
    const key = `${id}|${team}|${kind}`;
    const hit = this.texCache.get(key);
    if (hit && hit.spriteSrc === spriteSrc && hit.portraitSrc === portraitSrc) return hit;
    if (hit) hit.tex.dispose();
    let tex: THREE.Texture;
    let aspect = 1;
    if (kind === 'sprite' && spriteSrc) {
      tex = new THREE.Texture(spriteSrc);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      const { w, h } = imgSize(spriteSrc);
      aspect = Math.min(1.5, Math.max(0.45, w / h));
    } else {
      tex = this.makeTokenTexture(id, team, portraitSrc);
      aspect = 1;
    }
    const core = kind === 'sprite' && spriteSrc ? measureCore(spriteSrc) : { half: 0.25, off: 0 };
    const entry: TexEntry = { key, tex, aspect, kind, spriteSrc, portraitSrc, coreHalf: core.half, coreOff: core.off };
    this.texCache.set(key, entry);
    return entry;
  }

  private makeNode(u: Arena3DUnit, art: TexEntry): UnitNode {
    let sprite: THREE.Mesh | undefined;
    let basePos: Float32Array | undefined;
    let workBuf: Float32Array | undefined;
    let rig: FighterRig | undefined;

    if (art.kind === 'token') {
      // Юниты без пользовательского спрайта — процедурная 3D-фигурка бойца.
      try {
        const look = heroLook(u.id);
        rig = buildFighter({
          role: look.role,
          color: look.color,
          accent: look.accent,
          isBoss: u.isBoss,
          team: u.team,
          id: u.id,
        });
        this.scene.add(rig.root);
      } catch {
        rig = undefined; // fallback ниже — медальон-спрайт
      }
    }

    if (!rig) {
      // Деформируемый билборд: плоскость с началом координат в ступнях (y 0..1),
      // 10 сегментов по высоте — вершины гнутся в render() по позе из spriteAnim.ts
      // (ноги на полу, корпус наклоняется/выгибается, смерть — падение вокруг ступней).
      const mat = new THREE.MeshBasicMaterial({
        map: art.tex,
        transparent: true,
        depthWrite: false,
        alphaTest: 0.02,
        fog: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const geo = new THREE.PlaneGeometry(1, 1, 1, 10);
      geo.translate(0, 0.5, 0);
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      basePos = new Float32Array(posAttr.count * 2);
      for (let i = 0; i < posAttr.count; i++) {
        basePos[i * 2] = posAttr.getX(i);
        basePos[i * 2 + 1] = posAttr.getY(i);
      }
      workBuf = new Float32Array(basePos.length);
      sprite = new THREE.Mesh(geo, mat);
      sprite.renderOrder = 6;
      sprite.frustumCulled = false;
      sprite.visible = false;
      this.scene.add(sprite);
    }

    let ghost: THREE.Mesh | undefined;
    let ghostMat: THREE.MeshBasicMaterial | undefined;
    if (sprite) {
      // Призрак-шлейф: та же геометрия, аддитивный материал. В момент выпада
      // остаётся позади атакующего и гаснет — у удара появляется «смаз».
      ghostMat = new THREE.MeshBasicMaterial({
        map: (sprite.material as THREE.MeshBasicMaterial).map,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      ghost = new THREE.Mesh(sprite.geometry, ghostMat);
      ghost.renderOrder = 5;
      ghost.frustumCulled = false;
      ghost.visible = false;
      this.scene.add(ghost);
    }

    const shadowGeo = new THREE.CircleGeometry(0.62, 20);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadow = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.42, depthWrite: false })
    );
    shadow.position.y = 0.015;
    this.scene.add(shadow);

    const auraGeo = new THREE.RingGeometry(0.82, 1, 28);
    auraGeo.rotateX(-Math.PI / 2);
    const aura = new THREE.Mesh(
      auraGeo,
      new THREE.MeshBasicMaterial({
        color: u.team === 'ally' ? '#38bdf8' : '#f43f5e',
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    aura.position.y = 0.03;
    this.scene.add(aura);

    const barBg = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.barBgTex,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        fog: false,
        toneMapped: false,
      })
    );
    barBg.center.set(0.5, 0.5);
    barBg.renderOrder = 20;
    this.scene.add(barBg);

    const barFill = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.barFillTex,
        color: u.team === 'ally' ? '#4ade80' : '#fb7185',
        transparent: true,
        depthWrite: false,
        depthTest: false,
        fog: false,
        toneMapped: false,
      })
    );
    barFill.center.set(0, 0.5);
    barFill.renderOrder = 21;
    this.scene.add(barFill);

    // Щит: голубая полоса поверх ОЗ, ширина — доля щита от maxHp.
    const barShield = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.barFillTex,
        color: '#7dd3fc',
        transparent: true,
        depthWrite: false,
        depthTest: false,
        fog: false,
        toneMapped: false,
      })
    );
    barShield.center.set(0, 0.5);
    barShield.renderOrder = 21.5;
    barShield.visible = false;
    this.scene.add(barShield);

    // Эмблема роли слева от полосы ОЗ (2D-паритет): пиктограмма вместо буквы.
    const rb0 = roleBadge(u.role ?? '');
    const roleSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.roleTex(rb0.color, roleIcon(u.role ?? '')),
        transparent: true,
        depthWrite: false,
        depthTest: false,
        fog: false,
        toneMapped: false,
      })
    );
    roleSprite.center.set(0.5, 0.5);
    roleSprite.renderOrder = 22.5;
    roleSprite.visible = false;
    this.scene.add(roleSprite);

    // Статус-индикаторы (кровотечение / метка Эриды / метка Кейна).
    // Материал подменяется в render() из общего кэша statusMats, поэтому
    // здесь — стартовый и видимость выключена до появления эффекта.
    const makeStatus = () => {
      const s = new THREE.Sprite(this.statusMaterial('bleed:1'));
      s.center.set(0.5, 0.5);
      s.renderOrder = 22;
      s.visible = false;
      this.scene.add(s);
      return s;
    };
    const statusBleed = makeStatus();
    const statusMark = makeStatus();
    const statusVeil = makeStatus();

    return {
      sprite,
      basePos,
      workBuf,
      rig,
      shadow,
      aura,
      barBg,
      barFill,
      barShield,
      roleBadge: roleSprite,
      roleKey: u.role ?? '',
      statusBleed,
      statusMark,
      statusVeil,
      texKey: art.key,
      kind: art.kind,
      aspect: art.aspect,
      ghost,
      ghostMat,
    };
  }

  /** Мягкое пятно пыли (radial-gradient) — текстура для пула puffs. */
  private makePuffTex(): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
      g.addColorStop(0, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.35)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /** Пых пыли из-под ног: переиспользуем спрайты пула, живёт ~0.3 с. */
  private spawnPuff(x: number, y: number, z: number, size: number, life: number) {
    if (!this.puffTex) this.puffTex = this.makePuffTex();
    let p = this.puffs.find((q) => q.life <= 0);
    if (!p) {
      if (this.puffs.length >= 24) {
        p = this.puffs[this.puffCursor++ % this.puffs.length];
      } else {
        const mat = new THREE.SpriteMaterial({
          map: this.puffTex,
          color: '#e2d8c6',
          transparent: true,
          depthWrite: false,
          fog: false,
          toneMapped: false,
          opacity: 0,
        });
        const s = new THREE.Sprite(mat);
        s.renderOrder = 5;
        s.visible = false;
        this.scene.add(s);
        p = { s, mat, life: 0, max: 0.3, size: 0.2 };
        this.puffs.push(p);
      }
    }
    p.life = p.max = life;
    p.size = size;
    p.s.position.set(x, y, z);
    p.s.visible = true;
  }

  /** Затухание пыли: разлёт, подъём и растворение. */
  private updatePuffs(dt: number) {
    for (const p of this.puffs) {
      if (p.life <= 0) {
        if (p.s.visible) p.s.visible = false;
        continue;
      }
      p.life -= dt;
      const k = 1 - Math.max(0, p.life) / p.max;
      p.s.scale.setScalar(p.size * (0.55 + k * 1.7));
      p.s.position.y += dt * 0.28;
      p.mat.opacity = 0.42 * (1 - k) * (1 - k);
      if (p.life <= 0) p.s.visible = false;
    }
  }

  private disposeNode(node: UnitNode) {
    if (node.ghost) {
      this.scene.remove(node.ghost);
      node.ghostMat?.dispose();
    }
    if (node.sprite) {
      this.scene.remove(node.sprite);
      (node.sprite.material as THREE.Material).dispose();
      node.sprite.geometry.dispose();
    }
    if (node.rig) {
      this.scene.remove(node.rig.root);
      node.rig.dispose();
    }
    this.scene.remove(
      node.shadow,
      node.aura,
      node.barBg,
      node.barFill,
      node.barShield,
      node.roleBadge,
      node.statusBleed,
      node.statusMark,
      node.statusVeil
    );
    node.shadow.geometry.dispose();
    (node.shadow.material as THREE.Material).dispose();
    node.aura.geometry.dispose();
    (node.aura.material as THREE.Material).dispose();
    (node.barBg.material as THREE.Material).dispose();
    (node.barFill.material as THREE.Material).dispose();
    (node.barShield.material as THREE.Material).dispose();
    (node.roleBadge.material as THREE.Material).dispose();
    // Материалы статус-индикаторов общие (statusMats) — их гасит dispose().
  }

  /**
   * Слоты строя своей команды для бокового ракурса. Считаются по всем юнитам
   * команды (и павшим) — места не перетасовываются, когда кто-то умирает.
   */
  private sideSlots: { uid: string; nx: number; ny: number; x: number; z: number; boss: boolean; half: number }[] = [];
  /** Слот строя по uid (боец не ищет себя в списке — позиция стабильна). */
  private slotByUid = new Map<string, { x: number; z: number; boss: boolean; half: number }>();
  /** Текущее смещение «в контакт» по uid (мировые единицы). */
  private engageOff = new Map<string, { x: number; z: number }>();
  /** Смещение «в контакт» этого кадра — им же сдвигаются VFX и числа у юнита. */
  private slotOff = new Map<string, { x: number; z: number }>();
  /** Ранг ближника среди атакующих одну цель (0 — вплотную, 1 — на полшага позади). */
  private queueRank = new Map<string, number>();
  private slotOrder = new Map<string, number>();
  private targets = new Map<string, string>();
  /** С какой стороны боец подошёл к цели — чтобы не метался туда-обратно. */
  private side = new Map<string, { tgt: string; dir: number }>();

  private buildSideSlots(units: Arena3DRenderState['units']) {
    const fw = this.floorW();
    const out: { uid: string; nx: number; ny: number; x: number; z: number; boss: boolean; half: number }[] = [];
    this.slotByUid.clear();
    for (const team of ['ally', 'enemy'] as const) {
      const list = units.filter((u) => u.team === team).sort((a, b) => {
        // Ближники — в передние ряды (они шагают в контакт), дальнобойные —
        // позади: иначе стрелок в переднем слоте слипался с шагнувшим в бой
        // союзником (замер: bbox-центры в 9 px, vision — «каша силуэтов»).
        const ma = isMeleeRange(a.range ?? 0) ? 0 : 1;
        const mb = isMeleeRange(b.range ?? 0) ? 0 : 1;
        if (ma !== mb) return ma - mb;
        // Внутри группы передний — ближе к центру: у союзников меньший ny, у врагов больший.
        const da = team === 'ally' ? a.ny : -a.ny;
        const db = team === 'ally' ? b.ny : -b.ny;
        return da - db || (a.uid < b.uid ? -1 : 1);
      });
      // Место в строю закрепляется при первом появлении: иначе движок двигает
      // бойцов, порядок сортировки меняется и они перескакивают между местами.
      for (const u of list) if (!this.slotOrder.has(u.uid)) this.slotOrder.set(u.uid, this.slotOrder.size);
      list.sort((a, b) => this.slotOrder.get(a.uid)! - this.slotOrder.get(b.uid)!);
      const n = list.length;
      if (!n) continue;
      const step = n > 1 ? Math.min(SIDE_LANE_STEP, (SIDE_MAX_X - SIDE_LANE0) / (n - 1)) : SIDE_LANE_STEP;
      const sign = team === 'ally' ? -1 : 1;
      list.forEach((u, i) => {
        const s = {
          uid: u.uid,
          nx: u.nx,
          ny: u.ny,
          x: sign * (SIDE_LANE0 + step * i) * fw,
          z: (SIDE_RANK_Z0 - i * SIDE_RANK_DZ) * fw,
          boss: u.isBoss,
          half: this.contactHalf(u),
        };
        out.push(s);
        this.slotByUid.set(u.uid, { x: s.x, z: s.z, boss: s.boss, half: s.half });
      });
    }
    this.sideSlots = out;
  }

  /**
   * Полуширина плотного тела бойца в мире (по спрайту): sBase·aspect·coreHalf.
   * Замер по 24 спрайтам: coreHalf 0.21..0.30 → тело 0.29..0.42 мира (20–30 px)
   * при кваде 1.4–1.5 мира (100 px). Раньше контакт считался от квада (0.74),
   * и «сведённые» бойцы на деле стояли в 25–35 px друг от друга — vision видел
   * зазор между клинком и телом, а удар подменялся вспышкой.
   */
  private contactHalf(u: Arena3DUnit): number {
    const art = this.unitArt(u.id, u.team);
    const boss = u.isBoss ? SIDE_BOSS_HW : 1;
    if (art.kind !== 'sprite') return SIDE_CONTACT_HALF * boss;
    const sBase = (u.isBoss ? 2.65 * 0.84 * 1.24 : 1.75 * 1.24) * SIDE_UNIT_K;
    // Ведущий край корпуса по ходу взгляда: у врага спрайт отзеркален,
    // поэтому смещение корпуса меняет знак (у dorgal/karsten тело сдвинуто
    // назад на ~0.07 ширины квада — без этого контакт расходился на ~7 px).
    const lead = art.coreHalf + (u.team === 'enemy' ? -art.coreOff : art.coreOff);
    return Math.max(0.1, sBase * art.aspect * lead * boss);
  }

  /**
   * Ближний контакт (боковой вид). Пока цель в пределах досягаемости, боец
   * шагает из своего слота строя и встаёт так, чтобы ТЕЛА бойцов
   * соприкасались: |x_я − x_цели| = (half_я + half_цели)·K, где half —
   * полуширина плотного силуэта (contactHalf), а не квада спрайта.
   * Глубину (z) выравниваем по цели: ряды строя разведены на 0.2fw (~39 px
   * по экрану), и боец из второго ряда, ударивший цель в первом, бил бы на
   * 39–78 px выше/ниже её — контакт по X был, а по вертикали нет (замер
   * overlapYmin падал до −10 px). Шаг по обеим осям ограничен
   * SIDE_ENGAGE_SPD: это шаг в бой, а не телепорт; без цели смещение гаснет.
   */
  private sideEngage(u: Arena3DUnit, home: { x: number; z: number }, dt: number) {
    const cur = this.engageOff.get(u.uid) ?? { x: 0, z: 0 };
    let tx = cur.x;
    let tz = cur.z;
    if (u.alive && u.engaged && u.tgtUid) {
      const t = this.slotByUid.get(u.tgtUid);
      if (t) {
        const fw = this.floorW();
        const hw = this.contactHalf(u) + t.half;
        const rank = Math.min(this.queueRank.get(u.uid) ?? 0, 3);
        const r = hw * SIDE_CONTACT_K + rank * SIDE_CONTACT_QUEUE;
        // Цель тоже могла шагнуть в контакт — считаем от её текущих X и Z.
        const to = this.engageOff.get(u.tgtUid);
        const cx = t.x + (to?.x ?? 0);
        const cz = t.z + (to?.z ?? 0);
        const lim = SIDE_FIELD_X * fw;
        // Сторона контакта: союзник встаёт слева от цели, враг справа. Если там
        // уже стоит другой боец (или край кадра), занимаем свободную сторону:
        // иначе ассасин в тылу и двое преследователей сливались в один силуэт
        // (замер: bramor поверх mirel, перекрытие bbox 100%).
        const ownDir = u.team === 'ally' ? -1 : 1;
        const isFree = (dir: number) => {
          const px = cx + dir * r;
          if (Math.abs(px) > lim) return false;
          for (const s of this.sideSlots) {
            if (s.uid === u.uid || s.uid === u.tgtUid) continue;
            if (Math.abs(s.x - px) < 0.12 * fw && Math.abs(s.z - cz) < 0.1 * fw) return false;
          }
          return true;
        };
        let kept = this.side.get(u.uid);
        if (!kept || kept.tgt !== u.tgtUid) {
          kept = { tgt: u.tgtUid, dir: isFree(ownDir) ? ownDir : isFree(-ownDir) ? -ownDir : ownDir };
          this.side.set(u.uid, kept);
        }
        const dir = kept.dir;
        // Двое бьют друг друга: сходятся в общей точке между своими местами.
        // Если считать от текущей позиции цели, пара уползает к краю кадра.
        const mutual = this.targets.get(u.tgtUid) === u.uid;
        const wantX = (mutual ? (home.x + t.x) / 2 + (ownDir * r) / 2 : cx + dir * r) - home.x;
        // Уже в контакте — не дёргаемся.
        tx = Math.abs(wantX - cur.x) > SIDE_CONTACT_EPS * fw ? wantX : cur.x;
        // Центр не должен выходить за край кадра (см. SIDE_FIELD_X).
        const pos = home.x + tx;
        if (Math.abs(pos) > lim) tx = Math.sign(pos) * lim - home.x;
        // По глубине — встаём на линию цели (второй ближник — чуть позади).
        const wantZ = (mutual ? (home.z + t.z) / 2 : cz + rank * SIDE_CONTACT_QUEUE_Z) - home.z;
        tz = Math.abs(wantZ - cur.z) > SIDE_CONTACT_EPS * fw ? wantZ : cur.z;
        const zLim = SIDE_FIELD_Z * fw;
        if (Math.abs(home.z + tz) > zLim) tz = Math.sign(home.z + tz) * zLim - home.z;
      }
    }
    const step = SIDE_ENGAGE_SPD * this.floorW() * dt;
    const ex = tx - cur.x;
    const ez = tz - cur.z;
    const out = {
      x: cur.x + Math.sign(ex) * Math.min(Math.abs(ex), step),
      z: cur.z + Math.sign(ez) * Math.min(Math.abs(ez), step),
    };
    this.engageOff.set(u.uid, out);
    return out;
  }

  private sideSlotFor(nx: number, ny: number) {
    let best = this.sideSlots[0];
    let bd = Infinity;
    for (const s of this.sideSlots) {
      const d = Math.abs(s.nx - nx) + Math.abs(s.ny - ny);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  /** Нормализованные экранные координаты 2D-слоя -> мировые координаты пола. */
  private toWorld(nx: number, ny: number) {
    if (this.sideView()) {
      // Боковой ракурс: боец стоит в своём слоте строя (см. buildSideSlots).
      // Точки без юнита (всплывающие числа, телеграфы) прилипают к ближайшему.
      if (this.sideSlots.length) {
        const s = this.sideSlotFor(nx, ny);
        const o = this.slotOff.get(s.uid);
        return { x: s.x + (o?.x ?? 0), z: s.z + (o?.z ?? 0) };
      }
      // Боковой ракурс: экранный X — из ny (союзники левее, враги правее),
      // nx (колонки 3×3) — в глубину сцены.
      const fw = this.floorW();
      const raw = -(ny - 0.5) * SIDE_SPAN_X * fw - SIDE_SHIFT_X * fw;
      const x = Math.max(-SIDE_MAX_X * fw, Math.min(SIDE_MAX_X * fw, raw));
      return { x, z: -(nx - 0.5) * SIDE_DEPTH * fw + SIDE_Z_SHIFT * fw };
    }
    return { x: (nx - 0.5) * this.worldW, z: (ny - 0.5) * this.worldD };
  }

  /** Приращение (dnx, dny) в координатах движка -> мировое смещение по полу. */
  private toWorldDelta(dnx: number, dny: number) {
    if (this.sideView()) {
      const fw = this.floorW();
      return { dx: -dny * SIDE_SPAN_X * fw, dz: -dnx * SIDE_DEPTH * fw };
    }
    return { dx: dnx * this.worldW, dz: dny * this.worldD };
  }

  /**
   * Смещение бойца в кадре: выпад атаки (к врагу) минус отдача (от врага).
   * В боковом ракурсе строго по оси X и по знаку команды: союзники бьют вправо,
   * враги — влево. Раньше смещение шло из nx/ny движка, и в боковом ракурсе
   * nx уходил в глубину — выпад выглядел как прыжок вверх-вниз, а не удар.
   */
  private combatShift(
    u: { team?: string; lungeX?: number; lungeY?: number; knockX?: number; knockY?: number },
    lp: number
  ) {
    const lx = (u.lungeX ?? 0) * lp;
    const ly = (u.lungeY ?? 0) * lp;
    const kx = u.knockX ?? 0;
    const ky = u.knockY ?? 0;
    if (this.sideView()) {
      const fw = this.floorW();
      const s = u.team === 'enemy' ? -1 : 1;
      const lungeMag = Math.hypot(lx, ly);
      const knockMag = Math.hypot(kx, ky);
      // В боковом виде единицы nx/ny мелкие: масштабируем так, чтобы
      // выпад был ~25 px (добивает видимый зазор до перекрытия силуэтов),
      // а отброс от обычного попадания — ~17 px, от крита ~32 px, от ульты ~47 px.
      return { dx: s * (lungeMag * 0.28 - knockMag * 5.5) * SIDE_SPAN_X * fw, dz: 0 };
    }
    return this.toWorldDelta(lx + kx, ly + ky);
  }

  /** Экранная рамка фигуры (px) по её позиции на полу — для QA-раскладки. */
  private sideRect(wx: number, wz: number, y0: number, h: number, hw: number) {
    const v = new THREE.Vector3();
    let x0 = Infinity, x1 = -Infinity, y0s = Infinity, y1s = -Infinity;
    for (const sx of [-hw, hw]) for (const sy of [y0, y0 + h]) {
      v.set(wx + sx, sy, wz).project(this.camera);
      const px = (v.x * 0.5 + 0.5) * this.canvasW;
      const py = (1 - (v.y * 0.5 + 0.5)) * this.canvasH;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px);
      y0s = Math.min(y0s, py); y1s = Math.max(y1s, py);
    }
    return { x0, x1, y0: y0s, y1: y1s, uid: '', team: '' };
  }

  /** Боковой ракурс («сбоку, как в MLA») — включается опцией view: 'side'. */
  private sideView(): boolean {
    return this.opts?.view === 'side';
  }

  /** Видимая ширина кадра (в мире) на плоскости пола при текущем аспекте. */
  private floorW(): number {
    const aspect = this.canvasW / this.canvasH;
    return this.worldW / (aspect > 0.75 ? WIDTH_K_WIDE : WIDTH_K_NARROW);
  }

  /** Мировых единиц на пиксель кадра на плоскости z = 0 (для экранных подписей). */
  private unitsPerPxAtZ0(): number {
    const fwd = CAM_LOOK.clone().sub(CAM_POS).normalize();
    const t = -CAM_POS.z / fwd.z;
    return (2 * Math.tan(THREE.MathUtils.degToRad(CAM_FOV / 2)) * t) / this.canvasH;
  }

  /** Экранные (0..1) -> точка мира на плоскости z = 0 (всплывающие числа сбоку). */
  private screenToZ0(nx: number, ny: number): THREE.Vector3 {
    const p = new THREE.Vector3(nx * 2 - 1, 1 - ny * 2, 0.5).unproject(this.camera);
    const dir = p.sub(this.camera.position).normalize();
    const t = -this.camera.position.z / dir.z;
    return this.camera.position.clone().add(dir.multiplyScalar(t));
  }

  resize(w: number, h: number) {
    this.canvasW = Math.max(200, w);
    this.canvasH = Math.max(280, h);
    this.renderer.setSize(this.canvasW, this.canvasH, false);
    const aspect = this.canvasW / this.canvasH;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    // Видимая ширина кадра на плоскости пола (z = 0)
    const fwd = CAM_LOOK.clone().sub(CAM_POS);
    const sinPitch = -fwd.y / fwd.length();
    const tanH = Math.tan(THREE.MathUtils.degToRad(CAM_FOV / 2)) * aspect;
    const hw0 = (tanH * CAM_POS.y) / sinPitch;
    this.worldW = 2 * hw0 * (aspect > 0.75 ? WIDTH_K_WIDE : WIDTH_K_NARROW);
    this.worldD = BATTLE_DEPTH;

    // Пол: ширина и глубина независимы. Палуба уже мира (края на 0.36*worldW,
    // внешние колонки — на 0.23*worldW), полотно пола в 2.5*worldW шире палубы,
    // поэтому борта, перила и бирюзовая вода видны по бокам на любом экране.
    // В боковом ракурсе палуба тянется на всю видимую ширину кадра (юниты
    // разнесены по X от ny), а вода/борта уходят за кадр.
    const side = this.sideView();
    const deckWidth = side ? this.floorW() * 1.04 : DECK_HALF_K * this.worldW * 2;
    const groundW = side ? this.floorW() * 1.35 : GROUND_WIDTH_K * this.worldW;
    const groundD = GROUND_NEAR_Z - GROUND_FAR_Z;
    const groundCenterZ = (GROUND_NEAR_Z + GROUND_FAR_Z) / 2;
    this.ground.scale.set(groundW, 1, groundD);
    this.ground.position.set(0, 0, groundCenterZ);
    const deckFrac = deckWidth / groundW;
    const tileRows = Math.max(8, Math.round(groundD / (deckWidth / 5)));
    this.floorTex?.dispose();
    this.floorTex = this.makeFloorTexture(deckFrac, tileRows);
    this.floorMat.map = this.floorTex;
    this.floorMat.needsUpdate = true;

    // Задник
    this.backdropTex?.dispose();
    this.backdropTex = this.makeBackdrop(aspect);
    this.scene.background = this.backdropTex;

    // Жаровни у бортов палубы
    this.brazierGroups.forEach((g, i) => {
      const slot = this.brazierSlots[i];
      if (!slot) return;
      if (side) {
        // Сбоку: пара жаровен на кромках кадра (дальняя — у задника, ближняя — у воды).
        const sx = i % 2 === 0 ? -1 : 1;
        g.position.set(sx * this.floorW() * (i < 2 ? 0.5 : 0.47), 0, i < 2 ? -3.2 : 2.0);
      } else {
        g.position.set(slot.x * this.worldW, 0, slot.z);
      }
    });
    this.fireLights.forEach((light, i) => {
      const sx = i === 0 ? -1 : 1;
      if (side) {
        light.position.x = sx * this.floorW() * 0.45;
        light.position.z = 0.6;
      } else {
        light.position.x = sx * 0.37 * this.worldW;
      }
    });

  }

  private floatSprite(i: number): FloatNode {
    let node = this.floatPool[i];
    if (!node) {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 96;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: tex,
          transparent: true,
          depthWrite: false,
          depthTest: false,
          fog: false,
          toneMapped: false,
        })
      );
      sprite.renderOrder = 30;
      sprite.visible = false;
      this.scene.add(sprite);
      node = { sprite, canvas, tex, text: '', color: '' };
      this.floatPool[i] = node;
    }
    return node;
  }

  private drawFloatText(node: FloatNode, text: string, color: string) {
    if (node.text === text && node.color === color) return;
    node.text = text;
    node.color = color;
    const g = node.canvas.getContext('2d')!;
    g.clearRect(0, 0, 320, 96);
    g.font = "800 56px 'Plus Jakarta Sans', system-ui, sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 10;
    g.strokeStyle = 'rgba(4,10,20,0.92)';
    g.strokeText(text, 160, 52);
    g.fillStyle = color;
    g.fillText(text, 160, 52);
    node.tex.needsUpdate = true;
  }

  /** Кадр. state — снимок из движка. */
  /** Счётчик кадров — QA-скрипты проверяют, что 3D-слой реально рисует. */
  public renderCount = 0;

  render(state: Arena3DRenderState, dt: number, opts: Arena3DOptions) {
    this.renderCount++;
    this.opts = opts;
    this.applyTheme(opts.chapter ?? 0);
    this.elapsed += dt;
    const t = this.elapsed;

    const seen = new Set<string>();
    this.unitBoxes.length = 0;
    this.slotOff.clear();
    if (this.sideView()) this.buildSideSlots(state.units);
    // Очередь к цели: если двое ближников бьют одного врага, второй встаёт
    // на SIDE_CONTACT_QUEUE позади первого — иначе оба шагают в одну точку
    // и слипаются в один силуэт (vision: «каша из двух тел»).
    this.queueRank.clear();
    if (this.sideView()) {
      const byTgt = new Map<string, string[]>();
      for (const u of state.units) {
        if (!u.alive || !u.engaged || !u.tgtUid) continue;
        const arr = byTgt.get(u.tgtUid);
        if (arr) arr.push(u.uid);
        else byTgt.set(u.tgtUid, [u.uid]);
      }
      for (const arr of byTgt.values()) {
        arr.sort();
        for (let i = 0; i < arr.length; i++) this.queueRank.set(arr[i], i);
      }
    }
    this.targets.clear();
    for (const u of state.units) if (u.alive && u.engaged && u.tgtUid) this.targets.set(u.uid, u.tgtUid);
    for (const u of state.units) {
      seen.add(u.uid);
      const art = this.unitArt(u.id, u.team);
      // Модели бойцов ещё грузятся — подождём следующий кадр (юнит появится сразу,
      // как только GLB-киты будут готовы). При ошибке загрузки status = 'failed',
      // тогда makeNode() откатится на медальон-спрайт.
      if (art.kind === 'token' && (fightersStatus() === 'loading' || !builtinSpritesReady)) continue;
      let node = this.nodes.get(u.uid);
      if (!node || node.texKey !== art.key || node.aspect !== art.aspect) {
        if (node) this.disposeNode(node);
        node = this.makeNode(u, art);
        this.nodes.set(u.uid, node);
      }

      // Боковой вид: боец стоит в своём слоте строя, а в ближнем бою шагает
      // вплотную к цели (sideEngage). Без слота (другой ракурс) — по nx/ny.
      const slot = this.sideView() ? this.slotByUid.get(u.uid) : undefined;
      const x = slot ? slot.x : this.toWorld(u.nx, u.ny).x;
      const z = slot ? slot.z : this.toWorld(u.nx, u.ny).z;
      const eng = slot ? this.sideEngage(u, { x, z }, dt) : null;
      if (slot) this.slotOff.set(u.uid, eng ?? { x: 0, z: 0 });
      const isBoss = u.isBoss;
      // Рост в мировых единицах: камера стала ниже, а фигурки крупнее
      // (было 1.3/2.05 → ~11% кадра, стало 1.75/2.65).
      // Сбоку фигурки чуть мельче (0.92), чтобы три бойца в ряд не слипались
      // и крайняя фигура не упиралась в край кадра.
      const baseH = (isBoss ? 2.65 * 0.84 : 1.75) * (this.sideView() ? SIDE_UNIT_K : 1);
      const sizeK = state.format === 5 ? 0.9 : 1;
      // Выпад атаки: доля зазора из движка × профиль фазы (пик — кадр удара);
      // отдача (knock) — отдельный затухающий сдвиг.
      const lp = lungeProfile(u.atkPhase);
      const raw = this.combatShift(u, lp);
      const mv = { dx: raw.dx * 0.45, dz: raw.dz * 0.45 };
      let px = x + mv.dx + (eng?.x ?? 0);
      if (this.sideView()) {
        // Отброс не должен выносить силуэт за край кадра.
        const lim = SIDE_FIELD_X * this.floorW();
        px = px > lim ? lim : px < -lim ? -lim : px;
      }
      const pz = z + mv.dz + (eng?.z ?? 0);
      const floorY = 0.04 + u.z / 240;

      let visW = 0;        // ширина для тени/ауры/полосы
      let barTopY = 0;     // верх фигурки/спрайта — от него полоса здоровья

      if (node.rig) {
        // 3D-фигурка: стоит ногами на полу, рост = baseH*sizeK, анимации внутри рига.
        const rigH = baseH * sizeK;
        const rig = node.rig;
        rig.root.position.set(px, floorY, pz);
        rig.root.scale.setScalar(rigH);
        rig.root.visible = true;
        // update() сам проиграет Death_A для мёртвых и спрячет модель через ~2 с.
        // Сбоку бойцы развёрнуты друг к другу по оси X (союзники лицом вправо).
        rig.update(
          t,
          dt,
          this.sideView() ? { ...u, faceX: u.team === 'ally' ? 1 : -1, faceY: 0 } : u
        );
        visW = rigH * (isBoss ? 0.66 : 0.6);
        barTopY = floorY + rigH;
        if (u.alive) {
          const box = this.sideRect(px, pz, floorY, rigH, visW * 0.5);
          box.uid = u.uid;
          box.team = u.team;
          this.unitBoxes.push(box);
        }
      } else if (node.sprite) {
        // Спрайт-ветка: встроенные MLA-герои, кастомный спрайт или fallback-медальон.
        // Поза считается в spriteAnim.ts: ступни на полу, корпус наклоняется/гнётся,
        // ноги переставляются в противофазе, удар — замах и выпад, смерть — падение.
        const spriteBaseH = node.kind === 'sprite' ? baseH * 1.24 : baseH;
        // Медальон парит над подставкой, полнотелый спрайт стоит ногами на полу.
        const hover = node.kind === 'token' ? 0.3 : 0;
        const sBase = spriteBaseH * sizeK;
        const pose = spritePose({
          alive: u.alive,
          moving: u.moving,
          levitate: u.levitate,
          atkPhase: u.atkPhase,
          hitFlash: u.hitFlash,
          hitReact: u.hitReact ?? 0,
          hitTilt: u.hitTilt,
          stunTimer: u.stunTimer,
          polyTimer: u.polyTimer,
          deathTimer: u.deathTimer ?? 0,
          time: t,
          seed: u.nx * 9.7 + u.ny * 4.3,
        });
        // Цельную картинку сильно гнуть нельзя: фигура «ложится набок».
        // Живым оставляем четверть изгиба и растяжения; падение при смерти не трогаем.
        if (u.alive) {
          const fight = u.atkPhase > 0 || (u.hitReact ?? 0) > 0;
          const K = fight ? 0.15 : 0;
          pose.lean *= K;
          pose.bend *= K;
          pose.arch = pose.stride = 0;
          pose.sx = 1 + (pose.sx - 1) * K;
          pose.sy = 1 + (pose.sy - 1) * K;
          pose.push *= 0.3;
          if (!u.levitate && u.polyTimer <= 0) pose.bob = 0;
        }
        // Спрайты не зеркалятся по командам: «вперёд» в локальной системе — это
        // +x экрана. У врага (он справа и целится влево) наклон/шаг/арку
        // отражаем, иначе он замахивался бы спиной к цели.
        if (this.sideView() && u.team === 'enemy') {
          pose.lean = -pose.lean;
          pose.bend = -pose.bend;
          pose.arch = -pose.arch;
          pose.stride = -pose.stride;
          pose.rot = -pose.rot;
        }
        // Кадры удара: вместо изгиба плоской картинки показываем позу из листа.
        const sheet = node.kind === 'sprite' && u.alive ? ATTACK_SHEETS[u.id] : undefined;
        const sheetTex = sheet ? attackTexture(String(u.uid), u.id) : undefined;
        const attacking = !!(sheet && sheetTex?.image && u.atkPhase > 0);
        if (attacking) {
          pose.lean = pose.bend = pose.arch = pose.stride = 0;
          pose.sx = pose.sy = 1;
        }
        // Снос тела по «пружине» удара/отдачи (push): в боковом виде — по оси X
        // к цели (враг отзеркален), в остальных ракурсах не применяется.
        if (this.sideView()) {
          px += (u.team === 'enemy' ? -1 : 1) * pose.push * sBase;
          const lim = SIDE_FIELD_X * this.floorW();
          px = px > lim ? lim : px < -lim ? -lim : px;
        }
        const spriteW = sBase * (node.kind === 'token' ? 1 : node.aspect) * pose.sx;
        const spriteH = sBase * pose.sy;
        // Ступни: пол + парение медальона + подъём шага − осадка при смерти.
        const footY = floorY + hover + (pose.bob - pose.sink) * sBase;
        const mesh = node.sprite;
        mesh.scale.set(spriteW, spriteH, 1);
        mesh.position.set(px, footY, pz);
        const mat = mesh.material as THREE.MeshBasicMaterial;
        if (sheet && sheetTex) {
          node.idleMap ??= mat.map;
          if (attacking) {
            const n = sheet.cols * sheet.rows;
            const p = Math.min(1, Math.max(0, 1 - u.atkPhase / SPRITE_ATK_DUR));
            const i = Math.min(n - 1, Math.floor(p * n));
            const flip = u.team === 'enemy';
            sheetTex.repeat.set((flip ? -1 : 1) / sheet.cols, 1 / sheet.rows);
            sheetTex.offset.set(((i % sheet.cols) + (flip ? 1 : 0)) / sheet.cols, 1 - (Math.floor(i / sheet.cols) + 1) / sheet.rows);
            mat.map = sheetTex;
            mesh.scale.set((spriteW * sheet.fw) / sheet.w, (spriteH * sheet.fh) / sheet.h, 1);
            mesh.position.y = footY - (spriteH * sheet.foot) / sheet.h;
          } else {
            mat.map = node.idleMap;
          }
        }
        // Билборд: плоскость смотрит в камеру, затем доворот вокруг ступней (смерть).
        mesh.quaternion.copy(this.camera.quaternion);
        if (pose.rot !== 0) mesh.rotateZ(pose.rot);
        // Изгиб вершин: ноги на месте, верх корпуса уходит вперёд/назад.
        const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        if (node.basePos && node.workBuf) {
          deformSprite(node.basePos, node.workBuf, spriteW, spriteH, pose);
          for (let i = 0, j = 0; i < node.workBuf.length; i += 2, j += 3) {
            arr[j] = node.workBuf[i];
            arr[j + 1] = node.workBuf[i + 1];
          }
          posAttr.needsUpdate = true;
        }
        node.fade = pose.alpha;
        // Призрак-шлейф: виден только в фазе выпада (ap 0.30..0.82), стоит
        // позади атакующего и гаснет к концу проводки — у удара есть «смаз».
        if (node.ghost && node.ghostMat) {
          const ap = u.atkPhase > 0 ? 1 - u.atkPhase / SPRITE_ATK_DUR : -1;
          const sh = !attacking && !this.sideView() && ap > 0.3 && ap < 0.82 ? Math.sin(((ap - 0.3) / 0.52) * Math.PI) : 0;
          if (sh > 0.03) {
            const dirX = u.team === 'enemy' ? -1 : 1;
            node.ghost.visible = true;
            node.ghost.position.set(px - dirX * sBase * 0.26 * sh, footY, pz);
            node.ghost.scale.set(spriteW * 1.02, spriteH * 1.04, 1);
            node.ghost.quaternion.copy(this.camera.quaternion);
            if (pose.rot !== 0) node.ghost.rotateZ(pose.rot);
            node.ghostMat.color.set(u.team === 'enemy' ? '#fb7185' : '#7dd3fc');
            node.ghostMat.opacity = 0.34 * sh;
          } else {
            node.ghost.visible = false;
          }
        }
        visW = Math.min(spriteW, sBase * 0.92);
        // Полоса крепится к постоянной высоте над головой: если считать её
        // от деформированного спрайта, она прыгает вместе с позой удара.
        barTopY = floorY + hover + sBase * 1.09;
        // Пыль из-под ног в момент касания земли (на каждом шаге).
        if (pose.stepping && node.lastStep !== undefined && node.lastStep !== pose.stepIndex) {
          this.spawnPuff(px, 0.05, pz, sBase * 0.2, 0.34);
        }
        node.lastStep = pose.stepIndex;
        if (u.alive) {
          const box = this.sideRect(px, pz, footY, spriteH, visW * 0.5);
          box.uid = u.uid;
          box.team = u.team;
          this.unitBoxes.push(box);
        }
      }

      if (!u.alive) {
        if (node.sprite) {
          // Спрайт-ветка: пока идёт deathTimer, фигура падает (поза-смерть выше);
          // скрываем только когда таймер истёк. Медальон-фallback гаснет сразу.
          const dying = node.kind === 'sprite' && (u.deathTimer ?? 0) > 0;
          node.sprite.visible = dying;
          (node.sprite.material as THREE.MeshBasicMaterial).opacity = dying ? node.fade ?? 1 : 0;
          if (node.ghost) node.ghost.visible = false;
        }
        // rig остаётся видимым: внутри него идёт анимация смерти (Death_A)
        node.shadow.visible = false;
        node.aura.visible = false;
        node.barBg.visible = false;
        node.barFill.visible = false;
        node.roleBadge.visible = false;
        node.statusBleed.visible = false;
        node.statusMark.visible = false;
        node.statusVeil.visible = false;
        continue;
      }
      if (node.sprite) node.sprite.visible = true;
      node.shadow.visible = true;
      node.aura.visible = true;
      node.barBg.visible = true;
      node.barFill.visible = true;

      const sc = Math.max(0.4, 1 - u.z / 200);
      const shR = visW * (isBoss ? 0.56 : 0.48);
      const shK = shR / 0.62;
      node.shadow.scale.set(shK, 1, shK);
      node.shadow.position.set(px, 0.012, pz);
      (node.shadow.material as THREE.MeshBasicMaterial).opacity = 0.44 * sc;

      // Радиус кольца = 0.42 ширины спрайта (было 0.64): при 0.64 кольца
      // диаметром 135 px накладывались друг на друга в «кашу» (vision).
      const auraK = (visW * 0.42) / 1;
      node.aura.position.set(px, 0.03, pz);
      node.aura.scale.set(auraK * (1 + Math.sin(t * 4 + u.nx * 5) * 0.05), 1, auraK);
      const auraMat = node.aura.material as THREE.MeshBasicMaterial;
      const isAwakened = (u.awakened ?? 0) > 0;
      auraMat.opacity = u.bossCasting > 0 ? 0.85 : u.stunTimer > 0 ? 0.75 : u.shield > 0 ? 0.6 : isAwakened ? 0.48 : 0.2;
      auraMat.color.set(
        u.bossCasting > 0 ? '#f97316' : isAwakened ? '#fbbf24' : u.team === 'ally' ? '#38bdf8' : '#f43f5e'
      );

      // Полоса здоровья — только у раненых, боссов и под щитом/станом:
      // шесть всегда видимых полос засоряли сцену и прятали анимации.
      const ratio = u.maxHp > 0 ? Math.max(0, Math.min(1, u.hp / u.maxHp)) : 0;
      // Сбоку полосы видны у всех — как в MLA: по ним читается, кто ранен.
      const showBar = this.sideView() || ratio < 0.999 || u.shield > 0 || isBoss || u.stunTimer > 0;
      const barW = Math.max(this.sideView() ? SIDE_BAR_W : 0.68, visW * (isBoss ? 0.92 : this.sideView() ? 0.52 : 0.8));
      const barH = barW * 0.135;
      const barY = barTopY + 0.16;
      node.barBg.visible = showBar;
      node.barBg.scale.set(barW, barH, 1);
      node.barBg.position.set(px, barY, pz);
      node.barFill.visible = showBar;
      node.barFill.scale.set(Math.max(0.0001, (barW - 0.12) * ratio), barH * 0.62, 1);
      node.barFill.position.set(px - barW / 2 + 0.06, barY, pz);
      node.barFill.visible = showBar && ratio > 0.004;
      const shieldRatio = u.maxHp > 0 ? Math.max(0, Math.min(1, u.shield / u.maxHp)) : 0;
      const showShield = showBar && u.shield > 0.5 && shieldRatio > 0.004;
      node.barShield.visible = showShield;
      if (showShield) {
        node.barShield.scale.set(Math.max(0.0001, (barW - 0.12) * shieldRatio), barH * 0.3, 1);
        node.barShield.position.set(px - barW / 2 + 0.06, barY + barH * 0.36, pz);
      }
      // Эмблема роли: у всех, кроме босса (у босса своя плашка), при видимой полосе.
      const rb = roleBadge(u.role ?? '');
      if (node.roleKey !== (u.role ?? '')) {
        const rm = node.roleBadge.material as THREE.SpriteMaterial;
        rm.map = this.roleTex(rb.color, roleIcon(u.role ?? ''));
        rm.needsUpdate = true;
        node.roleKey = u.role ?? '';
      }
      node.roleBadge.visible = showBar && !isBoss;
      if (node.roleBadge.visible) {
        const badgeS = barH * 2.3;
        node.roleBadge.scale.set(badgeS, badgeS, 1);
        node.roleBadge.position.set(px - barW / 2 - badgeS * 0.62, barY, pz);
      }

      // Статус-индикаторы над полосой здоровья: ряд по центру юнита,
      // слева направо — кровотечение Каэдэ, метка Эриды (с цифрой стаков)
      // и метка Кейна. Без эффекта спрайт скрыт.
      const statuses: { sprite: THREE.Sprite; key: string }[] = [];
      const bleedStacks = u.bleedStacks ?? 0;
      if (bleedStacks > 0) statuses.push({ sprite: node.statusBleed, key: `bleed:${Math.min(9, Math.floor(bleedStacks))}` });
      const markStacks = u.markStacks ?? 0;
      if (markStacks > 0) statuses.push({ sprite: node.statusMark, key: `mark:${Math.min(9, Math.floor(markStacks))}` });
      if (u.veilMarked) statuses.push({ sprite: node.statusVeil, key: 'kaine:1' });
      node.statusBleed.visible = false;
      node.statusMark.visible = false;
      node.statusVeil.visible = false;
      if (statuses.length > 0) {
        const icoH = Math.max(0.24, barH * 2.1);
        const icoStep = icoH * 1.02;
        const icoY = barY + barH / 2 + icoH / 2 + 0.05;
        statuses.forEach((s, i) => {
          s.sprite.material = this.statusMaterial(s.key);
          s.sprite.visible = true;
          s.sprite.scale.set(icoH, icoH, 1);
          s.sprite.position.set(px + (i - (statuses.length - 1) / 2) * icoStep, icoY, pz);
        });
      }

      // Вспышка при попадании (у 3D-рига хит-флеш/стан красятся в rig.update)
      if (node.sprite) {
        const mat = node.sprite.material as THREE.MeshBasicMaterial;
        if (u.hitFlash > 0) {
          // Вспышка попадания ярче текстуры (умножение >1): при 0.12 с и такте 60 FPS
          // это ~7 кадров «белым» — глаз ловит удар даже на маленьком спрайте.
          const k = Math.min(1, u.hitFlash / 0.12);
          // Пик 1.75/1.4/1.4 (было 2.1/1.55/1.55): белое ядро вспышки перекрывало
          // сам клинок в точке удара — контакт снова читался хуже, чем вспышка.
          mat.color.setRGB(1 + 0.75 * k, 1 + 0.4 * k, 1 + 0.4 * k);
        } else {
          mat.color.setStyle(u.stunTimer > 0 ? '#ffefc2' : '#ffffff');
        }
        mat.opacity = node.fade ?? 1;
      }
    }

    // Убираем узлы умерших/ушедших юнитов
    for (const [uid, node] of this.nodes) {
      if (!seen.has(uid)) {
        this.disposeNode(node);
        this.nodes.delete(uid);
      }
    }
    for (const uid of this.engageOff.keys()) {
      if (!seen.has(uid)) {
        this.engageOff.delete(uid);
        this.slotOff.delete(uid);
      }
    }
    this.updatePuffs(dt);

    // Телеграф каста босса: заполняющийся круг под боссом + «ПРЕРВИ!».
    const caster = state.units.find((u) => u.bossCasting > 0 && u.alive);
    if (caster) {
      const { x, z } = this.toWorld(caster.nx, caster.ny);
      const lp = lungeProfile(caster.atkPhase);
      const cmv = this.combatShift(caster, lp);
      const cx = x + cmv.dx;
      const cz = z + cmv.dz;
      const R = Math.max(1.25, this.worldW * 0.21);
      const remain = Math.max(0, Math.min(BOSS_CAST_TIME, caster.bossCasting));
      const progress = 1 - remain / BOSS_CAST_TIME;
      const urgent = progress > 0.72;
      // Заполняющийся диск растёт от центра к внешнему радиусу.
      this.castDisc.visible = true;
      this.castDiscMat.color.set(urgent ? '#ef4444' : '#f97316');
      this.castDiscMat.opacity = 0.1 + 0.13 * progress + (urgent ? 0.06 * (0.5 + 0.5 * Math.sin(t * 18)) : 0);
      this.castDisc.position.set(cx, 0.085, cz);
      this.castDisc.scale.setScalar(R * Math.max(0.04, progress));
      // Внешнее кольцо — граница зоны, пульсирует к моменту каста.
      this.castRing.visible = true;
      const pulse = 0.86 + 0.14 * Math.sin(t * (urgent ? 20 : 10));
      this.castRingMat.color.set(urgent ? '#fca5a5' : '#fdba74');
      this.castRingMat.opacity = 0.65 + 0.3 * progress;
      this.castRing.position.set(cx, 0.09, cz);
      this.castRing.scale.setScalar(R * pulse);
      // «ПРЕРВИ!» над боссом — вспыхивает ближе к завершению каста.
      this.castLabel.visible = true;
      const flash = urgent ? 0.75 + 0.25 * Math.sin(t * 22) : 0.55 + 0.2 * Math.sin(t * 8);
      (this.castLabel.material as THREE.SpriteMaterial).opacity = flash;
      this.castLabel.position.set(cx, (caster.isBoss ? 3.55 : 2.9) + 0.08 * Math.sin(t * 6), cz);
      const lblS = urgent ? 1.0 : 0.86;
      this.castLabel.scale.set(2.5 * lblS, 0.75 * lblS, 1);
    } else {
      this.castDisc.visible = false;
      this.castRing.visible = false;
      this.castLabel.visible = false;
    }

    // Плывущие числа урона (пул спрайтов)
    const floats = state.floats ?? [];
    const side = this.sideView();
    const upp = side ? this.unitsPerPxAtZ0() : 0;
    for (let i = 0; i < this.floatPool.length; i++) {
      const node = this.floatPool[i];
      const f = floats[i];
      if (!f || f.life <= 0) {
        node.sprite.visible = false;
        continue;
      }
      this.drawFloatText(node, f.text, f.color);
      // «Поп» при появлении: число выскакивает крупнее и оседает.
      const sizeK = Math.max(0.75, Math.min(1.6, (f.size ?? 12.5) / 12.5));
      const pop = (1 + 0.55 * Math.pow(Math.max(0, (f.life - 0.72) / 0.28), 2)) * (f.crit ? 1.16 : 1);
      node.sprite.visible = true;
      if (side) {
        // Сбоку якорим числа по исходным nx/ny бойца (без 2D-сдвига текста):
        // иначе ближайший слот выбирался неверно и числа всплывали над чужими.
        const w = this.toWorld(f.rnx ?? f.nx, f.rny ?? f.ny);
        const hpx = (f.size ?? 12.5) * 1.55 * pop * sizeK;
        node.sprite.scale.set(hpx * 3.333 * upp, hpx * upp, 1);
        const rise = (1 - f.life) * 34 + (f.size && f.size > 15 ? 10 : 0) + (f.crit ? 8 : 0);
        // Разводим одновременные числа по X, иначе они ложатся друг на друга.
        const stag = ((i % 3) - 1) * 0.34;
        node.sprite.position.set(w.x + stag, SIDE_FLOAT_Y + rise * upp + (i % 2) * 0.12, w.z);
      } else {
        const w = this.toWorld(f.nx, f.ny);
        const rise = (1 - f.life) * 1.1;
        node.sprite.scale.set(1.7 * pop * sizeK, 0.52 * pop * sizeK, 1);
        node.sprite.position.set(w.x, 2.35 + rise + (f.size && f.size > 15 ? 0.25 : 0) + (f.crit ? 0.18 : 0), w.z);
      }
      (node.sprite.material as THREE.SpriteMaterial).opacity = Math.min(1, f.life * 1.6);
    }
    // досоздаём узлы под возросшее число чисел
    while (this.floatPool.length < floats.length && this.floatPool.length < 12) {
      this.floatSprite(this.floatPool.length);
      const node = this.floatPool[this.floatPool.length - 1];
      const f = floats[this.floatPool.length - 1];
      if (f && f.life > 0) {
        this.drawFloatText(node, f.text, f.color);
        node.sprite.visible = true;
        if (side) {
          const w = this.toWorld(f.rnx ?? f.nx, f.rny ?? f.ny);
          const hpx = (f.size ?? 12.5) * 1.55;
          node.sprite.scale.set(hpx * 3.333 * upp, hpx * upp, 1);
          node.sprite.position.set(w.x + ((this.floatPool.length % 3) - 1) * 0.34, SIDE_FLOAT_Y + (1 - f.life) * 34 * upp, w.z);
        } else {
          const w = this.toWorld(f.nx, f.ny);
          node.sprite.scale.set(1.7, 0.52, 1);
          node.sprite.position.set(w.x, 2.35 + (1 - f.life) * 1.1, w.z);
        }
        (node.sprite.material as THREE.SpriteMaterial).opacity = Math.min(1, f.life * 1.6);
      }
    }

    // Телеграф прицела
    const aim = state.aim;
    this.aimDisc.visible = false;
    this.aimRing.visible = false;
    this.aimStrip.visible = false;
    this.aimGroup.visible = Boolean(aim);
    if (aim) {
      const w = this.toWorld(aim.nx, aim.ny);
      if (aim.ultType === 'line') {
        const from = this.toWorld(aim.unitNx, aim.unitNy);
        const dx = w.x - from.x;
        const dz = w.z - from.z;
        const len = Math.max(0.8, Math.hypot(dx, dz));
        this.aimStrip.visible = true;
        this.aimStrip.position.set(from.x + dx / 2, 0.07, from.z + dz / 2);
        this.aimStrip.rotation.y = Math.atan2(-dz, dx);
        this.aimStrip.scale.set(len, 1, 1.5);
      } else {
        const R = Math.max(0.55, aim.ultR * this.worldW * 0.65);
        this.aimDisc.visible = true;
        this.aimRing.visible = true;
        this.aimDisc.position.set(w.x, 0.07, w.z);
        this.aimRing.position.set(w.x, 0.075, w.z);
        this.aimDisc.scale.set(R, 1, R);
        this.aimRing.scale.set(R, 1, R);
      }
    }

    // Зона залпа 2-й стадии
    if (state.volley) {
      const a = this.toWorld(0.62, 0.02);
      const b = this.toWorld(0.92, 0.3);
      this.volleyMesh.visible = true;
      this.volleyMesh.position.set((a.x + b.x) / 2, 0.05, (a.z + b.z) / 2);
      this.volleyMesh.scale.set(Math.abs(b.x - a.x), 1, Math.abs(b.z - a.z));
      this.volleyMat.opacity = 0.16 + Math.sin(t * 10) * 0.07;
    } else {
      this.volleyMesh.visible = false;
    }

    // Частицы темы (dustData хранит нормированные x/z): подъём со скоростью темы,
    // боковой снос-«ветер» синусом с индивидуальной фазой и мерцание яркости.
    // Раньше пыль просто ползла вверх квадратиками — воздух выглядел мёртвым.
    const dth = ARENA_THEMES[Math.max(0, this.themeIndex)] ?? ARENA_THEMES[0];
    for (let i = 0; i < this.dustSpeed.length; i++) {
      const idx = i * 3;
      this.dustData[idx + 1] += this.dustSpeed[i] * dth.dustRise * dt;
      this.dustData[idx] += Math.sin(t * (0.5 + (i % 7) * 0.11) + i * 1.7) * dth.dustSway * dt;
      if (this.dustData[idx + 1] > 5.6) {
        this.dustData[idx + 1] = 0;
        this.dustData[idx] = (Math.random() - 0.5) * 2;
        this.dustData[idx + 2] = (Math.random() - 0.5) * 2;
      }
      if (this.dustData[idx] > 1.12) this.dustData[idx] -= 2.24;
      else if (this.dustData[idx] < -1.12) this.dustData[idx] += 2.24;
    }
    this.dustMat.opacity = dth.dustOpacity * (0.84 + 0.16 * Math.sin(t * 1.7));
    const posAttr = this.dust.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    this.dust.scale.set((side ? this.floorW() : this.worldW) * 0.9, 1, (side ? 8.2 : this.worldD) * 0.8);

    // Камера: обычный план, либо кинематографический наезд на ульту (0.62 с).
    this.camera.position.copy(CAM_POS);
    // «Дыхание» камеры: медленный сдвиг на ±0.05 world — фон и передний план
    // сдвигаются с разной скоростью, появляется параллакс, кадр перестаёт быть статичным.
    let fovNow = CAM_FOV;
    const cine = state.cine && !state.lite ? state.cine : null;
    if (cine) {
      const p = Math.max(0, Math.min(1, cine.p));
      const punch = p < 0.20 ? p / 0.20 : p < 0.66 ? 1 : 1 - (p - 0.66) / 0.34;
      const k = punch * punch * (3 - 2 * punch); // smoothstep
      if (k > 0.001) {
        const w = this.toWorld(cine.nx, cine.ny);
        const fx = w.x * 0.55;
        const fz = w.z * 0.5 - 0.9;
        const fy = 1.55;
        this.camera.position.x += (fx - CAM_POS.x) * 0.24 * k;
        this.camera.position.y += -1.25 * k;
        this.camera.position.z += (fz - CAM_POS.z) * 0.18 * k - 1.35 * k;
        this.camera.lookAt(fx, fy, fz);
        fovNow = CAM_FOV - 5 * k;
      } else {
        this.camera.lookAt(CAM_LOOK);
      }
    } else {
      this.camera.lookAt(CAM_LOOK);
    }
    if (Math.abs(this.camera.fov - fovNow) > 0.01) {
      this.camera.fov = fovNow;
      this.camera.updateProjectionMatrix();
    }
    if (state.shake > 6) {
      const s = state.shake * 0.004;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
    }

    // Боевые эффекты: дуги удара, лучи, кольца, искры и снаряды — те же, что рисует 2D-слой.
    this.vfxLayer.render(
      state.vfx ?? [],
      state.projs ?? [],
      (nx, ny) => this.toWorld(nx, ny),
      this.worldW,
      Boolean(state.lite),
      this.sideView()
    );

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.vfxLayer.dispose();
    for (const node of this.nodes.values()) this.disposeNode(node);
    this.nodes.clear();
    for (const e of this.texCache.values()) e.tex.dispose();
    this.texCache.clear();
    for (const f of this.floatPool) {
      this.scene.remove(f.sprite);
      (f.sprite.material as THREE.Material).dispose();
      f.tex.dispose();
    }
    this.floatPool = [];
    this.floorMat.map?.dispose();
    this.floorMat.dispose();
    this.ground.geometry.dispose();
    this.backdropTex?.dispose();
    this.softDot?.dispose();
    this.barBgTex.dispose();
    this.barFillTex.dispose();
    for (const t of this.roleTexCache.values()) t.dispose();
    this.roleTexCache.clear();
    for (const mat of this.statusMats.values()) {
      mat.map?.dispose();
      mat.dispose();
    }
    this.statusMats.clear();
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const m = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else m?.dispose();
    });
    this.renderer.dispose();
  }
}

