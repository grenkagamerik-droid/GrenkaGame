#!/usr/bin/env node
// Позиции юнитов в бою (для проверки раскладки). --view=side|3d --seed=default|mid
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import puppeteer from 'puppeteer-core';

const argv = process.argv.slice(2);
const strArg = (n, d) => { const h = argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const VIEW = strArg('view', 'side');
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
await page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
await sleep(2200);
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
await clickByText('^Старт');
await clickByText('НАЧАТЬ БОЙ');
for (let i = 0; i < 60; i += 1) {
  const ok = await page.evaluate(() => !!document.querySelector('canvas') && !!document.querySelector('button[aria-label="Режим боя"]'));
  if (ok) break; await sleep(200);
}
await sleep(1500);
const boxes = await page.evaluate(() => {
  const a = window.__arena3d;
  if (!a || !a.getUnitBoxes) return null;
  return { cw: a.canvasW, ch: a.canvasH, boxes: a.getUnitBoxes() };
});
if (boxes) {
  const B = boxes.boxes;
  console.log(`canvas ${boxes.cw}x${boxes.ch}`);
  for (const b of B) {
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    const clipL = Math.max(0, -b.x0), clipR = Math.max(0, b.x1 - boxes.cw);
    console.log(`${b.team.padEnd(5)} x[${b.x0.toFixed(0)},${b.x1.toFixed(0)}] y[${b.y0.toFixed(0)},${b.y1.toFixed(0)}] w=${w.toFixed(0)} h=${h.toFixed(0)} clip=${clipL.toFixed(0)}/${clipR.toFixed(0)}`);
  }
  // взаимные перекрытия: доля меньшей площади
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
    const a = B[i], b = B[j];
    const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    if (ox > 0 && oy > 0) {
      const aa = (a.x1 - a.x0) * (a.y1 - a.y0), ab = (b.x1 - b.x0) * (b.y1 - b.y0);
      const frac = (ox * oy) / Math.min(aa, ab);
      if (frac > 0.05) console.log(`overlap ${a.team}#${i}×${b.team}#${j}: ${(frac * 100).toFixed(0)}% (ox=${ox.toFixed(0)}px)`);
    }
  }
}
const map = await page.evaluate(() => {
  const a = window.__arena3d;
  if (!a || !a.toWorld) return null;
  const out = { fw: a.floorW ? a.floorW() : null, upp: a.unitsPerPxAtZ0 ? a.unitsPerPxAtZ0() : null, pts: [] };
  for (const nx of [0.27, 0.5, 0.73]) {
    for (const ny of [0.196, 0.278, 0.36, 0.5, 0.56, 0.648, 0.736]) {
      const w = a.toWorld(nx, ny);
      const p = a.sideRect(w.x, w.z, 0, 1, 0);
      const b = a.sideRect(w.x, w.z, 0, 2.17, 0.6);
      out.pts.push({ nx, ny, sx: +(p.x0).toFixed(0), sy: +(p.y0).toFixed(0), h: +(b.y0 - b.y1).toFixed(0), w: +(b.x1 - b.x0).toFixed(0) });
    }
  }
  return out;
});
if (map) {
  console.log('fw', map.fw, 'upp', map.upp);
  for (const p of map.pts) console.log(`nx${p.nx} ny${p.ny} -> x=${p.sx} y=${p.sy} h=${p.h} w=${p.w}`);
}
const st = await page.evaluate(() => {
  const e = window.__combatEngine;
  if (!e) return { err: 'no engine' };
  const S = e.getRenderState ? e.getRenderState() : null;
  return {
    w: e.w, h: e.h, dpr: e.dpr,
    format: e.prog ? e.prog.format : null,
    renderMode: e.prog ? e.prog.renderMode : null,
    units: S ? S.units.map((u) => ({ id: u.id, team: u.team, nx: +u.nx.toFixed(3), ny: +u.ny.toFixed(3), isBoss: !!u.isBoss, alive: u.alive })) : null,
    sprW: [...document.querySelectorAll('canvas')].length,
  };
});
console.log(JSON.stringify(st, null, 1));
await browser.close();
server.close();
