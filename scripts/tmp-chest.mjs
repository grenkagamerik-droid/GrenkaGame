#!/usr/bin/env node
// 4.4 Проба: сундук лиги в «Полигон → Лига ИИ» (10/10 туров → +400 алм · +2 свитка).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const DIST = '/root/projects/GrenkaGame/dist';
const SHOT = '/root/.hermes/cache/scratch/league-chest.png';
const CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const root = path.resolve(DIST);
const server = http.createServer((req, res) => {
  let rel; try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { rel = '/'; }
  let fp = path.join(root, rel === '/' ? 'index.html' : rel);
  if (!fp.startsWith(root) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(root, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const page = await b.newPage();
await page.setViewport({ width: 390, height: 844 });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
const btn = async (re) => page.evaluate((src) => {
  const rx = new RegExp(src, 'i');
  for (const el of document.querySelectorAll('button')) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (!rx.test((el.textContent || '').trim())) continue;
    el.click();
    return true;
  }
  return false;
}, re.source);

await page.goto(base + '/?debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await sleep(1500);
await btn(/Пропустить обучение/);
await sleep(600);
await btn(/Сид сейва/);
await sleep(800);
const out = {};
out.prepared = await page.evaluate(() => {
  const key = 'astraea_save_v1';
  const raw = localStorage.getItem(key);
  if (!raw) return { ok: false, reason: 'no save' };
  const s = JSON.parse(raw);
  const seasonKey = s.season?.key ?? 0;
  s.diamonds = 1000;
  s.scrolls = 5;
  s.leagueChestsClaimed = [];
  s.league = {
    log: [], wins: [], rounds: [], order: 0,
    season: { seasonKey, tour: 10, wins: 7, losses: 3, status: 'playoff' },
  };
  localStorage.setItem(key, JSON.stringify(s));
  return { ok: true, seasonKey };
});
await page.reload({ waitUntil: 'domcontentloaded' });
await sleep(1500);
await btn(/Пропустить обучение/);
await sleep(500);
out.buttons = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map((b) => (b.textContent || '').trim().slice(0, 40)).filter(Boolean).slice(0, 30));
await btn(/Пригород/);
await sleep(900);
out.buttons2 = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map((b) => (b.textContent || '').trim().slice(0, 32)).filter(Boolean).slice(0, 25));
out.leagueTab = await btn(/Лига/);
await sleep(900);
await sleep(800);
out.before = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('astraea_save_v1') || '{}');
  const b = [...document.querySelectorAll('button')].find((x) => /Сундук лиги/.test(x.textContent || ''));
  return { text: (b?.textContent || '').trim(), diamonds: s.diamonds, scrolls: s.scrolls, claimed: s.leagueChestsClaimed };
});
out.layout = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /Сундук лиги/.test(x.textContent || ''));
  if (b) b.scrollIntoView({ block: 'center' });
  return {
    docW: document.documentElement.scrollWidth, winW: window.innerWidth,
    rect: b ? (() => { const r = b.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) }; })() : null,
  };
});
await sleep(500);
await page.screenshot({ path: SHOT });
out.clicked = await btn(/Сундук лиги/);
await sleep(900);
out.after = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('astraea_save_v1') || '{}');
  const txt = document.body.innerText;
  return {
    diamonds: s.diamonds, scrolls: s.scrolls, claimed: s.leagueChestsClaimed,
    stillButton: [...document.querySelectorAll('button')].some((x) => /Сундук лиги:/.test(x.textContent || '')),
    gotLabel: /Сундук лиги получен/.test(txt),
    toast: /Сундук лиги:/.test(txt),
  };
});
out.chapter = await page.evaluate(() => {
  const key = 'astraea_save_v1';
  const s = JSON.parse(localStorage.getItem(key) || '{}');
  s.stage = 5;
  s.eliteCleared = [1, 2];
  s.chapterChestsClaimed = [];
  localStorage.setItem(key, JSON.stringify(s));
  return true;
});
await page.reload({ waitUntil: 'domcontentloaded' });
await sleep(1600);
await btn(/Пропустить обучение/);
await sleep(600);
await btn(/Гл\.1/);
await sleep(500);
out.chapterGating = await page.evaluate(() => {
  const txt = document.body.innerText;
  return { hasElite24: /элит 2\/4/.test(txt), hasChestReady: [...document.querySelectorAll('button')].some((b) => /Сундук главы/.test(b.textContent || '')) };
});
out.errs = errs.slice(0, 5);
console.log(JSON.stringify(out, null, 1));
await b.close();
server.close();
