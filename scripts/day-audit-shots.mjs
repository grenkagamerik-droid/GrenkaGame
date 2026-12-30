#!/usr/bin/env node
// День: скриншоты «до»/«после» для аудита интерфейса.
// Снимает все экраны оболочки и модалки при 390×844 (телефонный портрет),
// детерминированный сейв (debug «Сид сейва»), замороженные время/анимации.
//
// Запуск: node scripts/day-audit-shots.mjs [--dist=dist] [--out=/tmp/opencode/day-audit/before]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const ROOT = '/root/projects/GrenkaGame';
const CHROME = process.env.CHROME_PATH || '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const argv = process.argv.slice(2);
const strArg = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const DIST = path.resolve(ROOT, strArg('dist', 'dist'));
const OUT = strArg('out', '/tmp/opencode/day-audit/before');
const FIXED_NOW = Date.UTC(2026, 11, 24, 12, 0, 0);
const W = 390;
const H = 844;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

fs.mkdirSync(OUT, { recursive: true });

const server = http.createServer((req, res) => {
  let rel = '/';
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { /* ignore */ }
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

async function makePage(save, freeze = true) {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  if (freeze) await page.evaluateOnNewDocument(FREEZE, FIXED_NOW);
  if (save) {
    await page.evaluateOnNewDocument((s) => {
      try { localStorage.setItem('astraea_save_v1', s); } catch { /* ignore */ }
    }, save);
  }
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  return { page, errors };
}

// Детерминированный сейв один раз (полный прогресс из debug-кнопки).
const seedCtx = await makePage(null);
await seedCtx.page.goto(base + '/?debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await sleep(1500);
await clickText(seedCtx.page, /Пропустить обучение/);
await sleep(300);
const seeded = await clickText(seedCtx.page, /Сид сейва/);
await sleep(800);
const SEED_SAVE = await seedCtx.page.evaluate(() => localStorage.getItem('astraea_save_v1'));
await seedCtx.page.close();
if (!seeded || !SEED_SAVE) {
  console.error('не удалось получить сейв («Сид сейва»)');
  await browser.close(); server.close(); process.exit(1);
}

const shots = [];
async function shot(name) {
  const fp = path.join(OUT, `${name}.png`);
  await ctx.page.screenshot({ path: fp });
  shots.push(name);
  console.log('shot', name);
}

let ctx = await makePage(SEED_SAVE);
await ctx.page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await sleep(1400);
await clickText(ctx.page, /Пропустить обучение/);
await sleep(300);
await ctx.page.evaluate(() => document.fonts && document.fonts.ready);

async function closeOverlay() {
  const closed = await clickText(ctx.page, /^Закрыть$|^Назад$|^✕$|^×$|✕ Закрыть/);
  if (!closed) await ctx.page.keyboard.press('Escape');
  await sleep(500);
}

// 1. Кампания (хаб по умолчанию).
await shot('01-campaign');
// 2. Герои.
await clickText(ctx.page, /Герои/); await sleep(700); await shot('02-heroes');
// 3. Город.
await clickText(ctx.page, /Город/); await sleep(700); await shot('03-city');
// 4. Храм Призыва (экран из города).
await clickText(ctx.page, /Храм Призыва/); await sleep(900); await shot('04-summon');
await clickText(ctx.page, /Город/); await sleep(700);
// 5. Кузница Реликвий.
await clickText(ctx.page, /Кузница/); await sleep(900); await shot('05-forge');
await clickText(ctx.page, /Город/); await sleep(700);
// 6. Трибуна Сезона (пасс).
await clickText(ctx.page, /Трибуна Сезона/); await sleep(900); await shot('06-pass');
await clickText(ctx.page, /Город/); await sleep(700);
// 7. Пригород.
await clickText(ctx.page, /Пригород/); await sleep(700); await shot('07-suburb');
// 8. Лига ИИ (из пригорода).
await clickText(ctx.page, /Арена|Лига/); await sleep(700);
await clickText(ctx.page, /Лига ИИ/); await sleep(800); await shot('08-league');
// 9. Кодекс.
await clickText(ctx.page, /Кодекс/); await sleep(700); await shot('09-codex');
// 10. Профиль/достижения из Кодекса.
await clickText(ctx.page, /Профиль/); await sleep(800); await shot('10-profile');
await closeOverlay();
// 11. Настройки (шестерёнка в шапке хаба).
await clickText(ctx.page, /Кампания|Город/); await sleep(600);
const gearClicked = await ctx.page.evaluate(() => {
  const el = document.querySelector('[aria-label="Настройки и сохранения"]');
  if (!el) return false;
  el.click();
  return true;
});
await sleep(800); await shot('11-settings');
if (!gearClicked) console.log('warn: кнопка настроек не найдена');
await closeOverlay();

await ctx.page.close();

// 12–13. Подготовка и бой — без FREEZE (бой живёт в canvas внутри iframe).
ctx = await makePage(SEED_SAVE, false);
await ctx.page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await sleep(1500);
await clickText(ctx.page, /Пропустить обучение/);
await sleep(300);
await clickText(ctx.page, /^Старт/); await sleep(1200); await shot('12-prep');
// Жмём «Начать бой», ждём iframe Blood и старт симуляции.
await clickText(ctx.page, /НАЧАТЬ БОЙ|Начать бой/); await sleep(10000);
await shot('13-combat');
const combatErrors = ctx.errors.slice();
await ctx.page.close();

console.log('--- combat pageerrors:', JSON.stringify(combatErrors.slice(0, 5)));

await browser.close();
server.close();
console.log(`OK: ${shots.length} кадров в ${OUT}`);