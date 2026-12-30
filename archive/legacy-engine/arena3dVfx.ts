/**
 * Слой боевых эффектов (VFX) для 3D-арены.
 *
 * Движок (CombatEngine.getRenderState) отдаёт список vfx (slash, beam, ring,
 * spark, cross, lightning, hook, crest) и снарядов projs в нормализованных
 * координатах — те же, что рисует 2D-канвас. Раньше 3D-арена их игнорировала:
 * в 3D-бою (режим по умолчанию) не было ни дуг удара, ни лучей, ни колец взрыва.
 *
 * Здесь всё рисуется аддитивными спрайтами и плоскими мешами из пулов —
 * без аллокаций в кадре и без пост-обработки (дешёво для мобильных).
 */
import * as THREE from 'three';

export interface Arena3DVfxItem {
  type: string;
  /** Прогресс жизни 0..1 (0 — только появился, 1 — погас). */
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
}

export interface Arena3DProjItem {
  nx: number;
  ny: number;
  color: string;
  /** Вид снаряда по роли стрелка: 'arrow' | 'orb' | 'bolt' (по умолчанию 'orb'). */
  kind?: string;
  /** Нормированные координаты цели — нужны, чтобы ориентировать след по полёту. */
  tx?: number;
  ty?: number;
}

type Lookup = (nx: number, ny: number) => { x: number; z: number };

const SPRITE_POOL = 96;
const RING_POOL = 18;
const BEAM_POOL = 24;

function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  draw(g, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Радиальный блик (ядро → 0). */
function makeGlowTex(): THREE.CanvasTexture {
  return canvasTex(64, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.85)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.32)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
  });
}

/** Дуга удара: серп с острыми концами, ярче в середине. */
function makeSlashTex(): THREE.CanvasTexture {
  return canvasTex(128, (g, s) => {
    const cx = s * 0.28;
    const cy = s / 2;
    const r = s * 0.46;
    g.save();
    g.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      const lw = i === 0 ? 30 : i === 1 ? 15 : 6;
      g.lineWidth = lw;
      g.strokeStyle = i === 0 ? 'rgba(255,255,255,0.35)' : i === 1 ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,1)';
      g.arc(cx, cy, r - i * 2, -1.05, 1.05);
      g.stroke();
    }
    // хвост-искорка на конце дуги
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.ellipse(cx + r * Math.cos(1.05), cy + r * Math.sin(1.05), 7, 7, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    // мягкая растушёвка краёв в альфу не нужна — аддитивный бленд сам даёт свечение
  });
}

/** Четырёхлучевая искра. */
function makeSparkTex(): THREE.CanvasTexture {
  return canvasTex(64, (g, s) => {
    const c = s / 2;
    const gr = g.createRadialGradient(c, c, 1, c, c, c);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.4, 'rgba(255,255,255,0.5)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.lineCap = 'round';
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      g.lineWidth = k % 2 ? 3 : 5;
      g.beginPath();
      g.moveTo(c + Math.cos(a) * 6, c + Math.sin(a) * 6);
      g.lineTo(c + Math.cos(a) * (s * 0.46), c + Math.sin(a) * (s * 0.46));
      g.stroke();
    }
  });
}

/** Крест-вспышка. */
function makeCrossTex(): THREE.CanvasTexture {
  return canvasTex(96, (g, s) => {
    g.lineCap = 'round';
    g.lineWidth = 12;
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.beginPath();
    g.moveTo(s * 0.16, s * 0.16);
    g.lineTo(s * 0.84, s * 0.84);
    g.moveTo(s * 0.84, s * 0.16);
    g.lineTo(s * 0.16, s * 0.84);
    g.stroke();
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.beginPath();
    g.moveTo(s * 0.22, s * 0.22);
    g.lineTo(s * 0.78, s * 0.78);
    g.moveTo(s * 0.78, s * 0.22);
    g.lineTo(s * 0.22, s * 0.78);
    g.stroke();
  });
}

