#!/usr/bin/env node
// Проверка «Совета дня» (5.7): кнопка на карте, открытие карточки, скрины 390/1280.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const DIST = '/root/projects/GrenkaGame/dist';
const OUT = '/root/.hermes/cache/scratch/tip';
const CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
const root = path.resolve(DIST);
const server = http.createServer((req, res) => {
  let rel; try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { rel = '/'; }
  let fp = path.join(root, rel === '/' ? 'index.html' : rel);
  if (!fp.startsWith(root) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(root, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const target = `http://127.0.0.1:${server.address().port}/`;
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const errs = [];
const run = async (w, h, tag) => {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h });
  page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
  await page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
  await sleep(2600);
  // Свежий сейв открывается на карте кампании; если нет — ищем кнопку навигации «Кампания».
  const onMap = await page.evaluate(() => !!document.querySelector('button[aria-label="Совет дня"]'));
  if (!onMap) {
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => /Кампания|Поход/i.test(x.innerText || '') || /кампани/i.test(x.getAttribute('aria-label') || ''));
      if (b) b.click();
    });
    await sleep(1600);
  }
  const res = { tag };
  res.hasBtn = await page.evaluate(() => !!document.querySelector('button[aria-label="Совет дня"]'));
  res.btnBox = await page.evaluate(() => {
    const b = document.querySelector('button[aria-label="Совет дня"]');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  });
  await page.screenshot({ path: `${OUT}-${tag}-map.png` });
  res.cover = await page.evaluate(() => {
    const b = document.querySelector('button[aria-label="Совет дня"]');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return el ? { tag: el.tagName, cls: String(el.className).slice(0, 90), aria: el.getAttribute('aria-label') } : null;
  });
  if (res.hasBtn) {
    await page.evaluate(() => document.querySelector('button[aria-label="Совет дня"]')?.click());
    await sleep(600);
    res.dialog = await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"][aria-label="Совет дня"]');
      if (!d) return null;
      const p = d.querySelector('p');
      const btn = [...d.querySelectorAll('button')].find((b) => /Понятно/.test(b.innerText || ''));
      const r = btn ? btn.getBoundingClientRect() : null;
      const dr = d.querySelector('div[class*="max-w"]')?.getBoundingClientRect();
      return {
        text: p ? p.innerText : '',
        closeBox: r ? { w: Math.round(r.width), h: Math.round(r.height) } : null,
        card: dr ? { x: Math.round(dr.x), y: Math.round(dr.y), w: Math.round(dr.width), h: Math.round(dr.height) } : null,
      };
    });
    await page.screenshot({ path: `${OUT}-${tag}-dialog.png` });
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => /Понятно/.test(x.innerText || ''));
      if (b) b.click();
    });
    await sleep(400);
    res.closed = await page.evaluate(() => !document.querySelector('[role="dialog"][aria-label="Совет дня"]'));
  }
  await page.close();
  return res;
};
const out = [await run(390, 844, 'm'), await run(1280, 860, 'd')];
console.log(JSON.stringify({ out, errs: errs.slice(0, 4) }, null, 1));
await browser.close();
server.close();
