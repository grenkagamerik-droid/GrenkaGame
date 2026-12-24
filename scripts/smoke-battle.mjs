#!/usr/bin/env node
// Смоук-проверка боя: открывает игру, чистит сохранение, заходит в бой
// («Старт» → «НАЧАТЬ БОЙ») и проверяет ключевые инварианты боевого экрана:
//   - бой открылся, HUD-кнопки «Режим боя» и «Пауза» видны и topmost;
//   - по умолчанию бой — 2D-«сцена» (battleView='side', один canvas): CSS-размер
//     ненулевой, атрибутный = CSS×DPR;
//   - переключатель боя «2D/3D» («Режим боя») меняет число canvas 1→2→1 и пишет
//     battleView '3d'/'side' в localStorage (ключ astraea_save_v1); в 3D-режиме
//     у верхнего canvas живой WebGL-контекст, оба canvas корректного размера
//     (ловит регрессию, когда Arena3D не пересоздаётся для нового canvas);
//   - «Пауза» открывает меню с кнопкой «Продолжить»;
//   - нет console errors / pageerror;
//   - видимые (topmost) кнопки не выходят за вьюпорт и не перекрываются
//     более чем на 20% площади.
//
// Запуск:
//   node scripts/smoke-battle.mjs                          # живой сайт
//   node scripts/smoke-battle.mjs --dist=dist              # локальная сборка
//   node scripts/smoke-battle.mjs --url=http://... --json  # свой URL, JSON-вывод
//   Опции: --width=420 --height=820 --timeout=60000 --json
//   Chrome: CHROME_PATH=/path/to/chrome (по умолчанию — кэш, см. ниже)
//
// Почему так: бой — единственный экран с WebGL, двумя наложенными canvas и
// собственным HUD поверх шапки оболочки. Регрессии здесь ловятся только
// реальным браузером: геометрию кнопок проверяем через elementFromPoint
// (topmost), а не по offsetParent, иначе перекрытие шапкой z-30 не видно.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import puppeteer from 'puppeteer-core';

const DEFAULT_CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const LIVE_URL = 'https://grenkagamerik-droid.github.io/GrenkaGame/';
const SAVE_KEY = 'astraea_save_v1';

