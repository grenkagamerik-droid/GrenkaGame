/**
 * 2D-спрайты героев (canvas 2D): чиби-фигурка для боя — голова-портрет
 * (вся голова с причёской, а не лупа на нос) + процедурное тело/оружие/доспех
 * по роли. Стиль — «наклейка»: тёмный тонированный контур (не чёрный), мягкие
 * градиенты, cel-тени, блики, командный акцент только на поясе/отделке.
 *
 * Тайл рисуется один раз и кэшируется по (герой, команда, босс, lite, пробуждение);
 * в бою это один drawImage.
 */
import type { HeroConfig } from './types';

export const HERO_TILE_W = 192;
export const HERO_TILE_H = 232;
/** Опорная точка тайла по вертикали: здесь «стоят ноги» юнита (доля высоты). */
export const HERO_TILE_FOOT = 222 / HERO_TILE_H;

export interface HeroTileInput {
  /** Ключ кэша (обычно `${heroId}|${team}`). */
  key: string;
  face: CanvasImageSource;
  color: string;
  accent: string;
  role: string;
  team: 'ally' | 'enemy';
  isBoss: boolean;
  emblem?: string;
  lite?: boolean;
  /** Ступень пробуждения (0..3): золотое сияние и звёзды над головой. */
  awakened?: number;
}

// ── Цветовые утилиты ────────────────────────────────────────────────────────

