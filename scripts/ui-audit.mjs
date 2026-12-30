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

// 5.1: аудит проверяет основной UI, а не онбординг — закрываем карточку обучения «Пропустить».
await page.evaluate(() => {
  const b = document.querySelector('button[aria-label="Пропустить обучение"]');
  if (b) b.click();
});
await sleep(500);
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
    ({ src, isExact }) => {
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
    { src: String(pattern), isExact: exact },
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
      if (el.tagName === 'BUTTON' && !el.getAttribute('aria-label') && text && (r.height < 44 || r.width < 44)) {
        tiny.push(`${r.width.toFixed(0)}x${r.height.toFixed(0)} "${text.slice(0, 24)}"`);
      }
      // Кнопка закрытия модалки обязана быть не меньше 32×32 даже с иконкой.
      if (
        el.tagName === 'BUTTON' &&
        el.getAttribute('aria-label') === 'Закрыть' &&
        el.closest('[role="dialog"]') &&
        (r.height < 44 || r.width < 44)
      ) {
        tiny.push(`close ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
      }
    }
    return {
      overflow: docOverflow,
      clipped: [...new Set(clipped)].slice(0, 8),
      offscreen: [...new Set(offscreen)].slice(0, 6),
      tiny: [...new Set(tiny)].slice(0, 40),
    };
  });
  // Кнопки HUD боя должны быть реально кликабельны (topmost в центре).
  const notTop = [];
  for (const name of topmostLabels) {
    const hit = await page.evaluate((aria) => {
      // Берём видимую кнопку: скрытые копии в DOM не должны маскировать открытую.
      const el = [...document.querySelectorAll(`button[aria-label="${aria}"]`)].find((x) => {
        const r = x.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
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

// ===== Помощники для модалок и внутренних состояний =====
const dialogOpen = () => page.evaluate(() => !!document.querySelector('[role="dialog"]'));

const requireDialog = async (label) => {
  if (!(await dialogOpen())) errs.push('MODAL: не открылась ' + label);
};

// Клик по кнопке внутри открытого [role="dialog"] по тексту.
const clickInDialog = async (pattern, { exact = false, label = pattern } = {}) => {
  const ok = await page.evaluate(
    (src, isExact) => {
      const d = document.querySelector('[role="dialog"]');
      if (!d) return false;
      const rx = new RegExp(src);
      const b = [...d.querySelectorAll('button')].find((x) => {
        const r = x.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        const t = (x.innerText || '').trim();
        return isExact ? t === src : rx.test(t);
      });
      if (!b) return false;
      b.click();
      return true;
    },
    pattern,
    exact
  );
  if (!ok) errs.push('MODAL: не найден элемент ' + label);
  await sleep(500);
  return ok;
};

// Клик по видимой кнопке с aria-label (необязательный — без ошибки, если нет).
const clickAria = async (aria, label = aria, optional = false) => {
  const ok = await page.evaluate((a) => {
    const b = [...document.querySelectorAll(`button[aria-label="${a}"]`)].find((x) => {
      const r = x.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    if (!b) return false;
    b.click();
    return true;
  }, aria);
  if (!ok && !optional) errs.push('NAV: не найден элемент для ' + label);
  await sleep(450);
  return ok;
};

const clickButtonByTitle = (title, label = title) =>
  click(
    (t) => {
      const b = [...document.querySelectorAll('button')].find((x) => {
        const r = x.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        return (x.getAttribute('title') || '').includes(t);
      });
      if (!b) return false;
      b.click();
      return true;
    },
    title,
    label
  );

const verifyClosed = async (label, baseLabel = null) => {
  const still = await dialogOpen();
  if (still) errs.push('MODAL: не закрылась ' + label);
  console.log(`${still ? 'FAIL' : 'OK  '} ${label} [closed]`, JSON.stringify({ dialogOpen: still }));
  results.push(!still);
  if (baseLabel) results.push(await audit(baseLabel));
  return !still;
};

const closeDialog = async (label, baseLabel = null) => {
  const ok = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]');
    if (!d) return false;
    const b = [...d.querySelectorAll('button[aria-label="Закрыть"]')].find((x) => {
      const r = x.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    if (!b) return false;
    b.click();
    return true;
  });
  if (!ok) errs.push('MODAL: не найдена кнопка закрытия ' + label);
  await sleep(400);
  await verifyClosed(label, baseLabel);
};

const results = [];

// Проверка, что открыт именно модальный диалог: role="dialog" + aria-modal="true".
const requireGameDialog = async (label) => {
  const info = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]');
    if (!d) return { present: false, ariaModal: false, visible: false };
    const r = d.getBoundingClientRect();
    const h = d.querySelector('h1, h2, h3');
    return {
      present: true,
      ariaModal: d.getAttribute('aria-modal') === 'true',
      visible: r.width > 0 && r.height > 0,
      title: h ? (h.textContent || '').trim().slice(0, 40) : '',
    };
  });
  if (!info.present || !info.visible) errs.push('MODAL: не открылась ' + label);
  if (info.present && !info.ariaModal) errs.push('MODAL: нет aria-modal="true" у ' + label);
  const ok = info.present && info.visible && info.ariaModal;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} [dialog]`, JSON.stringify(info));
  return ok;
};

const waitForDialog = async (timeoutMs) => {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (await dialogOpen()) return true;
    await sleep(500);
  }
  return false;
};

