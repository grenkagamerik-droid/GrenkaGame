// Полный прогон боя до экрана результата: тайминги, состояние движка, скриншоты.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const root = path.resolve('dist');
const server = http.createServer((req, res) => {
  let rel; try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { rel = '/'; }
  let fp = path.join(root, rel === '/' ? 'index.html' : rel);
  if (!fp.startsWith(root) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(root, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844 });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(2500);
const clickText = async (src, settle = 1000) => {
  const ok = await page.evaluate((s) => { const rx = new RegExp(s); const b = [...document.querySelectorAll('button')].find((x) => rx.test((x.innerText || '').trim())); if (!b) return false; b.click(); return true; }, src);
  if (ok) await sleep(settle); return ok;
};
const step = async (label, re, settle) => console.log(label, await clickText(re, settle));
await step('start', '^Старт');
for (let i = 0; i < 4; i++) await step('skip' + i, 'Пропустить', 500);
await step('begin', 'НАЧАТЬ БОЙ', 1800);
await step('skipb', 'Пропустить', 400);
// Авто + скорость 3x
const autoTxt = await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^Авто/.test((x.innerText || '').trim())); if (!b) return null; if (/Выкл/.test(b.innerText)) b.click(); return b.innerText; });
console.log('auto->', autoTxt);
const spd = await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(1x|2x|3x)$/.test((x.innerText || '').trim())); if (!b) return null; let t = b.innerText.trim(); for (let i = 0; i < 2; i++) { b.click(); } return b.innerText.trim(); });
console.log('speed->', spd);
const keys = await page.evaluate(() => { const e = window.__combatEngine; return e ? Object.keys(e).slice(0, 80) : null; });
console.log('engine keys', keys);
const t0 = Date.now();
let last = '';
let done = false;
for (let i = 0; i < 200; i++) {
  await sleep(500);
  const snap = await page.evaluate(() => {
    const e = window.__combatEngine;
    const txt = document.body.innerText;
    const res = /ПОБЕДА|ПОРАЖЕНИЕ|Победа|Поражение|Награды|Награда/.test(txt);
    if (!e) return { res, txt: txt.slice(0, 200) };
    const u = (e.units || []).map((x) => `${x.name}:${Math.max(0, Math.round(x.hp))}`).join(' ');
    return { res, phase: e.phase, active: e.active, t: e.time ?? e.t ?? e.elapsed, u };
  });
  if (i % 8 === 0) console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', JSON.stringify(snap));
  last = JSON.stringify(snap);
  if (snap.res) { done = true; break; }
}
console.log('done', done, 'elapsed', ((Date.now() - t0) / 1000).toFixed(1), last.slice(0, 300));
await sleep(1200);
await page.screenshot({ path: '/root/screenshots/result_screen.png' });
const resTxt = await page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | ').slice(0, 800));
console.log('RESULT TEXT:', resTxt);
console.log('errs', errs.slice(0, 6));
await browser.close(); server.close();