function clamp255(v: number) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function parseHex(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [90, 120, 150];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => clamp255(v).toString(16).padStart(2, '0')).join('')}`;
}

function shade(hex: string, k: number): string {
  const [r, g, b] = parseHex(hex);
  if (k >= 0) return toHex(r + (255 - r) * k, g + (255 - g) * k, b + (255 - b) * k);
  const d = 1 + k;
  return toHex(r * d, g * d, b * d);
}

function mix(a: string, b: string, t: number): string {
  const A = parseHex(a);
  const B = parseHex(b);
  return toHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
}

function rgba(hex: string, a: number): string {
  const [r, gg, b] = parseHex(hex);
  return `rgba(${r},${gg},${b},${a})`;
}

// ── Геометрические хелперы ──────────────────────────────────────────────────

function roundRectPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.lineTo(x + w - rr, y);
  g.arcTo(x + w, y, x + w, y + rr, rr);
  g.lineTo(x + w, y + h - rr);
  g.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  g.lineTo(x + rr, y + h);
  g.arcTo(x, y + h, x, y + h - rr, rr);
  g.lineTo(x, y + rr);
  g.arcTo(x, y, x + rr, y, rr);
  g.closePath();
}

function strokePath(g: CanvasRenderingContext2D, fill: string | CanvasGradient, ink: string, lw: number) {
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = lw;
  g.strokeStyle = ink;
  g.lineJoin = 'round';
  g.stroke();
}

function srcDims(src: CanvasImageSource): { w: number; h: number } {
  if (src instanceof HTMLImageElement) {
    return { w: src.naturalWidth || src.width || 1, h: src.naturalHeight || src.height || 1 };
  }
  const anySrc = src as { width?: number; height?: number; videoWidth?: number; videoHeight?: number };
  return { w: anySrc.videoWidth || anySrc.width || 1, h: anySrc.videoHeight || anySrc.height || 1 };
}

/** Средний цвет портрета в точке (fx, fy) — доля кадра; кэш на объект-картинку. */
const sampleCache = new WeakMap<object, Map<string, string>>();
function sampleColor(face: CanvasImageSource, fx: number, fy: number, key: string, fallback: string): string {
  try {
    const obj = face as unknown as object;
    let map = sampleCache.get(obj);
    if (!map) {
      map = new Map();
      sampleCache.set(obj, map);
    }
    const hit = map.get(key);
    if (hit) return hit;
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const cg = c.getContext('2d');
    if (!cg) return fallback;
    cg.drawImage(face, 0, 0, 32, 32);
    const cx = Math.max(1, Math.min(30, Math.round(fx * 32)));
    const cy = Math.max(1, Math.min(30, Math.round(fy * 32)));
    const d = cg.getImageData(cx - 1, cy - 1, 3, 3).data;
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 40) continue;
      r += d[i];
      g += d[i + 1];
      b += d[i + 2];
      n++;
    }
    const out = n > 0 ? toHex(r / n, g / n, b / n) : fallback;
    map.set(key, out);
    return out;
  } catch {
    return fallback;
  }
}

// ── Оружие ──────────────────────────────────────────────────────────────────

function drawSword(
  g: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  len: number,
  angle: number,
  blade: string,
  hilt: string,
  ink: string,
  lite: boolean
) {
  g.save();
  g.translate(hx, hy);
  g.rotate(angle);
  g.beginPath();
  g.moveTo(-8, 0);
  g.lineTo(-8, -len);
  g.lineTo(0, -len - 18);
  g.lineTo(8, -len);
  g.lineTo(8, 0);
  g.closePath();
  const bg = g.createLinearGradient(-8, 0, 8, 0);
  bg.addColorStop(0, shade(blade, -0.1));
  bg.addColorStop(0.42, '#ffffff');
  bg.addColorStop(0.6, blade);
  bg.addColorStop(1, shade(blade, -0.35));
  strokePath(g, bg, ink, 3.6);
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(-2, -8);
  g.lineTo(-2, -len + 4);
  g.stroke();
  roundRectPath(g, -16, -6, 32, 10, 5);
  const hg = g.createLinearGradient(-16, -6, 16, 4);
  hg.addColorStop(0, shade(hilt, 0.45));
  hg.addColorStop(0.5, hilt);
  hg.addColorStop(1, shade(hilt, -0.4));
  strokePath(g, hg, ink, 3.4);
  roundRectPath(g, -4.5, 3, 9, 19, 3);
  strokePath(g, '#4a3222', ink, 3);
  if (!lite) {
    g.beginPath();
    g.arc(0, 25, 6, 0, Math.PI * 2);
    strokePath(g, hilt, ink, 3);
  }
  g.restore();
}

function drawDagger(
  g: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  len: number,
  angle: number,
  blade: string,
  hilt: string,
  ink: string
) {
  g.save();
  g.translate(hx, hy);
  g.rotate(angle);
  g.beginPath();
  g.moveTo(-6, 0);
  g.lineTo(-6, -len);
  g.lineTo(0, -len - 14);
  g.lineTo(6, -len);
  g.lineTo(6, 0);
  g.closePath();
  const bg = g.createLinearGradient(-6, 0, 6, 0);
  bg.addColorStop(0, shade(blade, -0.05));
  bg.addColorStop(0.45, '#ffffff');
  bg.addColorStop(1, shade(blade, -0.35));
  strokePath(g, bg, ink, 3.4);
  roundRectPath(g, -10, -4, 20, 7, 3);
  strokePath(g, hilt, ink, 3.2);
  roundRectPath(g, -3, 3, 6, 14, 2.5);
  strokePath(g, '#3a2a1e', ink, 2.8);
  g.restore();
}

function drawStaff(
  g: CanvasRenderingContext2D,
  x: number,
  top: number,
  bottom: number,
  shaft: string,
  orb: string,
  ink: string,
  lite: boolean
) {
  g.save();
  roundRectPath(g, x - 4.5, top + 16, 9, bottom - top - 16, 4.5);
  const sg = g.createLinearGradient(x - 4.5, 0, x + 4.5, 0);
  sg.addColorStop(0, shade(shaft, 0.35));
  sg.addColorStop(0.5, shaft);
  sg.addColorStop(1, shade(shaft, -0.35));
  strokePath(g, sg, ink, 3.4);
  if (!lite) {
    g.save();
    g.shadowColor = orb;
    g.shadowBlur = 20;
    g.beginPath();
    g.arc(x, top, 16, 0, Math.PI * 2);
    g.fillStyle = orb;
    g.fill();
    g.restore();
  }
  g.beginPath();
  g.arc(x, top, 15, 0, Math.PI * 2);
  const og = g.createRadialGradient(x - 5, top - 7, 1, x, top, 16);
  og.addColorStop(0, '#ffffff');
  og.addColorStop(0.4, shade(orb, 0.3));
  og.addColorStop(1, shade(orb, -0.3));
  strokePath(g, og, ink, 3.6);
  roundRectPath(g, x - 10, top + 11, 20, 9, 4.5);
  strokePath(g, shade(shaft, 0.25), ink, 3.2);
  g.restore();
}

function drawBow(g: CanvasRenderingContext2D, x: number, cy: number, span: number, accent: string, ink: string) {
  g.save();
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, cy - span);
  g.quadraticCurveTo(x + 46, cy, x, cy + span);
  g.lineWidth = 12;
  g.strokeStyle = ink;
  g.stroke();
  g.lineWidth = 7;
  const bg = g.createLinearGradient(x, cy - span, x + 46, cy);
  bg.addColorStop(0, shade(accent, 0.35));
  bg.addColorStop(1, accent);
  g.strokeStyle = bg;
  g.stroke();
  g.beginPath();
  g.moveTo(x, cy - span);
  g.lineTo(x, cy + span);
  g.lineWidth = 2;
  g.strokeStyle = 'rgba(255,255,255,0.82)';
  g.stroke();
  for (const s of [-1, 1]) {
    g.beginPath();
    g.arc(x, cy + s * span, 5.5, 0, Math.PI * 2);
    strokePath(g, shade(accent, 0.3), ink, 3);
  }
  g.restore();
}

function drawShield(
  g: CanvasRenderingContext2D,
  x: number,
  cy: number,
  w: number,
  h: number,
  accent: string,
  ink: string,
  emblem: string,
  lite: boolean
) {
  g.save();
  g.beginPath();
  g.moveTo(x - w / 2, cy - h / 2);
  g.lineTo(x + w / 2, cy - h / 2);
  g.lineTo(x + w / 2, cy + h * 0.1);
  g.quadraticCurveTo(x + w / 2, cy + h / 2, x, cy + h / 2 + 11);
  g.quadraticCurveTo(x - w / 2, cy + h / 2, x - w / 2, cy + h * 0.1);
  g.closePath();
  const sg = g.createLinearGradient(x - w / 2, cy - h / 2, x + w / 2, cy + h / 2);
  sg.addColorStop(0, shade(accent, 0.45));
  sg.addColorStop(0.5, accent);
  sg.addColorStop(1, shade(accent, -0.4));
  strokePath(g, sg, ink, 4);
  g.beginPath();
  g.moveTo(x - w / 2 + 7, cy - h / 2 + 6);
  g.lineTo(x + w / 2 - 7, cy - h / 2 + 6);
  g.lineTo(x + w / 2 - 7, cy + h * 0.08);
  g.quadraticCurveTo(x + w / 2 - 8, cy + h / 2 - 8, x, cy + h / 2 - 2);
  g.quadraticCurveTo(x - w / 2 + 8, cy + h / 2 - 8, x - w / 2 + 7, cy + h * 0.08);
  g.closePath();
  g.strokeStyle = 'rgba(255,245,214,0.7)';
  g.lineWidth = 2.4;
  g.stroke();
  if (!lite) {
    g.fillStyle = 'rgba(255, 246, 214, 0.96)';
    g.font = `${Math.round(w * 0.42)}px serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(emblem || '✦', x, cy + 1);
  }
  g.restore();
}

