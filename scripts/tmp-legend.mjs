#!/usr/bin/env node
// 3.4 Проба: босс-легенда из окна «Полигон и испытания» → бой → победа → титул/осколки.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const DIST = '/root/projects/GrenkaGame/dist';
const OUT = '/root/.hermes/cache/scratch/legend';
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
await page.goto(base + '/?debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await sleep(1800);
const click = async (re) => page.evaluate((src) => {
  const rx = new RegExp(src, 'i');
  for (const el of document.querySelectorAll('button')) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || el.disabled) continue;
    if (!rx.test((el.textContent || '').trim())) continue;
    el.scrollIntoView({ block: 'center' });
    el.click();
    return (el.textContent || '').trim().slice(0, 40);
  }
  return null;
}, re.source);
const out = {};
out.tut = await click(/Пропустить обучение/);
await sleep(600);
// Сид сейва -> стадия 21, все боссы открыты
out.seed = await click(/Сид сейва/);
await sleep(900);
const save0 = await page.evaluate(() => JSON.parse(localStorage.getItem('astraea_save_v1') || '{}'));
out.save0 = { stage: save0.stage, legendCleared: save0.legendCleared, titles: save0.titles, gold: save0.gold, diamonds: save0.diamonds, scrolls: save0.scrolls, lumen: save0.owned?.lumen };
// Открываем модалку испытаний: ищем кнопку по смыслу
const openers = await page.evaluate(() => [...document.querySelectorAll('button')].filter((x) => { const r = x.getBoundingClientRect(); return r.width > 1 && r.height > 1; }).map((x) => (x.getAttribute('aria-label') || x.textContent || '').trim().slice(0, 28)));
out.hubButtons = openers;
out.toCity = await click(/Город/);
await sleep(1300);
out.openModes = await click(/Полигон/);
await sleep(1000);
out.modalTitle = await page.evaluate(() => document.body.innerText.match(/Полигон и испытания|Испытания/)?.[0] ?? null);
// Скроллим к секции боссов
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /Страж Первого Света/.test(x.textContent || ''));
  b?.scrollIntoView({ block: 'center' });
});
await sleep(500);
out.legendSection = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /Страж Первого Света/.test(x.textContent || ''));
  if (!b) return null;
  const sec = b.parentElement;
  return { buttons: sec.querySelectorAll('button').length, text: sec.innerText.slice(0, 700), rect: (() => { const r = sec.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })() };
});
await page.screenshot({ path: `${OUT}-list.png` });
// Клик по боссу 0
out.pick = await click(/Страж Первого Света/);
await sleep(3200);
out.battle = await page.evaluate(() => {
  const eng = window.__combatEngine;
  const st = eng?.active ? eng.getRenderState() : null;
  return {
    active: !!eng?.active,
    allies: st?.units?.filter((u) => u.team === 'ally').length,
    enemies: st?.units?.filter((u) => u.team === 'enemy').map((u) => `${u.id}:${u.level}`),
    hudText: document.body.innerText.match(/Легенда · [^\n]+/)?.[0] ?? null,
  };
});
await page.screenshot({ path: `${OUT}-battle.png` });
// Разворачиваем оверлей и пропускаем бой
await page.evaluate(() => { const el = document.querySelector('[data-debug-overlay]'); if (el instanceof HTMLElement) el.click(); });
await sleep(700);
out.skip = await click(/Пропустить бой/);
await sleep(2600);
out.result = await page.evaluate(() => ({
  text: (document.body.innerText.match(/Титул получен[^\n]*|Победа|ПОБЕДА|Легенда · [^\n]+/g) || []).slice(0, 4),
  continueBtn: !!([...document.querySelectorAll('button')].find((x) => /Продолжить|Забрать|К карте|В хаб/.test(x.textContent || ''))),
}));
await page.screenshot({ path: `${OUT}-result.png` });
const save1 = await page.evaluate(() => JSON.parse(localStorage.getItem('astraea_save_v1') || '{}'));
out.save1 = { legendCleared: save1.legendCleared, titles: save1.titles, gold: save1.gold, diamonds: save1.diamonds, scrolls: save1.scrolls, lumen: save1.owned?.lumen, stage: save1.stage };
out.errs = errs.slice(0, 5);
console.log(JSON.stringify(out, null, 1));
await b.close();
server.close();
