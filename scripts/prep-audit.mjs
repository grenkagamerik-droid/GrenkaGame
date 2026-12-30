#!/usr/bin/env node
// V11: браузерная проверка экрана подготовки боя.
// Проверяет превью наград, альманах связок, приказы/фокус, досье бойца,
// переключение состава, 44px-зоны и отсутствие горизонтального переполнения.
// Снимает реальные кадры 390×844 и 1280×900 (верх и блок боевого плана).
//
// Запуск: node scripts/prep-audit.mjs --dist=dist [--out=/tmp/.../v11-frames] [--json]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import puppeteer from 'puppeteer-core';

const ROOT = '/root/projects/GrenkaGame';
const argv = process.argv.slice(2);
const strArg = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const jsonMode = argv.includes('--json');
const DIST = path.resolve(ROOT, strArg('dist', 'dist'));
const OUT = strArg('out', '/tmp/opencode/astrea-v9-20261230-153709/v11-frames');
const CHROME = process.env.CHROME_PATH || '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
const record = (id, ok, message, details = {}) => {
  checks.push({ id, ok: !!ok, message, details });
  if (!jsonMode) console.log(`${ok ? 'PASS' : 'FAIL'} [${id}] ${message}`);
};

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
};
const server = http.createServer((req, res) => {
  let rel;
  try {
    rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch {
    rel = '/';
  }
  let fp = path.join(DIST, rel === '/' ? 'index.html' : rel);
  if (!fp.startsWith(DIST) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
    fp = path.join(DIST, 'index.html');
  }
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const clickText = (page, re) =>
  page.evaluate(
    (src, flags) => {
      const rx = new RegExp(src, flags);
      for (const el of document.querySelectorAll('button')) {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        if (!rx.test((el.textContent || '').trim())) continue;
        el.click();
        return true;
      }
      return false;
    },
    re.source,
    re.flags
  );

let browser;
let exitCode = 0;
try {
  fs.mkdirSync(OUT, { recursive: true });
  browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--hide-scrollbars'],
  });

  // Детерминированный сейв через debug-кнопку «Сид сейва».
  const seedPage = await browser.newPage();
  await seedPage.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await seedPage.goto(base + '/?debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(1500);
  await clickText(seedPage, /Пропустить обучение/);
  await sleep(250);
  const seeded = await clickText(seedPage, /Сид сейва/);
  await sleep(700);
  const save = await seedPage.evaluate(() => localStorage.getItem('astraea_save_v1'));
  await seedPage.close();
  record('seed', seeded && Boolean(save), 'эталонный сейв получен');

  for (const vp of [
    { name: 'mobile', width: 390, height: 844 },
    { name: 'desktop', width: 1280, height: 900 },
  ]) {
    const page = await browser.newPage();
    await page.setViewport({ width: vp.width, height: vp.height, deviceScaleFactor: 1 });
    await page.evaluateOnNewDocument((s) => {
      try {
        localStorage.setItem('astraea_save_v1', s);
      } catch {
        /* ignore */
      }
    }, save);
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message || e)));
    await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(1300);
    await clickText(page, /Пропустить обучение/);
    await sleep(200);
    await page.evaluate(() => document.fonts && document.fonts.ready);
    await clickText(page, /Кампания/);
    await sleep(350);
    await clickText(page, /^Старт/);
    await sleep(500);

    const info = await page.evaluate(() => {
      const q = (sel) => document.querySelector(sel);
      const combos = [...document.querySelectorAll('[data-prep-combo]')].map((el) => ({
        pair: el.getAttribute('data-pair'),
        ready: el.getAttribute('data-ready'),
        text: (el.textContent || '').trim(),
      }));
      const rewards = [...document.querySelectorAll('[data-prep-rewards] [data-reward-kind]')].map((el) => ({
        kind: el.getAttribute('data-reward-kind'),
        text: (el.textContent || '').trim(),
      }));
      const briefing = q('[data-prep-briefing]');
      const dossier = q('[data-prep-hero]');
      const smallButtons = [...document.querySelectorAll('button')]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44);
        })
        .map((el) => ({
          label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30),
          w: Math.round(el.getBoundingClientRect().width),
          h: Math.round(el.getBoundingClientRect().height),
        }));
      return {
        combos,
        comboCount: q('[data-prep-combo-count]')?.textContent?.trim() || '',
        rewards,
        briefingText: briefing?.textContent?.trim() || '',
        dossierHero: dossier?.getAttribute('data-prep-hero') || '',
        dossierText: dossier?.textContent?.trim() || '',
        smallButtons,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        startBtn: Boolean([...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('НАЧАТЬ БОЙ'))),
      };
    });

    record(`${vp.name}-rewards`, info.rewards.length >= 2 && info.rewards.some((r) => r.text.includes('Золото')), `${vp.name}: превью наград (${info.rewards.length} шт.)`);
    record(`${vp.name}-combos`, info.combos.length === 8 && info.combos.some((c) => c.ready === '1') && /\/ 8 готово/.test(info.comboCount), `${vp.name}: альманах 8 связок, готово ${info.comboCount}`);
    record(`${vp.name}-combo-ready`, info.combos.filter((c) => c.ready === '1').every((c) => c.text.includes('Ульта')), `${vp.name}: готовые связки показывают порядок ульт`);
    record(`${vp.name}-briefing`, info.briefingText.includes('Строй') && info.briefingText.includes('Натиск') && info.briefingText.includes('Совет фокуса'), `${vp.name}: приказы, фокус и тактики`);
    record(`${vp.name}-dossier`, Boolean(info.dossierHero) && info.dossierText.includes('Ульта:') && info.dossierText.includes('Совет:'), `${vp.name}: досье бойца (${info.dossierHero})`);
    record(`${vp.name}-start`, info.startBtn, `${vp.name}: кнопка НАЧАТЬ БОЙ на месте`);
    record(`${vp.name}-overflow`, info.overflow <= 1, `${vp.name}: нет горизонтального переполнения (${info.overflow}px)`);
    record(`${vp.name}-touch`, info.smallButtons.length === 0, `${vp.name}: все кнопки ≥44px (${info.smallButtons.length} нарушений)`, info.smallButtons.slice(0, 6));

    // Кадр верха экрана подготовки.
    const topShot = path.join(OUT, `prep-${vp.name}-top.png`);
    await page.screenshot({ path: topShot });

    // Прокручиваем к блоку «Боевой план» и снимаем второй кадр.
    await page.evaluate(() => {
      const el = document.querySelector('[data-prep-combos]');
      el?.scrollIntoView({ block: 'center' });
    });
    await sleep(250);
    const planInfo = await page.evaluate(() => {
      const c = document.querySelector('[data-prep-combos]')?.getBoundingClientRect();
      const b = document.querySelector('[data-prep-briefing]')?.getBoundingClientRect();
      const d = document.querySelector('[data-prep-hero]')?.getBoundingClientRect();
      return {
        comboVisible: Boolean(c && c.height > 40 && c.top < innerHeight && c.bottom > 0),
        briefingVisible: Boolean(b && b.height > 40 && b.top < innerHeight && b.bottom > 0),
        dossierVisible: Boolean(d && d.height > 40 && d.top < innerHeight && d.bottom > 0),
      };
    });
    record(`${vp.name}-plan-visible`, planInfo.comboVisible && planInfo.briefingVisible && planInfo.dossierVisible, `${vp.name}: панели боевого плана видимы в кадре`, planInfo);
    const planShot = path.join(OUT, `prep-${vp.name}-plan.png`);
    await page.screenshot({ path: planShot });

    // Наведение на клетку доски обновляет досье бойца.
    const kairoCell = await page.evaluateHandle(() =>
      [...document.querySelectorAll('[data-prep-cell]')].find((el) => (el.textContent || '').includes('Кайро'))
    );
    if (kairoCell.asElement()) {
      await kairoCell.asElement().hover();
      await sleep(150);
    }
    const hoveredHero = await page.evaluate(() => document.querySelector('[data-prep-hero]')?.getAttribute('data-prep-hero') || '');
    record(`${vp.name}-dossier-hover`, hoveredHero === 'kairo', `${vp.name}: наведение на клетку меняет досье (${hoveredHero})`);

    // Переключение героя в составе: Зария вытесняет Мирель — «Луч Зари» гаснет, «Грозовая сеть» загорается.
    const beforePairs = await page.evaluate(() =>
      [...document.querySelectorAll('[data-prep-combo]')]
        .filter((el) => el.getAttribute('data-ready') === '1')
        .map((el) => el.getAttribute('data-pair'))
    );
    const toggled = await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => (b.title || '').startsWith('Зария') && (b.title || '').includes('добавить в строй'));
      if (!btn) return null;
      btn.click();
      return btn.title.slice(0, 40);
    });
    await sleep(200);
    const afterToggle = await page.evaluate(() => ({
      count: document.querySelector('[data-prep-combo-count]')?.textContent?.trim() || '',
      ready: [...document.querySelectorAll('[data-prep-combo]')]
        .filter((el) => el.getAttribute('data-ready') === '1')
        .map((el) => el.getAttribute('data-pair')),
    }));
    record(
      `${vp.name}-toggle`,
      Boolean(toggled) &&
        beforePairs.includes('bramor-mirel') &&
        afterToggle.ready.includes('kairo-zaria') &&
        !afterToggle.ready.includes('bramor-mirel') &&
        afterToggle.count.includes('/ 8 готово'),
      `${vp.name}: Зария меняет готовые связки (${beforePairs.join(',')} → ${afterToggle.ready.join(',')})`
    );
    await page.hover('[data-prep-combos]').catch(() => {});
    record(`${vp.name}-errors`, errors.length === 0, `${vp.name}: нет ошибок страницы`, errors);
    await page.close();
  }
} catch (err) {
  record('fatal', false, String(err && err.stack ? err.stack : err));
  exitCode = 1;
} finally {
  await browser?.close();
  server.close();
}

const failed = checks.filter((c) => !c.ok);
if (jsonMode) {
  console.log(JSON.stringify({ ok: failed.length === 0, checks }, null, 2));
} else {
  console.log(`\nИтого V11: ${checks.length - failed.length}/${checks.length} PASS`);
}
process.exit(failed.length > 0 || exitCode ? 1 : 0);
