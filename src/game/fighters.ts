/**
 * Процедурные low-poly 3D-фигурки бойцов для арены.
 *
 * Собираются из примитивов Three.js (без внешних ассетов): 6 ролей
 * (Танк, Боец, Стрелок, Убийца, Маг, Поддержка) + босс. Цвета берутся из
 * HERO_DB (color / accent), материалы клонируются на каждого бойца, чтобы
 * хит-флеш и свечение каста не задевали соседей.
 *
 * Модель строится в нормированном росте 1.0 (ступни на y = 0, макушка ~1.0,
 * лицом в локальный +Z). Арена масштабирует root под baseH (1.3 / 2.05 босс),
 * поэтому босс получается ~1.58× обычного бойца.
 *
 * Бюджет: ≤ 22 мешей на бойца (обычные роли 12–15), геометрии низкополигональные
 * (sphere 8×6, capsule 4×8, cylinder 6–8, torus 4×10, cone 5–8).
 *
 * Пять новых легенд получают поверх ролевой базы уникальное оружие/детали по
 * opts.id: kaede — катана и алая лента, morveyn — коса и рваный плащ,
 * selesta — посох со звездой-кристаллом и парящие осколки, torn — деревянный
 * щит/дубина и листва, veil — арбалет и тёмно-амберный плащ. Остальные герои
 * (id не из списка) рисуются ровно как раньше — по роли.
 */
import * as THREE from 'three';

export interface FighterOptions {
  /** Русская роль из HERO_DB: 'Танк' | 'Боец' | 'Стрелок' | 'Убийца' | 'Маг' | 'Поддержка' | 'Босс'. */
  role?: string;
  /** Основной цвет — HERO_DB[id].color. */
  color: string;
  /** Отделка/оружие — HERO_DB[id].accent. */
  accent: string;
  isBoss?: boolean;
  team?: 'ally' | 'enemy';
  /** id героя из HERO_DB — включает уникальное оружие новых легенд (kaede и др.). */
  id?: string;
}

/** Минимум полей состояния юнита, нужный анимации (структурно совместим с Arena3DUnit). */
export interface FighterState {
  moving: boolean;
  atkPhase: number;
  hitFlash: number;
  hitTilt: number;
  stunTimer: number;
  polyTimer: number;
  bossCasting: number;
  levitate: boolean;
  facing: 1 | -1;
  team: 'ally' | 'enemy';
  nx: number;
}

export interface FighterRig {
  root: THREE.Group;
  update(t: number, dt: number, u: FighterState): void;
  dispose(): void;
}

type RoleKind = 'tank' | 'fighter' | 'marksman' | 'assassin' | 'mage' | 'support' | 'boss';

const ROLE_KIND: Record<string, RoleKind> = {
  'Танк': 'tank',
  'Боец': 'fighter',
  'Стрелок': 'marksman',
  'Убийца': 'assassin',
  'Маг': 'mage',
  'Поддержка': 'support',
  'Босс': 'boss',
};

const SKIN = '#e8b88f';
const STEEL = '#b8c4d4';
const DARK = '#334155';
const LEATHER = '#4a3323';
const WOOD = '#6b4423';
const FLASH_COLOR = new THREE.Color('#ffd6e0');
const STUN_COLOR = new THREE.Color('#ffe9a3');

interface MatRec {
  mat: THREE.MeshStandardMaterial;
  color: THREE.Color;
  emissive: THREE.Color;
  emissiveIntensity: number;
  /** Акцентная/светящаяся часть — пульсирует при касте. */
  glowing: boolean;
}

interface Pose {
  restX: number;
  restZ: number;
}

