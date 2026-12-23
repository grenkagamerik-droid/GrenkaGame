#!/usr/bin/env node
// 5.6 «Что нового»: эмуляция обновления service worker.
// Сервер отдаёт dist, но /sw.js можно подменить (swOverride): меняем CACHE_VERSION → reg.update()
// → новый SW ставится (skipWaiting) → controllerchange → модалка «Что нового» с RELEASE от нового SW.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const DIST = '/root/projects/GrenkaGame/dist';
const OUT = '/root/.hermes/cache/scratch/swupdate';
const CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const root = path.resolve(DIST);
let swOverride = null;
const server = http.createServer((req, res) => {
  let rel; try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { rel = '/'; }
  if (rel === '/sw.js' && swOverride) {
    res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
    res.end(swOverride);
    return;
  }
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

const out = {};
await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(3200);
out.controllerAfterFirstLoad = await page.evaluate(() => !!navigator.serviceWorker.controller);
out.dialogBefore = await page.evaluate(() => !!document.querySelector('[role="dialog"][aria-label="Что нового"]'));

// Подменяем sw.js: новая версия + свой заголовок/пункт
const orig = fs.readFileSync(path.join(DIST, 'sw.js'), 'utf8');
swOverride = orig
  .replace(/const CACHE_VERSION = '[^']+';/, "const CACHE_VERSION = 'grenka-v3-probe';")
  .replace("title: 'Обновление игры',", "title: 'Обновление пробы',");

// Триггер обновления: reg.update() → новый SW
out.updateTriggered = await page.evaluate(async () => {
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return 'no-reg';
  await reg.update();
  return 'ok';
});
let shown = false;
let waited = 0;
while (waited < 12000 && !shown) {
  await sleep(400);
  waited += 400;
  shown = await page.evaluate(() => !!document.querySelector('[role="dialog"][aria-label="Что нового"]'));
}
out.shownAfterMs = shown ? waited : -1;
out.dialog = await page.evaluate(() => {
  const d = document.querySelector('[role="dialog"][aria-label="Что нового"]');
  if (!d) return null;
  return {
    title: d.querySelector('h2')?.textContent?.trim() || null,
    items: [...d.querySelectorAll('li')].map((li) => li.textContent.trim()),
    buttons: [...d.querySelectorAll('button')].map((x) => x.textContent.trim()),
    overflow: d.scrollWidth - d.clientWidth,
  };
});
await page.screenshot({ path: `${OUT}-m.png` });
// «Позже» закрывает
await page.evaluate(() => {
  const d = document.querySelector('[role="dialog"][aria-label="Что нового"]');
  const btn = d && [...d.querySelectorAll('button')].find((x) => /Позже/.test(x.textContent || ''));
  if (btn) btn.click();
});
await sleep(400);
out.closedByLater = !(await page.evaluate(() => !!document.querySelector('[role="dialog"][aria-label="Что нового"]')));

// Вторая волна: ещё одно обновление → «Обновить страницу» перезагружает вкладку
swOverride = orig
  .replace(/const CACHE_VERSION = '[^']+';/, "const CACHE_VERSION = 'grenka-v3-probe2';")
  .replace("title: 'Обновление игры',", "title: 'Проба два',");
await page.evaluate(async () => { const reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.update(); });
shown = false; waited = 0;
while (waited < 12000 && !shown) { await sleep(400); waited += 400; shown = await page.evaluate(() => !!document.querySelector('[role="dialog"][aria-label="Что нового"]')); }
out.secondShown = shown;
out.secondTitle = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Что нового"] h2')?.textContent?.trim() || null);
await page.evaluate(() => { const d = document.querySelector('[role="dialog"][aria-label="Что нового"]'); const btn = d && [...d.querySelectorAll('button')].find((x) => /Обновить страницу/.test(x.textContent || '')); if (btn) btn.click(); });
await sleep(3500);
out.afterReload = await page.evaluate(() => ({
  dialog: !!document.querySelector('[role="dialog"][aria-label="Что нового"]'),
  rootChildren: document.getElementById('root')?.children.length || 0,
  controller: !!navigator.serviceWorker.controller,
}));
console.log(JSON.stringify({ ...out, errs: errs.slice(0, 5) }, null, 1));
await b.close();
server.close();