// Сид сейва в localStorage (ключ astraea_save_v1) с перезагрузкой страницы.
// normalizeProgress дополнит отсутствующие поля дефолтами.
const seedSave = async (overrides, { boostSquad = false } = {}) => {
  await page.evaluate(
    (ov, boost) => {
      const KEY = 'astraea_save_v1';
      let base = {};
      try {
        base = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
      } catch {
        base = {};
      }
      const next = { ...base, ...ov };
      // JSON.stringify выбрасывает undefined — так можно снять ключ (например, forkL).
      if (boost) {
        const owned = { ...(next.owned || {}) };
        for (const id of ['bramor', 'kairo', 'mirel', 'garvin', 'aurel']) {
          if (owned[id]) {
            owned[id] = { ...owned[id], level: Math.max(owned[id].level || 1, 25) };
          }
        }
        if (Object.keys(owned).length) next.owned = owned;
      }
      localStorage.setItem(KEY, JSON.stringify(next));
    },
    overrides,
    boostSquad
  );
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(2500);
};

try {
  // 1. Кампания (карта)
  results.push(await audit('map'));

  // 1b. Плавающая панель карты: на 420px она свёрнута — разворачиваем и замеряем.
  const dockWasOpen = await page.evaluate(() => {
    const b = document.querySelector('button[title="Ежедневные поручения"]');
    const r = b && b.getBoundingClientRect();
    return !!b && r.width > 0 && r.height > 0;
  });
  if (!dockWasOpen) await clickAria('Развернуть панель', 'map-dock-expand', true);
  results.push(await audit('map-dock-open'));

  // 1c. Модалка «Поручения дня» из dock.
  await clickButtonByTitle('Ежедневные поручения', 'open-quests');
  await requireDialog('modal-quests');
  results.push(await audit('modal-quests', { topmostLabels: ['Закрыть'] }));
  await closeDialog('modal-quests', 'map-after-quests');

  // 1d. Модалка «Запасы и Храм Призыва» (Лавка + 4 алтаря в сегментированном виде).
  await clickButtonByTitle('Походная Лавка дня', 'open-supplies');
  await requireDialog('modal-supplies-shop');
  results.push(await audit('modal-supplies-shop', { topmostLabels: ['Закрыть'] }));
  await clickInDialog('AFK-сундук', { exact: true, label: 'supplies-tab-afk' });
  results.push(await audit('modal-supplies-afk', { topmostLabels: ['Закрыть'] }));
  await clickInDialog('Храм Призыва', { exact: true, label: 'supplies-tab-summon' });
  results.push(await audit('modal-supplies-summon', { topmostLabels: ['Закрыть'] }));
  for (const [key, title] of [
    ['wish', 'Желание'],
    ['ember', 'Пламя'],
    ['faction', 'Стихии'],
    ['sacred', 'Клятва UR'],
  ]) {
    await clickInDialog(title, { exact: true, label: 'supplies-altar-' + key });
    results.push(await audit('modal-supplies-summon-' + key, { topmostLabels: ['Закрыть'] }));
  }
  await closeDialog('modal-supplies', 'map-after-supplies');
  if (!dockWasOpen) await clickAria('Свернуть панель', 'map-dock-collapse', true);

  // 1e. Модалка «Настройки и Сейв-Хранилище» из шапки: сейвы, откат, сброс, переключатели.
  await clickAria('Настройки и сохранения', 'open-settings');
  await requireDialog('modal-settings');
  results.push(await audit('modal-settings', { topmostLabels: ['Закрыть'] }));
  await clickInDialog('Создать сейв', { label: 'settings-create-backup' });
  results.push(await audit('modal-settings-backup', { topmostLabels: ['Закрыть'] }));
  await clickInDialog('Откатить', { exact: true, label: 'settings-restore' });
  results.push(await audit('modal-settings-restore-confirm', { topmostLabels: ['Закрыть'] }));
  await clickInDialog('✕', { exact: true, label: 'settings-restore-cancel' });
  await clickInDialog('Сбросить прогресс кампании', { label: 'settings-reset' });
  results.push(await audit('modal-settings-reset-confirm', { topmostLabels: ['Закрыть'] }));
  await clickInDialog('Отмена', { exact: true, label: 'settings-reset-cancel' });
  const toggled = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]');
    if (!d) return false;
    const btns = [...d.querySelectorAll('button')].filter((b) => {
      const r = b.getBoundingClientRect();
      const t = (b.innerText || '').trim();
      return r.width > 0 && r.height > 0 && (t === 'Вкл' || t === 'Выкл');
    });
    if (btns.length < 3) return false;
    btns.forEach((b) => b.click());
    return true;
  });
  if (!toggled) errs.push('MODAL: не найдены переключатели настроек');
  await sleep(400);
  results.push(await audit('modal-settings-toggled', { topmostLabels: ['Закрыть'] }));
  await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]');
    if (!d) return;
    [...d.querySelectorAll('button')]
      .filter((b) => {
        const t = (b.innerText || '').trim();
        return t === 'Вкл' || t === 'Выкл';
      })
      .forEach((b) => b.click());
  });
  await sleep(300);
  await closeDialog('modal-settings', 'map-after-settings');

  // 1f. Модалка «Профиль командира» (3 вкладки: Сводка/Достижения/Бои).
  await clickButtonByTitle('Открыть профиль командира', 'open-profile');
  await requireDialog('modal-profile');
  results.push(await audit('modal-profile-stats', { topmostLabels: ['Закрыть'] }));
  await clickInDialog('Достижения', { label: 'profile-tab-achievements' });
  results.push(await audit('modal-profile-achievements', { topmostLabels: ['Закрыть'] }));
  await clickInDialog('^Бои', { label: 'profile-tab-history' });
  results.push(await audit('modal-profile-history', { topmostLabels: ['Закрыть'] }));
  await closeDialog('modal-profile', 'map-after-profile');

  // 1g. Модалка «Разведка этапа» с карты (кнопка-название этапа).
  await clickButtonByTitle('Нажми, чтобы разведать состав врагов этапа', 'open-scout');
  await requireGameDialog('modal-scout');
  results.push(await audit('modal-scout', { topmostLabels: ['Закрыть'] }));
  await closeDialog('modal-scout', 'map-after-scout');

  // 1h. Модалка «Составы отряда»: карта → Строй → Составы.
  await clickButton('Строй', { label: 'open-squad-board' });
  await clickButton('Составы', { label: 'open-presets' });
  await requireGameDialog('modal-presets');
  results.push(await audit('modal-presets', { topmostLabels: ['Закрыть'] }));
  await closeDialog('modal-presets');
  await clickButton('Кампания', { label: 'presets-back-map' });

  // 2. Карточка героя: hero на карте → HeroStudioView detail → вкладки → «Инфо» обратно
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
  for (const [key, tabLabel] of [
    ['skills', 'Навыки'],
    ['artifacts', 'Артефакт'],
    ['power', 'Прокачка'],
    ['hero', 'Обзор'],
  ]) {
    await clickButton(tabLabel, { exact: true, label: 'hero-tab-' + key });
    results.push(await audit('hero-detail-' + key));
  }
  await clickButton('Инфо', { exact: true, label: 'hero-detail-back' });
  results.push(await audit('map-after-hero-detail'));

  // 3. Подготовка боя
  await clickButton('Кампания', { label: 'nav-map' });
  await clickButton('^Старт', { label: 'battle-start' });
  results.push(await audit('prebattle'));
  await clickSelector('button[aria-label="Закрыть расстановку"]', 'prebattle-close');

  // 4. Город → Храм Призыва (4 алтаря) → Кузница Реликвий
  await clickButton('Город', { label: 'nav-city' });
  results.push(await audit('city'));
  await clickButton('Храм Призыва', { label: 'city-summon' });
  results.push(await audit('summon'));
  for (const [key, title] of [
    ['wish', 'Список желаний'],
    ['ember', 'Зов Пламени'],
    ['faction', 'Алтарь Стихий'],
    ['sacred', 'Священная Клятва'],
  ]) {
    await clickButton('^' + title, { label: 'summon-tab-' + key });
    results.push(await audit('summon-' + key));
  }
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

  // 5b. Модалки лиги: Кубок, Журнал и драфт соперника (+ раскрытый состав).
  await clickButton('Кубок', { exact: true, label: 'league-open-cup' });
  await requireGameDialog('modal-cup');
  results.push(await audit('modal-cup', { topmostLabels: ['Закрыть'] }));
  await closeDialog('modal-cup');

  await clickButton('Журнал', { exact: true, label: 'league-open-journal' });
  await requireGameDialog('modal-journal');
  results.push(await audit('modal-journal', { topmostLabels: ['Закрыть'] }));
  await closeDialog('modal-journal');

  await clickButton('Вызвать на бой|Взять реванш', { label: 'league-open-draft' });
  await requireGameDialog('modal-draft');
  results.push(await audit('modal-draft', { topmostLabels: ['Закрыть'] }));
  await clickInDialog('Раскрыть состав соперника', { exact: true, label: 'draft-reveal' });
  await requireGameDialog('modal-draft-open');
  results.push(await audit('modal-draft-open', { topmostLabels: ['Закрыть'] }));
  await closeDialog('modal-draft', 'arena-league-after-draft');

  // 6. Герои (список + галерея) и Кодекс + его инфо-модалки
  await clickButton(/^[!\s]*Герои/.source, { label: 'nav-heroes' });
  results.push(await audit('heroes'));
  await clickButton('^Галерея', { label: 'heroes-gallery-tab' });
  results.push(await audit('heroes-gallery'));
  await clickButton('Список', { exact: true, label: 'heroes-list-tab' });
  results.push(await audit('heroes-list'));

  await clickButton(/^[!\s]*Кодекс/.source, { label: 'nav-codex' });
  results.push(await audit('codex'));
  for (const [key, title, hasClose] of [
    ['combos', 'Связки ультимейтов', true],
    ['rules', 'Правила боя', true],
    ['trophies', 'Зал трофеев', true],
    ['spell', 'Боевые заклинания', true],
    ['story', 'Хроники глав', false],
    ['modes', 'Полигон и испытания', true],
    ['assets', 'Менеджер ассетов', true],
  ]) {
    await clickButton('^' + title, { label: 'codex-open-' + key });
    await requireDialog('modal-' + key);
    results.push(await audit('modal-' + key, { topmostLabels: hasClose ? ['Закрыть'] : [] }));
    if (hasClose) {
      await closeDialog('modal-' + key, 'codex-after-' + key);
    } else {
      await clickInDialog('К карте', { label: 'modal-' + key + '-close' });
      await verifyClosed('modal-' + key, 'codex-after-' + key);
    }
  }

  // 7. Бой Blood/WASM в iframe: запуск, HUD внутри боя и выход к расстановке.
  await clickButton('Кампания', { label: 'nav-map-battle' });
  await clickButton('^Старт', { label: 'battle-start-2' });
  await clickButton('НАЧАТЬ БОЙ', { label: 'battle-begin' });
  await sleep(2800);
  results.push(await audit('battle', { topmostLabels: [] }));
  const battleFrame = page.frames().find((f) => f.url().includes('blood-battle'));
  let frameOk = false;
  if (battleFrame) {
    frameOk = await battleFrame.evaluate(() => {
      const B = window.BLOODIFY;
      const ids = ['auto-btn', 'speed-btn', 'spell-btn', 'quit-btn', 'restart-btn'];
      const present = ids.every((id) => !!document.getElementById(id));
      const snap = B && B.state && B.state.lastSnap;
      return !!(B && B.state.booted && B.state.screen === 'battle' && present && snap && snap.nUnits > 0);
    });
  }
  if (!frameOk) errs.push('BATTLE: бой Blood/WASM не запустился в iframe');
  console.log(`${frameOk ? 'OK  ' : 'FAIL'} battle-iframe`, JSON.stringify({ frameOk }));
  results.push(frameOk);
  if (battleFrame) {
    await battleFrame.evaluate(() => document.getElementById('quit-btn')?.click());
    await sleep(200);
    // Клик по «Выйти из боя» сразу закрывает iframe в оболочке, поэтому
    // контекст evaluate может быть уничтожен до возврата результата.
    try {
      await battleFrame.evaluate(() => document.getElementById('pause-quit')?.click());
    } catch {
      // Кадр мог быть уже отсоединён после выхода из боя — это ожидаемо.
    }
    await sleep(900);
    const backToPrep = await page.evaluate(() => /НАЧАТЬ БОЙ/.test(document.body.innerText));
    if (!backToPrep) errs.push('BATTLE: выход из боя не вернул к расстановке');
    console.log(`${backToPrep ? 'OK  ' : 'FAIL'} battle-quit`, JSON.stringify({ backToPrep }));
    results.push(backToPrep);
  }
  results.push(await audit('battle-after-quit'));

  // 8. «Развилка»: честный путь — этап 3 и forkL не выбран, жмём «Старт» на карте.
  // Перезагрузка с сидом заодно гарантированно сбрасывает незавершённый бой из шага 7.
  await seedSave({ stage: 3, forkL: undefined });
  await clickButton('^Старт', { label: 'fork-start' });
  await requireGameDialog('modal-fork');
  results.push(await audit('modal-fork'));
  await clickInDialog('Позже', { exact: true, label: 'fork-later' });
  await verifyClosed('modal-fork', 'map-after-fork');

  // 9. «Результат боя» и «Улучшение» из результата: реальный бой до конца на 3x/авто/2D.
  await seedSave(
    { stage: 1, forkL: 2, gold: 60000, speedMode: 3, auto: true, renderMode: '2d' },
    { boostSquad: true }
  );
  await clickButton('^Старт', { label: 'result-battle-start' });
  await clickButton('НАЧАТЬ БОЙ', { label: 'result-battle-begin' });
  const resultReady = await waitForDialog(45000);
  if (!resultReady) errs.push('MODAL: не дождались результата боя');
  await requireGameDialog('modal-result');
  results.push(await audit('modal-result'));
  {
    const starRow = await page.evaluate(() => {
      const el = document.querySelector('[aria-label^="Звёзды боя:"]');
      return el ? el.getAttribute('aria-label') : null;
    });
    if (!starRow) errs.push('MODAL: в результате боя нет строки звёзд');
    else console.log('OK   modal-result-stars ' + JSON.stringify(starRow));
  }
  await clickInDialog('↑ Улучшить', { exact: true, label: 'result-open-upgrade' });
  await requireGameDialog('modal-upgrade');
  results.push(await audit('modal-upgrade', { topmostLabels: ['Закрыть'] }));
  await closeDialog('modal-upgrade', 'map-after-result');
} finally {
  console.log('ERRORS', JSON.stringify(errs.slice(0, 8)));
  await browser.close();
  if (localServer) await localServer.close();
}
process.exitCode = results.every(Boolean) && errs.length === 0 ? 0 : 1;
