#!/usr/bin/env node
// 6.3 Проба реплея: бой → «Повтор боя» → бейдж реплея, награды не начисляются.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const DIST = '/root/projects/GrenkaGame/dist';
const OUT = '/root/.hermes/cache/scratch/replay';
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
const out = {};
const page = await b.newPage();
await page.setViewport({ width: 390, height: 844 });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
await page.goto(base + '/?debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await sleep(1600);
const btn = async (re) => page.evaluate((src) => {
  const rx = new RegExp(src, 'i');
  for (const b of document.querySelectorAll('button')) {
    const r = b.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (!rx.test((b.textContent || '').trim())) continue;
    b.click();
    return true;
  }
  return false;
}, re.source);
const save = () => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('astraea_save_v1') || '{}'); } catch { return {}; } });

await btn(/Пропустить обучение/);
await sleep(800);
await btn(/Сид сейва/);
await sleep(700);
await btn(/^Старт$/);
await sleep(900);
await btn(/Начать бой/);
await sleep(3200);
out.inBattle = await page.evaluate(() => !!window.__combatEngine?.active);
// Пропустить бой — быстро доводим до результата
await btn(/Пропустить бой/);
for (let i = 0; i < 30; i += 1) {
  await sleep(400);
  const ready = await page.evaluate(() => !!document.querySelector('[data-replay-btn]'));
  if (ready) break;
}
await sleep(300);
out.result1 = await page.evaluate(() => {
  const rb = document.querySelector('[data-replay-btn]');
  return { replayBtn: !!rb, text: (document.body.innerText.match(/Победа|ПОРАЖЕНИЕ|Продолжить/) || [''])[0], hasBadge: /Реплей/.test(document.body.innerText) };
});
const s1 = await save();
// Повтор боя
out.replayClicked = await page.evaluate(() => { const rb = document.querySelector('[data-replay-btn]'); if (!rb) return false; rb.click(); return true; });
let started = false;
for (let i = 0; i < 20 && !started; i += 1) {
  await sleep(400);
  started = await page.evaluate(() => !!window.__combatEngine?.active && !document.querySelector('[data-replay-btn]'));
}
out.replayActive = { started };
await sleep(2500);
out.replayMid = await page.evaluate(() => {
  return {
    active: !!window.__combatEngine?.active,
    body: /Реплей/.test(document.body.innerText),
  };
});
await page.screenshot({ path: `${OUT}-running.png` });
// Ускоряем конец реплея через debug-оверлей (только для пробы)
if (!(await page.evaluate(() => !!document.querySelector('[data-debug-skip]')))) {
  await page.evaluate(() => { const el = document.querySelector('[data-debug-overlay]'); if (el instanceof HTMLElement) el.click(); });
  await sleep(700);
}
out.replaySkip = await btn(/Пропустить бой/);
// Ждём конца реплея (до 30 с)
let done = false;
for (let i = 0; i < 60 && !done; i += 1) {
  await sleep(500);
  done = await page.evaluate(() => !!document.querySelector('[data-replay-btn]') && /Реплей · награды не начисляются/.test(document.body.innerText));
}
out.replayEnded = done;
await sleep(400);
out.result2 = await page.evaluate(() => {
  const txt = document.body.innerText;
  return {
    badge: /Реплей · награды не начисляются/.test(txt),
    win: /Победа/.test(txt),
    goldZero: /\+0/.test(txt),
    replayBtn: !!document.querySelector('[data-replay-btn]'),
  };
});
const s2 = await save();
out.saveDiff = {
  gold: [s1.gold, s2.gold],
  diamonds: [s1.diamonds, s2.diamonds],
  scrolls: [s1.scrolls, s2.scrolls],
  stage: [s1.stage, s2.stage],
  same: JSON.stringify([s1.gold, s1.diamonds, s1.scrolls, s1.stage, s1.heroXp]) === JSON.stringify([s2.gold, s2.diamonds, s2.scrolls, s2.stage, s2.heroXp]),
};
await page.screenshot({ path: `${OUT}-result.png` });
out.errs = errs.slice(0, 5);
console.log(JSON.stringify(out, null, 1));
await b.close();
server.close();
