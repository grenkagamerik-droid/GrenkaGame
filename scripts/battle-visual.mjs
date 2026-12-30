#!/usr/bin/env node
// Боевая визуальная регрессия (420×820): детерминированно прогоняет Blood-бой
// через BLOODIFY.advance(), проверяет инварианты камеры/HUD/цифр урона и
// кинематографичный ульт-кат-ин. Опционально сохраняет скриншоты.
//
// Запуск:
//   node scripts/battle-visual.mjs --dist=dist
//   node scripts/battle-visual.mjs --url=http://... --shots=/tmp/shots
//   node scripts/battle-visual.mjs --dist=dist --width=420 --height=820 --json
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import puppeteer from 'puppeteer-core';

const DEFAULT_CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const LIVE_URL = 'https://grenkagamerik-droid.github.io/GrenkaGame/';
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
const jsonMode = argv.includes('--json');
const distArg = strArg('dist', '');
const urlArg = strArg('url', '');
const shotsDir = strArg('shots', '');
const WIDTH = numArg('width', 420);
const HEIGHT = numArg('height', 820);
const TIMEOUT = numArg('timeout', 60000);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

function startDistServer(root) {
  const rootAbs = path.resolve(root);
  if (!fs.existsSync(path.join(rootAbs, 'index.html'))) {
    throw new Error(`В ${rootAbs} нет index.html — сначала соберите проект: npm run build`);
  }
  const server = http.createServer((req, res) => {
    let rel;
    try {
      rel = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    } catch {
      res.writeHead(400);
      res.end('bad request');
      return;
    }
    const target = path.resolve(rootAbs, '.' + rel);
    const safe = target === rootAbs || target.startsWith(rootAbs + path.sep);
    let file = safe && fs.existsSync(target) && fs.statSync(target).isFile() ? target : null;
    if (!file) file = path.join(rootAbs, 'index.html');
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  const sockets = new Set();
  server.on('connection', (sock) => {
    sockets.add(sock);
    sock.on('close', () => sockets.delete(sock));
  });
  server.closeAndDrop = () =>
    new Promise((resolve) => {
      for (const sock of sockets) sock.destroy();
      server.close(() => resolve());
    });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}/` });
    });
  });
}

const checks = [];
const record = (id, ok, message, details) => {
  const entry = { id, ok: Boolean(ok), message };
  if (details !== undefined) entry.details = details;
  checks.push(entry);
  if (!jsonMode) console.log(`${ok ? 'PASS' : 'FAIL'} [${id}] ${message}`);
  return Boolean(ok);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let dist = null;
let browser = null;
const errs = [];
let exitCode = 1;

try {
  let targetUrl;
  if (distArg) {
    dist = await startDistServer(distArg);
    targetUrl = urlArg || dist.url;
  } else {
    targetUrl = urlArg || LIVE_URL;
  }
  if (!jsonMode) console.log(`# Цель: ${targetUrl} | вьюпорт ${WIDTH}x${HEIGHT}`);

  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || DEFAULT_CHROME,
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--autoplay-policy=no-user-gesture-required',
      '--enable-unsafe-swiftshader',
    ],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: WIDTH, height: HEIGHT, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push('CONSOLE: ' + m.text());
  });

  const gotoHome = async () => {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        await page.goto(targetUrl, { waitUntil: 'networkidle2', timeout: TIMEOUT });
        return;
      } catch (e) {
        if (attempt === 3) throw e;
        await sleep(1000);
      }
    }
  };
  await gotoHome();
  await page.evaluate(() => localStorage.clear());
  try {
    await page.reload({ waitUntil: 'networkidle2', timeout: TIMEOUT });
  } catch {
    await gotoHome();
  }
  await sleep(1500);

  const clickByText = async (reSource, settle = 700) => {
    const ok = await page.evaluate((src) => {
      const rx = new RegExp(src);
      const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
      const b = [...document.querySelectorAll('button')].find(
        (x) => !x.disabled && rx.test(norm(x.textContent || x.innerText))
      );
      if (!b) return false;
      b.click();
      return true;
    }, reSource);
    if (ok) await sleep(settle);
    return ok;
  };

  for (let i = 0; i < 4; i += 1) {
    if (!(await clickByText('Пропустить', 250))) break;
  }
  const clickedStart = await clickByText('^Старт$', 1100);
  const clickedBegin = clickedStart && (await clickByText('НАЧАТЬ БОЙ', 900));

  const getFrame = () => page.frames().find((f) => f.url().includes('blood-battle'));
  let battleFrame = null;
  const frameDeadline = Date.now() + Math.min(TIMEOUT, 20000);
  while (Date.now() < frameDeadline) {
    const f = getFrame();
    if (f) {
      try {
        const booted = await f.evaluate(
          () => !!(window.BLOODIFY && window.BLOODIFY.state && window.BLOODIFY.state.booted)
        );
        if (booted) {
          battleFrame = f;
          break;
        }
      } catch {
        // iframe ещё грузится
      }
    }
    await sleep(250);
  }
  record('battle-opened', clickedStart && clickedBegin && !!battleFrame, 'бой Blood открылся в iframe', {
    clickedStart, clickedBegin, frame: !!battleFrame,
  });

  if (battleFrame) {
    if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

    // 1) Детерминированно перезапускаем бой с фиксированным сидом, ставим паузу
    // и докручиваем до кадра с активной атакой и цифрами урона.
    const combat = await battleFrame.evaluate(() => {
      const B = window.BLOODIFY;
      B.setPaused(true);
      B.setAuto(false);
      let bits = 0;
      for (const h of B.state.squad) bits |= (1 << h);
      B.wasm.arena_start(B.handle, bits, B.state.spell, B.state.mode, B.state.difficulty, B.state.stage, 424242);
      B.wasm.arena_set_auto(B.handle, 0); // start_battle re-enables auto-ults
      B.state.noticeKey = '';
      B.state.lastHud = {};
      B.state.prevAlive = {};
      B.state.prevEnergy = {};
      B.state.lastSnap = null;
      if (typeof resetBattleFx === 'function') resetBattleFx();
      B.setPaused(true);
      let found = false;
      let maxShake = 0;
      let sawHitstop = false;
      let foundAt = 0;
      for (let i = 0; i < 420; i += 1) {
        const s = B.advance(1 / 60);
        if (s.shake > maxShake) maxShake = s.shake;
        if (s.hitstop > 0) sawHitstop = true;
        const atk = s.units.some((u) => u.alive > 0.5 && u.atkPhase > 0.14);
        const freshFloat = s.floats.some((f) => f.life > 0.35 && (f.kind === 0 || f.kind === 3 || f.kind === 4));
        if (!found && atk && freshFloat) { found = true; foundAt = s.time; break; }
      }
      const snap = B.snapshot();
      return { found, foundAt: +foundAt.toFixed(2), maxShake, sawHitstop, snap: { phase: snap.phase, time: snap.time } };
    });
    await sleep(1800); // дать камере доехать до цели и устояться

    const combatMetrics = await battleFrame.evaluate(() => {
      // S.lastSnap holds the exact float objects the renderer laid out.
      const s = S.lastSnap || BLOODIFY.snapshot();
      const rect = camSafeRect();
      const us = viewScale();
      const units = [];
      for (const u of s.units) {
        if (u.alive < 0.5) continue;
        const p = worldToScreen(u.x, u.y, 0);
        const h = (u.isBoss > 0.5 ? 188 : 130) * us * p.scale;
        units.push({
          idx: Math.round(u.idx),
          x: +p.x.toFixed(1), y: +p.y.toFixed(1),
          headY: +(p.y - h).toFixed(1),
          groundY: +p.groundY.toFixed(1),
          inX: p.x >= rect.left - 14 && p.x <= rect.right + 14,
          inY: p.groundY <= rect.bottom + 18 && p.y - h >= rect.top - 34,
        });
      }
      const floats = s.floats.filter((f) => f.life > 0 && floatSize(f) > 0 && floatTextOf(f));
      const boxes = [];
      for (const f of floats) {
        const size = floatSize(f);
        const text = floatTextOf(f);
        const prog = 1 - Math.max(0, f.life) / Math.max(0.01, f.maxLife);
        const pos = worldToScreen(f.x, f.y, 0.56 + prog * 0.40);
        const off = floatLayout ? floatLayout.get(f) : null;
        if (off) { pos.x += off[0]; pos.y += off[1]; }
        const w = Math.max(size * 0.7, text.length * size * 0.60);
        const h = size * 1.08;
        boxes.push({ x: pos.x - w * 0.5, y: pos.y - h * 0.5, w, h });
      }
      let overlaps = 0;
      const overlapPairs = [];
      for (let i = 0; i < boxes.length; i += 1) {
        for (let j = i + 1; j < boxes.length; j += 1) {
          const a = boxes[i], b = boxes[j];
          const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
          const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
          if (ox * oy > 0.12 * Math.min(a.w * a.h, b.w * b.h)) {
            overlaps += 1;
            if (overlapPairs.length < 3) overlapPairs.push({ a, b });
          }
        }
      }
      return {
        rect, zoom: CAM.zoom, camOx: CAM_OX, camOy: CAM_OY,
        units, floats: boxes.length, overlaps, overlapPairs,
        alive: s.units.filter((u) => u.alive > 0.5).length,
        phase: s.phase, time: s.time,
      };
    });

    const unitsInside = combatMetrics.units.every((u) => u.inX && u.inY);
    record('camera-active', combatMetrics.zoom >= 1.0 && combatMetrics.zoom <= 1.86, 'камера активна и в допустимом диапазоне зума', {
      zoom: +combatMetrics.zoom.toFixed(3), camOx: +combatMetrics.camOx.toFixed(1), camOy: +combatMetrics.camOy.toFixed(1),
    });
    record('units-in-safe-rect', unitsInside && combatMetrics.alive > 0, 'все живые бойцы внутри HUD-safe области', {
      alive: combatMetrics.alive, rect: combatMetrics.rect,
      outside: combatMetrics.units.filter((u) => !u.inX || !u.inY),
    });
    record('floats-decluttered', combatMetrics.overlaps === 0, 'цифры урона не накладываются друг на друга', {
      floats: combatMetrics.floats, overlaps: combatMetrics.overlaps,
    });
    record('hit-feedback', combat.maxShake > 0.1, 'удары дают тряску/хитстоп', {
      maxShake: +combat.maxShake.toFixed(2), sawHitstop: combat.sawHitstop,
    });
    if (shotsDir) await page.screenshot({ path: path.join(shotsDir, 'battle-combat.png') });

    // 2) Детерминированно дожидаемся ульты союзника и ловим кат-ин.
    const ultInfo = await battleFrame.evaluate(() => {
      const B = window.BLOODIFY;
      let heroIdx = -1;
      let castOk = false;
      let maxShake = 0;
      let sawHitstop = false;
      for (let i = 0; i < 600; i += 1) {
        const s = B.advance(0.05);
        if (s.shake > maxShake) maxShake = s.shake;
        if (s.hitstop > 0) sawHitstop = true;
        if (s.phase !== 1) break;
        const ready = s.units.find((u) => u.team < 0.5 && u.alive > 0.5
          && u.energy >= 99.5 && u.stun <= 0 && u.poly <= 0);
        if (ready) {
          heroIdx = Math.round(ready.hero);
          castOk = !!B.castUlt(ready.idx);
          if (castOk) break;
        }
      }
      if (!castOk) return { cast: false, heroIdx, maxShake, sawHitstop };
      let sawCutin = false;
      for (let i = 0; i < 40; i += 1) {
        const s = B.advance(0.025);
        if (Math.round(s.cutinHero) === heroIdx && s.cutinT > 0.18 && s.cutinT < s.cutinMax - 0.18) { sawCutin = true; break; }
      }
      return { cast: sawCutin, heroIdx, maxShake, sawHitstop };
    });
    await sleep(600);
    const cutin = await battleFrame.evaluate(() => {
      const s = BLOODIFY.snapshot();
      const hero = Math.round(s.cutinHero);
      const caster = s.units.find((u) => u.team < 0.5 && u.alive > 0.5 && Math.round(u.hero) === hero);
      const cp = caster ? worldToScreen(caster.x, caster.y, 0) : null;
      return {
        cutinHero: s.cutinHero, cutinT: s.cutinT, cutinMax: s.cutinMax,
        zoom: CAM.zoom, casterX: cp ? cp.x : null, vw: VW, rect: camSafeRect(),
      };
    });
    const cutinOk = ultInfo.cast && cutin.cutinHero >= 0 && cutin.cutinMax > 0.5
      && cutin.cutinT > 0.02 && cutin.cutinT < cutin.cutinMax
      && cutin.zoom >= 1.0 && cutin.zoom <= 1.86;
    record('ult-cutin', cutinOk, 'ультимейт запускает кат-ин с наездом камеры', {
      cast: ultInfo.cast, heroIdx: ultInfo.heroIdx,
      cutinHero: cutin.cutinHero, cutinT: +cutin.cutinT.toFixed(2), cutinMax: +cutin.cutinMax.toFixed(2),
      zoom: +cutin.zoom.toFixed(3), casterX: cutin.casterX == null ? null : +cutin.casterX.toFixed(1), vw: cutin.vw,
    });
    if (shotsDir) await page.screenshot({ path: path.join(shotsDir, 'battle-ult.png') });
  }

  record('no-errors', errs.length === 0, 'нет console errors и pageerror', errs.slice(0, 3));
  exitCode = checks.every((c) => c.ok) ? 0 : 1;
} catch (e) {
  record('run', false, 'ошибка запуска: ' + (e && e.message ? e.message : String(e)));
  exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (dist) await dist.server.closeAndDrop();
}

const passed = checks.filter((c) => c.ok).length;
if (jsonMode) {
  console.log(JSON.stringify({ ok: exitCode === 0, passed, total: checks.length, checks, errors: errs }, null, 2));
} else {
  console.log(`\nИТОГ: ${exitCode === 0 ? 'PASS' : 'FAIL'} (${passed}/${checks.length})`);
}
process.exit(exitCode);
