/**
 * 3D-бойцы арены на готовых анимированных моделях KayKit (CC0).
 *
 * Модели лежат в public/models/kk/*.glb (knight, barbarian, mage, rogue,
 * rogue_hooded) — сжаты gltf-transform: 15 анимаций (Idle, Walking, Running,
 * 1H/2H melee, Dualwield, 1H/2H ranged, Spellcast, Hit, Death, Block, Jump),
 * один скелет и один текстурный атлас. Оружие встроено в модель и привязано
 * к костям handslot.l / handslot.r: показываем только меши под роль/героя.
 *
 * Каждый боец — клон через SkeletonUtils.clone со своим AnimationMixer и
 * клонированными материалами (оттенок под HERO_DB.color, отделка — accent;
 * хит-флеш / стан через emissive). Рост нормализуется до 1.0 (ступни на y=0),
 * арена масштабирует root под baseH. Анимация выбирается в update() по
 * состоянию юнита: атака по atkPhase, шаг по moving, каст у босса по
 * bossCasting, подскок от полиформии, смерть по !alive (Death_A).
 *
 * Модели грузятся один раз (preloadFighters) и кэшируются на модуль.
 * Пока загрузка не завершена, arena3d не создаёт юнитов; если загрузка
 * упала — арена откатывается на медальон-спрайт.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface FighterOptions {
  /** Русская роль из HERO_DB: 'Танк' | 'Боец' | 'Стрелок' | 'Убийца' | 'Маг' | 'Поддержка' | 'Босс'. */
  role?: string;
  /** Основной цвет — HERO_DB[id].color. */
  color: string;
  /** Отделка/оружие — HERO_DB[id].accent. */
  accent: string;
  isBoss?: boolean;
  team?: 'ally' | 'enemy';
  /** id героя из HERO_DB — выбирает модель, оружие и клип атаки. */
  id?: string;
}

/** Минимум полей состояния юнита, нужный анимации (структурно совместим с Arena3DUnit). */
export interface FighterState {
  alive: boolean;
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
  /** Таймер реакции на удар (клип Hit_A). */
  hitReact?: number;
  /** Направление на цель в изотропной метрике — риг разворачивается лицом к цели. */
  faceX?: number;
  faceY?: number;
}

export interface FighterRig {
  root: THREE.Group;
  update(t: number, dt: number, u: FighterState): void;
  dispose(): void;
}

type KitKey = 'knight' | 'barbarian' | 'mage' | 'rogue' | 'rogue_hooded';
const KIT_KEYS: KitKey[] = ['knight', 'barbarian', 'mage', 'rogue', 'rogue_hooded'];

interface KitModel {
  scene: THREE.Group;
  clipMap: Map<string, THREE.AnimationClip>;
}
type Kit = Record<KitKey, KitModel>;

let kit: Kit | null = null;
let kitFailed = false;
let kitPromise: Promise<void> | null = null;

/** Загружает (один раз) все 5 моделей бойцов. baseUrl — import.meta.env.BASE_URL. */
export function preloadFighters(baseUrl: string): Promise<void> {
  if (kitPromise) return kitPromise;
  const loader = new GLTFLoader();
  kitPromise = Promise.all(
    KIT_KEYS.map(async (k) => {
      const gltf = await loader.loadAsync(`${baseUrl}models/kk/${k}.glb`);
      const clipMap = new Map(gltf.animations.map((c) => [c.name, c]));
      return [k, { scene: gltf.scene, clipMap }] as const;
    })
  )
    .then((entries) => {
      kit = Object.fromEntries(entries) as Kit;
    })
    .catch((err) => {
      kitFailed = true;
      console.warn('[fighters] не удалось загрузить модели бойцов — откат на медальоны:', err);
    });
  return kitPromise;
}

export function fightersStatus(): 'loading' | 'ready' | 'failed' {
  if (kit) return 'ready';
  return kitFailed ? 'failed' : 'loading';
}

/** Имена мешей-оружия в каждой модели (висят на handslot.l / handslot.r). */
const WEAPON_NODES: Record<KitKey, string[]> = {
  knight: ['1H_Sword_Offhand', 'Badge_Shield', 'Rectangle_Shield', 'Round_Shield', 'Spike_Shield', '1H_Sword', '2H_Sword'],
  barbarian: ['1H_Axe_Offhand', 'Barbarian_Round_Shield', '1H_Axe', '2H_Axe', 'Mug'],
  mage: ['Spellbook', 'Spellbook_open', '1H_Wand', '2H_Staff'],
  rogue: ['Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Knife', 'Throwable'],
  rogue_hooded: ['Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Knife', 'Throwable'],
};

