#!/usr/bin/env node
// 5.4: Enter в подготовке запускает бой, Esc — назад, на десктопе видна подсказка клавиш.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const DIST = '/root/projects/GrenkaGame/dist';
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
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 860 });
page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
const openPrep = async () => {
  await page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
  await sleep(2400);
  const clicked = await page.evaluate(() => {
    const bs = [...document.querySelectorAll('button')];
    const b = bs.find((x) => /Старт/i.test(x.textContent || '') && x.getBoundingClientRect().width > 60);
    if (b) b.click();
    return b ? b.textContent.trim().slice(0, 40) : null;
  });
  await sleep(1200);
  const prep = await page.evaluate(() => /НАЧАТЬ БОЙ/.test(document.body.innerText));
  const hint = await page.evaluate(() => {
    const k = [...document.querySelectorAll('kbd')].map((e) => e.textContent);
    return { kbds: k, visible: [...document.querySelectorAll('kbd')].some((e) => e.getBoundingClientRect().width > 0) };
  });
  return { clicked, prep, hint };
};
const res = { tag: 'desktop' };
res.open = await openPrep();
res.openPrep2 = null;
if (res.open.prep) {
  await page.screenshot({ path: '/root/.hermes/cache/scratch/enter-prep.png' });
  // Esc → назад к карте
  await page.keyboard.press('Escape');
  await sleep(700);
  res.afterEscPrep = await page.evaluate(() => /НАЧАТЬ БОЙ/.test(document.body.innerText));
  // снова в подготовку, Enter → бой
  res.reopen = await openPrep();
  if (res.reopen.prep) {
    await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
  }
  await page.keyboard.press('Enter');
  await sleep(1600);
  res.afterEnter = await page.evaluate(() => ({
    prep: /НАЧАТЬ БОЙ/.test(document.body.innerText),
    canvas: !!document.querySelector('canvas'),
    battleHud: /Волна|Авто|x\d|УЛЬТ|Ульта/i.test(document.body.innerText),
  }));
  await page.screenshot({ path: '/root/.hermes/cache/scratch/enter-battle.png' });
}
console.log(JSON.stringify({ res, errs: errs.slice(0, 4) }, null, 1));
await browser.close();
server.close();