// ── Голова: портрет целиком, а не лупа на нос ───────────────────────────────

function drawHeadPortrait(g: CanvasRenderingContext2D, face: CanvasImageSource, hx: number, hy: number, hr: number) {
  const fdim = srcDims(face);
  const fmin = Math.min(fdim.w, fdim.h) || 1;
  // Крупные портреты (1024): голова ~45% кадра, центр (0.49, 0.45).
  // Тайлы атласа (240): голова ~65% кадра, центр (0.53, 0.42).
  const big = fmin >= 600;
  const zoom = big ? 1.6 : 1.16;
  const fx = big ? 0.49 : 0.53;
  const fy = big ? 0.45 : 0.42;
  const scale = (hr * 2 * zoom) / fmin;
  const dw = fdim.w * scale;
  const dh = fdim.h * scale;
  g.drawImage(face, hx - fx * dw, hy - fy * dh, dw, dh);
}

type RoleKey = 'tank' | 'fighter' | 'ranged' | 'assassin' | 'mage' | 'support' | 'boss';

function roleOf(role: string, isBoss: boolean): RoleKey {
  if (isBoss) return 'boss';
  switch (role) {
    case 'Танк':
      return 'tank';
    case 'Боец':
      return 'fighter';
    case 'Стрелок':
      return 'ranged';
    case 'Убийца':
      return 'assassin';
    case 'Маг':
      return 'mage';
    case 'Поддержка':
      return 'support';
    default:
      return 'fighter';
  }
}

/**
 * Рисует чиби-героя в тайл 192×232 (ноги на y=222, голова — портрет в круге
 * r=51 с причёской, телом чиби и оружием по роли).
 */
