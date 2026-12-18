/**
 * Three.js 3D-арена для боя.
 *
 * Слой только ЧИТАЕТ состояние симуляции (getRenderState из CombatEngine)
 * и рисует его в WebGL: перспективный пол, тени, billboard-спрайты юнитов,
 * партиклы и VFX в мировых координатах. Симуляция не затрагивается.
 *
 * При отсутствии WebGL / в lite-режиме слой отдаёт false — вызывающий код
 * остаётся на Canvas 2D.
 */
import * as THREE from 'three';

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

export interface Arena3DRenderState {
  w: number;
  h: number;
  format: number;
  lite: boolean;
  shake: number;
  units: Arena3DUnit[];
}

export interface Arena3DOptions {
  /** Текстура арены (фон главы). */
  arenaTexture?: HTMLImageElement | HTMLCanvasElement | null;
  /** Колбэк получения спрайта юнита (может вернуть undefined). */
  getSprite: (id: string) => HTMLImageElement | HTMLCanvasElement | undefined;
}

const ARENA_W = 20;
const ARENA_D = 13;

interface UnitNode {
  sprite: THREE.Sprite;
  shadow: THREE.Mesh;
  aura: THREE.Mesh;
  lastId: string;
  lastSpriteSrc: HTMLImageElement | HTMLCanvasElement | undefined;
}

/**
 * 3D-сцена арены. Создаётся один раз на бой, обновляется каждый кадр.
 */
export class Arena3D {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private nodes = new Map<string, UnitNode>();
  private ground: THREE.Mesh;
  private floorMaterial: THREE.MeshStandardMaterial;
  private dust: THREE.Points;
  private dustData: Float32Array;
  private dustSpeed: Float32Array;
  private foreground: THREE.Mesh;
  private elapsed = 0;
  private canvasW = 420;
  private canvasH = 760;

  private constructor(canvas: HTMLCanvasElement, opts: Arena3DOptions) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#0a1b24', 16, 34);

    // Камера: наклонный взгляд сзади-сверху, как в тактических баттлерах
    this.camera = new THREE.PerspectiveCamera(42, 420 / 760, 0.1, 120);
    this.camera.position.set(0, 7.6, 13.2);
    this.camera.lookAt(0, 1.1, -0.6);

