#!/usr/bin/env node
// Серия кадров боя для оценки «живости». --view=side|3d --seed=default|mid --out=prefix
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import puppeteer from 'puppeteer-core';

const argv = process.argv.slice(2);
const strArg = (n, d) => { const h = argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const VIEW = strArg('view', 'side');
const OUT = strArg('out', '/root/.hermes/cache/scratch/seq');
const N = Number(strArg('n', '16'));
const SLOW = Number(strArg('slow', '0.18'));
const STEP = Number(strArg('step', '700'));
const DIST = '/root/projects/GrenkaGame/dist';
const CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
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
// ставим режим вида до старта боя
await page.evaluate((v) => {
  try {
    const s = JSON.parse(localStorage.getItem('astraea_save_v1') || '{}');
    s.battleView = v;
    if (v === '3d') s.renderMode = '3d';
    localStorage.setItem('astraea_save_v1', JSON.stringify(s));
  } catch {}
}, VIEW);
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
const a = await clickByText('^Старт');
const b = await clickByText('НАЧАТЬ БОЙ');
for (let i = 0; i < 60; i += 1) {
  const ok = await page.evaluate(() => !!document.querySelector('canvas') && !!document.querySelector('button[aria-label="Режим боя"]'));
  if (ok) break; await sleep(200);
}
// пропустить обучение, если карточка есть
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /Пропустить/i.test(x.innerText || ''));
  if (b) b.click();
});
await sleep(400);
// замедляем движок, чтобы поймать геометрию замаха/выпада на медленном SwiftShader
await page.evaluate((sp) => { const e = window.__combatEngine; if (e) e.speed = sp; }, SLOW);
await sleep(500);
const stats = [];
for (let i = 0; i < N; i += 1) {
  await page.screenshot({ path: `${OUT}-${String(i).padStart(2, '0')}.png` });
  const st = await page.evaluate(() => {
    const e = window.__combatEngine;
    const a3 = window.__arena3d;
    if (!e) return { tick: null };
    const S = e.getRenderState ? e.getRenderState() : null;
    const hud = e.getHudSnapshot ? e.getHudSnapshot() : null;
    return {
      timer: Math.round((e.getTimer ? e.getTimer() : e.timer) * 10) / 10,
      units: S ? S.units.map((u) => ({ uid: u.uid, id: u.id, team: u.team, nx: +u.nx.toFixed(3), ny: +u.ny.toFixed(3), tgt: u.tgtUid, eng: !!u.engaged, hp: Math.round(u.hp), maxHp: Math.round(u.maxHp), atk: +u.atkPhase.toFixed(2), mov: u.moving, alive: u.alive })) : null,
      projs: S ? S.projs.length : null,
      vfx: S ? S.vfx.map((v) => v.type).join(',') : null,
      floats: S ? S.floats.length : null,
      boxes: a3 && a3.getUnitBoxes ? a3.getUnitBoxes() : null,
      arena3d: !!a3,
      canvases: document.querySelectorAll('canvas').length,
    };
  });
  stats.push(st);
  await sleep(STEP);
}
console.log(JSON.stringify({ clickedStart: a, clickedBegin: b, view: VIEW, stats, errs: errs.slice(0, 5) }, null, 1));
await browser.close();
server.close();