/** Параметры замаха рукой с оружием по ролям: [замах назад, удар вперёд]. */
const ATTACK_POSE: Record<RoleKind, [number, number]> = {
  tank: [1.85, -1.15],
  fighter: [2.15, -1.25],
  marksman: [0.95, -0.35],
  assassin: [1.7, -1.0],
  mage: [0.85, -0.95],
  support: [0.75, -0.85],
  boss: [2.0, -1.2],
};

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function buildFighter(opts: FighterOptions): FighterRig {
  const kind: RoleKind = opts.isBoss ? 'boss' : ROLE_KIND[opts.role ?? ''] ?? 'fighter';
  const isBoss = kind === 'boss';
  // id-вариант только для обычных (не боссов) юнитов; прочие id идут по роли.
  const variant = !isBoss && opts.id ? opts.id : '';
  let bulk = isBoss ? 1.16 : 1;
  if (variant === 'morveyn') bulk = 1.14;
  // Постоянный наклон корпуса вперёд (сутулость) — только у morveyn.
  const slouch = variant === 'morveyn' ? 0.16 : 0;

  const geos: THREE.BufferGeometry[] = [];
  const mats: MatRec[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };

  const mkMat = (
    color: string,
    o?: { emissive?: string; emissiveIntensity?: number; roughness?: number; metalness?: number; glowing?: boolean }
  ): THREE.MeshStandardMaterial => {
    const emissive = o?.emissive ?? '#000000';
    const ei = o?.emissiveIntensity ?? 0;
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: o?.roughness ?? 0.78,
      metalness: o?.metalness ?? 0.08,
      flatShading: true,
      emissive,
      emissiveIntensity: ei,
    });
    mats.push({
      mat,
      color: new THREE.Color(color),
      emissive: new THREE.Color(emissive),
      emissiveIntensity: ei,
      glowing: Boolean(o?.glowing),
    });
    return mat;
  };

  // Палитра героя: main — HERO_DB.color, accent — HERO_DB.accent, остальное нейтральное.
  const matMain = mkMat(opts.color, { roughness: 0.72 });
  const matAccent = mkMat(opts.accent, { roughness: 0.5, metalness: 0.28 });
  const matDark = mkMat(DARK, { roughness: 0.88 });
  const matMetal = mkMat(STEEL, { roughness: 0.36, metalness: 0.62 });
  const matLeather = mkMat(LEATHER, { roughness: 0.92 });
  const matSkin = mkMat(SKIN, { roughness: 0.86 });
  const matWood = mkMat(WOOD, { roughness: 0.9 });
  const matGlow = mkMat(opts.accent, {
    emissive: opts.accent,
    emissiveIntensity: 1.15,
    roughness: 0.32,
    glowing: true,
  });

  const add = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  const root = new THREE.Group();
  const bob = new THREE.Group();
  const tilt = new THREE.Group();
  root.add(bob);
  bob.add(tilt);

  // --- Ноги: отдельные группы с pivot в бедре (y = 0.48) ---
  const hipX = 0.085 * bulk;
  const makeLeg = (side: -1 | 1): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(side * hipX, 0.48, 0);
    const legGeo = trackGeo(new THREE.CapsuleGeometry(0.062 * bulk, 0.25, 4, 8));
    add(g, legGeo, matDark, 0, -0.225, 0);
    const footGeo = trackGeo(new THREE.BoxGeometry(0.125 * bulk, 0.07, 0.21));
    add(g, footGeo, matLeather, 0, -0.44, 0.045);
    tilt.add(g);
    return g;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  // --- Пояс ---
  const beltGeo = trackGeo(new THREE.CylinderGeometry(0.155 * bulk, 0.14 * bulk, 0.12, 8));
  add(tilt, beltGeo, matAccent, 0, 0.5, 0);

  // --- Торс (pivot в талии, y = 0.56) ---
  const torso = new THREE.Group();
  torso.position.set(0, 0.56, 0);
  tilt.add(torso);

  const torsoGeo = trackGeo(new THREE.CylinderGeometry(0.185 * bulk, 0.14 * bulk, 0.34, 8));
  const torsoMesh = add(torso, torsoGeo, matMain, 0, 0.17, 0);
  torsoMesh.receiveShadow = true;

  // --- Голова ---
  const head = new THREE.Group();
  head.position.set(0, 0.39, 0);
  torso.add(head);
  const headGeo = trackGeo(new THREE.SphereGeometry(0.105, 8, 6));
  add(head, headGeo, matSkin, 0, 0.02, 0);

  // --- Руки: pivot в плече (y = 0.29 в торсе -> мир 0.85) ---
  const shoulderX = 0.205 * bulk;
  const makeArm = (side: -1 | 1): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(side * shoulderX, 0.29, 0);
    const armGeo = trackGeo(new THREE.CapsuleGeometry(0.048 * bulk, 0.2, 4, 8));
    add(g, armGeo, matMain, 0, -0.14, 0);
    torso.add(g);
    return g;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  const addPauldron = (side: -1 | 1, mat: THREE.Material) => {
    const geo = trackGeo(new THREE.SphereGeometry(0.085 * bulk, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.6));
    add(torso, geo, mat, side * shoulderX, 0.33, 0);
  };

  const addHood = (mat: THREE.Material, h = 0.22, r = 0.135) => {
    const geo = trackGeo(new THREE.ConeGeometry(r, h, 6));
    const m = add(head, geo, mat, 0, 0.09 + h * 0.25, -0.028);
    m.rotation.x = -0.16;
  };

  const addHelmet = (mat: THREE.Material, matTrim: THREE.Material) => {
    const geo = trackGeo(new THREE.SphereGeometry(0.115, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.56));
    add(head, geo, mat, 0, 0.03, 0);
    const crestGeo = trackGeo(new THREE.BoxGeometry(0.028, 0.09, 0.16));
    add(head, crestGeo, matTrim, 0, 0.13, -0.02);
  };

  // --- Оружие и роль-специфика ---
  const armLPose: Pose = { restX: 0, restZ: 0.14 };
  const armRPose: Pose = { restX: -0.12, restZ: -0.14 };
  let dualWield = false;
  // Доп. анимация для id-вариантов: лента kaede и парящие кристаллы selesta.
  let scarf: THREE.Object3D | null = null;
  const floaters: { obj: THREE.Object3D; baseY: number; phase: number }[] = [];

  const addSword = (parent: THREE.Group, len: number, width: number, matBlade: THREE.Material) => {
    const g = new THREE.Group();
    g.position.set(0, -0.3, 0.04);
    const bladeGeo = trackGeo(new THREE.BoxGeometry(width, len, 0.022));
    add(g, bladeGeo, matBlade, 0, len * 0.42, 0);
    const guardGeo = trackGeo(new THREE.BoxGeometry(width * 3.4, 0.032, 0.045));
    add(g, guardGeo, matAccent, 0, -0.03, 0);
    const pommelGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 6));
    add(g, pommelGeo, matLeather, 0, -0.09, 0);
    parent.add(g);
    return g;
  };

  switch (kind) {
    case 'tank': {
      if (variant === 'torn') {
        // Древень: щит и дубина из дерева, листва на голове и плечах.
        const matLeaf = mkMat('#4d8c3f', { roughness: 0.94 });
        const crownGeo = trackGeo(new THREE.ConeGeometry(0.085, 0.16, 5));
        const crownL = add(head, crownGeo, matLeaf, -0.055, 0.15, -0.02);
        crownL.rotation.z = 0.35;
        const crownR = add(head, crownGeo, matLeaf, 0.06, 0.14, -0.04);
        crownR.rotation.z = -0.3;
        // «Борода» из листвы.
        const beardGeo = trackGeo(new THREE.ConeGeometry(0.075, 0.17, 5));
        const beard = add(head, beardGeo, matLeaf, 0, -0.075, 0.055);
        beard.rotation.x = Math.PI - 0.2;
        // Ветви/листва на плечах и за спиной.
        const bushGeo = trackGeo(new THREE.IcosahedronGeometry(0.1, 0));
        const bushL = add(torso, bushGeo, matLeaf, -shoulderX, 0.34, 0);
        bushL.scale.set(1.1, 0.95, 1.05);
        const bushR = add(torso, bushGeo, matLeaf, shoulderX, 0.34, 0);
        bushR.scale.set(1.1, 0.95, 1.05);
        const twigGeo = trackGeo(new THREE.ConeGeometry(0.038, 0.2, 4));
        const twig = add(torso, twigGeo, matWood, 0, 0.42, -0.16);
        twig.rotation.x = -0.55;
        const backBush = add(torso, bushGeo, matLeaf, 0, 0.3, -0.15);
        backBush.scale.set(1.35, 1.0, 0.85);
        // Деревянный щит в левой руке (диск + обод + умбон).
        const shieldGrp = new THREE.Group();
        shieldGrp.position.set(0, -0.2, 0.09);
        shieldGrp.rotation.x = 0.35;
        armL.add(shieldGrp);
        const shieldGeo = trackGeo(new THREE.CylinderGeometry(0.21 * bulk, 0.21 * bulk, 0.055, 8));
        shieldGeo.rotateX(Math.PI / 2);
        add(shieldGrp, shieldGeo, matWood, 0, 0, 0);
        const rimGeo = trackGeo(new THREE.TorusGeometry(0.205 * bulk, 0.022, 4, 8));
        add(shieldGrp, rimGeo, matLeather, 0, 0, 0.02);
        const umboGeo = trackGeo(new THREE.SphereGeometry(0.055, 6, 4));
        add(shieldGrp, umboGeo, matAccent, 0, 0, 0.045);
        armLPose.restX = -0.85;
        armLPose.restZ = 0.08;
        // Деревянная дубина в правой руке.
        const club = new THREE.Group();
        club.position.set(0, -0.3, 0.04);
        const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.03, 0.46, 6));
        add(club, shaftGeo, matWood, 0, 0.09, 0);
        const headGeo = trackGeo(new THREE.IcosahedronGeometry(0.098 * bulk, 0));
        add(club, headGeo, matWood, 0, 0.37, 0);
        const bandGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.05, 6));
        add(club, bandGeo, matLeather, 0, 0.27, 0);
        armR.add(club);
        break;
      }
      addHelmet(matAccent, matMetal);
      addPauldron(-1, matAccent);
      addPauldron(1, matAccent);
      // Щит в левой руке: диск, обращённый лицом вперёд (+Z).
      const shieldGeo = trackGeo(new THREE.CylinderGeometry(0.21 * bulk, 0.21 * bulk, 0.05, 8));
      shieldGeo.rotateX(Math.PI / 2);
      const shield = add(armL, shieldGeo, matAccent, 0, -0.2, 0.09);
      shield.rotation.x = 0.35;
      const bossGeo = trackGeo(new THREE.SphereGeometry(0.055, 6, 4));
      add(armL, bossGeo, matMetal, 0, -0.2, 0.13);
      armLPose.restX = -0.85;
      armLPose.restZ = 0.08;
      // Булава в правой руке.
      const mace = new THREE.Group();
      mace.position.set(0, -0.3, 0.04);
      const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.024, 0.44, 6));
      add(mace, shaftGeo, matWood, 0, 0.1, 0);
      const headGeo = trackGeo(new THREE.IcosahedronGeometry(0.085 * bulk, 0));
      add(mace, headGeo, matMetal, 0, 0.36, 0);
      const bandGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.05, 6));
      add(mace, bandGeo, matAccent, 0, 0.26, 0);
      armR.add(mace);
      break;
    }
    case 'fighter': {
      if (variant === 'morveyn') {
        // Сутулый жнец: тёмный капюшон, рваный плащ-конус и коса.
        addHood(matDark, 0.27, 0.155);
        addPauldron(-1, matMain);
        addPauldron(1, matMain);
        const capeGeo = trackGeo(new THREE.ConeGeometry(0.27 * bulk, 0.56, 7, 1, true));
        const cape = add(torso, capeGeo, matDark, 0, 0.1, -0.06);
        cape.rotation.x = 0.2;
        cape.scale.set(1.06, 1, 0.72);
        const matScythe = mkMat('#4c1d95', {
          emissive: '#7c3aed',
          emissiveIntensity: 0.45,
          roughness: 0.3,
          metalness: 0.4,
          glowing: true,
        });
        const scythe = new THREE.Group();
        scythe.position.set(0, -0.3, 0.04);
        const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.019, 0.024, 0.84, 6));
        add(scythe, shaftGeo, matWood, 0, 0.04, 0);
        const collarGeo = trackGeo(new THREE.CylinderGeometry(0.03, 0.032, 0.05, 6));
        add(scythe, collarGeo, matAccent, 0, 0.41, 0);
        // Изогнутое лезвие: три сужающихся сегмента по дуге + остриё.
        const bladeAGeo = trackGeo(new THREE.BoxGeometry(0.2, 0.062, 0.026));
        const bladeA = add(scythe, bladeAGeo, matScythe, 0.1, 0.46, 0);
        bladeA.rotation.z = -0.15;
        const bladeBGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.048, 0.022));
        const bladeB = add(scythe, bladeBGeo, matScythe, 0.275, 0.435, 0);
        bladeB.rotation.z = -0.6;
        const bladeCGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.036, 0.02));
        const bladeC = add(scythe, bladeCGeo, matScythe, 0.385, 0.325, 0);
        bladeC.rotation.z = -1.15;
        const tipGeo = trackGeo(new THREE.ConeGeometry(0.022, 0.13, 4));
        const tip = add(scythe, tipGeo, matScythe, 0.405, 0.19, 0);
        tip.rotation.z = 2.95;
        armR.add(scythe);
        armRPose.restX = -0.22;
        armRPose.restZ = -0.1;
        armLPose.restX = -0.05;
        break;
      }
      addHelmet(matAccent, matMetal);
      addSword(armR, 0.56, 0.05, matMetal);
      armRPose.restX = -0.18;
      break;
    }
    case 'marksman': {
      if (variant === 'veil') {
        // Охотник с арбалетом: тёмно-амберный капюшон и плащ.
        addHood(matMain, 0.22, 0.145);
        const cloakGeo = trackGeo(new THREE.ConeGeometry(0.27 * bulk, 0.52, 7, 1, true));
        const cloak = add(torso, cloakGeo, matMain, 0, 0.12, -0.05);
        cloak.rotation.x = 0.17;
        cloak.scale.set(1.05, 1, 0.7);
        armLPose.restX = -1.15;
        armLPose.restZ = 0.1;
        // Арбалет на левой руке: ложа вдоль предплечья, дуги поперёк, тетива, болт.
        const xbow = new THREE.Group();
        xbow.position.set(0, -0.14, 0.06);
        const stockGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.4, 0.06));
        add(xbow, stockGeo, matWood, 0, -0.12, 0);
        const gripGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.09, 0.04));
        add(xbow, gripGeo, matDark, 0, 0.02, 0.03);
        const limbGeo = trackGeo(new THREE.BoxGeometry(0.2, 0.03, 0.04));
        const limbL = add(xbow, limbGeo, matMetal, -0.12, -0.3, 0);
        limbL.rotation.z = -0.32;
        const limbR = add(xbow, limbGeo, matMetal, 0.12, -0.3, 0);
        limbR.rotation.z = 0.32;
        const stringGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.008, 0.008));
        add(xbow, stringGeo, matDark, 0, -0.25, 0);
        const boltGeo = trackGeo(new THREE.BoxGeometry(0.016, 0.34, 0.016));
        add(xbow, boltGeo, matAccent, 0, -0.14, 0.04);
        armL.add(xbow);
        // Колчан с болтами на спине.
        const quiverGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.043, 0.26, 6));
        const quiver = add(torso, quiverGeo, matLeather, -0.12 * bulk, 0.22, -0.14);
        quiver.rotation.z = 0.38;
        const fletchGeo = trackGeo(new THREE.ConeGeometry(0.045, 0.07, 5));
        add(torso, fletchGeo, matAccent, -0.175 * bulk, 0.32, -0.15);
        armRPose.restX = -0.55;
        break;
      }
      addHood(matMain, 0.2, 0.14);
      armLPose.restX = -1.15;
      armLPose.restZ = 0.1;
      // Лук: дуга торуса в вертикальной плоскости, выгнута вперёд (+Z).
      const bowGeo = trackGeo(new THREE.TorusGeometry(0.21, 0.016, 4, 10, Math.PI * 1.25));
      bowGeo.rotateZ(Math.PI * 0.375);
      bowGeo.rotateY(Math.PI / 2);
      const bow = add(armL, bowGeo, matAccent, 0, -0.24, 0.07);
      bow.rotation.z = 0.06;
      const stringGeo = trackGeo(new THREE.BoxGeometry(0.006, 0.36, 0.006));
      add(armL, stringGeo, matDark, 0, -0.24, 0.0);
      // Колчан на спине.
      const quiverGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.043, 0.26, 6));
      const quiver = add(torso, quiverGeo, matLeather, -0.12 * bulk, 0.22, -0.13);
      quiver.rotation.z = 0.38;
      const fletchGeo = trackGeo(new THREE.ConeGeometry(0.045, 0.07, 5));
      add(torso, fletchGeo, matAccent, -0.175 * bulk, 0.32, -0.14);
      armRPose.restX = -0.55;
      break;
    }
    case 'assassin': {
      if (variant === 'kaede') {
        // Каэдэ: один длинный тонкий клинок-катана и алая лента за плечами.
        addHood(matMain, 0.26, 0.145);
        const katana = new THREE.Group();
        katana.position.set(0, -0.3, 0.04);
        const gripGeo = trackGeo(new THREE.CylinderGeometry(0.017, 0.017, 0.14, 6));
        add(katana, gripGeo, matDark, 0, -0.05, 0);
        const tsubaGeo = trackGeo(new THREE.BoxGeometry(0.075, 0.016, 0.05));
        add(katana, tsubaGeo, matAccent, 0, 0.02, 0);
        // Лезвие: три узких сегмента с лёгким изгибом вперёд (+Z) и остриё.
        const bladeAGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.19, 0.03));
        add(katana, bladeAGeo, matMetal, 0, 0.105, 0);
        const bladeBGeo = trackGeo(new THREE.BoxGeometry(0.016, 0.17, 0.028));
        const bladeB = add(katana, bladeBGeo, matMetal, 0, 0.265, 0.012);
        bladeB.rotation.x = 0.08;
        const bladeCGeo = trackGeo(new THREE.BoxGeometry(0.013, 0.13, 0.024));
        const bladeC = add(katana, bladeCGeo, matMetal, 0, 0.4, 0.032);
        bladeC.rotation.x = 0.16;
        const pointGeo = trackGeo(new THREE.ConeGeometry(0.011, 0.08, 4));
        const point = add(katana, pointGeo, matMetal, 0, 0.49, 0.053);
        point.rotation.x = 0.16;
        // Алая кромка клинка (лёгкое emissive) — «кровавый» отблеск.
        const edgeGeo = trackGeo(new THREE.BoxGeometry(0.005, 0.34, 0.012));
        const edge = add(katana, edgeGeo, matGlow, 0.011, 0.2, 0.004);
        edge.rotation.x = 0.06;
        armR.add(katana);
        // Алая лента: пара-тройка боксов позади плеч, покачивается в update.
        scarf = new THREE.Group();
        scarf.position.set(0.02, 0.32, -0.12);
        scarf.rotation.x = 0.35;
        const scarfAGeo = trackGeo(new THREE.BoxGeometry(0.15, 0.05, 0.028));
        const scarfA = add(scarf, scarfAGeo, matAccent, -0.07, 0.01, -0.05);
        scarfA.rotation.z = 0.22;
        const scarfBGeo = trackGeo(new THREE.BoxGeometry(0.17, 0.045, 0.026));
        const scarfB = add(scarf, scarfBGeo, matAccent, 0.07, -0.06, -0.09);
        scarfB.rotation.z = -0.26;
        const scarfCGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.04, 0.024));
        const scarfC = add(scarf, scarfCGeo, matAccent, -0.1, -0.11, -0.13);
        scarfC.rotation.z = 0.5;
        torso.add(scarf);
        armLPose.restX = -0.12;
        armLPose.restZ = 0.2;
        armRPose.restX = -0.22;
        armRPose.restZ = -0.18;
        break;
      }
      addHood(matDark, 0.28, 0.15);
      addSword(armR, 0.4, 0.042, matMetal);
      addSword(armL, 0.4, 0.042, matMetal);
      dualWield = true;
      armLPose.restX = -0.15;
      armRPose.restX = -0.15;
      break;
    }
    case 'mage': {
      if (variant === 'selesta') {
        // Селеста: мантия, посох со звездой-кристаллом и парящие осколки.
        const robeGeo = trackGeo(new THREE.ConeGeometry(0.235 * bulk, 0.62, 8));
        add(tilt, robeGeo, matMain, 0, 0.31, 0);
        const trimGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.075, 0.05, 6));
        add(torso, trimGeo, matAccent, 0, 0.31, 0.04);
        addHood(matMain, 0.24, 0.145);
        const staff = new THREE.Group();
        staff.position.set(0, -0.28, 0.05);
        const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.72, 6));
        add(staff, shaftGeo, matWood, 0, 0.06, 0);
        const collarGeo = trackGeo(new THREE.CylinderGeometry(0.034, 0.024, 0.05, 6));
        add(staff, collarGeo, matAccent, 0, 0.41, 0);
        // Звезда-кристалл: вытянутый октаэдр, светится жёлтым (accent #fde68a).
        const starGeo = trackGeo(new THREE.OctahedronGeometry(0.085, 0));
        const star = add(staff, starGeo, matGlow, 0, 0.5, 0);
        star.scale.set(0.85, 1.35, 0.85);
        staff.rotation.x = 0.35;
        armR.add(staff);
        armRPose.restX = -0.35;
        armRPose.restZ = -0.08;
        armLPose.restX = -0.1;
        armLPose.restZ = 0.14;
        // Маленькие парящие кристаллы вокруг плеч / за спиной.
        const shardGeo = trackGeo(new THREE.OctahedronGeometry(0.055, 0));
        const shards: [number, number, number, number][] = [
          [-0.28, 0.4, -0.06, 0.9],
          [0.3, 0.35, -0.04, 2.1],
          [0.02, 0.46, -0.21, 3.4],
        ];
        for (const [x, y, z, ph] of shards) {
          const shard = add(torso, shardGeo, matGlow, x, y, z);
          shard.scale.set(0.85, 1.3, 0.85);
          floaters.push({ obj: shard, baseY: y, phase: ph });
        }
        break;
      }
      const robeGeo = trackGeo(new THREE.ConeGeometry(0.235 * bulk, 0.62, 8));
      add(tilt, robeGeo, matMain, 0, 0.31, 0);
      const trimGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.075, 0.05, 6));
      add(torso, trimGeo, matAccent, 0, 0.31, 0.04);
      addHood(matMain, 0.24, 0.145);
      // Посох со светящимся шаром.
      const staff = new THREE.Group();
      staff.position.set(0, -0.28, 0.05);
      const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.72, 6));
      add(staff, shaftGeo, matWood, 0, 0.06, 0);
      const orbGeo = trackGeo(new THREE.SphereGeometry(0.072, 8, 6));
      add(staff, orbGeo, matGlow, 0, 0.47, 0);
      const collarGeo = trackGeo(new THREE.CylinderGeometry(0.035, 0.024, 0.05, 6));
      add(staff, collarGeo, matAccent, 0, 0.41, 0);
      staff.rotation.x = 0.35;
      armR.add(staff);
      armRPose.restX = -0.35;
      armRPose.restZ = -0.08;
      armLPose.restX = -0.1;
      break;
    }
    case 'support': {
      const robeGeo = trackGeo(new THREE.ConeGeometry(0.23 * bulk, 0.62, 8));
      add(tilt, robeGeo, matMain, 0, 0.31, 0);
      const trimGeo = trackGeo(new THREE.ConeGeometry(0.15, 0.2, 6, 1, true));
      add(torso, trimGeo, matAccent, 0, 0.3, 0);
      addHood(matAccent, 0.22, 0.14);
      // Посох с кристаллом.
      const staff = new THREE.Group();
      staff.position.set(0, -0.28, 0.05);
      const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.68, 6));
      add(staff, shaftGeo, matWood, 0, 0.04, 0);
      const crystalGeo = trackGeo(new THREE.OctahedronGeometry(0.075, 0));
      const crystal = add(staff, crystalGeo, matGlow, 0, 0.44, 0);
      crystal.scale.set(0.85, 1.35, 0.85);
      const ringGeo = trackGeo(new THREE.TorusGeometry(0.05, 0.012, 4, 8));
      ringGeo.rotateX(Math.PI / 2);
      add(staff, ringGeo, matAccent, 0, 0.36, 0);
      staff.rotation.x = 0.35;
      armR.add(staff);
      armRPose.restX = -0.35;
      armRPose.restZ = -0.08;
      armLPose.restX = -0.35;
      armLPose.restZ = 0.18;
      break;
    }
    case 'boss': {
      // Рога + корона + плащ + двуручное оружие.
      const hornGeo = trackGeo(new THREE.ConeGeometry(0.042, 0.2, 5));
      const hornL = add(head, hornGeo, matAccent, -0.085, 0.1, 0);
      hornL.rotation.z = 0.6;
      const hornR = add(head, hornGeo, matAccent, 0.085, 0.1, 0);
      hornR.rotation.z = -0.6;
      const crownGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.075, 0.06, 6));
      add(head, crownGeo, matGlow, 0, 0.13, 0);
      addPauldron(-1, matAccent);
      addPauldron(1, matAccent);
      const capeGeo = trackGeo(new THREE.BoxGeometry(0.44 * bulk, 0.52, 0.025));
      const cape = add(torso, capeGeo, matDark, 0, 0.14, -0.14);
      cape.rotation.x = 0.14;
      // Двуручный топор/алебарда.
      const wpn = new THREE.Group();
      wpn.position.set(0, -0.3, 0.05);
      const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.032, 1.0, 6));
      add(wpn, shaftGeo, matWood, 0, 0.12, 0);
      const headGeo = trackGeo(new THREE.BoxGeometry(0.36 * bulk, 0.22, 0.045));
      add(wpn, headGeo, matMetal, 0, 0.52, 0);
      const edgeGeo = trackGeo(new THREE.BoxGeometry(0.38 * bulk, 0.05, 0.055));
      add(wpn, edgeGeo, matGlow, 0, 0.52, 0);
      armR.add(wpn);
      armRPose.restX = -0.3;
      armRPose.restZ = -0.2;
      armLPose.restX = -0.45;
      armLPose.restZ = 0.22;
      break;
    }
  }

  armL.rotation.x = armLPose.restX;
  armL.rotation.z = armLPose.restZ;
  armR.rotation.x = armRPose.restX;
  armR.rotation.z = armRPose.restZ;

  // Нормируем рост модели (вместе с оружием/капюшоном) до 1.0 — арена умножает
  // на baseH (1.3 / 2.05 босс), поэтому полоса здоровья и тени совпадают с фигуркой.
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  const rawH = Math.max(0.5, bounds.max.y);
  const norm = 1 / rawH;
  tilt.scale.setScalar(norm);

  // Базовый yaw: враги смотрят в +Z (лицом к камере), алли — в −Z.
  let yaw = opts.team === 'ally' ? Math.PI : 0;
  root.rotation.y = yaw;

  const update = (t: number, dt: number, u: FighterState) => {
    const ph = u.nx * 17.3;

    // --- Сброс материалов к базовым цветам, затем флеши/свечение ---
    const flash = u.hitFlash > 0 ? Math.min(1, u.hitFlash / 0.12) : 0;
    const stun = u.stunTimer > 0 ? 1 : 0;
    const cast = u.bossCasting > 0 ? 1 : 0;
    const atkGlow = u.atkPhase > 0 ? 1 : 0;
    for (const rec of mats) {
      rec.mat.color.copy(rec.color);
      rec.mat.emissive.copy(rec.emissive);
      let ei = rec.emissiveIntensity;
      if (rec.glowing) {
        ei *= 1 + (cast ? Math.sin(t * 9) * 0.55 : 0) + atkGlow * 0.5;
      }
      if (flash > 0) {
        rec.mat.color.lerp(FLASH_COLOR, flash * 0.85);
        rec.mat.emissive.copy(rec.emissive).lerp(FLASH_COLOR, flash * 0.7);
        ei += flash * 1.1;
      } else if (stun) {
        rec.mat.color.lerp(STUN_COLOR, 0.22);
        rec.mat.emissive.copy(rec.emissive).lerp(STUN_COLOR, 0.15);
        ei += 0.15;
      }
      rec.mat.emissiveIntensity = ei;
    }

    // --- Поворот корпуса к противнику (плавно) ---
    const dirZ = u.team === 'ally' ? -1 : 1;
    const targetYaw = Math.atan2(u.facing * 0.55, dirZ);
    const k = Math.min(1, Math.max(0, dt) * 10);
    yaw += wrapAngle(targetYaw - yaw) * k;
    root.rotation.y = yaw;

    const breath = Math.sin(t * 3.2 + ph);
    const moving = u.moving && !u.levitate;
    let bobY = 0;
    let leanX = 0;
    let shakeX = 0;
    let rollZ = u.hitTilt * 1.3;

    // --- Дыхание торса ---
    torso.scale.set(1 + breath * 0.012, 1 + breath * 0.028, 1 + breath * 0.012);
    head.rotation.x = breath * 0.03;
    head.rotation.y = Math.sin(t * 1.3 + ph) * 0.06;

    // --- Ноги / шаг / левитация ---
    let legSwing = 0;
    let armSwing = 0;
    if (moving) {
      const step = Math.sin(t * 9.5 + ph);
      legSwing = step * 0.56;
      armSwing = step * 0.32;
      bobY += Math.abs(Math.sin(t * 9.5 + ph)) * 0.026;
      if (slouch) torso.rotation.x = slouch;
    } else if (u.levitate) {
      legSwing = 0.22 + Math.sin(t * 3.4 + ph) * 0.1;
      bobY += 0.13 + Math.sin(t * 3.4 + ph) * 0.04;
      rollZ += Math.sin(t * 2.1 + ph) * 0.04;
      torso.rotation.x = -0.05 + slouch;
    } else {
      torso.rotation.x = -0.015 + slouch + breath * 0.012;
      if (!u.levitate) bobY += breath * 0.004;
    }
    legL.rotation.x = legSwing;
    legR.rotation.x = -legSwing;

    // --- Руки: стойка + шаг + замах ---
    let atkR = 0;
    let atkL = 0;
    let torsoTurn = 0;
    if (u.atkPhase > 0) {
      const p = Math.min(1, Math.max(0, 1 - u.atkPhase / 0.3));
      const [windup, strikePose] = ATTACK_POSE[kind];
      if (p < 0.35) {
        const w = p / 0.35;
        const e = w * w * (3 - 2 * w);
        atkR = windup * e;
        torsoTurn = -0.16 * e;
      } else {
        const s = (p - 0.35) / 0.65;
        const e = s * s * (3 - 2 * s);
        atkR = windup + (strikePose - windup) * e;
        torsoTurn = -0.16 + 0.34 * e;
        leanX = 0.1 * e;
      }
      if (dualWield) atkL = atkR * 0.8;
    }
    const swingL = moving ? -armSwing : 0;
    const swingR = moving ? armSwing : 0;

    if (kind === 'marksman' && u.atkPhase > 0) {
      // Лук на левой руке: правая оттягивает тетиву (armR уже анимирована через atkR).
      armL.rotation.x = armLPose.restX + atkR * 0.12;
    } else if (dualWield) {
      armL.rotation.x = armLPose.restX + atkL + swingL;
    } else {
      armL.rotation.x = armLPose.restX + swingL;
    }
    armL.rotation.z = armLPose.restZ;
    armR.rotation.x = armRPose.restX + atkR + swingR;
    armR.rotation.z = armRPose.restZ;
    torso.rotation.y = torsoTurn;

    // --- id-варианты: покачивание ленты kaede и парящих кристаллов selesta ---
    if (scarf) {
      scarf.rotation.z = 0.16 + Math.sin(t * 3.6 + ph) * 0.12;
      scarf.rotation.y = Math.sin(t * 2.4 + ph) * 0.14;
    }
    for (const f of floaters) {
      f.obj.rotation.y = t * 1.6 + f.phase;
      f.obj.rotation.x = Math.sin(t * 1.2 + f.phase) * 0.35;
      f.obj.position.y = f.baseY + Math.sin(t * 2.4 + f.phase) * 0.03;
    }

    // --- polyTimer: подскок ---
    if (u.polyTimer > 0) {
      bobY += Math.abs(Math.sin(t * 12)) * 0.085;
    }

    // --- stunTimer: дрожание ---
    if (stun) {
      shakeX = Math.sin(t * 47 + ph) * 0.012;
      rollZ += Math.sin(t * 39 + ph) * 0.045;
    }

    // --- bossCasting: пульс масштаба и покачивание ---
    let pulse = 1;
    if (cast) {
      pulse = 1 + Math.sin(t * 9) * 0.035;
      bobY += Math.sin(t * 9 + ph) * 0.012;
    }
    tilt.scale.setScalar(pulse * norm);
    bob.position.y = bobY;
    tilt.position.x = shakeX;
    tilt.rotation.x = leanX;
    tilt.rotation.z = rollZ;
  };

  const dispose = () => {
    for (const g of geos) g.dispose();
    for (const rec of mats) rec.mat.dispose();
    geos.length = 0;
    mats.length = 0;
    root.clear();
  };

  return { root, update, dispose };
}