    // --- Свет ---
    const hemi = new THREE.HemisphereLight('#bfe4ff', '#24303a', 1.05);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight('#ffe6b8', 2.1);
    key.position.set(-7, 14, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -13;
    key.shadow.camera.right = 13;
    key.shadow.camera.top = 11;
    key.shadow.camera.bottom = -11;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 40;
    key.shadow.bias = -0.0009;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight('#6fc8ff', 1.15);
    rim.position.set(9, 7, -9);
    this.scene.add(rim);

    // --- Пол арены ---
    const tex = this.makeFloorTexture(opts.arenaTexture ?? null);
    this.floorMaterial = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.72,
      metalness: 0.16,
      side: THREE.DoubleSide,
    });
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(ARENA_W, ARENA_D), this.floorMaterial);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);

    // Рамка арены (светящийся бортик)
    const borderGeo = new THREE.RingGeometry(0, 1, 4);
    borderGeo.dispose();
    const pylonGeo = new THREE.CylinderGeometry(0.16, 0.24, 1.5, 6);
    const pylonMat = new THREE.MeshStandardMaterial({
      color: '#caa96b',
      emissive: '#7a5c23',
      emissiveIntensity: 0.9,
      roughness: 0.4,
      metalness: 0.7,
    });
    for (const [x, z] of [
      [-ARENA_W / 2 + 0.5, ARENA_D / 2 - 0.5],
      [ARENA_W / 2 - 0.5, ARENA_D / 2 - 0.5],
      [-ARENA_W / 2 + 0.5, -ARENA_D / 2 + 0.5],
      [ARENA_W / 2 - 0.5, -ARENA_D / 2 + 0.5],
    ]) {
      const pylon = new THREE.Mesh(pylonGeo, pylonMat);
      pylon.position.set(x, 0.75, z);
      pylon.castShadow = true;
      this.scene.add(pylon);
      const cap = new THREE.PointLight('#ffd58a', 6, 7, 2);
      cap.position.set(x, 1.7, z);
      this.scene.add(cap);
    }

    // --- Пыль в воздухе ---
    const dustCount = 160;
    this.dustData = new Float32Array(dustCount * 3);
    this.dustSpeed = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i++) {
      this.dustData[i * 3] = (Math.random() - 0.5) * ARENA_W * 1.1;
      this.dustData[i * 3 + 1] = Math.random() * 6;
      this.dustData[i * 3 + 2] = (Math.random() - 0.5) * ARENA_D * 1.1;
      this.dustSpeed[i] = 0.12 + Math.random() * 0.35;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustData, 3));
    const dustMat = new THREE.PointsMaterial({
      color: '#ffe9c4',
      size: 0.09,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dust = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.dust);

    // --- Передний план (тёмная виньетка-подставка) ---
    const fgGeo = new THREE.PlaneGeometry(ARENA_W * 2.4, 6);
    const fgMat = new THREE.MeshBasicMaterial({
      color: '#050d12',
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    this.foreground = new THREE.Mesh(fgGeo, fgMat);
    this.foreground.position.set(0, 0.4, ARENA_D / 2 + 3.4);
    this.foreground.rotation.x = -0.24;
    this.scene.add(this.foreground);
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

  /** Фон арены -> текстура пола с сеткой и виньеткой. */
  private makeFloorTexture(src: HTMLImageElement | HTMLCanvasElement | null): THREE.Texture {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = Math.round((size * ARENA_D) / ARENA_W);
    const ctx = c.getContext('2d')!;

    if (src) {
      const iw = src instanceof HTMLImageElement ? src.naturalWidth || src.width : src.width;
      const ih = src instanceof HTMLImageElement ? src.naturalHeight || src.height : src.height;
      const scale = Math.max(c.width / iw, c.height / ih);
      ctx.drawImage(src, (c.width - iw * scale) / 2, (c.height - ih * scale) / 2, iw * scale, ih * scale);
      // затемняем фон, чтобы юниты читались
      ctx.fillStyle = 'rgba(6, 20, 28, 0.42)';
      ctx.fillRect(0, 0, c.width, c.height);
    } else {
      const g = ctx.createRadialGradient(c.width / 2, c.height / 2, 20, c.width / 2, c.height / 2, c.width * 0.7);
      g.addColorStop(0, '#22404d');
      g.addColorStop(1, '#0a1820');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, c.width, c.height);
    }

    // Сетка боевого поля
    ctx.strokeStyle = 'rgba(201, 168, 107, 0.14)';
    ctx.lineWidth = 1;
    const cell = c.width / 6;
    for (let x = cell; x < c.width; x += cell) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, c.height);
      ctx.stroke();
    }
    for (let y = cell; y < c.height; y += cell) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(c.width, y);
      ctx.stroke();
    }

    // Центральный круг
    ctx.strokeStyle = 'rgba(243, 202, 114, 0.24)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(c.width / 2, c.height / 2, c.width * 0.19, c.height * 0.2, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Виньетка
    const vig = ctx.createRadialGradient(c.width / 2, c.height / 2, c.width * 0.2, c.width / 2, c.height / 2, c.width * 0.66);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, c.width, c.height);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  /** Обновляет текстуру пола при смене главы. */
  setArenaTexture(src: HTMLImageElement | HTMLCanvasElement | null) {
    this.floorMaterial.map?.dispose();
    this.floorMaterial.map = this.makeFloorTexture(src);
    this.floorMaterial.needsUpdate = true;
  }

  resize(w: number, h: number) {
    this.canvasW = Math.max(200, w);
    this.canvasH = Math.max(280, h);
    this.renderer.setSize(this.canvasW, this.canvasH, false);
    this.camera.aspect = this.canvasW / this.canvasH;
    // На широких экранах поднимаем камеру, на узких — отодвигаем
    if (this.camera.aspect > 0.75) {
      this.camera.position.set(0, 8.4, 14.6);
    } else {
      this.camera.position.set(0, 7.6, 13.2);
    }
    this.camera.updateProjectionMatrix();
  }

  /** Нормализованные экранные координаты -> мировые на плоскости пола. */
  private toWorld(nx: number, ny: number) {
    // ny 0.3..0.7 (экран) -> z -5..5 (мир), nx -> x
    const x = (nx - 0.5) * ARENA_W * 0.86;
    const z = (ny - 0.5) * ARENA_D * 0.92;
    return { x, z };
  }

  private makeNode(u: Arena3DUnit, spriteSrc: HTMLImageElement | HTMLCanvasElement | undefined): UnitNode {
    const sprites = spriteSrc as HTMLImageElement | undefined;
    const tex = new THREE.Texture(sprites ?? undefined);
    // Для canvas/HTMLImageElement строим текстуру из источника
    let texture: THREE.Texture;
    if (spriteSrc instanceof HTMLCanvasElement) {
      texture = new THREE.CanvasTexture(spriteSrc);
    } else if (spriteSrc instanceof HTMLImageElement) {
      texture = new THREE.Texture(spriteSrc);
    } else {
      // Нет спрайта — заглушка-портрет не нужна, рисуем цветной силуэт
      texture = new THREE.Texture();
    }
    tex.dispose();
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;

    const mat = new THREE.SpriteMaterial({
      map: spriteSrc ? texture : null,
      color: spriteSrc ? '#ffffff' : u.team === 'ally' ? '#63eaff' : '#ff6178',
      transparent: true,
      depthWrite: false,
      alphaTest: 0.06,
      fog: true,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.center.set(0.5, 0.02);
    this.scene.add(sprite);

    const shadowGeo = new THREE.CircleGeometry(0.72, 20);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#000000',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.015;
    this.scene.add(shadow);

    const auraMat = new THREE.MeshBasicMaterial({
      color: u.team === 'ally' ? '#38bdf8' : '#f43f5e',
      transparent: true,
      opacity: 0.6,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const aura = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 28), auraMat);
    aura.rotation.x = -Math.PI / 2;
    aura.position.y = 0.03;
    this.scene.add(aura);

    return { sprite, shadow, aura, lastId: u.id, lastSpriteSrc: spriteSrc };
  }

  private disposeNode(node: UnitNode) {
    this.scene.remove(node.sprite);
    this.scene.remove(node.shadow);
    this.scene.remove(node.aura);
    const m = node.sprite.material as THREE.SpriteMaterial;
    m.map?.dispose();
    m.dispose();
    node.sprite.geometry?.dispose();
    (node.shadow.material as THREE.Material).dispose();
    node.shadow.geometry.dispose();
    (node.aura.material as THREE.Material).dispose();
    node.aura.geometry.dispose();
  }

  /** Кадр. state — снимок из движка. */
  render(state: Arena3DRenderState, dt: number, opts: Arena3DOptions) {
    this.elapsed += dt;
    const t = this.elapsed;

    const seen = new Set<string>();
    for (const u of state.units) {
      seen.add(u.uid);
      let node = this.nodes.get(u.uid);
      const spriteSrc = opts.getSprite(u.id);
      if (!node || node.lastId !== u.id || node.lastSpriteSrc !== spriteSrc) {
        if (node) this.disposeNode(node);
        node = this.makeNode(u, spriteSrc);
        this.nodes.set(u.uid, node);
      }

      const { x, z } = this.toWorld(u.nx, u.ny);
      const isBoss = u.isBoss;
      const scale = (isBoss ? 1.7 : state.format === 5 ? 0.94 : 1.12);

      // Одушевление: покачивание, выпад, прыжок от poly
      let bob = 0;
      let lean = u.hitTilt * 0.35;
      let sq = 1;
      if (u.alive) {
        if (u.moving) {
          bob = Math.abs(Math.sin(t * 11 + u.nx * 9)) * 0.26;
        } else if (u.levitate) {
          bob = 0.16 + Math.sin(t * 3.4 + u.nx * 6) * 0.16;
        } else {
          const br = Math.sin(t * 3.2 + u.nx * 7);
          bob = br * 0.045;
          sq = 1 + br * 0.02;
        }
        if (u.atkPhase > 0) {
          const ap = 1 - u.atkPhase / 0.3;
          lean += (ap < 0.35 ? -0.14 : 0.24) * u.facing;
        }
        if (u.polyTimer > 0) {
          bob += Math.abs(Math.sin(t * 12)) * 0.5;
        }
      }

      const baseY = 0.04 + u.z / 240 + bob;
      const spriteH = 2.55 * scale * sq;
      node.sprite.scale.set(spriteH * 0.78, spriteH, 1);
      node.sprite.position.set(x + u.lungeX / 260, baseY + spriteH * 0.5, z + u.lungeY / 260);
      node.sprite.material.rotation = -lean;
      const mat = node.sprite.material as THREE.SpriteMaterial;

      if (!u.alive) {
        mat.opacity = 0.0;
        node.shadow.visible = false;
        node.aura.visible = false;
        continue;
      }
      node.shadow.visible = true;
      node.aura.visible = true;

      const sc = Math.max(0.4, 1 - u.z / 200);
      node.shadow.scale.set(scale * sc, scale * sc, 1);
      node.shadow.position.set(x + u.lungeX / 260, 0.015, z + u.lungeY / 260);
      (node.shadow.material as THREE.MeshBasicMaterial).opacity = 0.4 * sc;

      node.aura.position.set(x + u.lungeX / 260, 0.03, z + u.lungeY / 260);
      node.aura.scale.setScalar(scale * (1 + Math.sin(t * 4 + u.nx * 5) * 0.05));
      const auraMat = node.aura.material as THREE.MeshBasicMaterial;
      auraMat.opacity = u.stunTimer > 0 ? 0.85 : u.shield > 0 ? 0.75 : 0.4;

      // Вспышка при попадании
      mat.opacity = u.hitFlash > 0 ? 0.99 : 1;
      mat.color.setStyle(u.hitFlash > 0 ? '#ffd0d0' : u.stunTimer > 0 ? '#ffe9a3' : '#ffffff');
    }

    // Убираем узлы умерших/ушедших юнитов
    for (const [uid, node] of this.nodes) {
      if (!seen.has(uid)) {
        this.disposeNode(node);
        this.nodes.delete(uid);
      }
    }

    // Пыль
    for (let i = 0; i < this.dustSpeed.length; i++) {
      const idx = i * 3;
      this.dustData[idx + 1] += this.dustSpeed[i] * dt;
      if (this.dustData[idx + 1] > 6.5) {
        this.dustData[idx + 1] = 0;
        this.dustData[idx] = (Math.random() - 0.5) * ARENA_W * 1.1;
        this.dustData[idx + 2] = (Math.random() - 0.5) * ARENA_D * 1.1;
      }
    }
    (this.dust.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

    // Тряска камеры
    if (state.shake > 0.4) {
      const s = state.shake * 0.012;
      this.camera.position.x = (Math.random() - 0.5) * s;
      this.camera.position.y = 7.6 + (Math.random() - 0.5) * s;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    for (const node of this.nodes.values()) this.disposeNode(node);
    this.nodes.clear();
    this.floorMaterial.map?.dispose();
    this.floorMaterial.dispose();
    this.ground.geometry.dispose();
    this.dust.geometry.dispose();
    (this.dust.material as THREE.Material).dispose();
    this.foreground.geometry.dispose();
    (this.foreground.material as THREE.Material).dispose();
    this.renderer.dispose();
  }
}
