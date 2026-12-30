#!/usr/bin/env node
// Лёгкий смоук в Blood Browser (context-dot-dev/blood-browser) через CDP:
// поднимает `blood-browser serve --cdp`, подключается Puppeteer-ом через
// puppeteer.connect (без Chromium) и проверяет самое главное:
//   - страница «Астреи» открылась, React-хаб отрисован;
//   - обучение пропускается, кампания стартует через реальный UI;
//   - iframe blood-battle.html поднялся, Blood/WASM загружен (BLOODIFY.state.booted),
//     экран 'battle', в снапшоте есть юниты, canvas #stage имеет размер;
//   - нет console errors / pageerror.
//
// Это вспомогательный/CI-смоук, а не замена Chrome: ui-audit, visual-audit и
// полный smoke-battle по-прежнему гоняются в Chrome.
//
// Запуск:
//   node scripts/smoke-blood-browser.mjs --dist=dist
//   node scripts/smoke-blood-browser.mjs --url=http://... --json
//   Опции: --width=420 --height=820 --timeout=60000 --port=0 --json
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const LIVE_URL = 'https://grenkagamerik-droid.github.io/GrenkaGame/';
const argv = process.argv.slice(2);
const strArg = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const numArg = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  const n = hit ? Number(hit.slice(name.length + 3)) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};
const jsonMode = argv.includes('--json');
const distArg = strArg('dist', '');
const urlArg = strArg('url', '') || argv.find((a) => /^https?:\/\//.test(a)) || '';
const WIDTH = numArg('width', 420);
const HEIGHT = numArg('height', 820);
const TIMEOUT = numArg('timeout', 60000) || 60000;
const CDP_PORT = numArg('port', 0);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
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
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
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

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
const record = (id, ok, message, details) => {
  const entry = { id, ok: Boolean(ok), message };
  if (details !== undefined) entry.details = details;
  checks.push(entry);
  if (!jsonMode) console.log(`${ok ? 'PASS' : 'FAIL'} [${id}] ${message}`);
  return Boolean(ok);
};

let dist = null;
let browser = null;
let child = null;
let exitCode = 1;
const errs = [];

try {
  let targetUrl;
  if (distArg) {
    dist = await startDistServer(distArg);
    targetUrl = urlArg || dist.url;
  } else {
    targetUrl = urlArg || LIVE_URL;
  }
  if (!jsonMode) console.log(`# Blood Browser → ${targetUrl} | вьюпорт ${WIDTH}x${HEIGHT}`);

  const port = CDP_PORT || (await getFreePort());
  child = spawn(
    'npx',
    ['-y', '@context-dot-dev/blood-browser', 'serve', '--cdp', `--port=${port}`],
    { stdio: ['ignore', 'pipe', 'pipe'], detached: true }
  );
  let bbLog = '';
  child.stdout.on('data', (d) => {
    bbLog += d;
  });
  child.stderr.on('data', (d) => {
    bbLog += d;
  });

  const cdpUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 30000;
  let version = null;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${cdpUrl}/json/version`);
      if (r.ok) {
        version = await r.json();
        break;
      }
    } catch {
      // сервер ещё стартует
    }
    await sleep(250);
  }
  if (!version) {
    throw new Error(`blood-browser serve --cdp не поднялся: ${bbLog.trim().slice(0, 300)}`);
  }
  const ua = version['User-Agent'] || '';
  const isBloodBrowser = /blood-browser/i.test(ua) || /blood-browser/i.test(version.Browser || '');
  record(
    'engine',
    isBloodBrowser,
    isBloodBrowser
      ? `CDP-сервер Blood Browser: ${version.Browser || 'ok'} (${(ua.match(/blood-browser\/[^\s)]+/) || ['blood-browser'])[0]})`
      : `CDP-сервер не похож на Blood Browser: ${version.Browser || ua || 'unknown'}`
  );

  browser = await puppeteer.connect({
    browserURL: cdpUrl,
    defaultViewport: { width: WIDTH, height: HEIGHT, isMobile: true, hasTouch: true },
  });
  const page = await browser.newPage();
  await page.setViewport({ width: WIDTH, height: HEIGHT, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push('CONSOLE: ' + m.text());
  });

  const clickText = async (source, { exact = false, settle = 500 } = {}) => {
    const clicked = await page.evaluate(
      ({ src, exactMode }) => {
        const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
        const rx = new RegExp(src, 'i');
        for (const el of document.querySelectorAll('button')) {
          const r = el.getBoundingClientRect();
          if (r.width < 1 || r.height < 1 || el.disabled) continue;
          const txt = norm(el.textContent || el.innerText);
          if (exactMode ? txt === src : rx.test(txt)) {
            el.scrollIntoView({ block: 'center' });
            el.click();
            return txt.slice(0, 80);
          }
        }
        return null;
      },
      { src: source, exactMode: exact }
    );
    if (clicked !== null) await sleep(settle);
    return clicked;
  };

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await page.goto(targetUrl, { waitUntil: 'networkidle2', timeout: TIMEOUT });
      break;
    } catch (e) {
      if (attempt === 3) throw e;
      await sleep(1000);
    }
  }
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle2', timeout: TIMEOUT }).catch(() => page.goto(targetUrl, { waitUntil: 'networkidle2', timeout: TIMEOUT }));
  await sleep(1500);

  const hub = await page.evaluate(() => ({
    title: document.title,
    body: (document.body.innerText || '').replace(/\s+/g, ' '),
  }));
  record(
    'hub',
    /Астрея/i.test(hub.title) && hub.body.includes('Кампания') && hub.body.includes('Старт'),
    `React-хаб отрисован: «${hub.title}»`
  );

  // Свежий сейв показывает обучение — пропускаем и запускаем кампанию.
  for (let i = 0; i < 4; i += 1) {
    if (!(await clickText('Пропустить', { exact: true, settle: 300 }))) break;
  }
  const started = await clickText('Старт', { exact: true, settle: 700 });
  const prepReady = started
    ? await (async () => {
        const dl = Date.now() + 8000;
        while (Date.now() < dl) {
          const ok = await page.evaluate(() =>
            [...document.querySelectorAll('button')].some(
              (b) => !b.disabled && (b.textContent || '').replace(/\s+/g, ' ').trim() === 'НАЧАТЬ БОЙ'
            )
          );
          if (ok) return true;
          await sleep(150);
        }
        return false;
      })()
    : false;
  const beginClicked = prepReady && (await clickText('НАЧАТЬ БОЙ', { exact: true, settle: 500 }));
  record(
    'prep',
    Boolean(started && prepReady && beginClicked),
    'кампания: «Старт» → расстановка → «НАЧАТЬ БОЙ»'
  );

  let frame = null;
  let state = null;
  const frameDeadline = Date.now() + Math.min(TIMEOUT, 25000);
  while (Date.now() < frameDeadline) {
    frame = page.frames().find((f) => f.url().includes('blood-battle'));
    if (frame) {
      try {
        state = await frame.evaluate(() => {
          const B = window.BLOODIFY;
          if (!B || !B.state || !B.state.booted) return null;
          const S = B.state;
          const snap = S.lastSnap;
          const canvas = document.querySelector('#stage');
          const rect = canvas ? canvas.getBoundingClientRect() : null;
          return {
            screen: S.screen,
            booted: Boolean(S.booted),
            nUnits: snap ? snap.nUnits : 0,
            phase: snap ? snap.phase : null,
            canvas: canvas
              ? {
                  cssW: Math.round(rect.width),
                  cssH: Math.round(rect.height),
                  attrW: canvas.width,
                  attrH: canvas.height,
                }
              : null,
          };
        });
        if (state && state.screen === 'battle' && state.nUnits > 0) break;
      } catch {
        // iframe ещё грузится
      }
    }
    await sleep(200);
  }
  const battleOk = Boolean(state && state.booted && state.screen === 'battle' && state.nUnits > 0);
  record(
    'battle-boot',
    battleOk,
    battleOk
      ? `Blood/WASM в iframe: screen=${state.screen}, юнитов=${state.nUnits}, phase=${state.phase}`
      : 'iframe blood-battle.html не поднялся или нет юнитов',
    state
  );

  const canvasOk = Boolean(state && state.canvas && state.canvas.cssW > 0 && state.canvas.cssH > 0);
  record(
    'canvas',
    canvasOk,
    canvasOk
      ? `canvas #stage ${state.canvas.cssW}×${state.canvas.cssH} CSS (атрибут ${state.canvas.attrW}×${state.canvas.attrH})`
      : 'canvas #stage отсутствует или нулевого размера',
    state?.canvas
  );

  record(
    'console',
    errs.length === 0,
    errs.length === 0 ? 'нет console errors и pageerror' : `ошибок: ${errs.length}: ${errs.slice(0, 5).join(' | ')}`,
    errs.slice(0, 10)
  );

  exitCode = checks.every((c) => c.ok) ? 0 : 1;
} catch (e) {
  record('fatal', false, `исключение Blood Browser смоука: ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}`);
  exitCode = 1;
} finally {
  if (browser) await browser.disconnect().catch(() => {});
  if (child && child.pid) {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      try {
        child.kill('SIGTERM');
      } catch {}
    }
  }
  if (dist) await dist.server.closeAndDrop();
}

if (jsonMode) {
  console.log(JSON.stringify({ ok: checks.every((c) => c.ok), exitCode, checks, errors: errs }, null, 2));
} else {
  const failed = checks.filter((c) => !c.ok);
  console.log(
    failed.length
      ? `\nИТОГ: FAIL (${failed.length} из ${checks.length} проверок не прошли)`
      : `\nИТОГ: PASS (${checks.length}/${checks.length})`
  );
}
process.exit(exitCode);