type AttackKind = 'melee1h' | 'melee2h' | 'dual' | 'ranged1h' | 'ranged2h' | 'magic';
const ATTACK_CLIP: Record<AttackKind, string> = {
  melee1h: '1H_Melee_Attack_Slice_Horizontal',
  melee2h: '2H_Melee_Attack_Chop',
  dual: 'Dualwield_Melee_Attack_Slice',
  ranged1h: '1H_Ranged_Shooting',
  ranged2h: '2H_Ranged_Shooting',
  magic: 'Spellcast_Shoot',
};

interface RigDef {
  kit: KitKey;
  /** Меш в правой руке (handslot.r). */
  right?: string;
  /** Меш в левой руке (handslot.l): щит / книга / второй клинок. */
  left?: string;
  attack: AttackKind;
  /** Множитель размера оружия в правой руке (катана Каэдэ). */
  weaponScale?: number;
  /** Окрасить оружие в accent героя сильнее (отделка вместо тона тела). */
  weaponAccent?: boolean;
}

/** Модель, оружие и клип атаки для каждого героя (21 герой + боссы). */
const HERO_RIGS: Record<string, RigDef> = {
  bramor: { kit: 'knight', right: '1H_Sword', left: 'Round_Shield', attack: 'melee1h' },
  garvin: { kit: 'knight', right: '1H_Sword', left: 'Spike_Shield', attack: 'melee1h' },
  torn: { kit: 'barbarian', right: '1H_Axe', left: 'Barbarian_Round_Shield', attack: 'melee1h' },
  dorgal: { kit: 'barbarian', right: '2H_Axe', attack: 'melee2h' },
  morveyn: { kit: 'barbarian', right: '2H_Axe', attack: 'melee2h', weaponScale: 1.12 },
  karsten: { kit: 'knight', right: '2H_Sword', attack: 'melee2h' },
  isolda: { kit: 'knight', right: '1H_Sword', attack: 'melee1h' },
  maltheon: { kit: 'knight', right: '2H_Sword', attack: 'melee2h' },
  kairo: { kit: 'rogue_hooded', right: 'Knife', attack: 'melee1h' },
  ferren: { kit: 'rogue_hooded', right: 'Knife', left: 'Knife_Offhand', attack: 'dual' },
  kaede: { kit: 'rogue_hooded', right: 'Knife', attack: 'melee1h', weaponScale: 1.9, weaponAccent: true },
  mirel: { kit: 'rogue', right: '1H_Crossbow', attack: 'ranged1h' },
  talia: { kit: 'rogue', right: '1H_Crossbow', attack: 'ranged1h' },
  kaine: { kit: 'rogue', right: '2H_Crossbow', attack: 'ranged2h' },
  vespera: { kit: 'mage', right: '1H_Wand', attack: 'magic' },
  mirlo: { kit: 'mage', right: '1H_Wand', attack: 'magic' },
  zaria: { kit: 'mage', right: '2H_Staff', attack: 'magic' },
  aevira: { kit: 'mage', right: '2H_Staff', left: 'Spellbook_open', attack: 'magic' },
  erida: { kit: 'mage', right: '2H_Staff', attack: 'magic' },
  aurel: { kit: 'mage', right: '1H_Wand', left: 'Spellbook', attack: 'magic' },
  lumen: { kit: 'mage', right: '1H_Wand', left: 'Spellbook', attack: 'magic' },
  // Боссы — те же риги, крупнее за счёт baseH арены.
  guardian: { kit: 'knight', right: '2H_Sword', attack: 'melee2h' },
  tide: { kit: 'barbarian', right: '2H_Axe', attack: 'melee2h' },
  owl: { kit: 'mage', right: '2H_Staff', attack: 'magic' },
  drake: { kit: 'barbarian', right: '2H_Axe', attack: 'melee2h' },
};

