#!/usr/bin/env node
/**
 * 6.4 Скриншот-регрессия: 6 экранов × 2 вьюпорта (390×844, 1280×900).
 *
 * Что делает:
 *  - поднимает локальный сервер над dist/ и запускает headless Chrome (puppeteer-core);
 *  - замораживает время (Date.now / new Date) и Math.random, прячет canvas и анимации,
 *    чтобы кадры были детерминированными;
 *  - снимает 6 экранов (кампания, герои, город, пригород, лига, подготовка боя);
 *  - сравнивает с эталонами tests/visual-baseline/<viewport>/<name>.png попиксельно
 *    (собственный PNG-декодер на zlib, без внешних зависимостей);
 *  - `--update` перезаписывает эталоны; иначе падает при расхождении > MAX_DIFF.
 *
 * Запуск: node scripts/visual-audit.mjs [--update] [--dist=dist]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import puppeteer from 'puppeteer-core';

const ROOT = '/root/projects/GrenkaGame';
const CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const BASELINE = path.join(ROOT, 'tests/visual-baseline');
const UPDATE = process.argv.includes('--update');
const distArg = process.argv.find((a) => a.startsWith('--dist='));
const DIST = path.resolve(ROOT, distArg ? distArg.slice(7) : 'dist');
const FIXED_NOW = Date.UTC(2026, 11, 24, 12, 0, 0);
const MAX_DIFF = 0.002; // 0.2% пикселей
const CHANNEL_TOL = 14;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 900 },
];
const SCREENS = [
  { name: 'campaign', go: async () => {} },
  { name: 'heroes', go: async (c) => c.click(/Герои/) },
  { name: 'city', go: async (c) => c.click(/Город/) },
  { name: 'suburb', go: async (c) => c.click(/Пригород/) },
  { name: 'league', scrollTo: 'Сезон лиги', go: async (c) => { await c.click(/Пригород/); await c.sleep(500); await c.click(/Арена · Лига ИИ/); await c.sleep(600); await c.waitClick(/^Лига ИИ/); await c.sleep(400); } },
  { name: 'prep', go: async (c) => { await c.click(/Кампания/); await c.sleep(400); await c.click(/^Старт/); } },
];

// ---------- PNG decode ----------
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('не PNG');
  let off = 8;
  let w = 0, h = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`неподдерживаемый PNG: depth=${bitDepth} color=${colorType} interlace=${interlace}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const out = Buffer.alloc(w * h * 4);
  let prev = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < h; y += 1) {
    const f = raw[p++];
    const row = Buffer.from(raw.subarray(p, p + stride));
    p += stride;
    for (let x = 0; x < stride; x += 1) {
      const a = x >= bpp ? row[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      if (f === 1) row[x] = (row[x] + a) & 255;
      else if (f === 2) row[x] = (row[x] + b) & 255;
      else if (f === 3) row[x] = (row[x] + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        row[x] = (row[x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
    }
    for (let x = 0; x < w; x += 1) {
      const s = x * bpp, d = (y * w + x) * 4;
      out[d] = row[s]; out[d + 1] = row[s + 1]; out[d + 2] = row[s + 2];
      out[d + 3] = bpp === 4 ? row[s + 3] : 255;
    }
    prev = row;
  }
  return { width: w, height: h, data: out };
}

function diffPng(aBuf, bBuf) {
  const a = decodePng(aBuf), b = decodePng(bBuf);
  if (a.width !== b.width || a.height !== b.height) {
    return { changed: 1, total: 1, ratio: 1, note: `размер ${a.width}×${a.height} != ${b.width}×${b.height}` };
  }
  let changed = 0;
  const total = a.width * a.height;
  for (let i = 0; i < total; i += 1) {
    const o = i * 4;
    if (
      Math.abs(a.data[o] - b.data[o]) > CHANNEL_TOL ||
      Math.abs(a.data[o + 1] - b.data[o + 1]) > CHANNEL_TOL ||
      Math.abs(a.data[o + 2] - b.data[o + 2]) > CHANNEL_TOL
    ) changed += 1;
  }
  return { changed, total, ratio: changed / total };
}

// ---------- server ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { rel = '/'; }
  let fp = path.join(DIST, rel === '/' ? 'index.html' : rel);
  if (!fp.startsWith(DIST) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const FREEZE = (FIXED) => {
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...args) { if (args.length === 0) super(FIXED); else super(...args); }
    static now() { return FIXED; }
  }
  // @ts-ignore
  window.Date = FakeDate;
  let seed = 0x9e3779b9;
  Math.random = () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const style = document.createElement('style');
  style.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}canvas{visibility:hidden!important}';
  const add = () => document.head && document.head.appendChild(style);
  if (document.head) add(); else document.addEventListener('DOMContentLoaded', add);
};

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--hide-scrollbars', '--font-render-hinting=none'],
});

async function makeContext(viewport) {
  const page = await browser.newPage();
  await page.setViewport({ width: viewport.width, height: viewport.height, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument(FREEZE, FIXED_NOW);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  return { page, errors };
}

async function clickText(page, re) {
  return page.evaluate((src, flags) => {
    const rx = new RegExp(src, flags);
    for (const el of document.querySelectorAll('button')) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (!rx.test((el.textContent || '').trim())) continue;
      el.click();
      return true;
    }
    return false;
  }, re.source, re.flags);
}

// Один раз готовим детерминированный сейв (полный прогресс из debug-кнопки «Сид сейва»).
const seedCtx = await makeContext(VIEWPORTS[0]);
const seedPage = seedCtx.page;
await seedPage.goto(base + '/?debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await sleep(1500);
await clickText(seedPage, /Пропустить обучение/);
await sleep(300);
const seeded = await clickText(seedPage, /Сид сейва/);
await sleep(800);
const SEED_SAVE = await seedPage.evaluate(() => localStorage.getItem('astraea_save_v1'));
await seedPage.close();
if (!seeded || !SEED_SAVE) {
  console.error('не удалось получить эталонный сейв (Сид сейва)');
  await browser.close(); server.close(); process.exit(1);
}

let failed = 0;
const report = [];
for (const vp of VIEWPORTS) {
  const { page, errors } = await makeContext(vp);
  // Подкладываем сохранение до загрузки приложения.
  await page.evaluateOnNewDocument((save) => {
    try { localStorage.setItem('astraea_save_v1', save); } catch { /* ignore */ }
  }, SEED_SAVE);
  await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(1400);
  await clickText(page, /Пропустить обучение/);
  await sleep(300);
  await page.evaluate(() => document.fonts && document.fonts.ready);
  const dir = path.join(BASELINE, vp.name);
  fs.mkdirSync(dir, { recursive: true });
  // Каждый экран снимаем с чистого старта: перезагрузка с тем же сейвом,
  // чтобы навигация одного экрана не влияла на следующий.
  for (const screen of SCREENS) {
    if (screen.name !== 'campaign') {
      await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
      await sleep(1200);
      await clickText(page, /Пропустить обучение/);
      await sleep(200);
    }
    const ctx = {
      click: (re) => clickText(page, re),
      waitClick: async (re, timeout = 6000) => {
        const t0 = Date.now();
        while (Date.now() - t0 < timeout) {
          if (await clickText(page, re)) return true;
          await sleep(150);
        }
        return false;
      },
      sleep,
    };
    await screen.go(ctx);
    await sleep(700);
    if (screen.scrollTo) {
      await page.evaluate((needle) => {
        let best = null;
        for (const el of document.querySelectorAll('div, section, h3, span')) {
          const t = (el.textContent || '').trim();
          if (!t.startsWith(needle)) continue;
          if (best === null || t.length < (best.textContent || '').trim().length) best = el;
        }
        if (best) best.scrollIntoView({ block: 'center' });
      }, screen.scrollTo);
      await sleep(300);
    } else {
      await page.evaluate(() => window.scrollTo(0, 0));
      await sleep(150);
    }
    const file = path.join(dir, `${screen.name}.png`);
    const shot = Buffer.from(await page.screenshot({ type: 'png' }));
    if (UPDATE || !fs.existsSync(file)) {
      fs.writeFileSync(file, shot);
      report.push({ vp: vp.name, screen: screen.name, status: 'written' });
    } else {
      const ref = fs.readFileSync(file);
      const d = diffPng(ref, shot);
      const ok = d.ratio <= MAX_DIFF;
      if (!ok) failed += 1;
      report.push({ vp: vp.name, screen: screen.name, status: ok ? 'ok' : 'DIFF', changed: d.changed, ratio: +(d.ratio * 100).toFixed(3), note: d.note });
    }
  }
  if (errors.length) {
    failed += 1;
    report.push({ vp: vp.name, screen: '(pageerror)', status: 'ERROR', errors: errors.slice(0, 3) });
  }
  await page.close();
}

await browser.close();
server.close();
for (const r of report) console.log(`${r.vp.padEnd(8)} ${r.screen.padEnd(10)} ${String(r.status).padEnd(8)} ${r.changed !== undefined ? `${r.changed} px (${r.ratio}%)` : ''} ${r.errors ? r.errors.join(' | ') : ''}`);
console.log(`ИТОГ: ${failed === 0 ? 'PASS' : `FAIL (${failed})`}${UPDATE ? ' [эталоны обновлены]' : ''}`);
process.exit(failed === 0 ? 0 : 1);
