/**
 * 2D-спрайты героев для классического боя (canvas 2D): чиби-фигурка, собранная
 * из портрета героя (голова) и процедурного тела/оружия по роли.
 *
 * Раньше юнит в 2D был круглым «медальоном» с портретом. Теперь — полнотелый
 * чиби-силуэт с тёмным контуром (стикер-стиль), ростовыми доспехами, плащом,
 * оружием по роли и командным ободом на голове. Тайл рисуется один раз и
 * кэшируется по (герой, команда, босс, lite); в бою это один drawImage.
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

const OUTLINE = 'rgba(7, 14, 24, 0.92)';

function clamp255(v: number) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function parseHex(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [90, 120, 150];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shade(hex: string, k: number): string {
  const [r, g, b] = parseHex(hex);
  if (k >= 0) {
    return `rgb(${clamp255(r + (255 - r) * k)},${clamp255(g + (255 - g) * k)},${clamp255(b + (255 - b) * k)})`;
  }
  const d = 1 + k;
  return `rgb(${clamp255(r * d)},${clamp255(g * d)},${clamp255(b * d)})`;
}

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

function fillStroke(g: CanvasRenderingContext2D, fill: string | CanvasGradient, stroke: string = OUTLINE, lw = 5) {
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = lw;
  g.lineJoin = 'round';
  g.strokeStyle = stroke;
  g.stroke();
}

function teamRing(team: 'ally' | 'enemy') {
  return team === 'ally' ? '#67e8f9' : '#fb7185';
}

function srcDims(src: CanvasImageSource): { w: number; h: number } {
  if (src instanceof HTMLImageElement) {
    return { w: src.naturalWidth || src.width || 1, h: src.naturalHeight || src.height || 1 };
  }
  const anySrc = src as { width?: number; height?: number; videoWidth?: number; videoHeight?: number };
  return { w: anySrc.videoWidth || anySrc.width || 1, h: anySrc.videoHeight || anySrc.height || 1 };
}

/** Меч: клинок наружу-вверх, рукоять у кисти. */
function drawSword(g: CanvasRenderingContext2D, hx: number, hy: number, len: number, angle: number, blade: string, hilt: string, lite: boolean) {
  g.save();
  g.translate(hx, hy);
  g.rotate(angle);
  // клинок
  g.beginPath();
  g.moveTo(-7, 0);
  g.lineTo(-7, -len);
  g.lineTo(0, -len - 16);
  g.lineTo(7, -len);
  g.lineTo(7, 0);
  g.closePath();
  const bg = g.createLinearGradient(-7, 0, 7, 0);
  bg.addColorStop(0, shade(blade, -0.15));
  bg.addColorStop(0.45, '#ffffff');
  bg.addColorStop(1, shade(blade, -0.3));
  fillStroke(g, bg, OUTLINE, 4);
  // дол
  g.strokeStyle = 'rgba(10, 24, 40, 0.35)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, -6);
  g.lineTo(0, -len + 4);
  g.stroke();
  // гарда
  roundRectPath(g, -14, -5, 28, 9, 4);
  fillStroke(g, hilt, OUTLINE, 4);
  // рукоять
  roundRectPath(g, -4, 3, 8, 18, 3);
  fillStroke(g, '#3b2a1c', OUTLINE, 3.5);
  // навершие
  if (!lite) {
    g.beginPath();
    g.arc(0, 24, 6, 0, Math.PI * 2);
    fillStroke(g, hilt, OUTLINE, 3.5);
  }
  g.restore();
}

function drawDagger(g: CanvasRenderingContext2D, hx: number, hy: number, len: number, angle: number, blade: string, hilt: string) {
  g.save();
  g.translate(hx, hy);
  g.rotate(angle);
  g.beginPath();
  g.moveTo(-5, 0);
  g.lineTo(-5, -len);
  g.lineTo(0, -len - 12);
  g.lineTo(5, -len);
  g.lineTo(5, 0);
  g.closePath();
  fillStroke(g, blade, OUTLINE, 4);
  roundRectPath(g, -9, -4, 18, 7, 3);
  fillStroke(g, hilt, OUTLINE, 3.5);
  roundRectPath(g, -3, 3, 6, 14, 2.5);
  fillStroke(g, '#2c2118', OUTLINE, 3);
  g.restore();
}

