#!/usr/bin/env node
// Probe: load time to hub on a fresh save + battle start time. Used for the
// day-3 perf baseline/before-after table. Relative measurements only.
// Usage: node scripts/tmp-perf-load.mjs --dist=dist [--runs=3]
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
const distArg = strArg('dist', 'dist');
const RUNS = numArg('runs', 3);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.html.wasm': 'application/wasm',
};

function startDistServer(root) {
  const rootAbs = path.resolve(root);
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
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/` }));
  });
}

const median = (arr) => {
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[idx] : (sorted[idx - 1] + sorted[idx]) / 2;
};

let dist = null;
let browser = null;
try {
  dist = await startDistServer(distArg);
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || DEFAULT_CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  const loadRuns = [];
  const battleRuns = [];
  for (let r = 0; r < RUNS; r += 1) {
    // Fresh save each run: clear storage, reload.
    await page.goto(dist.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.evaluate(() => { try { localStorage.clear(); } catch {} });
    const t0 = Date.now();
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
    // Hub ready: React mounted and a campaign button is present (skip tutorial first).
    await page.waitForFunction(() => {
      const btns = [...document.querySelectorAll('button')];
      return btns.some((b) => /Пропустить|НАЧАТЬ БОЙ|Строй|Старт/i.test(b.textContent || ''));
    }, { timeout: 60000 });
    loadRuns.push(Date.now() - t0);

    // Battle start: dismiss tutorial if present, then click start battle.
    const skip = await page.$$('button');
    for (const b of skip) {
      const txt = await page.evaluate((el) => el.textContent || '', b);
      if (/Пропустить/i.test(txt)) { await b.click().catch(() => {}); break; }
    }
    await sleep(300);
    let started = null;
    const startBtn = await page.evaluateHandle(() =>
      [...document.querySelectorAll('button')].find((b) => /^Старт|НАЧАТЬ БОЙ/i.test((b.textContent || '').trim()))
    );
    if (startBtn && startBtn.asElement()) {
      const tb = Date.now();
      await startBtn.asElement().click();
      // Старт → экран подготовки → «НАЧАТЬ БОЙ» → iframe Blood.
      await sleep(800);
      await page.evaluate(() => {
        const b = [...document.querySelectorAll('button')].find((x) => /НАЧАТЬ БОЙ/i.test(x.textContent || ''));
        if (b) b.click();
      });
      // iframe boots and reports arena state; wait for BLOODIFY in the iframe.
      await page.waitForFunction(() => {
        const f = [...document.querySelectorAll('iframe')].find((x) => (x.src || '').includes('blood-battle'));
        try { return !!(f && f.contentWindow && f.contentWindow.BLOODIFY && f.contentWindow.BLOODIFY.state && f.contentWindow.BLOODIFY.state.booted); }
        catch { return false; }
      }, { timeout: 90000, polling: 250 });
      started = Date.now() - tb;
    }
    battleRuns.push(started);
    // Back to hub for the next run.
    await page.evaluate(() => { try { localStorage.clear(); } catch {} });
    await page.goto('about:blank');
  }

  const result = {
    measuredAt: new Date().toISOString(),
    viewport: { width: 390, height: 844, dpr: 2 },
    runs: RUNS,
    hubLoadMs: { runs: loadRuns, median: median(loadRuns) },
    battleStartMs: { runs: battleRuns.filter((x) => x !== null), median: battleRuns.some((x) => x !== null) ? median(battleRuns.filter((x) => x !== null)) : null },
  };
  console.log(JSON.stringify(result, null, 2));
  const outPath = strArg('out', '');
  if (outPath) fs.writeFileSync(outPath, JSON.stringify(result, null, 2));
} catch (e) {
  console.error('PERF-LOAD FAIL:', e.message);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (dist) dist.server.close();
}