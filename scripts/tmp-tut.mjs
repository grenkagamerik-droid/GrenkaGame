#!/usr/bin/env node
// 5.1 Онбординг: 4 шага на свежем сейве, «Дальше» листает, «Готово» закрывает навсегда,
// в бою карточка шага 2 сидит под верхним HUD. Плюс проверка размеров кнопок (≥44px).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const DIST = '/root/projects/GrenkaGame/dist';
const OUT = '/root/.hermes/cache/scratch/tut';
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
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const errs = [];
const dialogInfo = (page) => page.evaluate(() => {
  const d = document.querySelector('[role="dialog"][aria-label^="Обучение"]');
  if (!d) return null;
  const r = d.getBoundingClientRect();
  const btns = [...d.querySelectorAll('button')].map((b) => {
    const q = b.getBoundingClientRect();
    return { label: (b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 20), w: Math.round(q.width), h: Math.round(q.height) };
  });
  const hit = (el) => { const q = el.getBoundingClientRect(); return !(r.right < q.left || r.left > q.right || r.bottom < q.top || r.top > q.bottom); };
  const startBtn = [...document.querySelectorAll('button')].find((x) => /^Старт$/i.test((x.textContent || '').trim()));
  const navBtns = [...document.querySelectorAll('button')].filter((x) => /^(Город|Пригород|Кампания|Герои|Кодекс)$/i.test((x.textContent || '').replace(/\s+/g, ' ').trim()));
  return { label: d.getAttribute('aria-label'), box: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }, btns, coverStart: startBtn ? hit(startBtn) : null, coverNav: navBtns.filter(hit).length };
});
const run = async (w, h, tag) => {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h });
  page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
  await page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
  await sleep(2600);
  const res = { tag, steps: [] };
  res.steps.push(await dialogInfo(page));
  await page.screenshot({ path: `${OUT}-${tag}-0.png` });
  for (let i = 0; i < 3; i += 1) {
    await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"][aria-label^="Обучение"]');
      const bs = d ? [...d.querySelectorAll('button')] : [];
      const next = bs.find((b) => /Дальше|Готово/.test(b.textContent || ''));
      if (next) next.click();
    });
    await sleep(450);
    res.steps.push(await dialogInfo(page));
    if (i === 2) await page.screenshot({ path: `${OUT}-${tag}-3.png` });
  }
  // закрыть «Готово»
  await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"][aria-label^="Обучение"]');
    const next = d ? [...d.querySelectorAll('button')].find((b) => /Готово/.test(b.textContent || '')) : null;
    if (next) next.click();
  });
  await sleep(500);
  res.afterDone = await dialogInfo(page);
  await page.reload({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
  await sleep(2400);
  res.afterReload = await dialogInfo(page);
  await page.close();
  return res;
};
const out = { hubMobile: await run(390, 844, 'm'), hubDesktop: await run(1280, 860, 'd') };

// Бой: свежий сейв → «Старт» → карточка шага 2 («Бой») в бою, под верхним HUD.
{
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
  await page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
  await sleep(2400);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /Старт/i.test(x.textContent || '') && x.getBoundingClientRect().width > 60);
    if (b) b.click();
  });
  await sleep(1300);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /НАЧАТЬ БОЙ/.test(x.textContent || ''));
    if (b) b.click();
  });
  await sleep(2200);
  out.battle = await dialogInfo(page);
  await page.screenshot({ path: `${OUT}-battle.png` });
  await page.close();
}
console.log(JSON.stringify({ out, errs: errs.slice(0, 4) }, null, 1));
await browser.close();
server.close();