function drawStaff(g: CanvasRenderingContext2D, x: number, top: number, bottom: number, shaft: string, orb: string, lite: boolean) {
  g.save();
  roundRectPath(g, x - 4, top + 14, 8, bottom - top - 14, 4);
  fillStroke(g, shaft, OUTLINE, 4);
  // орб
  if (!lite) {
    g.save();
    g.shadowColor = orb;
    g.shadowBlur = 18;
    g.beginPath();
    g.arc(x, top, 15, 0, Math.PI * 2);
    g.fillStyle = orb;
    g.fill();
    g.restore();
  }
  g.beginPath();
  g.arc(x, top, 14, 0, Math.PI * 2);
  const og = g.createRadialGradient(x - 5, top - 6, 2, x, top, 15);
  og.addColorStop(0, '#ffffff');
  og.addColorStop(0.45, shade(orb, 0.25));
  og.addColorStop(1, shade(orb, -0.25));
  fillStroke(g, og, OUTLINE, 4);
  // крепление орба
  roundRectPath(g, x - 9, top + 11, 18, 8, 4);
  fillStroke(g, shade(shaft, 0.2), OUTLINE, 3.5);
  g.restore();
}

function drawBow(g: CanvasRenderingContext2D, x: number, cy: number, span: number, accent: string) {
  g.save();
  // дуга лука (справа от корпуса)
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, cy - span);
  g.quadraticCurveTo(x + 44, cy, x, cy + span);
  g.lineWidth = 13;
  g.strokeStyle = OUTLINE;
  g.stroke();
  g.lineWidth = 8;
  g.strokeStyle = accent;
  g.stroke();
  // тетива
  g.beginPath();
  g.moveTo(x, cy - span);
  g.lineTo(x, cy + span);
  g.lineWidth = 2.5;
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  g.stroke();
  g.restore();
}

