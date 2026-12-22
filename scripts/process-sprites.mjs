#!/usr/bin/env node
/**
 * Нарезка полноростовых спрайтов героев из хромакей-артов в public/assets/sprites/<id>.webp.
 *
 * Вход:  --src=DIR  папка с артами <id>.png|jpg|webp на плоском хромакее (зелёный #00FF00 или маджента #FF00FF)
 * Выход: --out=DIR  папка со спрайтами (по умолчанию public/assets/sprites), RGBA webp, высота 512 px
 *        --only=id,id  обработать только указанные id
 *        --force       перегенерировать даже если webp уже есть
 *
 * Режим хромакея определяется автоматически по углам картинки:
 *   зелёный  (g > max(r,b)) — для белых/синих/золотых/тёмных персонажей;
 *   маджента (min(r,b) > g) — для зелёных (природа, орки, древесные) персонажей.
 *
 * Алгоритм: flood-fill фона от краёв → снос внутренних «островков» чистого хромакея →
 * подавление цветного ореола и мягкая альфа на границе (3 px) → обрезка по альфе → 512 px → webp.
 *
 * Плюс шаг 2b: если генератор нарисовал под ногами тень оттенком фона (тон ±8° от фона,
 * насыщенность >= 0.35, яркость 0.40..Vфона, связная с фоном, нижние 25% кадра) — она вырезается.
 * Условия намеренно строгие: иначе выедаются тёмные корни/сапоги/плащи.
 *
 * Нужен puppeteer-core и Chrome (см. SHOT_CHROME / --chrome=...).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(ROOT, 'package.json'));
const puppeteer = require('puppeteer-core');

const arg = (name, def) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : def;
};
const SRC_DIR = path.resolve(arg('src', process.env.SPRITES_RAW || path.join(ROOT, 'sprites_raw')));
const OUT_DIR = path.resolve(arg('out', path.join(ROOT, 'public/assets/sprites')));
const ONLY = arg('only', '') ? arg('only', '').split(',') : null;
const FORCE = process.argv.includes('--force');
const CHROME = arg(
  'chrome',
  process.env.SHOT_CHROME || '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome'
);
const MAX_H = 512;

if (!fs.existsSync(SRC_DIR)) {
  console.error(`нет папки с артами: ${SRC_DIR}`);
  process.exit(1);
}
fs.mkdirSync(OUT_DIR, { recursive: true });

const exts = ['.png', '.jpg', '.jpeg', '.webp'];
const sources = fs
  .readdirSync(SRC_DIR)
  .filter((f) => exts.includes(path.extname(f).toLowerCase()))
  .map((f) => ({ id: path.basename(f, path.extname(f)), file: path.join(SRC_DIR, f) }))
  .filter((s) => !ONLY || ONLY.includes(s.id))
  .filter((s) => FORCE || !fs.existsSync(path.join(OUT_DIR, `${s.id}.webp`)));

if (!sources.length) {
  console.log('нечего обрабатывать');
  process.exit(0);
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

let ok = 0;
const failed = [];
try {
  const page = await browser.newPage();
  for (const src of sources) {
    const ext = path.extname(src.file).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    const dataUrl = `data:${mime};base64,${fs.readFileSync(src.file).toString('base64')}`;

    const result = await page.evaluate(
      async ({ dataUrl, maxH }) => {
        const img = new Image();
        await new Promise((res, rej) => {
          img.onload = res;
          img.onerror = () => rej(new Error('image decode failed'));
          img.src = dataUrl;
        });

        const w = img.naturalWidth;
        const h = img.naturalHeight;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const im = ctx.getImageData(0, 0, w, h);
        const d = im.data;

        // --- Фон: средний цвет четырёх углов (хромакей может быть и приглушённым) ---
        const patch = Math.max(2, Math.round(Math.min(w, h) * 0.02));
        let sr = 0,
          sg = 0,
          sb = 0,
          sc = 0;
        for (const [cx, cy] of [
          [0, 0],
          [w - patch, 0],
          [0, h - patch],
          [w - patch, h - patch],
        ]) {
          for (let y = cy; y < cy + patch; y++) {
            for (let x = cx; x < cx + patch; x++) {
              const i = (y * w + x) * 4;
              sr += d[i];
              sg += d[i + 1];
              sb += d[i + 2];
              sc++;
            }
          }
        }
        const BR = sr / sc,
          BG = sg / sc,
          BB = sb / sc;
        const chromaGap = Math.max(BG - Math.max(BR, BB), Math.min(BR, BB) - BG);
        if (chromaGap < 22) {
          throw new Error(`фон не хромакей: rgb(${BR.toFixed(0)},${BG.toFixed(0)},${BB.toFixed(0)})`);
        }
        const mode = BG > Math.max(BR, BB) ? 'green' : 'magenta';
        const dist = (idx) => {
          const a = d[idx] - BR,
            b = d[idx + 1] - BG,
            c = d[idx + 2] - BB;
          return Math.sqrt(a * a + b * b + c * c);
        };
        const FLOOD_TOL = 48; // заливка от краёв: фон + лёгкая неравномерность
        const ISLAND_TOL = 22; // замкнутые островки фона (между ногами, под посохом)
        const HARD_TOL = 78; // граница: выше этого — чистый персонаж

        // 1) Flood-fill фона от всех четырёх краёв
        const bg = new Uint8Array(w * h);
        const q = new Int32Array(w * h);
        let qh = 0,
          qt = 0;
        const tryPush = (x, y) => {
          const p = y * w + x;
          if (bg[p]) return;
          if (dist(p * 4) <= FLOOD_TOL) {
            bg[p] = 1;
            q[qt++] = p;
          }
        };
        for (let x = 0; x < w; x++) {
          tryPush(x, 0);
          tryPush(x, h - 1);
        }
        for (let y = 0; y < h; y++) {
          tryPush(0, y);
          tryPush(w - 1, y);
        }
        while (qh < qt) {
          const p = q[qh++];
          const x = p % w;
          const y = (p - x) / w;
          if (x > 0) tryPush(x - 1, y);
          if (x < w - 1) tryPush(x + 1, y);
          if (y > 0) tryPush(x, y - 1);
          if (y < h - 1) tryPush(x, y + 1);
        }

        // 2) Внутренние замкнутые островки почти чистого фона
        const bg2 = new Uint8Array(bg);
        for (let p = 0; p < w * h; p++) {
          if (!bg[p] && dist(p * 4) <= ISLAND_TOL) bg2[p] = 1;
        }
        for (let p = 0; p < w * h; p++) {
          if (bg2[p]) d[p * 4 + 3] = 0;
        }

        // 2b) Тень под ногами, нарисованная оттенком фона (модель иногда добавляет).
        //     Условия строгие, чтобы не съесть одежду/корни: тон в пределах 8° от фона,
        //     насыщенность >= 0.35, яркость 0.40..Vфона, только связное с фоном, только нижние 25% кадра.
        const maxC = Math.max(BR, BG, BB),
          minC = Math.min(BR, BG, BB);
        const bgV = maxC / 255;
        let bgH = 0;
        {
          const dl0 = maxC - minC;
          if (dl0 > 0) {
            if (maxC === BR) bgH = ((((BG - BB) / dl0) % 6) + 6) % 6 * 60;
            else if (maxC === BG) bgH = ((BB - BR) / dl0 + 2) * 60;
            else bgH = ((BR - BG) / dl0 + 4) * 60;
          }
        }
        const shadowLike = (idx) => {
          const r = d[idx],
            g = d[idx + 1],
            b = d[idx + 2];
          const mx = Math.max(r, g, b),
            mn = Math.min(r, g, b);
          if (mx < 60) return false;
          const v = mx / 255;
          if (v < 0.4 || v > bgV * 1.02) return false;
          const dl = mx - mn;
          if (dl / mx < 0.35) return false;
          let hh;
          if (mx === r) hh = ((((g - b) / dl) % 6) + 6) % 6 * 60;
          else if (mx === g) hh = ((b - r) / dl + 2) * 60;
          else hh = ((r - g) / dl + 4) * 60;
          let dh = Math.abs(hh - bgH);
          if (dh > 180) dh = 360 - dh;
          return dh <= 8;
        };
        {
          const Y0 = Math.floor(h * 0.75);
          const q2 = new Int32Array(w * h);
          let h2 = 0,
            t2 = 0;
          for (let p = Y0 * w; p < w * h; p++) if (bg2[p]) q2[t2++] = p;
          while (h2 < t2) {
            const p = q2[h2++];
            const x = p % w;
            const y = (p - x) / w;
            const push = (np) => {
              if (np < Y0 * w || bg2[np] || !shadowLike(np * 4)) return;
              bg2[np] = 1;
              d[np * 4 + 3] = 0;
              q2[t2++] = np;
            };
            if (x > 0) push(p - 1);
            if (x < w - 1) push(p + 1);
            if (y > Y0) push(p - w);
            if (y < h - 1) push(p + w);
          }
        }

        // 3) Кромка: мягкая альфа по расстоянию до фона + разбавление фонового оттенка
        const nearBg = new Uint8Array(w * h);
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const p = y * w + x;
            if (bg2[p]) continue;
            if (bg2[p - 1] || bg2[p + 1] || bg2[p - w] || bg2[p + w]) nearBg[p] = 1;
          }
        }
        for (let pass = 0; pass < 2; pass++) {
          const next = new Uint8Array(nearBg);
          for (let y = 1; y < h - 1; y++) {
            for (let x = 1; x < w - 1; x++) {
              const p = y * w + x;
              if (bg2[p] || nearBg[p]) continue;
              if (nearBg[p - 1] || nearBg[p + 1] || nearBg[p - w] || nearBg[p + w]) next[p] = 1;
            }
          }
          nearBg.set(next);
        }

        for (let p = 0; p < w * h; p++) {
          if (bg2[p] || !nearBg[p]) continue;
          const idx = p * 4;
          const dd = dist(idx);
          if (dd >= HARD_TOL) continue;
          const a = Math.max(0, Math.min(1, (dd - 14) / (HARD_TOL - 14)));
          if (a < 0.04) {
            d[idx + 3] = 0;
            continue;
          }
          // разложение: p = a*F + (1-a)*фон  →  F = (p - (1-a)*фон)/a
          const inv = 1 - a;
          d[idx] = Math.max(0, Math.min(255, Math.round((d[idx] - inv * BR) / a)));
          d[idx + 1] = Math.max(0, Math.min(255, Math.round((d[idx + 1] - inv * BG) / a)));
          d[idx + 2] = Math.max(0, Math.min(255, Math.round((d[idx + 2] - inv * BB) / a)));
          d[idx + 3] = Math.round(d[idx + 3] * a);
        }

        ctx.putImageData(im, 0, 0);

        // 4) Обрезка по видимой рамке (alpha > 16) + 2% отступ
        let minX = w,
          minY = h,
          maxX = 0,
          maxY = 0;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (d[(y * w + x) * 4 + 3] > 16) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX <= minX || maxY <= minY) throw new Error('персонаж не найден после вырезки фона');
        const cw = Math.max(1, maxX - minX + 1);
        const ch = Math.max(1, maxY - minY + 1);
        const pad = Math.round(Math.max(cw, ch) * 0.02);
        const sx = Math.max(0, minX - pad);
        const sy = Math.max(0, minY - pad);
        const sw = Math.min(w - sx, cw + pad * 2);
        const sh = Math.min(h - sy, ch + pad * 2);

        const scale = Math.min(1, maxH / sh);
        const ow = Math.max(1, Math.round(sw * scale));
        const oh = Math.max(1, Math.round(sh * scale));
        const out = document.createElement('canvas');
        out.width = ow;
        out.height = oh;
        const og = out.getContext('2d');
        og.imageSmoothingQuality = 'high';
        og.drawImage(c, sx, sy, sw, sh, 0, 0, ow, oh);
        return { webp: out.toDataURL('image/webp', 0.92), ow, oh, mode };
      },
      { dataUrl, maxH: MAX_H }
    );

    const buf = Buffer.from(result.webp.split(',')[1], 'base64');
    fs.writeFileSync(path.join(OUT_DIR, `${src.id}.webp`), buf);
    ok++;
    console.log(`OK ${src.id}.webp ${result.ow}x${result.oh} ${(buf.length / 1024).toFixed(1)} KB (${result.mode})`);
  }
} catch (e) {
  failed.push(String(e && e.message ? e.message : e));
} finally {
  await browser.close();
}
if (failed.length) {
  console.error(`FAIL: ${failed.join('; ')}`);
  process.exit(1);
}
console.log(`готово: ${ok}`);
