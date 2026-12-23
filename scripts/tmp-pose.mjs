#!/usr/bin/env node
// Позы удара: фиксируем фазу atkPhase у ближнего бойца и снимаем крупные кропы.
// node scripts/tmp-pose.mjs --out=/root/.hermes/cache/scratch/anim/pose
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import puppeteer from 'puppeteer-core';

const argv = process.argv.slice(2);
const strArg = (n, d) => { const h = argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const OUT = strArg('out', '/root/.hermes/cache/scratch/anim/pose');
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
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844 });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
await page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
await sleep(2000);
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
for (let i = 0; i < 80; i += 1) {
  const ok = await page.evaluate(() => !!document.querySelector('canvas') && !!document.querySelector('button[aria-label="Режим боя"]'));
  if (ok) break; await sleep(200);
}
await sleep(2600); // даём ближникам сойтись

// Замораживаем бой и выбираем ближнего союзника, который уже у цели.
const pick = await page.evaluate(() => {
  const e = window.__combatEngine;
  if (!e) return { err: 'no engine' };
  e.speed = 0;
  const all = e.units;
  const melee = all.filter((u) => u.alive && u.team === 'ally' && u.cfg.range <= 0.22);
  const melee2 = melee.length ? melee : all.filter((u) => u.alive && u.team === 'enemy' && u.cfg.range <= 0.22);
  let best = null;
  let bestD = 1e9;
  for (const u of melee2) {
    for (const t of all) {
      if (!t.alive || t.team === u.team) continue;
      const d = Math.hypot((t.nx - u.nx) * 0.27, t.ny - u.ny);
      if (d < bestD) { bestD = d; best = { u, t }; }
    }
  }
  if (!best) return { err: 'no melee' };
  const { u, t } = best;
  void t;
  // В боковом ракурсе смещение выпада идёт по оси X и по знаку команды:
  // движку важен только модуль вектора выпада.
  const L = 0.052;
  u.lungeX = 0;
  u.lungeY = L;
  u.faceY = 0;
  u.faceX = u.team === 'ally' ? 1 : -1;
  u.atkPhase = 0;
  window.__hold = { uid: u.uid, phase: 0 };
  window.__poseTick = () => {
    const h = window.__hold;
    const ee = window.__combatEngine;
    if (!h || !ee) return;
    const uu = ee.units.find((x) => x.uid === h.uid);
    if (uu) uu.atkPhase = h.phase;
    requestAnimationFrame(window.__poseTick);
  };
  requestAnimationFrame(window.__poseTick);
  return { ok: true, id: u.id, team: u.team, role: u.cfg.role, dist: +bestD.toFixed(3) };
});
console.log('pick', JSON.stringify(pick), 'errs', errs.slice(0, 3));

const clips = await page.evaluate(() => {
  const a = window.__arena3d;
  const el = a.renderer.domElement;
  const r = el.getBoundingClientRect();
  const b = a.getUnitBoxes().find((x) => x.uid === window.__hold.uid);
  if (!b) return null;
  const sx = r.width / a.canvasW; const sy = r.height / a.canvasH;
  const padL = 18, padR = 56, padT = 54, padB = 14;
  return {
    x: Math.max(0, Math.round(r.left + b.x0 * sx - padL)),
    y: Math.max(0, Math.round(r.top + b.y0 * sy - padT)),
    width: Math.round((b.x1 - b.x0) * sx + padL + padR),
    height: Math.round((b.y1 - b.y0) * sy + padT + padB),
  };
});
console.log('clip', JSON.stringify(clips));
const phases = [0.30, 0.26, 0.21, 0.16, 0.135, 0.10, 0.06, 0.02];
const shots = [];
for (let i = 0; i < phases.length; i += 1) {
  await page.evaluate((ph) => { window.__hold.phase = ph; }, phases[i]);
  await sleep(160);
  const probe = await page.evaluate(() => {
    const st = window.__combatEngine.getRenderState();
    const u = st.units.find((x) => x.uid === window.__hold.uid);
    const en = st.units.filter((x) => x.team !== u.team && x.alive).map((x) => ({ id: x.id, nx: +x.nx.toFixed(3), ny: +x.ny.toFixed(3) }));
    const al = st.units.filter((x) => x.team === u.team && x.alive).map((x) => ({ id: x.id, nx: +x.nx.toFixed(3), ny: +x.ny.toFixed(3) }));
    const a3 = window.__arena3d;
    let node = null;
    try { node = a3?.nodes?.get(window.__hold.uid); } catch { /* ignore */ }
    return { atkPhase: u?.atkPhase, nx: +u.nx.toFixed(3), ny: +u.ny.toFixed(3), al, en, kind: node ? (node.rig ? 'rig' : node.sprite ? 'sprite' : '?') : 'no-node' };
  });
  if (i === 0) console.log('probe', phases[i], JSON.stringify(probe));
  else console.log('probe', phases[i], JSON.stringify({ atkPhase: probe.atkPhase, kind: probe.kind }));
  const f = `${OUT}-${String(i).padStart(2, '0')}.png`;
  await page.screenshot({ path: f, clip: clips });
  shots.push({ phase: phases[i], clip: clips });
}
console.log(JSON.stringify(shots));
await browser.close();
server.close();
