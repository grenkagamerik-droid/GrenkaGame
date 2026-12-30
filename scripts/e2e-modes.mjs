#!/usr/bin/env node
// E2E-проверка всех режимов «Астреи» поверх Blood/WASM в iframe:
//   кампания, элита, героическая и кошмарная сложности, Башня Зари,
//   Башни фракций, Лабиринт, Мировой Лорд, Лига ИИ, тренировка, испытание,
//   босс-легенда.
// Для каждого режима скрипт открывает его через реальный UI, ждёт поднявшийся
// iframe blood-battle.html, сверяет параметры arena_start (mode/difficulty/stage),
// прогоняет бой через BLOODIFY.advance(), проверяет, что оболочка получила
// результат и показала модалку результата, затем закрывает её.
//
// Запуск:
//   node scripts/e2e-modes.mjs --dist=dist
//   node scripts/e2e-modes.mjs --url=http://... --json
//   Опции: --width=420 --height=820 --timeout=60000 --json
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import puppeteer from 'puppeteer-core';

const DEFAULT_CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const SAVE_KEY = 'astraea_save_v1';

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const errs = [];
const record = (mode, ok, message, details) => {
  const entry = { mode, ok: Boolean(ok), message };
  if (details !== undefined) entry.details = details;
  results.push(entry);
  if (!jsonMode) console.log(`${ok ? 'PASS' : 'FAIL'} [${mode}] ${message}`);
  return Boolean(ok);
};

let dist = null;
let browser = null;
let exitCode = 1;

