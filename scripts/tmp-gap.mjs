#!/usr/bin/env node
// Замер контакта в живом бою: на каждом кадре ближней атаки сравниваем
// экранные рамки атакующего и его цели в момент вершины удара (atkPhase ≈ apex).
//   зазор > 0  — удар «в воздух» (между силуэтами щель)
//   зазор ≤ 0  — силуэты соприкасаются/перекрываются (контакт)
// --sec=22 --speed=0.18 --out=/path/samples.json [--view=side]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import puppeteer from 'puppeteer-core';

const argv = process.argv.slice(2);
const strArg = (n, d) => { const h = argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const SEC = Number(strArg('sec', '22'));
const SPEED = Number(strArg('speed', '0.18'));
const OUT = strArg('out', '/root/.hermes/cache/scratch/gap/samples.json');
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
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
await page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
await sleep(2200);
await page.evaluate((v) => {
  try {
    const s = JSON.parse(localStorage.getItem('astraea_save_v1') || '{}');
    s.battleView = v;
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
  const ok = await page.evaluate(() => !!document.querySelector('canvas') && !!document.querySelector('button[aria-label=\"Режим боя\"]'));
  if (ok) break; await sleep(200);
}
await sleep(3200);

// Сэмплер в странице: копит по каждой атаке кадр, ближайший к вершине удара.
await page.evaluate(() => {
  const S = { samples: [], frames: 0, stopFrames: 0, running: true };
  window.__gap = S;
  const APEX = 0.3 * 0.45;
  const act = new Map();
  const tick = () => {
    if (!S.running) return;
    const e = window.__combatEngine;
    const a = window.__arena3d;
    if (e && a && e.units && a.getUnitBoxes) {
      S.frames += 1;
      if (e.hitstop > 0) S.stopFrames += 1;
      const boxes = new Map(a.getUnitBoxes().map((b) => [b.uid, b]));
      const live = new Set();
      for (const u of e.units) {
        const melee = u.cfg && u.cfg.range <= 0.22;
        if (!melee || !u.alive || u.atkPhase <= 0) continue;
        live.add(u.uid);
        const A = boxes.get(u.uid);
        const T = boxes.get(u.tgtUid);
        if (!A || !T) continue;
        // Зазор по X между силуэтами (союзник бьёт вправо, враг — влево).
        const gap = u.team === 'ally' ? T.x0 - A.x1 : A.x0 - T.x1;
        const ovY = Math.min(A.y1, T.y1) - Math.max(A.y0, T.y0);
        const prev = act.get(u.uid);
        const near = Math.abs(u.atkPhase - APEX);
        // Берём самый тесный кадр атаки (минимальный зазор) и пишем, на какой фазе.
        if (!prev || gap < prev.gap || (gap === prev.gap && near < prev.near)) {
          act.set(u.uid, {
            uid: u.uid, team: u.team, near, t: e.timer,
            ap: +u.atkPhase.toFixed(3), gap: +gap.toFixed(1), ovY: +ovY.toFixed(1),
            aw: +(A.x1 - A.x0).toFixed(0), tw: +(T.x1 - T.x0).toFixed(0),
            ax: [A.x0, A.x1].map((x) => +x.toFixed(0)), tx: [T.x0, T.x1].map((x) => +x.toFixed(0)),
            engaged: !!u.engaged,
            dbg: {
              fw: +a.floorW().toFixed(2),
              home: a.slotByUid?.get(u.uid),
              off: a.engageOff?.get(u.uid),
              tslot: a.slotByUid?.get(u.tgtUid),
              toff: a.engageOff?.get(u.tgtUid),
            },
          });
        }
      }
      for (const [uid, s] of act) {
        if (!live.has(uid)) { S.samples.push(s); act.delete(uid); }
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
await page.evaluate((sp) => { try { window.__combatEngine.speed = sp; } catch {} }, SPEED);
await sleep(SEC * 1000);
const res = await page.evaluate(() => {
  window.__gap.running = false;
  const a = window.__arena3d;
  const cx = (x, z) => { const b = a.sideRect(x, z, 0.04, 1, 0); return +((b.x0 + b.x1) / 2).toFixed(1); };
  const cy = (x, z) => { const b = a.sideRect(x, z, 0.04, 1, 0); return +((b.y0 + b.y1) / 2).toFixed(1); };
  const p = (x, z) => [cx(x, z), cy(x, z)];
  const geom = {
    pxPerX: +(cx(0.5, 0) - cx(-0.5, 0)).toFixed(1),
    zShiftX: +(cx(0, 0.5) - cx(0, 0)).toFixed(1),
    zShiftY: +(cy(0, 0.5) - cy(0, 0)).toFixed(1),
    pts: { A: p(-0.55, 1.82), B: p(0.55, 1.82), C: p(-1.36, -1.56), D: p(1.2, 0.13) },
  };
  return { samples: window.__gap.samples, frames: window.__gap.frames, stopFrames: window.__gap.stopFrames, geom };
});
const gaps = res.samples.map((s) => s.gap).sort((a, b) => a - b);
const q = (p) => (gaps.length ? gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * p))] : null);
const out = {
  view: VIEW, speed: SPEED, frames: res.frames,
  hitstopShare: res.frames ? +(res.stopFrames / res.frames).toFixed(3) : 0,
  attacks: res.samples.length,
  gapPx: { min: gaps[0] ?? null, p10: q(0.1), median: q(0.5), p90: q(0.9), max: gaps[gaps.length - 1] ?? null },
  contactShare: res.samples.length ? +(res.samples.filter((s) => s.gap <= 0).length / res.samples.length).toFixed(2) : null,
  overlapYmin: res.samples.length ? Math.min(...res.samples.map((s) => s.ovY)) : null,
  samples: res.samples,
  geom: res.geom,
  errs: errs.slice(0, 4),
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(JSON.stringify({ ...out, samples: out.samples.slice(0, 2).map((s) => ({ ...s, dbg: undefined })), geom: out.geom, attacks: out.attacks, gapPx: out.gapPx, hitstopShare: out.hitstopShare, frames: out.frames, errs: out.errs }, null, 1));
await browser.close();
server.close();
