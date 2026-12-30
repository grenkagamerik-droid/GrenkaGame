#!/usr/bin/env node
// Battle frame-time probe. Opens the real app in headless Chrome, starts a
// deterministic battle and records requestAnimationFrame intervals at ×1 and
// ×4. It is a relative before/after measurement, not a physical-device claim.
//
// Usage:
//   node scripts/battle-perf.mjs --dist=dist --out=/tmp/perf.json
//   node scripts/battle-perf.mjs --url=http://... --runs=3 --json
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import puppeteer from 'puppeteer-core';

const DEFAULT_CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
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
const outPath = strArg('out', '');
const WIDTH = numArg('width', 390);
const HEIGHT = numArg('height', 844);
const RUNS = numArg('runs', 3);
const WARM_MS = numArg('warm', 2000);
const MEASURE_MS = numArg('measure', 10000);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.wasm': 'application/wasm',
};

function startDistServer(root) {
  const rootAbs = path.resolve(root);
  if (!fs.existsSync(path.join(rootAbs, 'index.html'))) {
    throw new Error(`В ${rootAbs} нет index.html — сначала соберите проект: npm run build`);
  }
  const server = http.createServer((req, res) => {
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
    catch { res.writeHead(400); res.end('bad request'); return; }
    const target = path.resolve(rootAbs, '.' + rel);
    const safe = target === rootAbs || target.startsWith(rootAbs + path.sep);
    let file = safe && fs.existsSync(target) && fs.statSync(target).isFile() ? target : null;
    if (!file) file = path.join(rootAbs, 'index.html');
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  const sockets = new Set();
  server.on('connection', (sock) => { sockets.add(sock); sock.on('close', () => sockets.delete(sock)); });
  server.closeAndDrop = () => new Promise((resolve) => {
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const percentile = (arr, p) => {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
};

let dist = null;
let browser = null;
let exitCode = 1;
try {
  const targetUrl = distArg ? (dist = await startDistServer(distArg), dist.url) : (urlArg || 'https://grenkagamerik-droid.github.io/GrenkaGame/');
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || DEFAULT_CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: WIDTH, height: HEIGHT, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const battleUrl = new URL('blood-battle.html', targetUrl).href;
  await page.goto(battleUrl, { waitUntil: 'networkidle2', timeout: 60000 });
  const deadline = Date.now() + 20000;
  let booted = false;
  while (Date.now() < deadline) {
    booted = await page.evaluate(() => !!(window.BLOODIFY && window.BLOODIFY.state && window.BLOODIFY.state.booted)).catch(() => false);
    if (booted) break;
    await sleep(200);
  }
  if (!booted) throw new Error('battle page did not boot');
  const battleFrame = page.mainFrame();

  const meta = await battleFrame.evaluate(() => {
    const c = document.getElementById('stage');
    const gl = c && (c.getContext('webgl2') || c.getContext('webgl'));
    let renderer = 'unknown';
    try {
      const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      if (ext && gl) renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || 'unknown';
    } catch {}
    return {
      canvas: c ? { w: c.width, h: c.height, cssW: c.clientWidth, cssH: c.clientHeight } : null,
      renderer,
      ua: navigator.userAgent,
    };
  });

  const measure = async (speed) => {
    const runs = [];
    for (let r = 0; r < RUNS; r += 1) {
      const result = await battleFrame.evaluate(async ({ speed, warmMs, measureMs }) => {
        const B = window.BLOODIFY;
        B.startBattle();
        B.setPaused(false);
        B.setAuto(false);
        B.setSpeed(speed);
        // Deterministic fixed seed for both measured modes.
        let bits = 0;
        for (const h of B.state.squad) bits |= (1 << h);
        B.wasm.arena_start(B.handle, bits, 0, 0, 2, 24, 424242);
        B.wasm.arena_set_auto(B.handle, 0);
        B.setPaused(false);
        B.setSpeed(speed);
        const domChanges = { count: 0 };
        const mo = new MutationObserver((list) => { domChanges.count += list.length; });
        mo.observe(document.getElementById('ui'), { subtree: true, childList: true, attributes: true, characterData: true });
        const intervals = [];
        let prev = 0;
        let measuring = false;
        const startedAt = performance.now();
        await new Promise((resolve) => {
          const loop = (now) => {
            // Keep the arena active for the whole measurement window: if a
            // deterministic fight ends early, immediately start the same one.
            const live = B.state.lastSnap;
            if (live && live.phase !== 1 && B.wasm && B.handle) {
              B.startBattle();
              let bits2 = 0;
              for (const h of B.state.squad) bits2 |= (1 << h);
              B.wasm.arena_start(B.handle, bits2, 0, 0, 2, 24, 424242);
              B.wasm.arena_set_auto(B.handle, 0);
              B.setAuto(false);
              B.setSpeed(speed);
            }
            if (measuring && prev) intervals.push(now - prev);
            prev = now;
            const t = now - startedAt;
            if (t >= warmMs && !measuring) {
              measuring = true;
              intervals.length = 0;
              prev = 0;
            }
            if (t >= warmMs + measureMs) { resolve(); return; }
            requestAnimationFrame(loop);
          };
          requestAnimationFrame(loop);
        });
        mo.disconnect();
        return {
          intervals,
          domChanges: domChanges.count,
          fxQuality: window.__FXQ__ || 1,
          state: { phase: B.state.lastSnap ? B.state.lastSnap.phase : -1, time: B.state.lastSnap ? B.state.lastSnap.time : 0 },
        };
      }, { speed, warmMs: WARM_MS, measureMs: MEASURE_MS });
      const iv = result.intervals;
      runs.push({
        p50: +percentile(iv, 50).toFixed(2),
        p95: +percentile(iv, 95).toFixed(2),
        p99: +percentile(iv, 99).toFixed(2),
        over50Pct: +(100 * iv.filter((x) => x > 50).length / Math.max(1, iv.length)).toFixed(2),
        frames: iv.length,
        domChanges: result.domChanges,
        fxQuality: result.fxQuality,
        phase: result.state.phase,
      });
      await sleep(250);
    }
    const avg = (key) => +(runs.reduce((s, r) => s + r[key], 0) / runs.length).toFixed(2);
    return { speed, runs, median: { p50: avg('p50'), p95: avg('p95'), p99: avg('p99'), over50Pct: avg('over50Pct'), domChanges: avg('domChanges') } };
  };

  const out = {
    url: targetUrl,
    viewport: { width: WIDTH, height: HEIGHT, dpr: 2 },
    meta,
    x1: await measure(1),
    x4: await measure(4),
    measuredAt: new Date().toISOString(),
  };
  if (outPath) {
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  }
  console.log(JSON.stringify(out, null, 2));
  exitCode = 0;
} catch (err) {
  console.error(err && err.stack ? err.stack : String(err));
  exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (dist) await dist.server.closeAndDrop().catch(() => {});
}
process.exit(exitCode);