/** Молния (вертикальная). */
function makeBoltTex(): THREE.CanvasTexture {
  return canvasTex(96, (g, s) => {
    const pts: [number, number][] = [
      [0.5, 0.02],
      [0.36, 0.3],
      [0.62, 0.42],
      [0.38, 0.62],
      [0.58, 0.74],
      [0.46, 0.98],
    ];
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.lineWidth = 13;
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s)));
    g.stroke();
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s)));
    g.stroke();
  });
}

/** Полоса луча: яркая середина вдоль длины, мягкие края по ширине. */
function makeBeamTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const g = c.getContext('2d')!;
  const vy = g.createLinearGradient(0, 0, 0, 32);
  vy.addColorStop(0, 'rgba(255,255,255,0)');
  vy.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  vy.addColorStop(0.5, 'rgba(255,255,255,1)');
  vy.addColorStop(0.65, 'rgba(255,255,255,0.55)');
  vy.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = vy;
  g.fillRect(0, 0, 64, 32);
  // лёгкое сужение к концам
  g.globalCompositeOperation = 'destination-in';
  const vx = g.createLinearGradient(0, 0, 64, 0);
  vx.addColorStop(0, 'rgba(255,255,255,0.2)');
  vx.addColorStop(0.15, 'rgba(255,255,255,1)');
  vx.addColorStop(0.85, 'rgba(255,255,255,1)');
  vx.addColorStop(1, 'rgba(255,255,255,0.2)');
  g.fillStyle = vx;
  g.fillRect(0, 0, 64, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface PooledSprite {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
}

export class Arena3DVfx {
  private scene: THREE.Scene;
  private texGlow = makeGlowTex();
  private texSlash = makeSlashTex();
  private texSpark = makeSparkTex();
  private texCross = makeCrossTex();
  private texBolt = makeBoltTex();
  private texBeam = makeBeamTex();
  private sprites: PooledSprite[] = [];
  private rings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private beams: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    for (let i = 0; i < SPRITE_POOL; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.texGlow,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = 12;
      scene.add(sprite);
      this.sprites.push({ sprite, mat });
    }

    const ringGeo = new THREE.RingGeometry(0.82, 1, 44);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < RING_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 11;
      scene.add(mesh);
      this.rings.push({ mesh, mat });
    }

    const beamGeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < BEAM_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.texBeam,
        color: '#ffffff',
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(beamGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 12;
      scene.add(mesh);
      this.beams.push({ mesh, mat });
    }
  }

  private takeSprite(tex: THREE.Texture, color: string, x: number, y: number, z: number, sx: number, sy: number, rot: number, opacity: number, idx: { n: number }): void {
    if (idx.n >= this.sprites.length) return;
    const item = this.sprites[idx.n++];
    item.mat.map = tex;
    item.mat.color.set(color);
    item.mat.rotation = rot;
    item.mat.opacity = opacity;
    item.mat.needsUpdate = true;
    item.sprite.position.set(x, y, z);
    item.sprite.scale.set(sx, sy, 1);
    item.sprite.visible = true;
  }

  /**
   * Рисует эффекты кадра. Вызывается из Arena3D.render() до renderer.render().
   */
  render(vfx: Arena3DVfxItem[], projs: Arena3DProjItem[], map: Lookup, worldW: number, lite: boolean, side = false): void {
    let si = { n: 0 };
    let ri = 0;
    let bi = 0;

    for (const v of vfx) {
      const a = Math.max(0, Math.min(1, v.p));
      const fade = 1 - a;
      if (fade <= 0.01) continue;
      const col = v.color || '#ffffff';

      if (v.type === 'ring') {
        if (ri >= this.rings.length) continue;
        const slot = this.rings[ri++];
        const w = map(v.nx ?? 0.5, v.ny ?? 0.5);
        const r = ((v.r ?? 0.02) + a * ((v.maxR ?? 0.12) - (v.r ?? 0.02))) * worldW;
        slot.mesh.position.set(w.x, 0.09, w.z);
        slot.mesh.scale.setScalar(Math.max(0.05, r));
        slot.mat.color.set(col);
        slot.mat.opacity = fade * (side ? 0.62 : 0.9);
        slot.mesh.visible = true;
        continue;
      }

      if (v.type === 'beam' || v.type === 'hook') {
        if (bi >= this.beams.length) continue;
        const slot = this.beams[bi++];
        const p1 = map(v.x1 ?? 0.5, v.y1 ?? 0.5);
        const p2 = map(v.x2 ?? 0.5, v.y2 ?? 0.5);
        const dx = p2.x - p1.x;
        const dz = p2.z - p1.z;
        const len = Math.max(0.25, Math.hypot(dx, dz));
        const width = Math.max(0.08, (v.width ?? 0.03) * worldW * (v.type === 'hook' ? 0.6 : 1));
        slot.mesh.position.set(p1.x + dx / 2, 0.95, p1.z + dz / 2);
        slot.mesh.rotation.set(0, Math.atan2(-dz, dx), 0);
        slot.mesh.scale.set(len, width, 1);
        slot.mat.color.set(col);
        slot.mat.opacity = v.type === 'hook' ? fade * 0.75 : Math.min(1, fade * 1.25);
        slot.mesh.visible = true;
        continue;
      }

      if (v.type === 'slash') {
        const w = map(v.nx ?? 0.5, v.ny ?? 0.5);
        // В боковом ракурсе серп чуть меньше и без «белого ядра» в полную силу:
        // при 0.21 worldW (97 px) и белой вспышке 0.9 блум на пике удара
        // перекрывал клинок, и сам контакт переставал читаться.
        const sc = worldW * (side ? 0.175 : 0.21) * (0.8 + a * 0.55);
        // В боковом ракурсе дуга разворачивается на зрителя: серп «проводит»
        // по диагонали в сторону цели (правая половина — удар союзника, левая —
        // врага), а не по углу из изометрии, где он читался как «крыло» за спиной.
        const dir = side ? (w.x < 0 ? -1 : 1) : 1;
        const ang = side ? (w.x < 0 ? Math.PI : 0) + (-0.5 + a * 1.1) * dir : -(v.ang ?? 0);
        this.takeSprite(this.texSlash, col, w.x, 1.25, w.z, sc, sc, ang, Math.min(0.8, fade * 1.2), si);
        if (a < 0.55) {
          this.takeSprite(this.texSlash, '#ffffff', w.x, 1.26, w.z, sc * 0.62, sc * 0.62, ang, (1 - a / 0.55) * 0.55, si);
        }
        continue;
      }

      if (v.type === 'cross') {
        const w = map(v.nx ?? 0.5, v.ny ?? 0.5);
        const sc = worldW * 0.23 * (0.7 + a * 0.75);
        this.takeSprite(this.texGlow, col, w.x, 1.3, w.z, sc * 1.1, sc * 1.1, 0, fade * 0.65, si);
        this.takeSprite(this.texCross, col, w.x, 1.31, w.z, sc, sc, 0, fade, si);
        continue;
      }

      if (v.type === 'lightning') {
        const w = map(v.nx ?? 0.5, v.ny ?? 0.5);
        const hgt = worldW * 0.46;
        this.takeSprite(this.texGlow, col, w.x, 1.2, w.z, worldW * 0.22, worldW * 0.14, 0, Math.min(1, fade * 1.2), si);
        this.takeSprite(this.texBolt, col, w.x, 1.35 + hgt * 0.25, w.z, hgt * 0.48, hgt, 0, Math.min(1, fade * 1.55), si);
        continue;
      }

      if (v.type === 'crest') {
        const w = map(v.nx ?? 0.5, v.ny ?? 0.5);
        const sc = worldW * 0.22 * (0.6 + a * 0.8);
        this.takeSprite(this.texGlow, col, w.x, 1.5, w.z, sc, sc, 0, fade * 0.9, si);
        continue;
      }

      // spark и всё прочее — маленькие светящиеся искры с ореолом.
      // Раньше ореол был 1.7×0.1 worldW = 0.73 world (52 px) при альфе 0.6 —
      // на крите три таких пятна сливались в жёлто-белую кляксу поверх
      // силуэтов. Теперь это колючая звёздочка ~30 px с узким ореолом.
      const w = map(v.nx ?? 0.5, v.ny ?? 0.5);
      const sc = worldW * (0.062 + a * 0.034);
      this.takeSprite(this.texGlow, col, w.x, 1.12 + a * 0.2, w.z, sc * 1.25, sc * 1.25, 0, Math.min(0.5, fade * 0.42), si);
      this.takeSprite(this.texSpark, col, w.x, 1.12 + a * 0.6, w.z, sc, sc, a * 2.2, Math.min(0.95, fade * 1.5), si);
    }

    // Снаряды: форма зависит от вида (роль стрелка) — 2D-паритет.
    // orb — цветной ореол + белое ядро; bolt — вытянутое ядро; arrow — длинный
    // цветной след + короткое белое жало.
    if (!lite) {
      for (const pr of projs) {
        if (si.n >= this.sprites.length) break;
        const w = map(pr.nx, pr.ny);
        const col = pr.color || '#ffffff';
        const kind = pr.kind ?? 'orb';
        // Направление следа в экранной плоскости: +x вправо, «вверх» — к -z.
        let rot = 0;
        if (kind !== 'orb' && pr.tx != null && pr.ty != null) {
          const w1 = map(pr.tx, pr.ty);
          rot = Math.atan2(-(w1.z - w.z), w1.x - w.x);
        }
        if (kind === 'arrow') {
          this.takeSprite(this.texGlow, col, w.x, 1.1, w.z, worldW * 0.25, worldW * 0.06, rot, 0.85, si);
          this.takeSprite(this.texGlow, '#ffffff', w.x, 1.11, w.z, worldW * 0.09, worldW * 0.03, rot, 1, si);
        } else if (kind === 'bolt') {
          this.takeSprite(this.texGlow, col, w.x, 1.1, w.z, worldW * 0.14, worldW * 0.1, rot, 0.9, si);
          this.takeSprite(this.texGlow, '#ffffff', w.x, 1.11, w.z, worldW * 0.12, worldW * 0.042, rot, 1, si);
        } else {
          this.takeSprite(this.texGlow, col, w.x, 1.1, w.z, worldW * 0.11, worldW * 0.11, 0, 0.9, si);
          this.takeSprite(this.texGlow, '#ffffff', w.x, 1.11, w.z, worldW * 0.05, worldW * 0.05, 0, 1, si);
        }
      }
    }

    for (; si.n < this.sprites.length; si.n++) this.sprites[si.n].sprite.visible = false;
    for (let i = ri; i < this.rings.length; i++) this.rings[i].mesh.visible = false;
    for (let i = bi; i < this.beams.length; i++) this.beams[i].mesh.visible = false;
  }

  dispose(): void {
    for (const s of this.sprites) {
      this.scene.remove(s.sprite);
      s.mat.dispose();
    }
    this.sprites = [];
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      r.mat.dispose();
      r.mesh.geometry.dispose();
    }
    this.rings = [];
    for (const b of this.beams) {
      this.scene.remove(b.mesh);
      b.mat.dispose();
    }
    this.beams = [];
    this.texGlow.dispose();
    this.texSlash.dispose();
    this.texSpark.dispose();
    this.texCross.dispose();
    this.texBolt.dispose();
    this.texBeam.dispose();
  }
}