function defByRole(role: string, isBoss: boolean): RigDef {
  if (isBoss) return { kit: 'barbarian', right: '2H_Axe', attack: 'melee2h' };
  switch (role) {
    case 'Танк':
      return { kit: 'knight', right: '1H_Sword', left: 'Round_Shield', attack: 'melee1h' };
    case 'Боец':
      return { kit: 'knight', right: '2H_Sword', attack: 'melee2h' };
    case 'Стрелок':
      return { kit: 'rogue', right: '1H_Crossbow', attack: 'ranged1h' };
    case 'Убийца':
      return { kit: 'rogue_hooded', right: 'Knife', attack: 'melee1h' };
    case 'Маг':
      return { kit: 'mage', right: '2H_Staff', attack: 'magic' };
    case 'Поддержка':
      return { kit: 'mage', right: '1H_Wand', left: 'Spellbook', attack: 'magic' };
    default:
      return { kit: 'knight', right: '1H_Sword', attack: 'melee1h' };
  }
}

function resolveDef(opts: FighterOptions): RigDef {
  const byId = opts.id ? HERO_RIGS[opts.id] : undefined;
  if (byId) return byId;
  return defByRole(opts.role ?? '', Boolean(opts.isBoss));
}

const WHITE = new THREE.Color('#ffffff');
const BLACK = new THREE.Color('#000000');
const FLASH_COLOR = new THREE.Color('#fff3eb');
const STUN_COLOR = new THREE.Color('#ffe08a');

interface MatRec {
  mat: THREE.MeshStandardMaterial;
  baseEmissive: THREE.Color;
  baseEmissiveIntensity: number;
}

