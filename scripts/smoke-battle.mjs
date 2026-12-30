#!/usr/bin/env node
// Смоук-проверка боя Blood/WASM: открывает игру, чистит сохранение, заходит
// в бой («Старт» → «НАЧАТЬ БОЙ») и проверяет ключевые инварианты боевого экрана:
//   - в оболочке поднялся iframe blood-battle.html, движок Blood загружен
//     (BLOODIFY.state.booted), экран 'battle', в снапшоте есть юниты;
//   - iframe вписан в телефонную колонку и не вылезает за вьюпорт;
//   - HUD-кнопки Blood (Авто, ×1/×2, заклинание, переигровка, выход) видны,
//     topmost и не перекрываются больше чем на 20% площади;
//   - canvas #stage имеет ненулевой CSS-размер и атрибутный = CSS × DPR;
//   - переключатели Авто и скорости меняют состояние движка;
//   - выход из боя возвращает к расстановке (НАЧАТЬ БОЙ);
//   - нет console errors / pageerror.
//
// Запуск:
//   node scripts/smoke-battle.mjs                          # живой сайт
//   node scripts/smoke-battle.mjs --dist=dist              # локальная сборка
//   node scripts/smoke-battle.mjs --url=http://... --json  # свой URL, JSON-вывод
//   Опции: --width=420 --height=820 --timeout=60000 --json
//   Chrome: CHROME_PATH=/path/to/chrome (по умолчанию — кэш, см. ниже)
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

  // Чистое сохранение → перезагрузка → карта → подготовка → бой.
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
  const waitFor = async (fn, timeout, arg) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (await page.evaluate(fn, arg)) return true;
      await sleep(200);
    }
    return false;
  };

  // Обучение на свежем сейве не мешает кликам (карточка не модальная),
  // но пропускаем его, чтобы не перекрывала верх боя.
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
        // iframe ещё грузится / перезагружается
      }
    }
    await sleep(250);
  }

  // Снимок боевого экрана: iframe + HUD Blood + canvas.
  const snapshot = async () => {
    const frame = getFrame();
    const shell = await page.evaluate(() => {
      const ifr = document.querySelector('iframe[title="Астрея — бой"]');
      if (!ifr) return { iframe: null, prepVisible: /НАЧАТЬ БОЙ/.test(document.body.innerText) };
      const r = ifr.getBoundingClientRect();
      return {
        iframe: { x: r.x, y: r.y, w: r.width, h: r.height },
        vw: window.innerWidth,
        vh: window.innerHeight,
        prepVisible: /НАЧАТЬ БОЙ/.test(document.body.innerText),
      };
    });
    let battle = null;
    if (frame) {
      battle = await frame.evaluate(() => {
        const B = window.BLOODIFY;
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
        const ids = ['auto-btn', 'speed-btn', 'speed4-btn', 'spell-btn', 'restart-btn', 'quit-btn'];
        const buttons = [];
        for (const id of ids) {
          const el = document.getElementById(id);
          if (!el) {
            buttons.push({ id, present: false });
            continue;
          }
          const r = el.getBoundingClientRect();
          buttons.push({
            id,
            present: true,
            topmost: isTopmost(el),
            x: r.x,
            y: r.y,
            w: r.width,
            h: r.height,
            text: (el.textContent || '').trim(),
          });
        }
        const outOfView = buttons
          .filter((b) => b.present && (b.x < -1 || b.y < -1 || b.x + b.w > vw + 1 || b.y + b.h > vh + 1))
          .map((b) => `${b.id} (${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.w)}x${Math.round(b.h)})`);
        const overlaps = [];
        const vis = buttons.filter((b) => b.present && b.topmost);
        for (let i = 0; i < vis.length; i += 1) {
          for (let j = i + 1; j < vis.length; j += 1) {
            const a = vis[i];
            const b = vis[j];
            const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
            const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
            const ratio = (ox * oy) / Math.min(a.w * a.h, b.w * b.h);
            if (ratio > 0.2) overlaps.push(`${a.id} <> ${b.id} (${Math.round(ratio * 100)}%)`);
          }
        }
        const cv = document.getElementById('stage');
        let canvas = null;
        if (cv) {
          const cs = getComputedStyle(cv);
          const r = cv.getBoundingClientRect();
          canvas = {
            cssW: cv.clientWidth,
            cssH: cv.clientHeight,
            attrW: cv.width,
            attrH: cv.height,
            shownW: Math.round(r.width),
            shownH: Math.round(r.height),
            display: cs.display,
            dpr: window.devicePixelRatio || 1,
          };
        }
        const S = B && B.state ? B.state : {};
        const snap = S.lastSnap || null;
        return {
          booted: !!S.booted,
          screen: S.screen || null,
          mode: S.mode,
          stage: S.stage,
          spell: S.spell,
          auto: S.autoUlt,
          speed: S.speed,
          nUnits: snap ? snap.nUnits : 0,
          phase: snap ? snap.phase : null,
          buttons,
          outOfView,
          overlaps,
          canvas,
        };
      });
    }
    return { shell, battle };
  };

  // Ждём, пока Blood отрисует первый бой (появятся юниты).
  if (battleFrame) {
    const unitsDeadline = Date.now() + Math.min(TIMEOUT, 15000);
    while (Date.now() < unitsDeadline) {
      const n = await battleFrame
        .evaluate(() => {
          const S = window.BLOODIFY?.state;
          return S?.screen === 'battle' && S.lastSnap ? S.lastSnap.nUnits : 0;
        })
        .catch(() => 0);
      if (n > 0) break;
      await sleep(200);
    }
  }
  await sleep(900);

  // 1. Бой открылся: iframe Blood, движок загружен, экран battle, есть юниты.
  let s = await snapshot();
  const iframeInColumn =
    !!s.shell.iframe &&
    s.shell.iframe.w > 0 &&
    s.shell.iframe.h > 0 &&
    s.shell.iframe.x >= -1 &&
    s.shell.iframe.x + s.shell.iframe.w <= s.shell.vw + 1 &&
    s.shell.iframe.w <= Math.min(s.shell.vw, 480) + 1;
  const opened = !!s.battle && s.battle.booted && s.battle.screen === 'battle' && s.battle.nUnits > 0;
  record(
    'battle-opened',
    clickedStart && clickedBegin && opened && iframeInColumn,
    opened
      ? `бой Blood открылся в iframe (экран=${s.battle.screen}, юнитов=${s.battle.nUnits}, фаза=${s.battle.phase}, iframe ${Math.round(s.shell.iframe.w)}×${Math.round(s.shell.iframe.h)})`
      : `бой не открылся (Старт=${clickedStart}, НАЧАТЬ БОЙ=${clickedBegin}, booted=${s.battle?.booted}, screen=${s.battle?.screen}, nUnits=${s.battle?.nUnits}, iframe=${JSON.stringify(s.shell.iframe)})`,
    {
      clickedStart,
      clickedBegin,
      iframe: s.shell.iframe,
      booted: s.battle?.booted,
      screen: s.battle?.screen,
      nUnits: s.battle?.nUnits,
      phase: s.battle?.phase,
    }
  );
  record(
    'iframe-in-phone-column',
    iframeInColumn,
    `iframe боя вписан в телефонную колонку: ${JSON.stringify(s.shell.iframe)} при вьюпорте ${s.shell.vw}×${s.shell.vh}`,
    s.shell
  );

  // 2. HUD Blood: кнопки на месте, topmost, в пределах iframe и без перекрытий.
  const present = (s.battle?.buttons || []).filter((b) => b.present);
  const topmost = present.filter((b) => b.topmost);
  const hudOk = present.length === 6 && topmost.length === 6;
  record(
    'hud-topmost',
    hudOk,
    `HUD Blood на месте и topmost (${topmost.length}/${present.length}): ${present.map((b) => `${b.id}=${b.topmost ? 'ok' : 'скрыт'}`).join(', ')}`,
    present
  );
  record(
    'layout-battle-buttons',
    !!s.battle &&
      present.length > 0 &&
      s.battle.outOfView.length === 0 &&
      s.battle.overlaps.length === 0,
    `HUD-кнопки боя в пределах вьюпорта (${present.length} шт.) и без перекрытий >20%` +
      (s.battle?.outOfView.length ? `; вне экрана: ${s.battle.outOfView.join(', ')}` : '') +
      (s.battle?.overlaps.length ? `; перекрытия: ${s.battle.overlaps.join(', ')}` : ''),
    { outOfView: s.battle?.outOfView, overlaps: s.battle?.overlaps }
  );

  // 3. Canvas #stage: CSS-размер ненулевой, атрибут = CSS × DPR.
  const c = s.battle?.canvas;
  const expW = c ? Math.round(c.cssW * c.dpr) : 0;
  const expH = c ? Math.round(c.cssH * c.dpr) : 0;
  const canvasOk =
    !!c &&
    c.cssW > 0 &&
    c.cssH > 0 &&
    c.display !== 'none' &&
    Math.abs(c.attrW - expW) <= 2 &&
    Math.abs(c.attrH - expH) <= 2;
  record(
    'canvas-sizes',
    canvasOk,
    c
      ? `canvas #stage: css=${c.cssW}×${c.cssH}, attr=${c.attrW}×${c.attrH}, DPR=${c.dpr}, display=${c.display}, ok=${canvasOk}`
      : 'canvas #stage не найден в iframe боя',
    c
  );

  // 4. Переключатели Авто и скорости меняют состояние движка.
  let togglesOk = false;
  let toggleInfo = null;
  if (battleFrame) {
    toggleInfo = await battleFrame.evaluate(async () => {
      const B = window.BLOODIFY;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const before = { auto: B.state.autoUlt, speed: B.state.speed };
      document.getElementById('auto-btn')?.click();
      document.getElementById('speed-btn')?.click();
      await wait(120);
      const after = { auto: B.state.autoUlt, speed: B.state.speed };
      document.getElementById('auto-btn')?.click();
      for (let i = 0; i < 4 && B.state.speed !== before.speed; i += 1) {
        document.getElementById('speed-btn')?.click();
        await wait(40);
      }
      await wait(80);
      const restored = { auto: B.state.autoUlt, speed: B.state.speed };
      return { before, after, restored };
    });
    togglesOk =
      !!toggleInfo &&
      toggleInfo.after.auto !== toggleInfo.before.auto &&
      toggleInfo.after.speed !== toggleInfo.before.speed &&
      toggleInfo.restored.auto === toggleInfo.before.auto &&
      toggleInfo.restored.speed === toggleInfo.before.speed;
  }
  record(
    'hud-toggles',
    togglesOk,
    togglesOk
      ? `Авто и скорость переключаются: ${JSON.stringify(toggleInfo)}`
      : `переключатели не сработали: ${JSON.stringify(toggleInfo)}`,
    toggleInfo
  );

  // 5. Пауза: #quit-btn открывает диалог, «Продолжить» возвращает бой,
  //    «Выйти из боя» возвращает к расстановке.
  let pauseDialogOk = false;
  let pauseResumeOk = false;
  if (battleFrame) {
    await battleFrame.click('#quit-btn').catch(() => {});
    await sleep(250);
    pauseDialogOk = await battleFrame
      .evaluate(() => {
        const m = document.getElementById('pause-modal');
        const B = window.BLOODIFY;
        return !!m && !m.classList.contains('hidden') && !!B && B.state.paused === true;
      })
      .catch(() => false);
    await battleFrame.click('#pause-resume').catch(() => {});
    await sleep(250);
    pauseResumeOk = await battleFrame
      .evaluate(() => {
        const m = document.getElementById('pause-modal');
        const B = window.BLOODIFY;
        return !!m && m.classList.contains('hidden') && !!B && B.state.paused === false;
      })
      .catch(() => false);
    await battleFrame.click('#quit-btn').catch(() => {});
    await sleep(200);
    await battleFrame.click('#pause-quit').catch(() => {});
  }
  record(
    'pause-dialog',
    pauseDialogOk && pauseResumeOk,
    pauseDialogOk && pauseResumeOk
      ? 'пауза открывает диалог, «Продолжить» снимает паузу'
      : `диалог паузы не сработал: open=${pauseDialogOk}, resume=${pauseResumeOk}`,
    { pauseDialogOk, pauseResumeOk }
  );
  const quitDeadline = Date.now() + 5000;
  let backToPrep = false;
  while (Date.now() < quitDeadline) {
    backToPrep = await page.evaluate(
      () => !document.querySelector('iframe[title="Астрея — бой"]') && /НАЧАТЬ БОЙ/.test(document.body.innerText)
    );
    if (backToPrep) break;
    await sleep(200);
  }
  record(
    'quit-returns-prep',
    backToPrep,
    backToPrep ? 'выход из боя закрыл iframe и вернул к расстановке' : 'выход из боя не вернул к расстановке',
    { backToPrep }
  );

  // 6. Консоль/страница без ошибок.
  record(
    'no-errors',
    errs.length === 0,
    errs.length === 0 ? 'нет console errors и pageerror' : `ошибок: ${errs.length}: ${errs.slice(0, 5).join(' | ')}`,
    errs.slice(0, 10)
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
    url: distArg ? urlArg || dist?.url : urlArg || LIVE_URL,
    viewport: { width: WIDTH, height: HEIGHT },
    ok: checks.every((c) => c.ok),
    exitCode,
    checks,
    errors: errs,
  };
  console.log(JSON.stringify(out, null, 2));
} else {
  const failed = checks.filter((c) => !c.ok);
  console.log(
    failed.length
      ? `\nИТОГ: FAIL (${failed.length} из ${checks.length} проверок не прошли)`
      : `\nИТОГ: PASS (${checks.length}/${checks.length})`
  );
}
process.exit(exitCode);
