#!/usr/bin/env node
// 6.6 Проба ?debug=1: оверлей FPS/юниты, кнопки «Сид сейва» и «Пропустить бой».
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const DIST = '/root/projects/GrenkaGame/dist';
const OUT = '/root/.hermes/cache/scratch/debug';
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
const open = async (url) => {
  const page = await b.newPage();
  await page.setViewport({ width: 390, height: 844 });
  const errs = [];
  page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(1500);
  return { page, errs };
};
const btn = async (page, re) => page.evaluate((src) => {
  const rx = new RegExp(src, 'i');
  for (const b of document.querySelectorAll('button')) {
    const r = b.getBoundingClientRect();
    if (!rx.test((b.textContent || '').trim())) continue;
    if (r.width < 1 || r.height < 1) continue;
    b.click();
    return true;
  }
  return false;
}, re.source);

// 1) Без ?debug — оверлея нет
{
  const { page, errs } = await open(base + '/');
  // пропускаем обучение если есть
  await btn(page, /Пропустить обучение/);
  await sleep(400);
  out.plainOverlay = await page.evaluate(() => !!document.querySelector('[data-debug-overlay]'));
  out.plainErrs = errs.slice(0, 3);
  await page.close();
}
// 2) С ?debug=1
{
  const { page, errs } = await open(base + '/?debug=1');
  await btn(page, /Пропустить обучение/);
  await sleep(1200);
  out.debugOverlay = await page.evaluate(() => {
    const d = document.querySelector('[data-debug-overlay]');
    if (!d) return null;
    const r = d.getBoundingClientRect();
    return {
      fps: d.querySelector('[data-debug-fps]')?.textContent,
      frame: d.querySelector('[data-debug-frame]')?.textContent,
      units: d.querySelector('[data-debug-units]')?.textContent,
      rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
    };
  });
  await page.screenshot({ path: `${OUT}-hub.png` });
  // Сид сейва
  const before = await page.evaluate(() => { try { return JSON.parse(localStorage.getItem('astraea_save_v1') || '{}'); } catch { return {}; } });
  out.seedClicked = await btn(page, /Сид сейва/);
  await sleep(800);
  const after = await page.evaluate(() => { try { return JSON.parse(localStorage.getItem('astraea_save_v1') || '{}'); } catch { return {}; } });
  out.seed = { goldBefore: before.gold, goldAfter: after.gold, diamonds: after.diamonds, stage: after.stage, kaine1: after.owned?.kaine };
  // В бой
  await sleep(500);
  out.start = await btn(page, /^Старт$/);
  await sleep(900);
  out.startBattle = await btn(page, /Начать бой/);
  await sleep(3500);
  out.collapsedInBattle = await page.evaluate(() => !document.querySelector('[data-debug-skip]'));
  if (out.collapsedInBattle) {
    await page.evaluate(() => {
      const el = document.querySelector('[data-debug-overlay]');
      if (el instanceof HTMLElement) el.click();
    });
    await sleep(900);
  }
  out.inBattle = await page.evaluate(() => {
    const d = document.querySelector('[data-debug-overlay]');
    const eng = window.__combatEngine;
    return { active: !!eng?.active, units: d?.querySelector('[data-debug-units]')?.textContent, skipDisabled: document.querySelector('[data-debug-skip]')?.disabled ?? null };
  });
  await page.screenshot({ path: `${OUT}-battle.png` });
  // Пропустить бой
  out.skipClicked = await btn(page, /Пропустить бой/);
  await sleep(2500);
  out.afterSkip = await page.evaluate(() => ({ active: !!window.__combatEngine?.active, result: !!document.body.innerText.match(/Победа|ПОРАЖЕНИЕ|Продолжить/), overlay: !!document.querySelector('[data-debug-overlay]') }));
  out.errs = errs.slice(0, 5);
  await page.close();
}
console.log(JSON.stringify(out, null, 1));
await b.close();
server.close();