export function drawHeroTile(g: CanvasRenderingContext2D, input: HeroTileInput) {
  const W = HERO_TILE_W;
  const H = HERO_TILE_H;
  const cx = 96;
  const { color, accent, lite } = input;
  const role = roleOf(input.role, input.isBoss);
  const isMage = role === 'mage';
  const isRanged = role === 'ranged';
  const isAssassin = role === 'assassin';
  const isTank = role === 'tank';
  const isFighter = role === 'fighter';
  const isSupport = role === 'support';
  const isBoss = role === 'boss';
  const aw = Math.max(0, Math.min(3, Math.floor(input.awakened ?? 0)));

  const light = shade(color, 0.38);
  const dark = shade(color, -0.4);
  const deep = mix(color, '#0a1024', 0.66);
  const ink = mix(color, '#0c1226', 0.84);
  const trimLight = shade(accent, 0.42);
  const trimDark = shade(accent, -0.36);
  const skin = mix('#ffd9b8', color, 0.08);

  g.clearRect(0, 0, W, H);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.lineJoin = 'round';
  g.lineCap = 'round';

  const headX = cx;
  const headY = 84;
  const headR = 51;

  // ── 1. Пробуждение: тёплое сияние за спиной ────────────────────────────
  if (aw > 0 && !lite) {
    const gl = g.createRadialGradient(cx, 126, 14, cx, 126, 118);
    gl.addColorStop(0, `rgba(253, 224, 71, ${0.3 + aw * 0.07})`);
    gl.addColorStop(0.55, 'rgba(251, 191, 36, 0.14)');
    gl.addColorStop(1, 'rgba(251, 191, 36, 0)');
    g.fillStyle = gl;
    g.fillRect(0, 0, W, H);
  }

  // ── 2. Причёска (пряди за головой) ─────────────────────────────────────
  // Цвет берём из верхней части портрета (там волосы), слегка подмешивая цвет героя.
  const faceDims = srcDims(input.face);
  const bigFace = Math.min(faceDims.w, faceDims.h) >= 600;
  const hairRaw = sampleColor(input.face, bigFace ? 0.49 : 0.53, bigFace ? 0.17 : 0.12, 'hair', light);
  const hair = mix(hairRaw, color, 0.22);
  const hairLight = shade(hair, 0.3);
  const hairDark = shade(hair, -0.35);
  {
    const tufts: [number, number, number, number, number][] = [
      [headX - headR * 0.62, headY - headR * 0.74, 22, 15, -0.55],
      [headX + 2, headY - headR * 0.98, 25, 17, 0.05],
      [headX + headR * 0.64, headY - headR * 0.72, 21, 14, 0.6],
    ];
    for (const [tx, ty, rx, ry, rot] of tufts) {
      g.save();
      g.translate(tx, ty);
      g.rotate(rot);
      g.beginPath();
      g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      const hg = g.createLinearGradient(-rx, -ry, rx, ry);
      hg.addColorStop(0, hairLight);
      hg.addColorStop(0.55, hair);
      hg.addColorStop(1, hairDark);
      strokePath(g, hg, ink, 4);
      g.restore();
    }
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(headX + s * headR * 0.98, headY - headR * 0.1);
      g.quadraticCurveTo(headX + s * (headR + 15), headY + headR * 0.55, headX + s * headR * 0.7, headY + headR * 0.92);
      g.quadraticCurveTo(headX + s * headR * 0.92, headY + headR * 0.45, headX + s * headR * 0.72, headY - headR * 0.05);
      g.closePath();
      strokePath(g, s < 0 ? hair : hairDark, ink, 3.6);
    }
  }

  // ── 3. Плащ ─────────────────────────────────────────────────────────────
  if (isTank || isMage || isBoss || isFighter || isSupport) {
    const capeW = isBoss ? 70 : 56;
    g.beginPath();
    g.moveTo(cx - 26, 128);
    g.quadraticCurveTo(cx - capeW, 168, cx - capeW + 6, 214);
    g.quadraticCurveTo(cx, 222, cx + capeW - 6, 214);
    g.quadraticCurveTo(cx + capeW, 168, cx + 26, 128);
    g.closePath();
    const cg = g.createLinearGradient(cx, 120, cx, 220);
    cg.addColorStop(0, dark);
    cg.addColorStop(0.6, deep);
    cg.addColorStop(1, mix(deep, '#05070f', 0.4));
    strokePath(g, cg, ink, 4);
    g.strokeStyle = rgba(accent, 0.55);
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(cx - capeW + 10, 210);
    g.quadraticCurveTo(cx, 217, cx + capeW - 10, 210);
    g.stroke();
  }

  // ── 4. Ноги / мантия ────────────────────────────────────────────────────
  if (!isMage) {
    for (const s of [-1, 1]) {
      const lx = cx + s * 15;
      roundRectPath(g, lx - 11, 176, 22, 34, 10);
      const lg = g.createLinearGradient(lx - 11, 176, lx + 11, 210);
      lg.addColorStop(0, shade(dark, 0.18));
      lg.addColorStop(1, deep);
      strokePath(g, lg, ink, 4);
      roundRectPath(g, lx - 14, 202, 28, 20, 8);
      const bg = g.createLinearGradient(lx - 14, 202, lx + 14, 222);
      bg.addColorStop(0, trimLight);
      bg.addColorStop(0.5, accent);
      bg.addColorStop(1, trimDark);
      strokePath(g, bg, ink, 4);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.beginPath();
      g.ellipse(lx - 4, 208, 7, 3, -0.2, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    // мантия-трапеция до земли
    g.beginPath();
    g.moveTo(cx - 30, 136);
    g.quadraticCurveTo(cx, 126, cx + 30, 136);
    g.lineTo(cx + 50, 206);
    g.quadraticCurveTo(cx, 222, cx - 50, 206);
    g.closePath();
    const tg = g.createLinearGradient(cx - 34, 130, cx + 40, 214);
    tg.addColorStop(0, light);
    tg.addColorStop(0.45, color);
    tg.addColorStop(1, deep);
    strokePath(g, tg, ink, 4.2);
    g.save();
    g.beginPath();
    g.moveTo(cx - 30, 136);
    g.quadraticCurveTo(cx, 126, cx + 30, 136);
    g.lineTo(cx + 50, 206);
    g.quadraticCurveTo(cx, 222, cx - 50, 206);
    g.closePath();
    g.clip();
    g.fillStyle = 'rgba(8,10,24,0.22)';
    g.beginPath();
    g.ellipse(cx + 40, 186, 22, 46, 0.12, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.2)';
    g.beginPath();
    g.ellipse(cx - 20, 158, 9, 26, 0.25, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(8,10,24,0.22)';
    g.lineWidth = 2;
    for (const fx of [-18, 4, 24]) {
      g.beginPath();
      g.moveTo(cx + fx, 168);
      g.lineTo(cx + fx * 1.4, 214);
      g.stroke();
    }
    g.restore();
    roundRectPath(g, cx - 50, 198, 100, 12, 6);
    const hmg = g.createLinearGradient(cx - 50, 198, cx + 50, 210);
    hmg.addColorStop(0, trimLight);
    hmg.addColorStop(0.5, accent);
    hmg.addColorStop(1, trimDark);
    strokePath(g, hmg, ink, 3.8);
    if (isSupport) {
      roundRectPath(g, cx - 32, 160, 64, 11, 5.5);
      strokePath(g, accent, ink, 3.6);
    }
  }

  // ── 5. Торс ─────────────────────────────────────────────────────────────
  if (!isMage) {
    const torsoPath = () => {
      g.beginPath();
      g.moveTo(cx - 29, 138);
      g.quadraticCurveTo(cx, 124, cx + 29, 138);
      g.lineTo(cx + 25, 178);
      g.quadraticCurveTo(cx, 190, cx - 25, 178);
      g.closePath();
    };
    torsoPath();
    const tg = g.createLinearGradient(cx - 30, 130, cx + 30, 186);
    tg.addColorStop(0, light);
    tg.addColorStop(0.45, color);
    tg.addColorStop(1, dark);
    strokePath(g, tg, ink, 4.2);
    g.save();
    torsoPath();
    g.clip();
    g.fillStyle = 'rgba(8,10,24,0.24)';
    g.beginPath();
    g.ellipse(cx + 26, 172, 16, 36, 0.16, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.26)';
    g.beginPath();
    g.ellipse(cx - 13, 148, 8, 16, 0.2, 0, Math.PI * 2);
    g.fill();
    g.restore();
    if (isTank || isBoss) {
      g.beginPath();
      g.moveTo(cx - 20, 146);
      g.lineTo(cx + 20, 146);
      g.lineTo(cx + 13, 168);
      g.lineTo(cx, 175);
      g.lineTo(cx - 13, 168);
      g.closePath();
      const pg = g.createLinearGradient(cx - 20, 146, cx + 20, 172);
      pg.addColorStop(0, trimLight);
      pg.addColorStop(0.5, accent);
      pg.addColorStop(1, trimDark);
      strokePath(g, pg, ink, 3.4);
      g.beginPath();
      g.arc(cx, 157, 5.5, 0, Math.PI * 2);
      strokePath(g, '#fff6d2', ink, 2.6);
    } else if (isFighter) {
      g.save();
      g.strokeStyle = ink;
      g.lineWidth = 9;
      g.beginPath();
      g.moveTo(cx - 26, 174);
      g.lineTo(cx + 22, 140);
      g.stroke();
      g.strokeStyle = accent;
      g.lineWidth = 5.5;
      g.beginPath();
      g.moveTo(cx - 26, 174);
      g.lineTo(cx + 22, 140);
      g.stroke();
      g.restore();
    } else if (isRanged) {
      roundRectPath(g, cx - 16, 142, 32, 34, 8);
      strokePath(g, trimDark, ink, 3.2);
      g.strokeStyle = 'rgba(255,255,255,0.4)';
      g.lineWidth = 1.8;
      g.beginPath();
      g.moveTo(cx, 146);
      g.lineTo(cx, 172);
      g.stroke();
    } else if (isAssassin) {
      g.strokeStyle = accent;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(cx - 22, 142);
      g.lineTo(cx + 18, 174);
      g.moveTo(cx + 22, 142);
      g.lineTo(cx - 18, 174);
      g.stroke();
    }
    roundRectPath(g, cx - 27, 172, 54, 11, 5.5);
    strokePath(g, '#33241a', ink, 3.6);
    roundRectPath(g, cx - 8, 170, 16, 15, 4.5);
    strokePath(g, accent, ink, 3.2);
  }

  // ── 6. Наплечники / рукава ──────────────────────────────────────────────
  if (isTank || isBoss || isFighter) {
    for (const s of [-1, 1]) {
      const px = cx + s * 34;
      const py = 138;
      const pr = isTank || isBoss ? 19 : 14;
      g.beginPath();
      g.ellipse(px, py, pr + 2, pr, s * 0.32, 0, Math.PI * 2);
      const pg = g.createLinearGradient(px - pr, py - pr, px + pr, py + pr);
      pg.addColorStop(0, trimLight);
      pg.addColorStop(0.5, accent);
      pg.addColorStop(1, trimDark);
      strokePath(g, pg, ink, 4);
      if (!lite) {
        g.beginPath();
        g.arc(px, py - 2, pr * 0.32, 0, Math.PI * 2);
        strokePath(g, '#fff3c4', ink, 2.2);
      }
    }
  } else if (!isMage) {
    for (const s of [-1, 1]) {
      g.save();
      g.translate(cx + s * 32, 144);
      g.rotate(s * (isRanged ? 0.5 : 0.34));
      roundRectPath(g, -8, -9, 16, 38, 8);
      const ag = g.createLinearGradient(-8, 0, 8, 0);
      ag.addColorStop(0, shade(color, 0.15));
      ag.addColorStop(1, dark);
      strokePath(g, ag, ink, 3.8);
      g.restore();
    }
  }

  // руки (капсула-рукав + кисть)
  const arm = (sx: number, sy: number, hx2: number, hy2: number, r: number, colA: string, colB: string) => {
    g.save();
    const dx = hx2 - sx;
    const dy = hy2 - sy;
    const len = Math.hypot(dx, dy);
    g.translate(sx, sy);
    g.rotate(Math.atan2(dy, dx));
    roundRectPath(g, -r, -r, len + r * 1.1, r * 2, r);
    const ag = g.createLinearGradient(0, -r, 0, r);
    ag.addColorStop(0, colA);
    ag.addColorStop(1, colB);
    strokePath(g, ag, ink, 3.6);
    g.restore();
    g.beginPath();
    g.arc(hx2, hy2, r * 1.02, 0, Math.PI * 2);
    strokePath(g, skin, ink, 3.2);
  };

  if (isMage) {
    arm(cx - 28, 146, cx - 44, 164, 8, shade(color, 0.12), dark);
    arm(cx + 28, 146, cx + 44, 160, 8, shade(color, 0.12), dark);
  } else if (isRanged) {
    arm(cx + 22, 148, cx + 40, 152, 7.5, shade(color, 0.1), dark);
    arm(cx - 20, 150, cx + 22, 158, 7.5, shade(color, 0.05), dark);
  } else if (isTank) {
    arm(cx - 30, 146, cx - 46, 166, 8, shade(color, 0.1), dark);
    arm(cx + 30, 146, cx + 46, 162, 8, shade(color, 0.1), dark);
  } else if (isAssassin) {
    arm(cx - 26, 146, cx - 44, 162, 7, shade(color, 0.08), dark);
    arm(cx + 26, 146, cx + 44, 162, 7, shade(color, 0.08), dark);
  } else if (isFighter || isBoss) {
    arm(cx - 30, 146, cx - 44, 164, 8, shade(color, 0.1), dark);
    arm(cx + 30, 146, cx + 46, 160, 8, shade(color, 0.1), dark);
  } else if (isSupport) {
    arm(cx - 26, 148, cx - 40, 158, 7, shade(color, 0.12), dark);
  }

  // ── 7. Оружие ───────────────────────────────────────────────────────────
  if (isRanged) {
    drawBow(g, cx + 44, 146, 50, accent, ink);
    g.strokeStyle = ink;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(cx + 24, 146);
    g.lineTo(cx + 58, 146);
    g.stroke();
    g.strokeStyle = '#f5e6c8';
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(cx + 26, 146);
    g.lineTo(cx + 56, 146);
    g.stroke();
    g.beginPath();
    g.moveTo(cx + 56, 140);
    g.lineTo(cx + 68, 146);
    g.lineTo(cx + 56, 152);
    g.closePath();
    strokePath(g, '#dfe8f2', ink, 2.6);
  }
  if (isMage || isSupport) {
    drawStaff(g, cx + 50, 52, 208, shade(deep, 0.12), accent, ink, Boolean(lite));
  }
  if (isTank) {
    drawShield(g, cx - 52, 162, 42, 54, accent, ink, input.emblem || '✦', Boolean(lite));
  }
  if (isFighter || isBoss) {
    drawSword(g, cx + 50, 176, isBoss ? 96 : 88, 0.32, '#eaf1f8', accent, ink, Boolean(lite));
  }
  if (isAssassin) {
    drawDagger(g, cx + 48, 172, 44, 0.42, '#e6edf6', accent, ink);
    drawDagger(g, cx - 48, 172, 44, -0.42, '#e6edf6', accent, ink);
  }

  // ── 8. Голова ───────────────────────────────────────────────────────────
  g.beginPath();
  g.arc(headX, headY, headR + 5, 0, Math.PI * 2);
  g.fillStyle = ink;
  g.fill();

  g.save();
  g.beginPath();
  g.arc(headX, headY, headR, 0, Math.PI * 2);
  g.clip();
  drawHeadPortrait(g, input.face, headX, headY, headR);
  const shG = g.createLinearGradient(0, headY + headR * 0.3, 0, headY + headR);
  shG.addColorStop(0, 'rgba(8,10,24,0)');
  shG.addColorStop(1, 'rgba(8,10,24,0.34)');
  g.fillStyle = shG;
  g.fillRect(headX - headR, headY - headR, headR * 2, headR * 2);
  const hlg = g.createRadialGradient(
    headX - headR * 0.35,
    headY - headR * 0.5,
    2,
    headX - headR * 0.35,
    headY - headR * 0.5,
    headR * 1.1
  );
  hlg.addColorStop(0, 'rgba(255,255,255,0.26)');
  hlg.addColorStop(0.5, 'rgba(255,255,255,0)');
  g.fillStyle = hlg;
  g.fillRect(headX - headR, headY - headR, headR * 2, headR * 2);
  g.restore();

  // ── 9. Головной убор по роли ────────────────────────────────────────────
  if (isMage) {
    g.beginPath();
    g.ellipse(headX, headY - headR + 4, 60, 14, 0, 0, Math.PI * 2);
    const bg = g.createLinearGradient(headX - 60, headY - headR, headX + 60, headY - headR + 14);
    bg.addColorStop(0, shade(color, 0.25));
    bg.addColorStop(0.55, color);
    bg.addColorStop(1, deep);
    strokePath(g, bg, ink, 4);
    g.beginPath();
    g.moveTo(headX - 36, headY - headR + 2);
    g.quadraticCurveTo(headX - 12, headY - headR - 34, headX + 10, headY - headR - 46);
    g.quadraticCurveTo(headX + 16, headY - headR - 22, headX + 36, headY - headR + 2);
    g.closePath();
    const hg = g.createLinearGradient(headX, headY - headR - 46, headX, headY - headR + 4);
    hg.addColorStop(0, light);
    hg.addColorStop(1, color);
    strokePath(g, hg, ink, 4);
    roundRectPath(g, headX - 36, headY - headR - 3, 72, 12, 6);
    strokePath(g, accent, ink, 3.4);
    if (!lite) {
      g.fillStyle = '#fff7cf';
      g.font = '18px serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('✦', headX + 4, headY - headR - 22);
    }
  } else if (isAssassin) {
    g.beginPath();
    g.moveTo(headX - headR - 8, headY + 2);
    g.quadraticCurveTo(headX - headR - 6, headY - headR - 24, headX, headY - headR - 28);
    g.quadraticCurveTo(headX + headR + 6, headY - headR - 24, headX + headR + 8, headY + 2);
    g.quadraticCurveTo(headX + headR - 6, headY - headR + 12, headX, headY - headR + 8);
    g.quadraticCurveTo(headX - headR + 6, headY - headR + 12, headX - headR - 8, headY + 2);
    g.closePath();
    const hg = g.createLinearGradient(headX, headY - headR - 28, headX, headY);
    hg.addColorStop(0, shade(deep, 0.15));
    hg.addColorStop(1, deep);
    strokePath(g, hg, ink, 4.2);
  } else if (isTank || isBoss) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(headX + s * (headR - 4), headY - 16);
      g.quadraticCurveTo(headX + s * (headR + 24), headY - 36, headX + s * (headR + 14), headY - 62);
      g.quadraticCurveTo(headX + s * (headR + 4), headY - 36, headX + s * (headR - 16), headY - 24);
      g.closePath();
      const rg = g.createLinearGradient(headX + s * headR, headY - 60, headX + s * headR, headY - 16);
      rg.addColorStop(0, '#ffffff');
      rg.addColorStop(1, '#c9d4e2');
      strokePath(g, rg, ink, 4);
    }
    g.beginPath();
    g.moveTo(headX - 11, headY - headR + 2);
    g.quadraticCurveTo(headX, headY - headR - 28, headX + 11, headY - headR + 2);
    g.closePath();
    strokePath(g, accent, ink, 4);
    if (isBoss) {
      g.beginPath();
      g.moveTo(headX - 26, headY - headR - 2);
      g.lineTo(headX - 26, headY - headR - 26);
      g.lineTo(headX - 13, headY - headR - 13);
      g.lineTo(headX, headY - headR - 33);
      g.lineTo(headX + 13, headY - headR - 13);
      g.lineTo(headX + 26, headY - headR - 26);
      g.lineTo(headX + 26, headY - headR - 2);
      g.closePath();
      const cg = g.createLinearGradient(headX, headY - headR - 33, headX, headY - headR);
      cg.addColorStop(0, '#fff3b8');
      cg.addColorStop(0.5, '#f2c455');
      cg.addColorStop(1, '#b07d22');
      strokePath(g, cg, ink, 4);
    }
  } else if (isFighter) {
    g.save();
    g.beginPath();
    g.arc(headX, headY, headR - 2, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = accent;
    g.fillRect(headX - headR, headY - headR * 0.62, headR * 2, 12);
    g.restore();
    g.beginPath();
    g.moveTo(headX - headR + 2, headY - headR * 0.62 + 6);
    g.quadraticCurveTo(headX - headR - 26, headY - headR * 0.4, headX - headR - 34, headY - 2);
    g.quadraticCurveTo(headX - headR - 16, headY - headR * 0.2, headX - headR + 6, headY - headR * 0.62 + 12);
    g.closePath();
    strokePath(g, accent, ink, 3.2);
  } else if (isRanged) {
    g.save();
    g.translate(headX + 26, headY - headR - 12);
    g.rotate(0.5);
    g.beginPath();
    g.ellipse(0, 0, 11, 26, 0, 0, Math.PI * 2);
    const fg = g.createLinearGradient(-11, -26, 11, 26);
    fg.addColorStop(0, trimLight);
    fg.addColorStop(0.5, accent);
    fg.addColorStop(1, trimDark);
    strokePath(g, fg, ink, 3.4);
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(0, -20);
    g.lineTo(0, 22);
    g.stroke();
    g.restore();
  } else if (isSupport) {
    g.save();
    g.shadowColor = accent;
    g.shadowBlur = lite ? 0 : 16;
    g.beginPath();
    g.ellipse(headX, headY - headR - 12, 28, 8, 0, 0, Math.PI * 2);
    g.strokeStyle = trimLight;
    g.lineWidth = 6;
    g.stroke();
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 2;
    g.stroke();
    g.restore();
  }

  // ── 10. Звёзды пробуждения ──────────────────────────────────────────────
  if (aw > 0) {
    for (let i = 0; i < aw; i++) {
      const sx = headX + (i - (aw - 1) / 2) * 21;
      const sy = 12;
      const R = 8.5;
      g.beginPath();
      for (let k = 0; k < 8; k++) {
        const rr = k % 2 === 0 ? R : R * 0.42;
        const a = (k / 8) * Math.PI * 2 - Math.PI / 2;
        const px = sx + Math.cos(a) * rr;
        const py = sy + Math.sin(a) * rr;
        if (k === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      strokePath(g, '#fde047', 'rgba(120, 60, 8, 0.92)', 2.6);
    }
  }
}

const tileCache = new Map<
  string,
  { tile: HTMLCanvasElement; face: CanvasImageSource; lite: boolean; role: string; color: string; awakened: number }
>();

export function getHeroTile(input: HeroTileInput): HTMLCanvasElement {
  const lite = Boolean(input.lite);
  const awakened = Math.max(0, Math.min(3, Math.floor(input.awakened ?? 0)));
  const hit = tileCache.get(input.key);
  if (
    hit &&
    hit.face === input.face &&
    hit.lite === lite &&
    hit.role === input.role &&
    hit.color === input.color &&
    hit.awakened === awakened
  ) {
    return hit.tile;
  }
  const tile = hit?.tile ?? document.createElement('canvas');
  tile.width = HERO_TILE_W;
  tile.height = HERO_TILE_H;
  const g = tile.getContext('2d')!;
  drawHeroTile(g, input);
  tileCache.set(input.key, { tile, face: input.face, lite, role: input.role, color: input.color, awakened });
  return tile;
}

/** Сброс кэша (например, при смене загруженных портретов). */
export function clearHeroTileCache() {
  tileCache.clear();
}

/** Хелпер для тестов/превью: тип роли из HeroConfig. */
export function heroRoleOf(cfg: Pick<HeroConfig, 'role'>): string {
  return cfg.role;
}