/** Создаёт риг бойца (синхронно, после preloadFighters). Бросает, если модели не загружены. */
export function buildFighter(opts: FighterOptions): FighterRig {
  if (!kit) throw new Error('fighters: модели ещё не загружены');
  const def = resolveDef(opts);
  const model = kit[def.kit];
  const inner = cloneSkeleton(model.scene) as THREE.Group;

  // --- оружие: показать только выбранное, остальные узлы скрыть. Делаем это
  // ДО замера роста: Box3.setFromObject обходит все меши и не смотрит на
  // visible, поэтому спрятанный 2H-посох/катана раздували габарит, модель
  // мельчала и съезжала с центра клетки.
  const weapons = WEAPON_NODES[def.kit];
  const weaponSet = new Set([def.right, def.left].filter(Boolean) as string[]);
  const weaponTint = new THREE.Color(opts.accent);
  const bodyTint = new THREE.Color(opts.color);
  const mats: MatRec[] = [];

  inner.traverse((o) => {
    const nm = o.name || '';
    let weaponName: string | null = null;
    for (const w of weapons) {
      if (nm === w || nm.startsWith(`${w}_`)) {
        weaponName = w;
        break;
      }
    }
    if (weaponName) {
      const keep = weaponSet.has(weaponName);
      o.visible = keep;
      if (keep && def.weaponScale && weaponName === def.right) o.scale.multiplyScalar(def.weaponScale);
    }
  });

  // --- нормализация: рост ровно 1.0, ступни на y = 0, центр по x/z.
  // Габарит считается только по видимым мешам (тело + надетое оружие).
  inner.updateMatrixWorld(true);
  const hiddenByAncestor = (o: THREE.Object3D): boolean => {
    let p: THREE.Object3D | null = o;
    while (p && p !== inner) {
      if (!p.visible) return true;
      p = p.parent;
    }
    return false;
  };
  const box = new THREE.Box3();
  const tmpBox = new THREE.Box3();
  inner.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry || hiddenByAncestor(mesh)) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox) return;
    tmpBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
    box.union(tmpBox);
  });
  if (box.isEmpty()) box.setFromObject(inner);
  const size = new THREE.Vector3();
  box.getSize(size);
  const h = Math.max(0.4, size.y);
  const s = 1 / h;
  const cx = (box.min.x + box.max.x) / 2;
  const cz = (box.min.z + box.max.z) / 2;
  inner.scale.setScalar(s);
  inner.position.set(-cx * s, -box.min.y * s, -cz * s);

  const root = new THREE.Group();
  root.add(inner);

  // --- материалы: клонируем, тонируем телом (заметнее, чтобы герои
  // различались) и даём командный «контровой» отсвет в emissive.
  const rimColor = opts.team === 'ally' ? new THREE.Color('#256b8a') : new THREE.Color('#80202f');
  inner.traverse((o) => {
    const nm = o.name || '';
    let weaponName: string | null = null;
    for (const w of weapons) {
      if (nm === w || nm.startsWith(`${w}_`)) {
        weaponName = w;
        break;
      }
    }
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    const srcMat = mesh.material as THREE.MeshStandardMaterial;
    if (!srcMat || typeof srcMat.clone !== 'function') return;
    const mat = srcMat.clone() as THREE.MeshStandardMaterial;
    const useWeaponTint = Boolean(weaponName && weaponSet.has(weaponName));
    mat.color.copy(WHITE).lerp(
      useWeaponTint ? weaponTint : bodyTint,
      useWeaponTint ? (def.weaponAccent ? 0.68 : 0.48) : 0.45
    );
    mat.emissive.copy(rimColor);
    mat.flatShading = true;
    mat.envMapIntensity = 0;
    mat.metalness = 0;
    mat.roughness = 1;
    mat.emissiveIntensity = 0.24;
    mesh.material = mat;
    mats.push({ mat, baseEmissive: rimColor.clone(), baseEmissiveIntensity: 0.24 });
  });

  // --- анимации
  const mixer = new THREE.AnimationMixer(inner);
  const actions = new Map<string, THREE.AnimationAction>();
  let cur: THREE.AnimationAction | null = null;
  let curName = '';

  const getAction = (name: string): THREE.AnimationAction | null => {
    const hit = actions.get(name);
    if (hit) return hit;
    const clip = model.clipMap.get(name) ?? model.clipMap.get('Idle');
    if (!clip) return null;
    const act = mixer.clipAction(clip);
    actions.set(name, act);
    return act;
  };

  const play = (name: string, o: { once?: boolean; fade?: number; timeScale?: number; restart?: boolean } = {}) => {
    const { once = false, fade = 0.15, timeScale = 1, restart = false } = o;
    if (curName === name && !restart) {
      cur?.setEffectiveTimeScale(timeScale);
      return;
    }
    const next = getAction(name);
    if (next && cur === next && restart) {
      // повторный замах тем же клипом — начинаем с начала, без кроссфейда
      next.reset();
      next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
      next.clampWhenFinished = once;
      next.setEffectiveTimeScale(timeScale);
      next.setEffectiveWeight(1);
      next.play();
      return;
    }
    if (!next) return;
    next.reset();
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    next.setEffectiveTimeScale(timeScale);
    next.setEffectiveWeight(1);
    next.fadeIn(fade).play();
    if (cur && cur !== next) cur.fadeOut(fade);
    cur = next;
    curName = name;
  };

  const applyLook = (flash: boolean, stun: boolean) => {
    for (const rec of mats) {
      if (flash) {
        rec.mat.emissive.copy(FLASH_COLOR);
        rec.mat.emissiveIntensity = 0.28;
      } else if (stun) {
        rec.mat.emissive.copy(STUN_COLOR);
        rec.mat.emissiveIntensity = 0.28;
      } else {
        rec.mat.emissive.copy(rec.baseEmissive);
        rec.mat.emissiveIntensity = rec.baseEmissiveIntensity;
      }
    }
  };

  let dead = false;
  let deadSince = -1;
  let prevAtkPhase = 0;
  let prevHitReact = 0;
  let idleSeeded = false;
  let yaw = opts.team === 'ally' ? Math.PI : 0;
  const baseScaleX = 1;
  const baseScaleY = 1;
  const baseScaleZ = 1;
  let punchScale = 0;
  root.rotation.order = 'YXZ';
  root.rotation.y = yaw;
  const attackName = ATTACK_CLIP[def.attack];
  const attackClip = model.clipMap.get(attackName);
  const attackSpeed =
    attackClip && attackClip.duration > 0 ? Math.max(1.3, Math.min(3.2, attackClip.duration / 0.42)) : 1.8;

  const update = (t: number, dt: number, u: FighterState) => {
    if (!u.alive) {
      if (!dead) {
        dead = true;
        deadSince = t;
        play('Death_A', { once: true, fade: 0.08, timeScale: 1.15 });
      }
      mixer.update(dt);
      applyLook(false, false);
      root.rotation.z = 0;
      root.rotation.x = 0;
      const age = deadSince >= 0 ? t - deadSince : 0;
      if (age > 1.6 && age <= 2.6) {
        const sink = (age - 1.6) / 1.0;
        root.position.y -= sink * 0.45;
      }
      if (deadSince >= 0 && age > 2.6) root.visible = false;
      return;
    }
    dead = false;
    deadSince = -1;
    root.visible = true;

    // Разворот лицом к цели: forward модели — локальная +Z, поэтому
    // yaw = atan2(faceX, faceY); доворачиваем плавно (~14 рад/с).
    const fx = u.faceX ?? 0;
    const fy = u.faceY ?? (u.team === 'ally' ? -1 : 1);
    if (Math.abs(fx) + Math.abs(fy) > 0.001) {
      const targetYaw = Math.atan2(fx, fy);
      let dYaw = targetYaw - yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      const maxStep = 14 * dt;
      yaw += Math.max(-maxStep, Math.min(maxStep, dYaw));
    }
    root.rotation.order = 'YXZ';
  root.rotation.y = yaw;

    const hitReact = u.hitReact ?? 0;
    const newSwing = u.atkPhase > prevAtkPhase + 0.02;
    const newHit = hitReact > prevHitReact + 0.02;
    prevAtkPhase = u.atkPhase;
    prevHitReact = hitReact;

    if (u.bossCasting > 0) {
      if (curName !== 'Spellcast_Raise') play('Spellcast_Raise', { timeScale: 1.1 });
    } else if (u.polyTimer > 0) {
      if (curName !== 'Jump_Full_Short') play('Jump_Full_Short', { timeScale: 1.5 });
    } else if (u.atkPhase > 0) {
      // Каждый новый замах — клип с начала (иначе быстрые атаки шли без анимации).
      if (newSwing) play(attackName, { once: true, fade: 0.05, timeScale: attackSpeed, restart: true });
      else if (curName !== attackName) play(attackName, { once: true, fade: 0.06, timeScale: attackSpeed });
    } else if (hitReact > 0) {
      // Реакция на попадание держится, пока тикает hitReact.
      if (newHit) play('Hit_A', { once: true, fade: 0.04, timeScale: 2.2, restart: true });
      else if (curName !== 'Hit_A') play('Hit_A', { once: true, fade: 0.04, timeScale: 2.2 });
    } else if (u.moving) {
      if (curName !== 'Running_A') play('Running_A', { timeScale: 1.35 });
    } else if (curName !== 'Idle') {
      play('Idle', { timeScale: 1 });
      if (!idleSeeded && cur) {
        idleSeeded = true;
        // Десинхронизация дыхания в отряде, чтобы герои не качались синхронно.
        const dur = cur.getClip().duration || 1;
        cur.time = (Math.abs(u.nx * 7.31) % 1) * dur;
      }
    }

    // Squash & stretch на удар/попадание + наклон корпуса при атаке и откидывание при хите.
    if (newSwing) punchScale = 0.09;
    if (newHit) punchScale = -0.07;
    punchScale *= Math.exp(-12 * dt);
    const sx = baseScaleX + punchScale * 0.6;
    const sy = baseScaleY - punchScale * 0.5;
    const sz = baseScaleZ + punchScale * 0.6;
    root.scale.set(root.scale.x * sx, root.scale.y * sy, root.scale.z * sz);
    // Компенсация — арена каждый кадр ставит root.scale.setScalar(baseH),
    // поэтому просто применяем наклон от атаки/удара.
    const ap = u.atkPhase > 0 ? Math.max(0, Math.min(1, 1 - u.atkPhase / 0.34)) : 0;
    const attackLean = u.atkPhase > 0 ? Math.sin(ap * Math.PI) * 0.16 : 0;
    const hitLean = Math.abs(u.hitTilt ?? 0) * 0.85;
    const stunWobble = u.stunTimer > 0 ? Math.sin(t * 14 + u.nx * 5) * 0.07 : 0;
    root.rotation.x = attackLean - hitLean;
    root.rotation.z = stunWobble;

    // Левитация (Эвира): парит над полом
    if (u.levitate) root.position.y += 0.1 + Math.sin(t * 3.2 + u.nx * 6) * 0.05;

    mixer.update(dt);
    applyLook(u.hitFlash > 0, u.stunTimer > 0);
  };

  const dispose = () => {
    mixer.stopAllAction();
    mixer.uncacheRoot(inner);
    for (const rec of mats) rec.mat.dispose();
    actions.clear();
    root.removeFromParent();
  };

  return { root, update, dispose };
}