try {
  let targetUrl;
  if (distArg) {
    dist = await startDistServer(distArg);
    targetUrl = urlArg || dist.url;
  } else {
    targetUrl = urlArg || 'https://grenkagamerik-droid.github.io/GrenkaGame/';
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

  const gotoApp = async (url) => {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        await page.goto(url, { waitUntil: 'networkidle2', timeout: TIMEOUT });
        return;
      } catch (e) {
        if (attempt === 3) throw e;
        await sleep(800);
      }
    }
  };

  const findButton = (source, { exact = false, scope = '' } = {}) =>
    page.evaluate(
      ({ src, exactMode, scopeSel }) => {
        const root = scopeSel ? document.querySelector(scopeSel) : document;
        if (!root) return null;
        const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
        const rx = new RegExp(src, 'i');
        for (const el of root.querySelectorAll('button')) {
          const r = el.getBoundingClientRect();
          if (r.width < 1 || r.height < 1 || el.disabled) continue;
          const txt = norm(el.textContent || el.innerText);
          if (exactMode ? txt === src : rx.test(txt)) return true;
        }
        return null;
      },
      { src: source, exactMode: exact, scopeSel: scope }
    );

  const clickText = async (source, { exact = false, scope = '', settle = 350 } = {}) => {
    const clicked = await page.evaluate(
      ({ src, exactMode, scopeSel }) => {
        const root = scopeSel ? document.querySelector(scopeSel) : document;
        if (!root) return null;
        const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
        const rx = new RegExp(src, 'i');
        for (const el of root.querySelectorAll('button')) {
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
      { src: source, exactMode: exact, scopeSel: scope }
    );
    if (clicked !== null) await sleep(settle);
    return clicked;
  };

  const waitForButton = async (source, { exact = false, timeout = 8000, scope = '' } = {}) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const el = await findButton(source, { exact, scope });
      if (el) return true;
      await sleep(150);
    }
    return false;
  };

  const clickAria = async (source, settle = 350) => {
    const clicked = await page.evaluate((src) => {
      const rx = new RegExp(src, 'i');
      for (const el of document.querySelectorAll('button')) {
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1 || el.disabled) continue;
        const label = el.getAttribute('aria-label') || '';
        if (rx.test(label)) {
          el.scrollIntoView({ block: 'center' });
          el.click();
          return label;
        }
      }
      return null;
    }, source);
    if (clicked !== null) await sleep(settle);
    return clicked;
  };

  const clickTitle = async (source, settle = 450) => {
    const clicked = await page.evaluate((src) => {
      const rx = new RegExp(src, 'i');
      for (const el of document.querySelectorAll('button')) {
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1 || el.disabled) continue;
        const title = el.getAttribute('title') || '';
        if (rx.test(title)) {
          el.scrollIntoView({ block: 'center' });
          el.click();
          return title;
        }
      }
      return null;
    }, source);
    if (clicked !== null) await sleep(settle);
    return clicked;
  };

  const readSave = () =>
    page.evaluate((key) => {
      try {
        return JSON.parse(localStorage.getItem(key) || 'null');
      } catch {
        return null;
      }
    }, SAVE_KEY);

  const dialogInfo = () =>
    page.evaluate(() => {
      const d = document.querySelector('[role="dialog"][aria-modal="true"]');
      if (!d) return null;
      const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
      return {
        text: norm(d.innerText),
        buttons: [...d.querySelectorAll('button')]
          .filter((b) => b.getBoundingClientRect().width > 0 && !b.disabled)
          .map((b) => norm(b.textContent || b.innerText)),
      };
    });

  const waitForDialog = async (timeout = 8000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const d = await dialogInfo();
      if (d) return d;
      await sleep(120);
    }
    return null;
  };

  const waitForBattleFrame = async (timeout = 20000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const f = page.frames().find((x) => x.url().includes('blood-battle'));
      if (f) {
        try {
          const st = await f.evaluate(() => {
            const B = window.BLOODIFY;
            if (!B || !B.state || !B.state.booted) return null;
            const S = B.state;
            const snap = S.lastSnap;
            return {
              screen: S.screen,
              mode: S.mode,
              difficulty: S.difficulty,
              stage: S.stage,
              speed: S.speed,
              auto: S.autoUlt,
              paused: S.paused,
              nUnits: snap ? snap.nUnits : 0,
              phase: snap ? snap.phase : null,
            };
          });
          if (st && st.screen === 'battle' && st.nUnits > 0) return { frame: f, state: st };
        } catch {
          // iframe ещё грузится
        }
      }
      await sleep(150);
    }
    return null;
  };

  const waitForResultDialog = async (timeout = 10000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const r = await page.evaluate(() => {
        const iframe = document.querySelector('iframe[title="Астрея — бой"]');
        const d = document.querySelector('[role="dialog"][aria-modal="true"]');
        return {
          iframe: Boolean(iframe),
          text: d ? (d.innerText || '').replace(/\s+/g, ' ').trim() : null,
        };
      });
      if (!r.iframe && r.text && /(Итоги боя|Реванш близко|Кубок твой|урона!|в действии!|Медаль|Тренировка|Победа!|Попробуем ещё)/.test(r.text)) {
        return r.text;
      }
      await sleep(150);
    }
    return null;
  };

  const goNav = async (label) => {
    // У пунктов нижней навигации внутри текста бывает бейдж «!», поэтому ищем
    // кнопку, чья подпись заканчивается названием раздела.
    const clicked = await page.evaluate(
      ({ lbl, settleMs }) => {
        const nav = document.querySelector('nav');
        if (!nav) return null;
        const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
        for (const el of nav.querySelectorAll('button')) {
          const r = el.getBoundingClientRect();
          if (r.width < 1 || r.height < 1 || el.disabled) continue;
          const txt = norm(el.textContent || el.innerText);
          if (txt === lbl || txt.endsWith(' ' + lbl) || txt.endsWith(lbl)) {
            el.scrollIntoView({ block: 'center' });
            el.click();
            return txt;
          }
        }
        return null;
      },
      { lbl: label, settleMs: 550 }
    );
    if (!clicked) throw new Error(`не найдена кнопка навигации «${label}»`);
    await sleep(550);
    return clicked;
  };

  const clickBeginBattle = async () => {
    const ready = await waitForButton('НАЧАТЬ БОЙ', { exact: true, timeout: 8000 });
    if (!ready) throw new Error('экран расстановки не открылся (нет «НАЧАТЬ БОЙ»)');
    const clicked = await clickText('НАЧАТЬ БОЙ', { exact: true, settle: 300 });
    if (!clicked) throw new Error('не удалось нажать «НАЧАТЬ БОЙ»');
  };

  // Настройка чистого сейва: ?debug=1 → «Сид сейва» (все герои 60 ур., stage 21),
  // плюс героическая сложность этапа 5-1 пройдена, чтобы открыть «Кошмар».
  await gotoApp(targetUrl + (targetUrl.includes('?') ? '&' : '?') + 'debug=1');
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle2', timeout: TIMEOUT }).catch(() => gotoApp(targetUrl));
  await sleep(1400);
  const seedClicked = await clickText('Сид сейва', { exact: true, settle: 600 });
  if (!seedClicked) throw new Error('кнопка «Сид сейва» не найдена в debug-оверлее');
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key) || '{}');
    s.stage = Math.max(21, s.stage || 1);
    s.hardCleared = [17];
    s.tutorialStep = 4;
    localStorage.setItem(key, JSON.stringify(s));
  }, SAVE_KEY);
  await page.reload({ waitUntil: 'networkidle2', timeout: TIMEOUT }).catch(() => gotoApp(targetUrl));
  await sleep(1500);

  const closeResult = async (league = false) => {
    const d = await dialogInfo();
    if (!d) throw new Error('модалка результата не открыта');
    const label = league ? 'Испытания' : 'Кампания';
    const clicked = await page.evaluate(({ lbl }) => {
      const dialog = document.querySelector('[role="dialog"][aria-modal="true"]');
      if (!dialog) return false;
      const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
      for (const b of dialog.querySelectorAll('button')) {
        if (norm(b.textContent || b.innerText) === lbl && b.getBoundingClientRect().width > 0) {
          b.click();
          return true;
        }
      }
      return false;
    }, { lbl: label });
    if (!clicked) throw new Error(`в модалке результата нет кнопки «${label}»`);
    const deadline = Date.now() + 6000;
    while (Date.now() < deadline) {
      if (!(await dialogInfo())) return true;
      await sleep(120);
    }
    return false;
  };

  const runMode = async (name, startFn, expectFn, marker) => {
    const t0 = Date.now();
    try {
      await startFn();
      const battle = await waitForBattleFrame();
      if (!battle) {
        record(name, false, 'iframe боя Blood не поднялся или нет юнитов', { ms: Date.now() - t0 });
        return;
      }
      const expected = expectFn(battle.state, await readSave());
      const paramOk =
        battle.state.mode === expected.mode &&
        battle.state.difficulty === expected.difficulty &&
        battle.state.stage === expected.stage;
      if (!paramOk) {
        record(
          name,
          false,
          `неверные параметры боя: получили mode=${battle.state.mode} diff=${battle.state.difficulty} stage=${battle.state.stage}, ждали ${JSON.stringify(expected)}`,
          { state: battle.state, expected }
        );
        // всё равно пробуем завершить бой, чтобы не застрять в iframe
        try {
          await battle.frame.evaluate(() => window.BLOODIFY?.advance(120));
          await waitForResultDialog(4000);
          await closeResult(name === 'league');
        } catch {}
        return;
      }
      // Прогоняем бой до результата (advance шагает симуляцию синхронно).
      let phase = battle.state.phase;
      for (let i = 0; i < 5 && phase === 1; i += 1) {
        phase = await battle.frame.evaluate(() => {
          const B = window.BLOODIFY;
          if (!B || !B.state || !B.state.booted) return null;
          B.advance(150);
          return B.state.lastSnap ? B.state.lastSnap.phase : null;
        });
        if (phase === 1) await sleep(120);
      }
      const resultText = await waitForResultDialog(10000);
      if (!resultText) {
        record(name, false, 'бой не завершился / оболочка не показала результат', {
          state: battle.state,
          phase,
          ms: Date.now() - t0,
        });
        return;
      }
      const markerOk = marker instanceof RegExp ? marker.test(resultText) : resultText.includes(marker);
      const closed = await closeResult(name === 'league');
      record(
        name,
        paramOk && markerOk && closed,
        markerOk
          ? `бой Blood (mode=${battle.state.mode}, diff=${battle.state.difficulty}, stage=${battle.state.stage}, юнитов=${battle.state.nUnits}) → результат «${marker}»${closed ? ' → модалка закрыта' : ' → модалка не закрылась'}`
          : `результат не содержит «${marker}»: ${resultText.slice(0, 180)}`,
        {
          state: battle.state,
          expected,
          finalPhase: phase,
          result: resultText.slice(0, 260),
          closed,
          ms: Date.now() - t0,
        }
      );
    } catch (e) {
      record(name, false, `исключение: ${e && e.message ? e.message : e}`);
    }
  };

  // 1. Кампания (этап 6-1, т.к. debug-сейв ставит stage=21).
  await runMode(
    'campaign',
    async () => {
      await goNav('Кампания');
      const start = await clickText('Старт', { exact: true, settle: 450 });
      if (!start) throw new Error('на карте нет кнопки «Старт»');
      await clickBeginBattle();
    },
    (st, save) => ({ mode: 0, difficulty: 0, stage: Math.min(24, Math.max(1, save?.stage ?? 21)) }),
    /(6-1 · |Победа!|Попробуем ещё)/
  );

  // 2. Элита (первый доступный элитный этап 5-1 = этап 17).
  await runMode(
    'elite',
    async () => {
      await goNav('Кампания');
      const ch = await clickText('^Гл\\.5', { settle: 450 });
      if (!ch) throw new Error('не удалось открыть главу 5');
      const btn = await clickAria('Элитный этап 5-1', 500);
      if (!btn) throw new Error('не найдена кнопка «Элитный этап 5-1»');
      await clickBeginBattle();
    },
    () => ({ mode: 1, difficulty: 0, stage: 17 }),
    /Элитный этап/
  );

  // 3. Героическая сложность (этап 5-1).
  await runMode(
    'difficulty-hard',
    async () => {
      await goNav('Кампания');
      const ch = await clickText('^Гл\\.5', { settle: 450 });
      if (!ch) throw new Error('не удалось открыть главу 5');
      const btn = await clickAria('Героическая сложность 5-1', 500);
      if (!btn) throw new Error('не найдена кнопка «Героическая сложность 5-1»');
      await clickBeginBattle();
    },
    () => ({ mode: 0, difficulty: 1, stage: 17 }),
    /Героическая сложность/
  );

  // 4. Кошмарная сложность (этап 5-1, открыта через hardCleared:[17]).
  await runMode(
    'difficulty-night',
    async () => {
      await goNav('Кампания');
      const ch = await clickText('^Гл\\.5', { settle: 450 });
      if (!ch) throw new Error('не удалось открыть главу 5');
      const btn = await clickAria('Кошмарная сложность 5-1', 500);
      if (!btn) throw new Error('не найдена кнопка «Кошмарная сложность 5-1»');
      await clickBeginBattle();
    },
    () => ({ mode: 0, difficulty: 2, stage: 17 }),
    /Кошмарная сложность/
  );

  // 5. Башня Зари (debug-сейв ставит towerFloor=30 → ярус 24; с V06 башня —
  // mode 0 со своим ростером этажа, не 45-секундный мировой босс).
  await runMode(
    'tower',
    async () => {
      await goNav('Пригород');
      const lm = await clickTitle('^Башня Зари', 550);
      if (!lm) throw new Error('в Пригороде не найдена «Башня Зари»');
      const ready = await waitForButton('Штурм яруса|В бесконечную башню', { timeout: 6000 });
      if (!ready) throw new Error('нет кнопки штурма Башни');
      await clickText('Штурм яруса|В бесконечную башню', { settle: 450 });
      await clickBeginBattle();
    },
    () => ({ mode: 0, difficulty: 0, stage: 24 }),
    /Башня Зари · Ярус/
  );

  // 6. Башни фракций (первый этаж первой фракции).
  await runMode(
    'faction-tower',
    async () => {
      await goNav('Пригород');
      const lm = await clickTitle('^Башни фракций', 550);
      if (!lm) throw new Error('в Пригороде не найдены «Башни фракций»');
      const ready = await waitForButton('^Штурм этажа', { timeout: 6000 });
      if (!ready) throw new Error('нет кнопки штурма этажа фракции');
      await clickText('^Штурм этажа', { settle: 450 });
      await clickBeginBattle();
    },
    () => ({ mode: 0, difficulty: 0, stage: 1 }),
    /· Этаж 1/
  );

  // 7. Лабиринт (зал 1/7 → stage=3, mode=0).
  await runMode(
    'labyrinth',
    async () => {
      await goNav('Пригород');
      const lm = await clickTitle('^Лабиринт Зари', 550);
      if (!lm) throw new Error('в Пригороде не найден «Лабиринт Зари»');
      const ready = await waitForButton('^Штурм зала', { timeout: 6000 });
      if (!ready) throw new Error('нет кнопки штурма зала Лабиринта');
      await clickText('^Штурм зала', { settle: 450 });
      await clickBeginBattle();
    },
    () => ({ mode: 0, difficulty: 0, stage: 3 }),
    /Лабиринт Зари · Зал/
  );

  // 8. Мировой Лорд (45 с, mode 2, stage 1).
  await runMode(
    'world-boss',
    async () => {
      await goNav('Пригород');
      const lm = await clickTitle('^Мировой Лорд', 550);
      if (!lm) throw new Error('в Пригороде не найден «Мировой Лорд»');
      const ready = await waitForButton('Выйти на Лорда', { timeout: 6000 });
      if (!ready) throw new Error('нет кнопки выхода на Лорда');
      await clickText('Выйти на Лорда', { settle: 450 });
      await clickBeginBattle();
    },
    () => ({ mode: 2, difficulty: 0, stage: 1 }),
    /урона!/
  );

  // 9. Лига ИИ (дуэль: драфт → «Начать бой» без экрана расстановки).
  await runMode(
    'league',
    async () => {
      await goNav('Пригород');
      const lm = await clickTitle('^Арена · Лига ИИ', 550);
      if (!lm) throw new Error('в Пригороде не найдена «Арена · Лига ИИ»');
      const ready = await waitForButton('Вызвать на бой|Взять реванш', { timeout: 6000 });
      if (!ready) throw new Error('нет кнопки вызова соперника Лиги');
      await clickText('Вызвать на бой|Взять реванш', { settle: 500 });
      const draft = await waitForDialog(4000);
      if (!draft) throw new Error('не открылась модалка драфта Лиги');
      const openBtn = await clickText('Раскрыть состав соперника', { exact: true, settle: 400 });
      if (!openBtn) throw new Error('нет кнопки «Раскрыть состав соперника»');
      const startBtn = await clickText('Начать бой', { exact: true, settle: 300 });
      if (!startBtn) throw new Error('нет кнопки «Начать бой» в драфте');
    },
    () => ({ mode: 0, difficulty: 0, stage: 1 }),
    /Лига · ИИ/
  );

  // 10. Тренировка (Полигон → «Начать тренировку»).
  await runMode(
    'training',
    async () => {
      await goNav('Город');
      const lm = await clickTitle('^Полигон', 550);
      if (!lm) throw new Error('в Городе не найден «Полигон»');
      const ready = await waitForButton('Начать тренировку', { timeout: 6000 });
      if (!ready) throw new Error('не открылась модалка «Полигон и испытания»');
      const btn = await clickText('Начать тренировку', { exact: true, settle: 300 });
      if (!btn) throw new Error('нет кнопки «Начать тренировку»');
    },
    // Полигон по умолчанию тренирует этап 4 (practiceStage=4 в «Полигоне»).
    () => ({ mode: 0, difficulty: 0, stage: 4 }),
    /Тренировка/
  );

  // 11. Испытание на медаль («В нужный миг» → trial=0 → режим 10, этап 4 из TRIALS).
  await runMode(
    'trial',
    async () => {
      await goNav('Город');
      const lm = await clickTitle('^Полигон', 550);
      if (!lm) throw new Error('в Городе не найден «Полигон»');
      const ready = await waitForButton('В нужный миг', { timeout: 6000 });
      if (!ready) throw new Error('в Полигоне нет испытания «В нужный миг»');
      const btn = await clickText('В нужный миг', { settle: 300 });
      if (!btn) throw new Error('не удалось начать испытание');
    },
    () => ({ mode: 10, difficulty: 0, stage: 4 }),
    /В нужный миг/
  );

  // 12. Босс-легенда («Страж Первого Света» → с V06 режимы 5..9: настоящий бой
  // босса, LEGEND_BOSSES[0]: mode 5, stage 4).
  await runMode(
    'legend-boss',
    async () => {
      await goNav('Город');
      const lm = await clickTitle('^Полигон', 550);
      if (!lm) throw new Error('в Городе не найден «Полигон»');
      const ready = await waitForButton('Страж Первого Света', { timeout: 6000 });
      if (!ready) throw new Error('в Полигоне нет босса-легенды «Страж Первого Света»');
      const btn = await clickText('Страж Первого Света', { settle: 300 });
      if (!btn) throw new Error('не удалось начать бой с легендой');
    },
    () => ({ mode: 5, difficulty: 0, stage: 4 }),
    /Легенда · Страж Первого Света/
  );

  // Консоль/страница без ошибок.
  record(
    'console',
    errs.length === 0,
    errs.length === 0 ? 'нет console errors и pageerror' : `ошибок: ${errs.length}: ${errs.slice(0, 5).join(' | ')}`,
    errs.slice(0, 10)
  );

  exitCode = results.every((r) => r.ok) ? 0 : 1;
} catch (e) {
  record('fatal', false, `исключение e2e: ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}`);
  exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (dist) await dist.server.closeAndDrop();
}

if (jsonMode) {
  console.log(
    JSON.stringify(
      {
        ok: results.every((r) => r.ok),
        exitCode,
        results,
        errors: errs,
      },
      null,
      2
    )
  );
} else {
  const failed = results.filter((r) => !r.ok);
  console.log(
    failed.length
      ? `\nИТОГ: FAIL (${failed.length} из ${results.length} проверок не прошли)`
      : `\nИТОГ: PASS (${results.length}/${results.length})`
  );
}
process.exit(exitCode);
