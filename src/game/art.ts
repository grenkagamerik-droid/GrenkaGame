import portraitAngelaUrl from '../assets/images/portrait_angela_1797071204664.webp';

import portraitKaedeUrl from '../assets/images/portrait_kaede.webp';
import { ASSET_SLOTS, HERO_DB } from './data';
import type { AssetSlotDef, PlayableHeroId, PortraitId, UnitId } from './types';

const LEGACY_ATLAS_IDS: PlayableHeroId[] = [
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

const GENERATED_HERO_PORTRAITS: Partial<Record<PlayableHeroId, string>> = {
  lumen: portraitAngelaUrl,
  kaede: portraitKaedeUrl,
};

/** Портреты-кропы из игровых спрайтов (public/assets/portraits/<id>.webp):
 *  единый стиль с боем для героев без отдельного арта. */
const SPRITE_PORTRAIT_IDS: PortraitId[] = [
  'kairo',
  'maltheon',
  'torn',
  'garvin',
  'erida',
  'aevira',
  'talia',
  'bramor',
  'ferren',
  'dorgal',
  'isolda',
  'kaine',
  'karsten',
  'owl',
  'mirel',
  'mirlo',
  'morveyn',
  'tide',
  'aurel',
  'vespera',
  'zaria',
  'lumen',
];

function spritePortraitUrls(): Partial<Record<PortraitId, string>> {
  const base = import.meta.env?.BASE_URL ?? '/';
  const out: Partial<Record<PortraitId, string>> = {};
  for (const id of SPRITE_PORTRAIT_IDS) out[id] = `${base}assets/portraits/${id}.webp`;
  return out;
}

export interface ArtBundle {
  ready: boolean;
  mapChapter1: string;
  scenes: string[];
  fields: (HTMLCanvasElement | HTMLImageElement)[];
  portraitCanvases: Partial<Record<PortraitId, HTMLCanvasElement>>;
  portraitUrls: Partial<Record<PortraitId, string>>;
}

class ArtManager {
  private db: IDBDatabase | null = null;
  private listeners = new Set<() => void>();
  public customImages: Record<string, HTMLImageElement> = {};
  public customDataUrls: Record<string, string> = {};
  private fallbackCache: Partial<Record<PortraitId, string>> = {};

  public bundle: ArtBundle = {
    ready: false,
    mapChapter1: '',
    scenes: [],
    fields: [],
    portraitCanvases: {},
    portraitUrls: { ...spritePortraitUrls(), ...GENERATED_HERO_PORTRAITS },
  };

  public subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  private loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  private sliceCanvas(
    img: HTMLImageElement,
    x: number,
    y: number,
    w: number,
    h: number,
    outW = w,
    outH = h
  ): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = outW;
    c.height = outH;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, x, y, w, h, 0, 0, outW, outH);
    }
    return c;
  }

  public async init(): Promise<void> {
    await Promise.allSettled([
      this.initIndexedDB(),
      this.loadBuiltInAtlases(),
      this.loadGeneratedPortraits(),
    ]);
    // Кропы из игровых спрайтов — поверх атласных плиток и сгенерированных
    // портретов: у героя с новым спрайтом портрет должен быть в том же стиле.
    await this.loadSpritePortraits();
    this.bundle.ready = true;
    this.emit();
  }

  private async loadSpritePortraits(): Promise<void> {
    const urls = spritePortraitUrls();
    await Promise.allSettled(
      Object.entries(urls).map(async ([id, url]) => {
        this.bundle.portraitUrls[id as PortraitId] = url!;
        try {
          const img = await this.loadImage(url!);
          this.bundle.portraitCanvases[id as PortraitId] = this.sliceCanvas(
            img,
            0,
            0,
            img.width,
            img.height,
            240,
            240
          );
        } catch {
          // файл кропа отсутствует — остаётся atlas/генерированный портрет
        }
      })
    );
  }

  private async loadGeneratedPortraits(): Promise<void> {
    const entries = Object.entries(GENERATED_HERO_PORTRAITS) as [PlayableHeroId, string][];
    await Promise.allSettled(
      entries.map(async ([id, url]) => {
        this.bundle.portraitUrls[id] = url;
        const img = await this.loadImage(url);
        const tile = this.sliceCanvas(img, 0, 0, img.width, img.height, 240, 240);
        this.bundle.portraitCanvases[id] = tile;
      })
    );
  }

  private async loadBuiltInAtlases(): Promise<void> {
    // BASE_URL учитывает подпапку деплоя (GitHub Pages отдаёт игру из /GrenkaGame/).
    const base = import.meta.env.BASE_URL;
    const [arenaImg, mainImg, landImg, seaImg] = await Promise.all([
      this.loadImage(`${base}assets/game/arena.webp`),
      this.loadImage(`${base}assets/game/mainArt.webp`),
      this.loadImage(`${base}assets/game/land.webp`),
      this.loadImage(`${base}assets/game/sea.webp`),
    ]);

    const mapCanvas = this.sliceCanvas(arenaImg, 0, 0, 898, arenaImg.height);
    const bridgeCanvas = this.sliceCanvas(arenaImg, 903, 0, 633, arenaImg.height);
    this.bundle.mapChapter1 = mapCanvas.toDataURL('image/webp', 0.92);

    const scenes: string[] = [];
    for (let i = 0; i < 4; i++) {
      const sc = this.sliceCanvas(landImg, 2 + (i % 2) * 627, 2 + Math.floor(i / 2) * 627, 623, 623);
      scenes.push(sc.toDataURL('image/webp', 0.92));
    }
    this.bundle.scenes = scenes;

    this.bundle.fields = [
      bridgeCanvas,
      this.sliceCanvas(seaImg, 1, 0, 509, 1024),
      this.sliceCanvas(seaImg, 514, 0, 506, 1024),
    ];

    // Keep exact 12-tile slicing order for mainArt.webp
    const portraitOrder: PortraitId[] = [...LEGACY_ATLAS_IDS, 'guardian', 'drake'];
    const n = 4;
    const size = mainImg.width / n;
    portraitOrder.forEach((id, k) => {
      const tile = this.sliceCanvas(
        mainImg,
        (k % n) * size + 3,
        Math.floor(k / n) * size + 3,
        size - 6,
        size - 6,
        240,
        240
      );
      this.bundle.portraitCanvases[id] = tile;
      this.bundle.portraitUrls[id] = tile.toDataURL('image/webp', 0.9);
    });

    (['tide', 'owl'] as const).forEach((id, i) => {
      const tile = this.sliceCanvas(seaImg, 1026, 2 + i * 510, 508, 505, 240, 240);
      this.bundle.portraitCanvases[id] = tile;
      this.bundle.portraitUrls[id] = tile.toDataURL('image/webp', 0.92);
    });
  }

  private async initIndexedDB(): Promise<void> {
    await new Promise<void>((res) => {
      try {
        const req = indexedDB.open('astraea_assets_v1', 1);
        req.onupgradeneeded = (e) => {
          const db = (e.target as IDBOpenDBRequest).result;
          if (!db.objectStoreNames.contains('assets')) {
            db.createObjectStore('assets', { keyPath: 'key' });
          }
        };
        req.onsuccess = (e) => {
          this.db = (e.target as IDBOpenDBRequest).result;
          res();
        };
        req.onerror = () => res();
      } catch {
        res();
      }
    });

    if (!this.db) return;
    const saved = await new Promise<{ key: string; dataUrl: string }[]>((res) => {
      try {
        const tx = this.db!.transaction('assets', 'readonly');
        const req = tx.objectStore('assets').getAll();
        req.onsuccess = () => res((req.result as { key: string; dataUrl: string }[]) || []);
        req.onerror = () => res([]);
      } catch {
        res([]);
      }
    });
    for (const rec of saved) {
      if (rec.dataUrl) {
        try {
          await this.registerCustom(rec.key, rec.dataUrl, false);
        } catch {
          // ignore broken entry
        }
      }
    }
  }

  public getPortraitSrc(id: PortraitId): string {
    if (this.customDataUrls[`portrait_${id}`]) return this.customDataUrls[`portrait_${id}`];
    if (this.bundle.portraitUrls[id]) return this.bundle.portraitUrls[id]!;
    if (this.fallbackCache[id]) return this.fallbackCache[id]!;

    const h = id === 'drake' ? HERO_DB.bramor : HERO_DB[id] || HERO_DB.bramor;
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 160;
    const ctx = c.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(80, 52, 8, 80, 80, 112);
      g.addColorStop(0, h.accent);
      g.addColorStop(0.55, h.color);
      g.addColorStop(1, '#0c1d28');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 160, 160);
      ctx.strokeStyle = 'rgba(255,246,200,0.35)';
      ctx.lineWidth = 3;
      ctx.strokeRect(8, 8, 144, 144);
      ctx.font = '56px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(id === 'drake' ? '🐉' : h.emblem, 80, 82);
    }
    const url = c.toDataURL('image/png');
    this.fallbackCache[id] = url;
    return url;
  }

  public getUnitPortraitImage(id: UnitId): HTMLImageElement | HTMLCanvasElement | undefined {
    return this.customImages[`portrait_${id}`] || this.bundle.portraitCanvases[id];
  }

  public getUnitSprite(id: UnitId): HTMLImageElement | undefined {
    return this.customImages[`sprite_${id}`];
  }

  /** Полноростовой спрайт героя для сцен-афиш: кастомный из хранилища или
   *  встроенный файл public/assets/sprites/<id>.webp. */
  public getSpriteSrc(id: PortraitId): string {
    if (this.customDataUrls[`sprite_${id}`]) return this.customDataUrls[`sprite_${id}`]!;
    const base = import.meta.env?.BASE_URL ?? '/';
    return `${base}assets/sprites/${id}.webp`;
  }

  public getArenaImage(chapterIdx: number): HTMLImageElement | HTMLCanvasElement | undefined {
    return this.customImages.arena_ember || this.bundle.fields[chapterIdx % Math.max(1, this.bundle.fields.length)] || this.bundle.fields[0];
  }

  public getCustomCount(): number {
    return Object.keys(this.customImages).length;
  }

  private stripWhiteBg(img: HTMLImageElement): string {
    try {
      const maxDim = 512;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0, w, h);
      const id = ctx.getImageData(0, 0, w, h);
      const d = id.data;

      const corners = [0, (w - 1) * 4, (h - 1) * w * 4, (w * h - 1) * 4];
      if (corners.some((idx) => d[idx + 3] < 200)) return c.toDataURL('image/png');
      const isWhite = (idx: number) => d[idx] > 234 && d[idx + 1] > 234 && d[idx + 2] > 234;
      if (!corners.some(isWhite)) return c.toDataURL('image/png');

      const visited = new Uint8Array(w * h);
      const queue: number[] = [];
      const push = (x: number, y: number) => {
        const p = y * w + x;
        if (visited[p]) return;
        const idx = p * 4;
        if (d[idx] > 228 && d[idx + 1] > 228 && d[idx + 2] > 228) {
          visited[p] = 1;
          queue.push(x, y);
        }
      };
      push(0, 0);
      push(w - 1, 0);
      push(0, h - 1);
      push(w - 1, h - 1);

      let head = 0;
      while (head < queue.length) {
        const x = queue[head++];
        const y = queue[head++];
        d[(y * w + x) * 4 + 3] = 0;
        if (x > 0) push(x - 1, y);
        if (x < w - 1) push(x + 1, y);
        if (y > 0) push(x, y - 1);
        if (y < h - 1) push(x, y + 1);
      }

      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const p = y * w + x;
          if (visited[p]) continue;
          if (visited[p - 1] || visited[p + 1] || visited[p - w] || visited[p + w]) {
            const idx = p * 4;
            const lum = (d[idx] + d[idx + 1] + d[idx + 2]) / 3;
            if (lum > 200) d[idx + 3] = Math.round(d[idx + 3] * 0.45);
          }
        }
      }
      ctx.putImageData(id, 0, 0);
      return c.toDataURL('image/png');
    } catch {
      return img.src;
    }
  }

  private async saveToDB(key: string, dataUrl: string): Promise<void> {
    if (!this.db) return;
    await new Promise<void>((res) => {
      try {
        const tx = this.db!.transaction('assets', 'readwrite');
        tx.objectStore('assets').put({ key, dataUrl });
        tx.oncomplete = () => res();
        tx.onerror = () => res();
      } catch {
        res();
      }
    });
  }

  private async registerCustom(key: string, dataUrl: string, persist: boolean): Promise<void> {
    const img = await this.loadImage(dataUrl);
    this.customImages[key] = img;
    this.customDataUrls[key] = dataUrl;
    if (persist) await this.saveToDB(key, dataUrl);
  }

  public async uploadFileToSlot(file: File, slot: AssetSlotDef, stripWhite: boolean): Promise<void> {
    const rawUrl = await new Promise<string>((res) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.readAsDataURL(file);
    });
    const img = await this.loadImage(rawUrl);
    let finalUrl = rawUrl;
    if (stripWhite && (slot.cat === 'sprite' || slot.cat === 'ui')) {
      finalUrl = this.stripWhiteBg(img);
    } else if (slot.cat === 'bg' || slot.cat === 'portrait') {
      const maxD = slot.cat === 'bg' ? 1080 : 320;
      const sc = Math.min(1, maxD / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * sc);
      c.height = Math.round(img.height * sc);
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
      finalUrl = c.toDataURL('image/jpeg', 0.86);
    }
    await this.registerCustom(slot.key, finalUrl, true);
    this.emit();
  }

  public matchFileToSlot(filename: string): AssetSlotDef | null {
    const n = filename.toLowerCase();
    for (const s of ASSET_SLOTS) {
      if (n.includes(s.key)) return s;
    }
    const isPort = n.includes('portrait') || n.includes('port') || n.includes('ava');
    const isSpr = n.includes('sprite') || n.includes('spr') || n.includes('body');
    for (const s of ASSET_SLOTS) {
      if (s.kw.some((k) => n.includes(k))) {
        if (s.cat === 'portrait' && isSpr) continue;
        if (s.cat === 'sprite' && isPort) continue;
        return s;
      }
    }
    return null;
  }

  public async massUpload(files: FileList, stripWhite: boolean): Promise<number> {
    let count = 0;
    for (const f of Array.from(files)) {
      const slot = this.matchFileToSlot(f.name);
      if (slot) {
        await this.uploadFileToSlot(f, slot, stripWhite);
        count++;
      }
    }
    this.emit();
    return count;
  }

  public async resetCustomAssets(): Promise<void> {
    if (this.db) {
      await new Promise<void>((res) => {
        try {
          const tx = this.db!.transaction('assets', 'readwrite');
          tx.objectStore('assets').clear();
          tx.oncomplete = () => res();
          tx.onerror = () => res();
        } catch {
          res();
        }
      });
    }
    this.customImages = {};
    this.customDataUrls = {};
    this.emit();
  }
}

export const ArtStore = new ArtManager();
