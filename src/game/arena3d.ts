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
 *   - юнит — спрайт (если загружен) или медальон: портрет/эмблема героя
 *     в командном кольце (альянец — голубой, враг — розовый);
 *   - полосы здоровья и числа урона рисуются в 3D.
 */
import * as THREE from 'three';
import { HERO_DB } from './data';
import type { HeroConfig } from './types';

export interface Arena3DUnit {
  uid: string;
  id: string;
  team: 'ally' | 'enemy';
  isBoss: boolean;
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
  lungeX: number;
  lungeY: number;
  stunTimer: number;
  polyTimer: number;
  bossCasting: number;
  levitate: boolean;
}

export interface Arena3DFloat {
  /** Экранные координаты 2D-слоя, нормализованные 0..1 (от левого верхнего угла). */
  nx: number;
  ny: number;
  text: string;
  color: string;
  /** 1 — только что появилось, 0 — погасло. */
  life: number;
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
}

export interface Arena3DOptions {
  /** Картинка арены главы: идёт на задник сцены. */
  arenaTexture?: HTMLImageElement | HTMLCanvasElement | null;
  /** Полнотелый спрайт юнита (только пользовательские загрузки). */
  getSprite: (id: string) => HTMLImageElement | HTMLCanvasElement | undefined;
  /** Портрет для медальона (встроенные атласы/загрузки). */
  getPortrait?: (id: string) => HTMLImageElement | HTMLCanvasElement | undefined;
}

// --- Кадрирование ------------------------------------------------------------
// Мир строится от видимой ширины кадра: nx 0..1 (как в 2D) -> X мира, ny 0..1
// -> Z мира. Поэтому весь строй 3×4 и враги всегда в кадре на любом экране.
const CAM_POS = new THREE.Vector3(0, 8.4, 13.0);
const CAM_LOOK = new THREE.Vector3(0, 0.6, -0.8);
const CAM_FOV = 46;
const BATTLE_DEPTH = 6.4;
const WIDTH_K_NARROW = 0.74;
const WIDTH_K_WIDE = 0.7;
const FOG_COLOR = '#0a1b24';
const FOG_NEAR = 11;
const FOG_FAR = 24;

const ALLY_RING = '#67e8f9';
const ENEMY_RING = '#fb7185';

interface TexEntry {
  key: string;
  tex: THREE.Texture;
  aspect: number;
  kind: 'sprite' | 'token';
  spriteSrc: HTMLImageElement | HTMLCanvasElement | undefined;
  portraitSrc: HTMLImageElement | HTMLCanvasElement | undefined;
}

interface UnitNode {
  sprite: THREE.Sprite;
  shadow: THREE.Mesh;
  aura: THREE.Mesh;
  barBg: THREE.Sprite;
  barFill: THREE.Sprite;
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

function imgSize(src: HTMLImageElement | HTMLCanvasElement): { w: number; h: number } {
  if (src instanceof HTMLImageElement) {
    return { w: src.naturalWidth || src.width || 1, h: src.naturalHeight || src.height || 1 };
  }
  return { w: src.width || 1, h: src.height || 1 };
}

function heroLook(id: string): { color: string; accent: string; emblem: string } {
  const h = (HERO_DB as Record<string, HeroConfig | undefined>)[id];
  if (h) return { color: h.color, accent: h.accent, emblem: h.emblem };
  return { color: '#31506a', accent: '#a5d8ef', emblem: '⚔' };
}

/**
 * 3D-сцена арены. Создаётся один раз на бой, обновляется каждый кадр.
 */
export class Arena3D {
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
  private brazierX = [-0.92, -0.45, 0.45, 0.92];
  private aimGroup = new THREE.Group();
  private aimDisc: THREE.Mesh;
  private aimRing: THREE.Mesh;
  private aimStrip: THREE.Mesh;
  private volleyMesh: THREE.Mesh;
  private volleyMat: THREE.MeshBasicMaterial;
  private floatPool: FloatNode[] = [];
  private barBgTex: THREE.CanvasTexture;
  private barFillTex: THREE.CanvasTexture;
  private elapsed = 0;
  private canvasW = 420;
  private canvasH = 760;
  private worldW = 6.2;
  private worldD = BATTLE_DEPTH;

