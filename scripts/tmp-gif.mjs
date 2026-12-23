#!/usr/bin/env node
// GIF-серия боя в замедлении: снимаем N кадров подряд, пишем метки игрового
// времени (timer), чтобы потом собрать GIF с честными задержками.
// --out=prefix --n=48 --speed=0.08 --clip=x,y,w,h
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import puppeteer from 'puppeteer-core';

const argv = process.argv.slice(2);
const strArg = (n, d) => { const h = argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const OUT = strArg('out', '/root/.hermes/cache/scratch/gif/b');
const N = Number(strArg('n', '48'));
const SPEED = Number(strArg('speed', '0.08'));
const CLIP = strArg('clip', '0,250,390,360').split(',').map(Number);
const WARM = Number(strArg('warm', '4200'));
const DIST = '/root/projects/GrenkaGame/dist';
const CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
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
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844 });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
await page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
await sleep(2200);
await page.evaluate(() => {
  try {
    const s = JSON.parse(localStorage.getItem('astraea_save_v1') || '{}');
    s.battleView = 'side';
    localStorage.setItem('astraea_save_v1', JSON.stringify(s));
  } catch {}
});
await page.reload({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
await sleep(1800);
const clickByText = async (src, settle = 1200) => {
  const ok = await page.evaluate((s) => {
    const rx = new RegExp(s);
    const b = [...document.querySelectorAll('button')].find((x) => rx.test((x.innerText || '').trim()));
    if (!b) return false; b.click(); return true;
  }, src);
  if (ok) await sleep(settle);
  return ok;
};
await clickByText('^Старт');
await clickByText('НАЧАТЬ БОЙ');
for (let i = 0; i < 60; i += 1) {
  const ok = await page.evaluate(() => !!document.querySelector('canvas') && !!document.querySelector('button[aria-label="Режим боя"]'));
  if (ok) break; await sleep(200);
}
await sleep(WARM);
// --at=С: сколько секунд боя «промотать» на скорости 1 перед съёмкой
// (иначе все прогоны ловят один и тот же момент у начала схватки).
const AT = Number(strArg('at', '0'));
if (AT > 0) {
  await page.evaluate(() => { try { window.__combatEngine.speed = 1; } catch {} });
  await sleep(AT * 1000);
}
await page.evaluate((sp) => { try { window.__combatEngine.speed = sp; } catch {} }, SPEED);
const clip = { x: CLIP[0], y: CLIP[1], width: CLIP[2], height: CLIP[3] };
const meta = [];
for (let i = 0; i < N; i += 1) {
  const t0 = await page.evaluate(() => {
    const e = window.__combatEngine;
    return e ? { timer: e.getTimer ? e.getTimer() : e.timer, cuts: !!(e.getHudSnapshot && e.getHudSnapshot().ultCutIn) } : null;
  });
  await page.screenshot({ path: `${OUT}-${String(i).padStart(3, '0')}.png`, clip });
  const t1 = await page.evaluate(() => {
    const e = window.__combatEngine;
    return e ? { timer: e.getTimer ? e.getTimer() : e.timer, cuts: !!(e.getHudSnapshot && e.getHudSnapshot().ultCutIn) } : null;
  });
  meta.push({ i, t0: t0 ? t0.timer : null, t1: t1 ? t1.timer : null, cuts: t0 ? t0.cuts : false });
}
fs.writeFileSync(`${OUT}-meta.json`, JSON.stringify({ speed: SPEED, clip, meta, errs: errs.slice(0, 5) }, null, 1));
console.log(JSON.stringify({ frames: N, speed: SPEED, first: meta[0], last: meta[meta.length - 1], errs: errs.slice(0, 3) }));
await browser.close();
server.close();
