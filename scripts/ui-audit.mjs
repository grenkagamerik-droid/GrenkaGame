#!/usr/bin/env node
// DOM-аудит интерфейса: ищет обрезанные подписи, горизонтальный оверфлоу,
// вылезающие за экран элементы и слишком мелкие кнопки на основных экранах,
// а также перекрытые кнопки HUD боя (topmost через elementFromPoint).
//
// Запуск:  node scripts/ui-audit.mjs [url] [--width=420] [--height=820] [--dist=dist]
//          --dist=dist — поднять встроенный статический сервер от локальной
//          сборки (npm run build, base '/') вместо живого URL.
// Chrome:  CHROME_PATH=/path/to/chrome (по умолчанию — кэш, см. ниже)
//
// Зачем: визуальную оценку делает человек, но геометрию текста и кнопок
// можно проверить объективно — getBoundingClientRect + scrollWidth честнее
// глаза и ловят регрессию после каждой правки вёрстки.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const DEFAULT_CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const distArg = (() => {
  const hit = process.argv.find((a) => a.startsWith('--dist='));
  if (hit) return hit.slice('--dist='.length) || 'dist';
  return process.argv.includes('--dist') ? 'dist' : null;
})();
const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? Number(hit.split('=')[1]) : fallback;
};
const WIDTH = arg('width', 420);
const HEIGHT = arg('height', 820);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
};