  private constructor(canvas: HTMLCanvasElement, opts: Arena3DOptions) {
    this.opts = opts;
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
    this.renderer.toneMappingExposure = 1.04;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(FOG_COLOR, FOG_NEAR, FOG_FAR);

    this.camera = new THREE.PerspectiveCamera(CAM_FOV, this.canvasW / this.canvasH, 0.1, 120);
    this.camera.position.copy(CAM_POS);
    this.camera.lookAt(CAM_LOOK);

    // --- Свет ---
    this.scene.add(new THREE.HemisphereLight('#cfe9ff', '#2a333b', 0.95));

    const key = new THREE.DirectionalLight('#ffe7c2', 2.0);
    key.position.set(-6, 14, 9);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -9;
    key.shadow.camera.right = 9;
    key.shadow.camera.top = 9;
    key.shadow.camera.bottom = -9;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 40;
    key.shadow.bias = -0.0009;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight('#6fc8ff', 0.85);
    rim.position.set(8, 6, -9);
    this.scene.add(rim);

    // --- Пол арены: юнит-плоскость, размеры задаются в resize ---
    const floorGeo = new THREE.PlaneGeometry(1, 1);
    floorGeo.rotateX(-Math.PI / 2);
    this.floorMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.84,
      metalness: 0.08,
    });
    this.ground = new THREE.Mesh(floorGeo, this.floorMat);
    this.ground.receiveShadow = true;
    this.ground.position.y = 0;
    this.scene.add(this.ground);