// --- Разбор аргументов -------------------------------------------------------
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
const urlArg = strArg('url', '') || argv.find((a) => /^https?:\/\//.test(a)) || '';
const WIDTH = numArg('width', 420);
const HEIGHT = numArg('height', 820);
const TIMEOUT = numArg('timeout', 60000);

// --- Встроенный статический сервер для --dist ---------------------------------
// Долгоживущие серверы не поднимаем: слушаем случайный порт на 127.0.0.1 и
// закрываем перед выходом. Сборка Vite идёт с base '/', поэтому отдаём файлы
// прямо от корня dist; неизвестные пути (SPA-роуты) отдаём как index.html.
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
  // Держим сокеты на учёте: keep-alive соединения Chrome иначе не дают
  // server.close() завершиться, и процесс висит после печати итога.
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

// --- Результаты проверок ------------------------------------------------------
const checks = [];
const record = (id, ok, message, details) => {
  const entry = { id, ok: Boolean(ok), message };
  if (details !== undefined) entry.details = details;
  checks.push(entry);
  if (!jsonMode) console.log(`${ok ? 'PASS' : 'FAIL'} [${id}] ${message}`);
  return Boolean(ok);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- Браузер ------------------------------------------------------------------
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
    args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: WIDTH, height: HEIGHT });
  page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push('CONSOLE: ' + m.text());
  });

  // Чистое сохранение → перезагрузка → карта → подготовка → бой.
  // Перезагрузку после clear() иногда срывает detached-навигацией (SW/медленная
  // сеть) — тогда просто идём на URL заново.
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
  await sleep(2500);

  const clickByText = async (reSource, settle = 1200) => {
    const ok = await page.evaluate((src) => {
      const rx = new RegExp(src);
      const b = [...document.querySelectorAll('button')].find((x) => rx.test((x.innerText || '').trim()));
      if (!b) return false;
      b.click();
      return true;
    }, reSource);
    if (ok) await sleep(settle);
    return ok;
  };
  const waitFor = async (fn, timeout, arg) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (await page.evaluate(fn, arg)) return true;
      await sleep(200);
    }
    return false;
  };

  const clickedStart = await clickByText('^Старт', 1300);
  const clickedBegin = clickedStart && (await clickByText('НАЧАТЬ БОЙ', 1300));
  // Карточка обучения «Шаг 2 из 4» держит бой на тихой паузе (tutorialHold):
  // без пропуска клик по «Паузе» лишь снимает эту паузу и меню не открывает.
  if (clickedBegin) await clickByText('Пропустить', 900);
  // Ждём появления HUD-кнопки «Режим боя» и canvas (по умолчанию — 2D-сцена, 1 canvas).
  const battleReady =
    clickedStart &&
    clickedBegin &&
    (await waitFor(
      () =>
        !!document.querySelector('button[aria-label="Режим боя"]') &&
        document.querySelectorAll('canvas').length >= 1,
      Math.min(TIMEOUT, 15000),
    ));
  await sleep(1500);

  // Сбор снимка состояния боя: кнопки, canvas, renderMode, меню паузы.
  // Кнопка считается видимой, только если она topmost в своей центральной
  // точке (elementFromPoint) — так ловятся перекрытия шапкой оболочки (z-30).
  const snapshot = async () =>
    page.evaluate((saveKey) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const isTopmost = (el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return false;
        const cx = Math.min(vw - 2, Math.max(2, r.x + r.width / 2));
        const cy = Math.min(vh - 2, Math.max(2, r.y + r.height / 2));
        const hit = document.elementFromPoint(cx, cy);
        return !!hit && (hit === el || el.contains(hit));
      };
      const label = (b) =>
        (b.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 24) ||
        (b.getAttribute('aria-label') || '?').slice(0, 24);
      const buttons = [];
      for (const b of document.querySelectorAll('button')) {
        if (b.offsetParent === null && getComputedStyle(b).position !== 'fixed') continue;
        const r = b.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        if (!isTopmost(b)) continue;
        buttons.push({
          label: label(b),
          aria: b.getAttribute('aria-label') || '',
          x: r.x,
          y: r.y,
          w: r.width,
          h: r.height,
        });
      }
      const outOfView = buttons
        .filter((b) => b.x < -1 || b.y < -1 || b.x + b.w > vw + 1 || b.y + b.h > vh + 1)
        .map((b) => `${b.label} (${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.w)}x${Math.round(b.h)})`);
      const overlaps = [];
      for (let i = 0; i < buttons.length; i += 1) {
        for (let j = i + 1; j < buttons.length; j += 1) {
          const a = buttons[i];
          const b = buttons[j];
          const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
          const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
          const ratio = (ox * oy) / Math.min(a.w * a.h, b.w * b.h);
          if (ratio > 0.2) overlaps.push(`${a.label} <> ${b.label} (${Math.round(ratio * 100)}%)`);
        }
      }
      const dpr = window.devicePixelRatio || 1;
      const canvases = [...document.querySelectorAll('canvas')].map((c, idx) => {
        const cs = getComputedStyle(c);
        const cssW = c.clientWidth;
        const cssH = c.clientHeight;
        const rect = c.getBoundingClientRect();
        let gl = false;
        try {
          gl = !!(c.getContext('webgl2') || c.getContext('webgl'));
        } catch {
          gl = false;
        }
        return {
          idx,
          attrW: c.width,
          attrH: c.height,
          cssW,
          cssH,
          shownW: Math.round(rect.width),
          shownH: Math.round(rect.height),
          display: cs.display,
          gl,
        };
      });
      let mode = null;
      let rawPresent = false;
      try {
        const raw = localStorage.getItem(saveKey);
        rawPresent = raw !== null;
        const parsed = JSON.parse(raw);
        mode = parsed && parsed.battleView !== undefined ? parsed.battleView : null;
      } catch {
        mode = null;
      }
      const hasButton = (aria) => {
        const b = document.querySelector(`button[aria-label="${aria}"]`);
        return !!b && isTopmost(b);
      };
      const resumeBtn = [...document.querySelectorAll('button')].find(
        (b) => (b.innerText || '').trim() === 'Продолжить',
      );
      const pauseMenuButtons = ['Продолжить', 'Переиграть', 'К строю', 'Выйти в штаб'].filter((t) =>
        [...document.querySelectorAll('button')].some((b) => (b.innerText || '').trim() === t),
      );
      return {
        viewport: { vw, vh, dpr },
        buttons,
        outOfView,
        overlaps,
        canvases,
        mode,
        rawPresent,
        hasBattleModeBtn: hasButton('Режим боя'),
        hasPauseBtn: hasButton('Пауза'),
        resumeVisible: !!resumeBtn && isTopmost(resumeBtn),
        pauseMenuButtons,
      };
    }, SAVE_KEY);

  // 1. Бой открылся, HUD-кнопки на месте и topmost.
  let s = await snapshot();
  record(
    'battle-opened',
    battleReady && s.hasBattleModeBtn,
    (battleReady && s.hasBattleModeBtn ? 'бой открылся, кнопка «Режим боя» есть и topmost' : 'бой не открылся или кнопка «Режим боя» отсутствует/перекрыта') +
      ` (Старт=${clickedStart}, НАЧАТЬ БОЙ=${clickedBegin}, canvas: ${s.canvases.length}, battleView: ${JSON.stringify(s.mode)})`,
    { battleReady, clickedStart, clickedBegin, canvases: s.canvases.length, renderMode: s.mode },
  );
  record(
    'hud-topmost',
    s.hasBattleModeBtn && s.hasPauseBtn,
    `HUD-кнопки «Режим боя» и «Пауза» перехватывают клик (topmost, не под шапкой): режим=${s.hasBattleModeBtn}, пауза=${s.hasPauseBtn}`,
    { battleMode: s.hasBattleModeBtn, pause: s.hasPauseBtn },
  );

  // 2. Проверка размеров canvas: CSS-размер ненулевой, атрибут = CSS × DPR.
  const sizeReport = (canvases, dpr) =>
    canvases.map((c) => {
      const expW = Math.round(c.cssW * dpr);
      const expH = Math.round(c.cssH * dpr);
      const okW = c.cssW > 0 && Math.abs(c.attrW - expW) <= 2;
      const okH = c.cssH > 0 && Math.abs(c.attrH - expH) <= 2;
      return { ...c, expW, expH, ok: okW && okH };
    });
  // Оба ракурса боя рисует 3D-слой: 2D-canvas лежит под ним (страховка на
  // случай падения WebGL) и в кадре не тратится. Поэтому canvas всегда два.
  const sideCanvases = s.canvases.length === 2 && s.canvases.some((c) => c.gl) && s.canvases.some((c) => !c.gl);
  const sized2d = sizeReport(s.canvases, s.viewport.dpr);
  const sizesOk = sideCanvases && sized2d.every((c) => c.ok);
  record(
    'canvas-sizes',
    sizesOk,
    `бой сбоку (по умолчанию) — 3D-слой поверх 2D: canvas=${s.canvases.length}, WebGL=${s.canvases.some((c) => c.gl)}, ` +
      `размеры совпадают с атрибутными (×DPR=${s.viewport.dpr}): ` +
      sized2d.map((c) => `#${c.idx} css=${c.cssW}x${c.cssH} attr=${c.attrW}x${c.attrH} gl=${c.gl} ok=${c.ok}`).join('; '),
    sized2d,
  );

  // 3. Переключение в «вид сверху»: battleView='3d', canvases те же два, WebGL сверху.
  await page.evaluate(() => {
    document.querySelector('button[aria-label="Режим боя"]')?.click();
  });
  await waitFor(() => document.querySelectorAll('canvas').length === 2, 5000);
  await sleep(1200);
  const s3d = await snapshot();
  const to3dOk =
    s3d.canvases.length === 2 && s3d.mode === '3d' && s3d.canvases.some((c) => c.gl) && s3d.hasBattleModeBtn;
  record(
    'toggle-3d',
    to3dOk,
    `переключение в вид сверху: canvas=${s3d.canvases.length}, battleView=${JSON.stringify(s3d.mode)} (ожидается '3d'), WebGL=${s3d.canvases.some((c) => c.gl)}`,
    { canvases: s3d.canvases.length, battleView: s3d.mode, webgl: s3d.canvases.some((c) => c.gl) },
  );

  // 4. У верхнего (3D) canvas живой WebGL-контекст, 2D-canvas — без него.
  const glCanvas = s3d.canvases.find((c) => c.gl);
  record(
    'webgl-context',
    s3d.canvases.length === 2 && !!glCanvas && s3d.canvases.some((c) => !c.gl),
    `3D-canvas имеет WebGL-контекст (2D-canvas — нет): ` +
      s3d.canvases.map((c) => `#${c.idx} gl=${c.gl}`).join(', '),
    s3d.canvases.map((c) => ({ idx: c.idx, gl: c.gl })),
  );

  // Доп. инвариант: 3D-canvas после переключения должен получить размер от
  // Arena3D. Дефолтные 300×150 означают, что сцена не привязана.
  const resized3d = sizeReport(s3d.canvases, s3d.viewport.dpr);
  record(
    'canvas-sizes-after-toggle',
    s3d.canvases.length === 2 && resized3d.every((c) => c.ok),
    `после переключения в вид сверху размеры обоих canvas корректны: ` +
      resized3d.map((c) => `#${c.idx} css=${c.cssW}x${c.cssH} attr=${c.attrW}x${c.attrH} ok=${c.ok}`).join('; '),
    resized3d,
  );

  // 4б. Возврат в бой сбоку: battleView='side', 3D-слой пересоздан с боковой камерой.
  await page.evaluate(() => {
    document.querySelector('button[aria-label="Режим боя"]')?.click();
  });
  await waitFor(() => document.querySelectorAll('canvas').length === 2, 5000);
  await sleep(1200);
  const s2d = await snapshot();
  const backSized = sizeReport(s2d.canvases, s2d.viewport.dpr);
  const to2dOk = s2d.canvases.length === 2 && s2d.mode === 'side' && s2d.canvases.some((c) => c.gl) && backSized.every((c) => c.ok);
  record(
    'toggle-2d',
    to2dOk,
    `возврат в бой сбоку: canvas=${s2d.canvases.length}, battleView в localStorage=${JSON.stringify(s2d.mode)} (ожидается 'side'), WebGL=${s2d.canvases.some((c) => c.gl)}, размеры ok=${backSized.every((c) => c.ok)}`,
    { canvases: s2d.canvases.length, battleView: s2d.mode, rawPresent: s2d.rawPresent },
  );

  // 5. Кнопки в бою: в пределах вьюпорта и без перекрытий >20%.
  const layoutBattle = s2d;
  record(
    'layout-battle-buttons',
    layoutBattle.buttons.length > 0 && layoutBattle.outOfView.length === 0 && layoutBattle.overlaps.length === 0,
    `видимые (topmost) кнопки боя в пределах вьюпорта (${layoutBattle.buttons.length} шт.) и без перекрытий >20%` +
      (layoutBattle.outOfView.length ? `; вне экрана: ${layoutBattle.outOfView.join(', ')}` : '') +
      (layoutBattle.overlaps.length ? `; перекрытия: ${layoutBattle.overlaps.join(', ')}` : ''),
    { buttons: layoutBattle.buttons.map((b) => b.label), outOfView: layoutBattle.outOfView, overlaps: layoutBattle.overlaps },
  );

  // 6. Пауза открывает меню с «Продолжить».
  await page.evaluate(() => {
    document.querySelector('button[aria-label="Пауза"]')?.click();
  });
  await waitFor(
    () => [...document.querySelectorAll('button')].some((b) => (b.innerText || '').trim() === 'Продолжить'),
    5000,
  );
  await sleep(800);
  const sp = await snapshot();
  record(
    'pause-menu',
    sp.resumeVisible,
    `кнопка «Пауза» открыла меню с «Продолжить» (видима и topmost=${sp.resumeVisible}; кнопки меню: ${sp.pauseMenuButtons.join('/') || '—'})`,
    { resumeVisible: sp.resumeVisible, menuButtons: sp.pauseMenuButtons },
  );
  record(
    'layout-pause-buttons',
    sp.buttons.length > 0 && sp.outOfView.length === 0 && sp.overlaps.length === 0,
    `видимые (topmost) кнопки меню паузы в пределах вьюпорта (${sp.buttons.length} шт.) и без перекрытий >20%` +
      (sp.outOfView.length ? `; вне экрана: ${sp.outOfView.join(', ')}` : '') +
      (sp.overlaps.length ? `; перекрытия: ${sp.overlaps.join(', ')}` : ''),
    { buttons: sp.buttons.map((b) => b.label), outOfView: sp.outOfView, overlaps: sp.overlaps },
  );

  // 7. Консоль/страница без ошибок.
  record(
    'no-errors',
    errs.length === 0,
    errs.length === 0 ? 'нет console errors и pageerror' : `ошибок: ${errs.length}: ${errs.slice(0, 5).join(' | ')}`,
    errs.slice(0, 10),
  );

  exitCode = checks.every((c) => c.ok) ? 0 : 1;
} catch (e) {
  record('fatal', false, `исключение смоука: ${e && e.stack ? e.stack.split('\n')[0] : e}`);
  exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (dist) await dist.server.closeAndDrop();
}

if (jsonMode) {
  const out = {
    url: distArg ? (urlArg || dist?.url) : urlArg || LIVE_URL,
    viewport: { width: WIDTH, height: HEIGHT },
    ok: checks.every((c) => c.ok),
    exitCode,
    checks,
    errors: errs,
  };
  console.log(JSON.stringify(out, null, 2));
} else {
  const failed = checks.filter((c) => !c.ok);
  console.log(failed.length ? `\nИТОГ: FAIL (${failed.length} из ${checks.length} проверок не прошли)` : `\nИТОГ: PASS (${checks.length}/${checks.length})`);
}
process.exit(exitCode);
