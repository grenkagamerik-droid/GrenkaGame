#!/usr/bin/env node
// Скриншот боя GrenkaGame (живой сайт, --url=… или --dist=dist) через «Старт» → «НАЧАТЬ БОЙ».
// Запуск:  node scripts/_shot-tmp.mjs --out=/root/screenshots/battle.png --wait=4500 [--width=390 --height=844] [--url=… | --dist=dist]
// ВАЖНО: puppeteer-core резолвится от каталога ЭТОГО файла (ESM). Копировать в
// /root/projects/GrenkaGame/scripts/_shot-tmp.mjs (там есть node_modules) и удалить после прогона;
// из scratch скрипт падает ERR_MODULE_NOT_FOUND, даже если cwd проекта.
// Печатает JSON: {clickedStart, clickedBegin, info:{canvases, modeBtn, arenaBoxes}, errs, out}.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import puppeteer from 'puppeteer-core';

const argv = process.argv.slice(2);
const strArg = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const numArg = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  const n = hit ? Number(hit.slice(name.length + 3)) : NaN;
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
const OUT = strArg('out', '/root/screenshots/battle.png');
const WAIT = numArg('wait', 4500);
const WIDTH = numArg('width', 390);
const HEIGHT = numArg('height', 844);
const distArg = strArg('dist', '');
const urlArg = strArg('url', '') || 'https://grenkagamerik-droid.github.io/GrenkaGame/';
const CHROME = process.env.CHROME_PATH || '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
async function startDist(dir) {
  const root = path.resolve(dir);
  const server = http.createServer((req, res) => {
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { rel = '/'; }
    let fp = path.join(root, rel === '/' ? 'index.html' : rel);
    if (!fp.startsWith(root) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(root, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/`, server };
}

let dist = null;
let target = urlArg;
if (distArg) {
  dist = await startDist(distArg);
  target = dist.url;
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.setViewport({ width: WIDTH, height: HEIGHT });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
await page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
await sleep(2500);
const clickByText = async (src, settle = 1300) => {
  const ok = await page.evaluate((s) => {
    const rx = new RegExp(s);
    const b = [...document.querySelectorAll('button')].find((x) => rx.test((x.innerText || '').trim()));
    if (!b) return false;
    b.click();
    return true;
  }, src);
  if (ok) await sleep(settle);
  return ok;
};
const a = await clickByText('^Старт');
const b = await clickByText('НАЧАТЬ БОЙ');
for (let i = 0; i < 50; i += 1) {
  const ok = await page.evaluate(() => !!document.querySelector('canvas') && !!document.querySelector('button[aria-label="Режим боя"]'));
  if (ok) break;
  await sleep(200);
}
await sleep(WAIT);
await page.screenshot({ path: OUT });
const info = await page.evaluate(() => ({
  canvases: [...document.querySelectorAll('canvas')].map((c) => ({ w: c.clientWidth, h: c.clientHeight, aw: c.width, ah: c.height })),
  modeBtn: document.querySelector('button[aria-label="Режим боя"]')?.innerText || null,
  arenaBoxes: (() => { try { return window.__arena3d?.getUnitBoxes?.() ?? null; } catch { return null; } })(),
}));
console.log(JSON.stringify({ target, clickedStart: a, clickedBegin: b, info, errs, out: OUT }, null, 1));
await browser.close();
if (dist) dist.server.close();