    // --- Жаровни по краям арены ---
    const pillarGeo = new THREE.CylinderGeometry(0.1, 0.16, 1.15, 8);
    const pillarMat = new THREE.MeshStandardMaterial({
      color: '#a98d5c',
      emissive: '#3a2a12',
      emissiveIntensity: 0.6,
      roughness: 0.55,
      metalness: 0.45,
    });
    const bowlGeo = new THREE.SphereGeometry(0.17, 12, 10);
    const bowlMat = new THREE.MeshStandardMaterial({
      color: '#ffd58a',
      emissive: '#ff9f43',
      emissiveIntensity: 2.2,
      roughness: 0.4,
    });
    for (const kx of this.brazierX) {
      const g = new THREE.Group();
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.y = 0.58;
      pillar.castShadow = true;
      const bowl = new THREE.Mesh(bowlGeo, bowlMat);
      bowl.position.y = 1.24;
      const glow = new THREE.PointLight('#ffb35c', 7, 7, 2);
      glow.position.y = 1.35;
      g.add(pillar, bowl, glow);
      this.props.add(g);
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
      size: 0.05,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.dust = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.dust);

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
   * Пол арены: каменный настил «Моста рассвета» в обрамлении бирюзовой воды,
   * с золотыми перилами и солнечной эмблемой в центре — в палитре арта главы,
   * чтобы 3D-пол не спорил с живописным задником.
   */
  private makeFloorTexture(): THREE.CanvasTexture {
    const S = 512;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;

    // 1. Вода по краям (бирюза, как в арте)
    const water = g.createLinearGradient(0, 0, 0, S);
    water.addColorStop(0, '#1f7d8a');
    water.addColorStop(0.5, '#17606e');
    water.addColorStop(1, '#0d3a47');
    g.fillStyle = water;
    g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(255,255,255,0.07)';
    g.lineWidth = 3;
    for (let k = 0; k < 26; k++) {
      const y = (k * 37.7) % S;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(S * 0.08, y - 8, S * 0.14, y + 8, S * 0.2, y);
      g.stroke();
      g.beginPath();
      g.moveTo(S * 0.8, y);
      g.bezierCurveTo(S * 0.86, y + 8, S * 0.92, y - 8, S, y);
      g.stroke();
    }

    // 2. Настил моста: светлый камень u 0.2..0.8 (края юнитов 0.27..0.73)
    const dx0 = S * 0.2;
    const dw = S * 0.6;
    const deck = g.createLinearGradient(dx0, 0, dx0 + dw, 0);
    deck.addColorStop(0, '#a7a08c');
    deck.addColorStop(0.18, '#c2bba6');
    deck.addColorStop(0.5, '#cfc8b3');
    deck.addColorStop(0.82, '#c2bba6');
    deck.addColorStop(1, '#a7a08c');
    g.fillStyle = deck;
    g.fillRect(dx0, 0, dw, S);

    // Плиты: ряды со смещением, вариация тона (детерминированный хеш)
    const hsh = (i: number, j: number) => {
      const x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    const rows = 10;
    const rh = S / rows;
    for (let r = 0; r < rows; r++) {
      const colsN = 5;
      const cw = dw / colsN;
      const off = (r % 2) * cw * 0.5;
      for (let k = -1; k <= colsN; k++) {
        const x = dx0 + k * cw + off;
        const v = hsh(k + 7, r + 3);
        g.fillStyle = v > 0.5 ? `rgba(255,252,240,${(0.05 + v * 0.12).toFixed(3)})` : `rgba(70,62,44,${(0.04 + v * 0.1).toFixed(3)})`;
        g.fillRect(Math.max(dx0, x + 2) , r * rh + 2, Math.min(dx0 + dw, x + cw) - Math.max(dx0, x + 2) - 3, rh - 4);
      }
    }
    g.strokeStyle = 'rgba(84,76,58,0.5)';
    g.lineWidth = 2;
    for (let r = 0; r <= rows; r++) {
      g.beginPath();
      g.moveTo(dx0, r * rh);
      g.lineTo(dx0 + dw, r * rh);
      g.stroke();
    }
    // Тень под перилами и сами перила
    g.fillStyle = 'rgba(30,26,16,0.35)';
    g.fillRect(dx0, 0, 10, S);
    g.fillRect(dx0 + dw - 10, 0, 10, S);
    g.fillStyle = '#d7b264';
    g.fillRect(dx0 - 4, 0, 9, S);
    g.fillRect(dx0 + dw - 5, 0, 9, S);
    g.fillStyle = '#8c6b2e';
    for (let y = 16; y < S; y += 46) {
      g.beginPath();
      g.arc(dx0, y, 6, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(dx0 + dw, y, 6, 0, Math.PI * 2);
      g.fill();
    }
    // Опавшие лепестки сакуры
    for (let k = 0; k < 44; k++) {
      const px = dx0 + 14 + hsh(k, 1) * (dw - 28);
      const py = hsh(k, 2) * S;
      g.fillStyle = `rgba(255,${150 + Math.floor(hsh(k, 3) * 60)},${180 + Math.floor(hsh(k, 4) * 50)},${0.35 + hsh(k, 5) * 0.35})`;
      g.beginPath();
      g.ellipse(px, py, 4.2, 2.4, hsh(k, 6) * 3, 0, Math.PI * 2);
      g.fill();
    }

    // 3. Солнечная эмблема в центре настила
    const cx = S / 2;
    const cy = S / 2;
    g.save();
    g.strokeStyle = 'rgba(196,146,54,0.85)';
    g.lineWidth = 7;
    g.beginPath();
    g.arc(cx, cy, S * 0.125, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(196,146,54,0.55)';
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(cx, cy, S * 0.098, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = 'rgba(196,146,54,0.62)';
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      g.save();
      g.translate(cx + Math.cos(a) * S * 0.145, cy + Math.sin(a) * S * 0.145);
      g.rotate(a);
      g.beginPath();
      g.moveTo(-11, 0);
      g.lineTo(0, -5);
      g.lineTo(11, 0);
      g.lineTo(0, 5);
      g.closePath();
      g.fill();
      g.restore();
    }
    const sun = g.createRadialGradient(cx, cy, 4, cx, cy, S * 0.09);
    sun.addColorStop(0, 'rgba(255,226,150,0.9)');
    sun.addColorStop(0.55, 'rgba(230,178,80,0.5)');
    sun.addColorStop(1, 'rgba(230,178,80,0)');
    g.fillStyle = sun;
    g.beginPath();
    g.arc(cx, cy, S * 0.09, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // 4. Виньетка
    const vig = g.createRadialGradient(cx, cy, S * 0.26, cx, cy, S * 0.74);
    vig.addColorStop(0, 'rgba(6,14,18,0)');
    vig.addColorStop(1, 'rgba(6,14,18,0.6)');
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

  /** Текстура-медальон юнита: портрет или эмблема в командном кольце. */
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
    const spriteSrc = this.opts.getSprite(id);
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
      aspect = Math.min(1.4, Math.max(0.45, w / h));
    } else {
      tex = this.makeTokenTexture(id, team, portraitSrc);
      aspect = 1;
    }
    const entry: TexEntry = { key, tex, aspect, kind, spriteSrc, portraitSrc };
    this.texCache.set(key, entry);
    return entry;
  }

  private makeNode(u: Arena3DUnit, art: TexEntry): UnitNode {
    const mat = new THREE.SpriteMaterial({
      map: art.tex,
      transparent: true,
      depthWrite: false,
      alphaTest: 0.02,
      fog: false,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.center.set(0.5, 0.5);
    sprite.renderOrder = 6;
    this.scene.add(sprite);

    const shadowGeo = new THREE.CircleGeometry(0.62, 20);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadow = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.42, depthWrite: false })
    );
    shadow.position.y = 0.015;
    this.scene.add(shadow);

    const auraGeo = new THREE.RingGeometry(0.62, 0.78, 28);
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

    return { sprite, shadow, aura, barBg, barFill, texKey: art.key, kind: art.kind, aspect: art.aspect };
  }

  private disposeNode(node: UnitNode) {
    this.scene.remove(node.sprite, node.shadow, node.aura, node.barBg, node.barFill);
    (node.sprite.material as THREE.SpriteMaterial).dispose();
    node.shadow.geometry.dispose();
    (node.shadow.material as THREE.Material).dispose();
    node.aura.geometry.dispose();
    (node.aura.material as THREE.Material).dispose();
    (node.barBg.material as THREE.Material).dispose();
    (node.barFill.material as THREE.Material).dispose();
  }

  /** Нормализованные экранные координаты 2D-слоя -> мировые координаты пола. */
  private toWorld(nx: number, ny: number) {
    return { x: (nx - 0.5) * this.worldW, z: (ny - 0.5) * this.worldD };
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

    // Пол
    const S = Math.max(this.worldW * 2.15, this.worldD * 1.95);
    this.ground.scale.set(S, 1, S);
    this.floorTex?.dispose();
    this.floorTex = this.makeFloorTexture();
    this.floorMat.map = this.floorTex;
    this.floorMat.needsUpdate = true;

    // Задник
    this.backdropTex?.dispose();
    this.backdropTex = this.makeBackdrop(aspect);
    this.scene.background = this.backdropTex;

    // Жаровни
    this.props.children.forEach((child, i) => {
      child.position.set((this.brazierX[i] ?? 0) * this.worldW, 0, -this.worldD * 0.98);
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
  render(state: Arena3DRenderState, dt: number, opts: Arena3DOptions) {
    this.opts = opts;
    this.elapsed += dt;
    const t = this.elapsed;

    const seen = new Set<string>();
    for (const u of state.units) {
      seen.add(u.uid);
      const art = this.unitArt(u.id, u.team);
      let node = this.nodes.get(u.uid);
      if (!node || node.texKey !== art.key || node.aspect !== art.aspect) {
        if (node) this.disposeNode(node);
        node = this.makeNode(u, art);
        this.nodes.set(u.uid, node);
      }

      const { x, z } = this.toWorld(u.nx, u.ny);
      const isBoss = u.isBoss;
      const baseH = isBoss ? 2.05 : 1.3;
      const sizeK = state.format === 5 ? 0.9 : 1;

      // Одушевление: покачивание, выпад, прыжок от poly
      let bob = 0;
      let lean = u.hitTilt * 0.3;
      let sq = 1;
      if (u.alive) {
        if (u.moving) {
          bob = Math.abs(Math.sin(t * 11 + u.nx * 9)) * 0.2;
        } else if (u.levitate) {
          bob = 0.16 + Math.sin(t * 3.4 + u.nx * 6) * 0.14;
        } else {
          const br = Math.sin(t * 3.2 + u.nx * 7);
          bob = br * 0.04;
          sq = 1 + br * 0.018;
        }
        if (u.atkPhase > 0) {
          const ap = 1 - u.atkPhase / 0.3;
          lean += (ap < 0.35 ? -0.12 : 0.2) * u.facing;
        }
        if (u.polyTimer > 0) bob += Math.abs(Math.sin(t * 12)) * 0.32;
      }

      const spriteH = baseH * sizeK * sq;
      const spriteW = spriteH * (node.kind === 'token' ? 1 : node.aspect);
      const baseY = 0.04 + u.z / 240 + bob;
      // Медальон парит над подставкой, полнотелый спрайт стоит ногами на полу
      const hover = node.kind === 'token' ? 0.3 : 0;
      const cy = baseY + hover + spriteH * 0.5;
      const px = x + u.lungeX / 260;
      const pz = z + u.lungeY / 260;

      node.sprite.scale.set(spriteW, spriteH, 1);
      node.sprite.position.set(px, cy, pz);
      node.sprite.material.rotation = -lean * 0.5;

      if (!u.alive) {
        node.sprite.visible = false;
        node.shadow.visible = false;
        node.aura.visible = false;
        node.barBg.visible = false;
        node.barFill.visible = false;
        continue;
      }
      node.sprite.visible = true;
      node.shadow.visible = true;
      node.aura.visible = true;
      node.barBg.visible = true;
      node.barFill.visible = true;

      const sc = Math.max(0.4, 1 - u.z / 200);
      const shR = spriteW * (isBoss ? 0.56 : 0.48);
      const shK = shR / 0.62;
      node.shadow.scale.set(shK, 1, shK);
      node.shadow.position.set(px, 0.012, pz);
      (node.shadow.material as THREE.MeshBasicMaterial).opacity = 0.44 * sc;

      const auraK = (spriteW * 0.64) / 0.78;
      node.aura.position.set(px, 0.03, pz);
      node.aura.scale.set(auraK * (1 + Math.sin(t * 4 + u.nx * 5) * 0.05), 1, auraK);
      const auraMat = node.aura.material as THREE.MeshBasicMaterial;
      auraMat.opacity = u.bossCasting > 0 ? 0.85 : u.stunTimer > 0 ? 0.75 : u.shield > 0 ? 0.6 : 0.32;
      auraMat.color.set(u.bossCasting > 0 ? '#f97316' : u.team === 'ally' ? '#38bdf8' : '#f43f5e');

      // Полоса здоровья
      const barW = Math.max(0.68, spriteW * (isBoss ? 0.92 : 0.8));
      const barH = barW * 0.135;
      const barY = cy + spriteH * 0.5 + 0.16;
      node.barBg.scale.set(barW, barH, 1);
      node.barBg.position.set(px, barY, pz);
      const ratio = u.maxHp > 0 ? Math.max(0, Math.min(1, u.hp / u.maxHp)) : 0;
      node.barFill.scale.set(Math.max(0.0001, (barW - 0.12) * ratio), barH * 0.62, 1);
      node.barFill.position.set(px - barW / 2 + 0.06, barY, pz);
      node.barFill.visible = ratio > 0.004;

      // Вспышка при попадании
      const mat = node.sprite.material as THREE.SpriteMaterial;
      mat.color.setStyle(u.hitFlash > 0 ? '#ffd0d0' : u.stunTimer > 0 ? '#ffe9a3' : '#ffffff');
      mat.opacity = 1;
    }

    // Убираем узлы умерших/ушедших юнитов
    for (const [uid, node] of this.nodes) {
      if (!seen.has(uid)) {
        this.disposeNode(node);
        this.nodes.delete(uid);
      }
    }

    // Плывущие числа урона (пул спрайтов)
    const floats = state.floats ?? [];
    for (let i = 0; i < this.floatPool.length; i++) {
      const node = this.floatPool[i];
      const f = floats[i];
      if (!f || f.life <= 0) {
        node.sprite.visible = false;
        continue;
      }
      this.drawFloatText(node, f.text, f.color);
      const w = this.toWorld(f.nx, f.ny);
      const rise = (1 - f.life) * 1.1;
      node.sprite.visible = true;
      node.sprite.scale.set(1.7, 0.52, 1);
      node.sprite.position.set(w.x, 2.35 + rise, w.z);
      (node.sprite.material as THREE.SpriteMaterial).opacity = Math.min(1, f.life * 1.6);
    }
    // досоздаём узлы под возросшее число чисел
    while (this.floatPool.length < floats.length && this.floatPool.length < 12) {
      this.floatSprite(this.floatPool.length);
      const node = this.floatPool[this.floatPool.length - 1];
      const f = floats[this.floatPool.length - 1];
      if (f && f.life > 0) {
        this.drawFloatText(node, f.text, f.color);
        const w = this.toWorld(f.nx, f.ny);
        node.sprite.visible = true;
        node.sprite.scale.set(1.7, 0.52, 1);
        node.sprite.position.set(w.x, 2.35 + (1 - f.life) * 1.1, w.z);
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
      const x1 = (0.62 - 0.5) * this.worldW;
      const x2 = (0.9 - 0.5) * this.worldW;
      const z1 = 0;
      const z2 = 0.3 * this.worldD;
      this.volleyMesh.visible = true;
      this.volleyMesh.position.set((x1 + x2) / 2, 0.05, (z1 + z2) / 2);
      this.volleyMesh.scale.set(x2 - x1, 1, z2 - z1);
      this.volleyMat.opacity = 0.16 + Math.sin(t * 10) * 0.07;
    } else {
      this.volleyMesh.visible = false;
    }

    // Пыль (dustData хранит нормированные x/z)
    for (let i = 0; i < this.dustSpeed.length; i++) {
      const idx = i * 3;
      this.dustData[idx + 1] += this.dustSpeed[i] * dt;
      if (this.dustData[idx + 1] > 5.6) {
        this.dustData[idx + 1] = 0;
        this.dustData[idx] = (Math.random() - 0.5) * 2;
        this.dustData[idx + 2] = (Math.random() - 0.5) * 2;
      }
    }
    const posAttr = this.dust.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    this.dust.scale.set(this.worldW * 0.8, 1, this.worldD * 0.8);

    // Тряска камеры
    this.camera.position.copy(CAM_POS);
    if (state.shake > 0.4) {
      const s = state.shake * 0.012;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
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
    this.barBgTex.dispose();
    this.barFillTex.dispose();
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