function drawShield(g: CanvasRenderingContext2D, x: number, cy: number, w: number, h: number, accent: string, emblem: string, lite: boolean) {
  g.save();
  g.beginPath();
  g.moveTo(x - w / 2, cy - h / 2);
  g.lineTo(x + w / 2, cy - h / 2);
  g.lineTo(x + w / 2, cy + h * 0.1);
  g.quadraticCurveTo(x + w / 2, cy + h / 2, x, cy + h / 2 + 10);
  g.quadraticCurveTo(x - w / 2, cy + h / 2, x - w / 2, cy + h * 0.1);
  g.closePath();
  const sg = g.createLinearGradient(x - w / 2, cy - h / 2, x + w / 2, cy + h / 2);
  sg.addColorStop(0, shade(accent, 0.35));
  sg.addColorStop(0.5, accent);
  sg.addColorStop(1, shade(accent, -0.35));
  fillStroke(g, sg, OUTLINE, 5);
  g.strokeStyle = 'rgba(255, 245, 214, 0.85)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(x, cy - 2, w * 0.3, 0, Math.PI * 2);
  g.stroke();
  if (!lite) {
    g.fillStyle = 'rgba(255, 246, 214, 0.95)';
    g.font = `${Math.round(w * 0.38)}px serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(emblem || '✦', x, cy - 1);
  }
  g.restore();
}

/**
 * Рисует чиби-героя в тайл 192×232 (ноги на y=222, голова — портрет в круге).
 */
export function drawHeroTile(g: CanvasRenderingContext2D, input: HeroTileInput) {
  const { color, accent, role, team, isBoss, lite } = input;
  const cx = 96;
  const ring = teamRing(team);
  const dark = shade(color, -0.45);
  const armor = shade(color, -0.2);
  const trim = accent;
  const roleKey = isBoss ? 'Босс' : role;

  g.clearRect(0, 0, HERO_TILE_W, HERO_TILE_H);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';

  const isMage = roleKey === 'Маг' || roleKey === 'Поддержка';
  const isRanged = roleKey === 'Стрелок';
  const isAssassin = roleKey === 'Убийца';
  const isTank = roleKey === 'Танк';
  const isFighter = roleKey === 'Боец';
  const isSupport = roleKey === 'Поддержка';
  const aw = Math.max(0, Math.min(3, Math.floor(input.awakened ?? 0)));

  // --- Пробуждение: золотое сияние и лучи за спиной ---
  if (aw > 0) {
    g.save();
    const gl = g.createRadialGradient(cx, 118, 12, cx, 118, 112);
    gl.addColorStop(0, `rgba(253, 224, 71, ${0.34 + aw * 0.06})`);
    gl.addColorStop(0.55, 'rgba(251, 191, 36, 0.17)');
    gl.addColorStop(1, 'rgba(251, 191, 36, 0)');
    g.fillStyle = gl;
    g.fillRect(0, 0, HERO_TILE_W, HERO_TILE_H);
    const rays = 6 + aw * 2;
    g.strokeStyle = 'rgba(253, 224, 71, 0.55)';
    g.lineWidth = 3.5;
    g.lineCap = 'round';
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2 + 0.35;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * 64, 100 + Math.sin(a) * 64);
      g.lineTo(cx + Math.cos(a) * (84 + aw * 8), 100 + Math.sin(a) * (84 + aw * 8));
      g.stroke();
    }
    g.restore();
  }

  // --- Плащ (за фигурой) ---
  if (isBoss || isTank || isMage) {
    g.save();
    const capeW = isBoss ? 74 : 58;
    g.beginPath();
    g.moveTo(cx - 30, 128);
    g.quadraticCurveTo(cx - capeW, 170, cx - capeW + 4, 214);
    g.lineTo(cx + capeW - 4, 214);
    g.quadraticCurveTo(cx + capeW, 170, cx + 30, 128);
    g.closePath();
    const cg = g.createLinearGradient(cx, 120, cx, 216);
    cg.addColorStop(0, dark);
    cg.addColorStop(1, shade(dark, -0.35));
    fillStroke(g, cg, OUTLINE, 5);
    g.restore();
  }

  // --- Ноги и сапоги ---
  const legs = [
    { x: cx - 25 },
    { x: cx + 25 },
  ];
  for (const leg of legs) {
    roundRectPath(g, leg.x - 11, 170, 22, 38, 9);
    fillStroke(g, armor, OUTLINE, 5);
    roundRectPath(g, leg.x - 14, 198, 28, 18, 8);
    fillStroke(g, shade(trim, -0.1), OUTLINE, 5);
  }

  // --- Торс ---
  g.save();
  if (isMage) {
    // мантия-трапеция
    g.beginPath();
    g.moveTo(cx - 30, 122);
    g.lineTo(cx + 30, 122);
    g.lineTo(cx + 46, 206);
    g.lineTo(cx - 46, 206);
    g.closePath();
    const tg = g.createLinearGradient(cx, 122, cx, 206);
    tg.addColorStop(0, shade(color, 0.12));
    tg.addColorStop(0.6, color);
    tg.addColorStop(1, dark);
    fillStroke(g, tg, OUTLINE, 5);
    // пояс-кушак и подол
    roundRectPath(g, cx - 36, 168, 72, 12, 6);
    fillStroke(g, trim, OUTLINE, 4.5);
    roundRectPath(g, cx - 46, 196, 92, 12, 6);
    fillStroke(g, shade(trim, 0.1), OUTLINE, 4.5);
  } else {
    roundRectPath(g, cx - 34, 122, 68, 62, 18);
    const tg = g.createLinearGradient(cx - 34, 122, cx + 34, 184);
    tg.addColorStop(0, shade(color, 0.2));
    tg.addColorStop(0.55, color);
    tg.addColorStop(1, dark);
    fillStroke(g, tg, OUTLINE, 5);
    // нагрудник-пластина
    g.beginPath();
    g.moveTo(cx - 22, 132);
    g.lineTo(cx + 22, 132);
    g.lineTo(cx + 16, 162);
    g.lineTo(cx, 170);
    g.lineTo(cx - 16, 162);
    g.closePath();
    fillStroke(g, shade(trim, -0.1), OUTLINE, 4);
    // пояс + пряжка
    roundRectPath(g, cx - 36, 172, 72, 12, 6);
    fillStroke(g, '#2a1c12', OUTLINE, 4.5);
    roundRectPath(g, cx - 10, 170, 20, 16, 5);
    fillStroke(g, trim, OUTLINE, 4);
  }
  g.restore();

  // --- Плечи / наплечники ---
  if (isTank || isBoss || isFighter) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(cx + s * 38, 132, 20, 17, s * 0.35, 0, Math.PI * 2);
      const pg = g.createLinearGradient(cx + s * 38 - 16, 116, cx + s * 38 + 16, 148);
      pg.addColorStop(0, shade(trim, 0.3));
      pg.addColorStop(0.5, trim);
      pg.addColorStop(1, shade(trim, -0.35));
      fillStroke(g, pg, OUTLINE, 5);
      if (!lite) {
        g.beginPath();
        g.arc(cx + s * 38, 131, 5.5, 0, Math.PI * 2);
        fillStroke(g, '#fff3c4', OUTLINE, 3);
      }
    }
  } else {
    // простые рукава
    for (const s of [-1, 1]) {
      g.save();
      g.translate(cx + s * 38, 140);
      g.rotate(s * (isRanged ? 0.55 : 0.35));
      roundRectPath(g, -9, -10, 18, 42, 9);
      fillStroke(g, shade(color, -0.08), OUTLINE, 5);
      g.restore();
    }
  }

  // --- Оружие за спиной/сбоку ---
  if (isRanged) {
    drawBow(g, cx + 42, 138, 52, trim);
  }
  if (isMage) {
    drawStaff(g, cx + 56, 60, 208, shade(dark, 0.1), accent, Boolean(lite));
  }
  if (isTank) {
    drawSword(g, cx + 48, 168, 84, 0.32, '#e8eef5', trim, Boolean(lite));
    drawShield(g, cx - 52, 152, 40, 54, accent, input.emblem || '✦', Boolean(lite));
  }
  if (isFighter) {
    drawSword(g, cx + 48, 170, 92, 0.3, '#eef3f9', trim, Boolean(lite));
  }
  if (isAssassin) {
    drawDagger(g, cx + 50, 170, 46, 0.42, '#e6edf6', trim);
    drawDagger(g, cx - 50, 170, 46, -0.42, '#e6edf6', trim);
  }

  // --- Голова: портрет в круге ---
  const hx = cx;
  const hy = 86;
  const hr = 48;

  // задник головы (тёмный обод + командное кольцо)
  g.beginPath();
  g.arc(hx, hy, hr + 6, 0, Math.PI * 2);
  g.fillStyle = OUTLINE;
  g.fill();

  if (!lite) {
    g.save();
    g.shadowColor = ring;
    g.shadowBlur = 14;
    g.beginPath();
    g.arc(hx, hy, hr + 3, 0, Math.PI * 2);
    g.strokeStyle = ring;
    g.lineWidth = 6;
    g.stroke();
    g.restore();
  } else {
    g.beginPath();
    g.arc(hx, hy, hr + 3, 0, Math.PI * 2);
    g.strokeStyle = ring;
    g.lineWidth = 5;
    g.stroke();
  }

  // портрет
  g.save();
  g.beginPath();
  g.arc(hx, hy, hr, 0, Math.PI * 2);
  g.clip();
  const fdim = srcDims(input.face);
  const fw = fdim.w;
  const fh = fdim.h;
  const fsrc = Math.min(fw, fh) || 1;
  const zoom = 2.12;
  const dw = fw * ((hr * 2 * zoom) / fsrc);
  const dh = fh * ((hr * 2 * zoom) / fsrc);
  g.drawImage(input.face, hx - dw / 2, hy - dh * 0.52, dw, dh);
  // лёгкий блик сверху
  const hl = g.createLinearGradient(hx - hr, hy - hr, hx + hr * 0.4, hy + hr * 0.2);
  hl.addColorStop(0, 'rgba(255,255,255,0.22)');
  hl.addColorStop(0.55, 'rgba(255,255,255,0)');
  g.fillStyle = hl;
  g.fillRect(hx - hr, hy - hr, hr * 2, hr * 2);
  g.restore();

  // внутренний золотистый обод
  g.beginPath();
  g.arc(hx, hy, hr - 1, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(255, 223, 150, 0.85)';
  g.lineWidth = 4;
  g.stroke();

  // --- Головной убор по роли ---
  if (roleKey === 'Маг') {
    // шляпа волшебника
    g.beginPath();
    g.ellipse(hx, hy - hr + 5, 60, 15, 0, 0, Math.PI * 2);
    fillStroke(g, shade(dark, 0.15), OUTLINE, 5);
    g.beginPath();
    g.moveTo(hx - 38, hy - hr + 2);
    g.quadraticCurveTo(hx - 8, hy - hr - 44, hx + 8, hy - hr - 56);
    g.quadraticCurveTo(hx + 14, hy - hr - 26, hx + 38, hy - hr + 2);
    g.closePath();
    const hg = g.createLinearGradient(hx, hy - hr - 56, hx, hy - hr + 4);
    hg.addColorStop(0, shade(color, 0.3));
    hg.addColorStop(1, color);
    fillStroke(g, hg, OUTLINE, 5);
    roundRectPath(g, hx - 36, hy - hr - 3, 72, 11, 5);
    fillStroke(g, trim, OUTLINE, 4);
  } else if (isAssassin) {
    // капюшон
    g.beginPath();
    g.moveTo(hx - hr - 10, hy - 2);
    g.quadraticCurveTo(hx - hr - 6, hy - hr - 26, hx, hy - hr - 30);
    g.quadraticCurveTo(hx + hr + 6, hy - hr - 26, hx + hr + 10, hy - 2);
    g.quadraticCurveTo(hx + hr - 4, hy - hr + 14, hx, hy - hr + 10);
    g.quadraticCurveTo(hx - hr + 4, hy - hr + 14, hx - hr - 10, hy - 2);
    g.closePath();
    const hg = g.createLinearGradient(hx, hy - hr - 30, hx, hy);
    hg.addColorStop(0, shade(dark, 0.12));
    hg.addColorStop(1, dark);
    fillStroke(g, hg, OUTLINE, 5);
  } else if (isTank || isBoss) {
    // шлем-гребень с «рогами»
    g.beginPath();
    g.moveTo(hx - 12, hy - hr + 2);
    g.quadraticCurveTo(hx, hy - hr - 30, hx + 12, hy - hr + 2);
    g.closePath();
    fillStroke(g, trim, OUTLINE, 5);
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(hx + s * (hr + 2), hy - 12);
      g.quadraticCurveTo(hx + s * (hr + 26), hy - 34, hx + s * (hr + 16), hy - 58);
      g.quadraticCurveTo(hx + s * (hr + 6), hy - 34, hx + s * (hr - 8), hy - 24);
      g.closePath();
      fillStroke(g, '#f5f7fb', OUTLINE, 5);
    }
    if (isBoss) {
      // корона
      g.beginPath();
      g.moveTo(hx - 26, hy - hr - 2);
      g.lineTo(hx - 26, hy - hr - 28);
      g.lineTo(hx - 12, hy - hr - 14);
      g.lineTo(hx, hy - hr - 34);
      g.lineTo(hx + 12, hy - hr - 14);
      g.lineTo(hx + 26, hy - hr - 28);
      g.lineTo(hx + 26, hy - hr - 2);
      g.closePath();
      const cg = g.createLinearGradient(hx, hy - hr - 34, hx, hy - hr);
      cg.addColorStop(0, '#fff2b3');
      cg.addColorStop(0.5, '#f4c95d');
      cg.addColorStop(1, '#b9852b');
      fillStroke(g, cg, OUTLINE, 5);
    }
  } else if (isFighter) {
    // лента-обод
    g.beginPath();
    g.ellipse(hx, hy - hr + 9, hr * 0.94, 11, 0, 0, Math.PI * 2);
    g.fillStyle = trim;
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = OUTLINE;
    g.stroke();
  } else if (isRanged) {
    // козырёк/капюшон охотника
    g.beginPath();
    g.moveTo(hx - hr, hy - 8);
    g.quadraticCurveTo(hx, hy - hr - 22, hx + hr, hy - 8);
    g.closePath();
    fillStroke(g, shade(dark, 0.2), OUTLINE, 5);
  } else if (isSupport) {
    // нимб
    g.save();
    g.shadowColor = trim;
    g.shadowBlur = lite ? 0 : 14;
    g.beginPath();
    g.ellipse(hx, hy - hr - 10, 26, 8, 0, 0, Math.PI * 2);
    g.strokeStyle = trim;
    g.lineWidth = 6;
    g.stroke();
    g.restore();
  }

  // --- Звёзды пробуждения над головой ---
  if (aw > 0) {
    g.save();
    for (let i = 0; i < aw; i++) {
      const sx = hx + (i - (aw - 1) / 2) * 20;
      const sy = 14;
      const R = 9;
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
      g.fillStyle = '#fde047';
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(120, 60, 8, 0.92)';
      g.stroke();
    }
    g.restore();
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