// Встроенный статический сервер для локальной сборки (dist с base '/').
function startStaticServer(dir) {
  const root = path.resolve(dir);
  if (!fs.existsSync(path.join(root, 'index.html'))) {
    throw new Error(`--dist: в ${root} нет index.html — сначала выполни npm run build`);
  }
  const server = http.createServer((req, res) => {
    try {
      const urlPath = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      let filePath = path.normalize(path.join(root, urlPath));
      if (filePath !== root && !filePath.startsWith(root + path.sep)) {
        res.writeHead(403);
        res.end('forbidden');
        return;
      }
      let stat = null;
      try {
        stat = fs.statSync(filePath);
      } catch {
        stat = null;
      }
      if (!stat || stat.isDirectory()) {
        // SPA-fallback только для навигационных запросов; ассеты без файла — 404.
        if (path.extname(urlPath)) {
          res.writeHead(404);
          res.end('not found');
          return;
        }
        filePath = path.join(root, 'index.html');
      }
      const data = fs.readFileSync(filePath);
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      res.end(data);
    } catch (e) {
      res.writeHead(500);
      res.end(String(e));
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}/`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

let localServer = null;
let url = process.argv.find((a) => /^https?:\/\//.test(a)) || 'https://grenkagamerik-droid.github.io/GrenkaGame/';
if (distArg) {
  localServer = await startStaticServer(distArg);
  url = localServer.url;
}

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || DEFAULT_CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.setViewport({ width: WIDTH, height: HEIGHT });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });

await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
await new Promise((r) => setTimeout(r, 2500));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Возвращает true, если элемент нашли и кликнули; иначе пишет навигационную ошибку.
const click = async (fn, a, label = '') => {
  const ok = await page.evaluate(fn, a);
  if (!ok && label) errs.push('NAV: не найден элемент для ' + label);
  await sleep(1100);
  return ok;
};

// Клик по видимой кнопке, чей текст удовлетворяет regex (или равен строке).
const clickButton = (pattern, { exact = false, label = pattern } = {}) =>
  click(
    (src, isExact) => {
      const rx = new RegExp(src);
      const b = [...document.querySelectorAll('button')].find((x) => {
        const r = x.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        const t = (x.innerText || '').trim();
        return isExact ? t === src : rx.test(t);
      });
      if (!b) return false;
      b.click();
      return true;
    },
    exact ? pattern : pattern,
    label
  );

const clickSelector = (selector, label = selector) =>
  click((sel) => {
    const b = document.querySelector(sel);
    const r = b && b.getBoundingClientRect();
    if (!b || !r || r.width === 0 || r.height === 0) return false;
    b.click();
    return true;
  }, selector, label);

async function audit(label, { topmostLabels = [] } = {}) {
  const res = await page.evaluate(() => {
    const vw = window.innerWidth;
    const docOverflow = document.documentElement.scrollWidth - vw;
    const clipped = [];
    const tiny = [];
    const offscreen = [];
    for (const el of document.querySelectorAll('button, span, div, p')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const text = (el.textContent || '').trim();
      // Элемент внутри горизонтально прокручиваемого контейнера — обрезка
      // ожидаемая, это не ошибка.
      let scrollableAncestor = null;
      for (let p = el.parentElement; p; p = p.parentElement) {
        const ps = getComputedStyle(p);
        if ((ps.overflowX === 'auto' || ps.overflowX === 'scroll' || ps.overflowX === 'hidden') && p.scrollWidth > p.clientWidth + 2) {
          scrollableAncestor = p;
          break;
        }
      }
      const leaf = el.children.length === 0;
      if (!scrollableAncestor && leaf && text && (r.right > vw + 1.5 || r.left < -1.5)) {
        offscreen.push(`${el.tagName} "${text.slice(0, 24)}" L=${r.left.toFixed(0)} R=${r.right.toFixed(0)}`);
      }
      if (!scrollableAncestor && leaf && text && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== 'visible') {
        clipped.push(`${el.tagName} "${text.slice(0, 28)}" needs=${el.scrollWidth} has=${el.clientWidth}`);
      }
      if (el.tagName === 'BUTTON' && !el.getAttribute('aria-label') && text && (r.height < 32 || r.width < 28)) {
        tiny.push(`${r.width.toFixed(0)}x${r.height.toFixed(0)} "${text.slice(0, 24)}"`);
      }
    }
    return {
      overflow: docOverflow,
      clipped: [...new Set(clipped)].slice(0, 8),
      offscreen: [...new Set(offscreen)].slice(0, 6),
      tiny: [...new Set(tiny)].slice(0, 8),
    };
  });
  // Кнопки HUD боя должны быть реально кликабельны (topmost в центре).
  const notTop = [];
  for (const name of topmostLabels) {
    const hit = await page.evaluate((aria) => {
      const el = document.querySelector(`button[aria-label="${aria}"]`);
      if (!el) return { present: false, ok: false, reason: 'нет кнопки' };
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return { present: true, ok: false, reason: 'скрыта' };
      const cx = r.x + r.width / 2;
      const cy = r.y + r.height / 2;
      if (cx < 0 || cy < 0 || cx > window.innerWidth || cy > window.innerHeight) {
        return { present: true, ok: false, reason: `вне экрана ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}` };
      }
      const top = document.elementFromPoint(cx, cy);
      const ok = !!top && (top === el || el.contains(top) || top.contains(el));
      const hitLabel = top ? top.tagName.toLowerCase() + (top.getAttribute('aria-label') ? `[${top.getAttribute('aria-label')}]` : '') : 'null';
      return { present: true, ok, reason: ok ? '' : `перекрыта: ${hitLabel}` };
    }, name);
    if (!hit.ok) notTop.push(`${name}: ${hit.reason}`);
  }
  if (notTop.length) res.notTop = notTop;
  const clean =
    res.overflow <= 0 &&
    res.clipped.length === 0 &&
    res.offscreen.length === 0 &&
    res.tiny.length === 0 &&
    notTop.length === 0;
  console.log(`${clean ? 'OK  ' : 'FAIL'} ${label}`, JSON.stringify(res));
  return clean;
}

const results = [];
try {
  // 1. Кампания (карта)
  results.push(await audit('map'));

  // 2. Карточка героя: hero на карте → HeroStudioView detail → «Инфо» обратно в список
  await click(
    () => {
      const b = document.querySelector('button[title*="Нажми, чтобы открыть карточку"]');
      const r = b && b.getBoundingClientRect();
      if (!b || !r || r.width === 0 || r.height === 0) return false;
      b.click();
      return true;
    },
    undefined,
    'hero-card-on-map'
  );
  results.push(await audit('hero-detail'));
  await clickButton('Инфо', { exact: true, label: 'hero-detail-back' });

  // 3. Подготовка боя
  await clickButton('Кампания', { label: 'nav-map' });
  await clickButton('^Старт', { label: 'battle-start' });
  results.push(await audit('prebattle'));
  await clickSelector('button[aria-label="Закрыть расстановку"]', 'prebattle-close');

  // 4. Город → Храм Призыва → Кузница Реликвий
  await clickButton('Город', { label: 'nav-city' });
  results.push(await audit('city'));
  await clickButton('Храм Призыва', { label: 'city-summon' });
  results.push(await audit('summon'));
  await clickButton('Город', { label: 'summon-back' });
  await clickButton('Кузница Реликвий', { label: 'city-forge' });
  results.push(await audit('forge'));
  await clickButton('Город', { label: 'forge-back' });

  // 5. Пригород: витрина + вкладки испытаний (Башня/Фракции/Лабиринт/Лига/Босс)
  await clickButton('Пригород', { label: 'nav-suburb' });
  results.push(await audit('suburb'));
  await clickButton('Башня Зари', { label: 'suburb-tower' });
  results.push(await audit('arena-tower'));
  await clickButton('Лабиринт', { label: 'arena-tab-labyrinth' });
  results.push(await audit('arena-labyrinth'));
  await clickButton('Башни фракций', { label: 'arena-tab-faction' });
  results.push(await audit('arena-faction'));
  await clickButton('Мировой Лорд', { label: 'arena-tab-boss' });
  results.push(await audit('arena-boss'));
  await clickButton('Лига ИИ', { label: 'arena-tab-league' });
  results.push(await audit('arena-league'));

  // 6. Герои (список) и Кодекс
  for (const [label, re] of [['heroes', /^[!\s]*Герои/], ['codex', /^[!\s]*Кодекс/]]) {
    await clickButton(re.source, { label: 'nav-' + label });
    results.push(await audit(label));
  }

  // 7. Бой: отдельный короткий шаг — HUD-кнопки 3D/пауза должны быть topmost.
  await clickButton('Кампания', { label: 'nav-map-battle' });
  await clickButton('^Старт', { label: 'battle-start-2' });
  await clickButton('НАЧАТЬ БОЙ', { label: 'battle-begin' });
  await sleep(2800);
  results.push(await audit('battle', { topmostLabels: ['Режим боя', 'Пауза'] }));
} finally {
  console.log('ERRORS', JSON.stringify(errs.slice(0, 8)));
  await browser.close();
  if (localServer) await localServer.close();
}
process.exitCode = results.every(Boolean) && errs.length === 0 ? 0 : 1;
