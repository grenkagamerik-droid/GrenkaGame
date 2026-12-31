#!/usr/bin/env node
// День, Блок 2: живой цикл реплея V13 в оболочке.
//   бой → результат → «↻ Повторить без наград» → бейдж «↻ Повтор боя» в iframe
//   → BLOODIFY.isReplay → ноль наград (золото/алмазы не изменились) → «На карту».
// Запуск: node scripts/day-replay-cycle.mjs [--dist=dist | --url=https://...]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

// Корень = cwd запуска (см. day-fresh-scenario): абсолютный путь ломал CI.
const ROOT = process.cwd();
const CHROME = process.env.CHROME_PATH || '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const argv = process.argv.slice(2);
const DIST = path.resolve(ROOT, (argv.find((a) => a.startsWith('--dist=')) || '--dist=dist').slice(7));
const URL_ARG = (argv.find((a) => a.startsWith('--url=')) || '').slice(6);
const SAVE_KEY = 'astraea_save_v1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

let server = null;
if (!URL_ARG) {
  server = http.createServer((req, res) => {
    let rel = '/';
    try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { /* ignore */ }
    let fp = path.join(DIST, rel === '/' ? 'index.html' : rel);
    if (!fp.startsWith(DIST) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(DIST, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
}
const base = URL_ARG || `http://127.0.0.1:${server.address().port}`;

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--hide-scrollbars'],
});
const page = await browser.newPage();
await page.setViewport({ width: 420, height: 820 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.message || e)));

const checks = [];
const check = (ok, label, details) => {
  checks.push({ ok, label });
  console.log(`${ok ? 'PASS' : 'FAIL'} [${label}]${details !== undefined ? ' ' + JSON.stringify(details) : ''}`);
};

async function clickText(re, { exact = false, settle = 300 } = {}) {
  const clicked = await page.evaluate((src, flags, ex) => {
    const rx = ex ? new RegExp(`^${src}$`) : new RegExp(src, flags);
    for (const el of document.querySelectorAll('button')) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || el.disabled) continue;
      if (!rx.test((el.textContent || '').trim())) continue;
      el.click();
      return true;
    }
    return false;
  }, re.source, re.flags, exact);
  if (clicked) await sleep(settle);
  return clicked;
}

const wallet = () =>
  page.evaluate((key) => {
    try {
      const s = JSON.parse(localStorage.getItem(key) || '{}');
      return { gold: s.gold ?? 0, diamonds: s.diamonds ?? 0 };
    } catch { return null; }
  }, SAVE_KEY);

const resultInfo = () =>
  page.evaluate(() => {
    const d = document.querySelector('[role="dialog"][aria-modal="true"]');
    if (!d) return null;
    const t = (d.innerText || '').replace(/\s+/g, ' ');
    return {
      text: t.slice(0, 200),
      hasReplayBtn: Boolean(d.querySelector('[data-replay-btn]')),
      hasMapBtn: /На карту/.test(t),
      isReplayBadge: /Повтор боя|реплей/i.test(t),
    };
  });

const waitFor = async (fn, timeout, step = 250) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const v = await fn();
    if (v) return v;
    await sleep(step);
  }
  return null;
};

try {
  // 1. Сейв + старт боя кампании.
  await page.goto(base + '/?debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(1500);
  await clickText(/Пропустить обучение/);
  await clickText(/Сид сейва/, { exact: true, settle: 800 });
  const w0 = await wallet();
  await clickText(/^Старт/);
  await sleep(1000);
  await clickText(/НАЧАТЬ БОЙ/, { exact: true });
  check(true, 'battle-started', { gold0: w0.gold });

  // 2. Ждём результат первого боя.
  const r1 = await waitFor(async () => {
    const info = await resultInfo();
    return info && info.hasReplayBtn ? info : null;
  }, 120000);
  check(Boolean(r1), 'result-1', r1 ? { text: r1.text.slice(0, 80) } : 'модалка результата с «Повторить без наград» не появилась');
  if (!r1) throw new Error('нет результата первого боя');
  const w1 = await wallet();
  check(w1.gold > w0.gold || w1.diamonds > w0.diamonds, 'rewards-1', { before: w0, after: w1 });

  // 3. «↻ Повторить без наград».
  await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"][aria-modal="true"]');
    d?.querySelector('[data-replay-btn]')?.click();
  });
  await sleep(1500);

  // 4. Бейдж «↻ Повтор боя» и BLOODIFY.isReplay в iframe.
  const badge = await waitFor(async () => {
    for (const f of page.frames()) {
      if (!f.url().includes('blood-battle')) continue;
      try {
        return await f.evaluate(() => {
          const b = document.getElementById('replay-badge');
          return {
            badgeShown: Boolean(b && b.style.display !== 'none'),
            isReplay: Boolean(window.BLOODIFY && window.BLOODIFY.isReplay),
            booted: Boolean(window.BLOODIFY && window.BLOODIFY.state && window.BLOODIFY.state.booted),
          };
        });
      } catch { /* iframe ещё грузится */ }
    }
    return null;
  }, 30000);
  check(Boolean(badge && badge.badgeShown), 'replay-badge', badge);
  check(Boolean(badge && badge.isReplay), 'is-replay-state', badge);

  // 5. Ждём результат повтора: «На карту», золото/алмазы не изменились.
  const r2 = await waitFor(async () => {
    const info = await resultInfo();
    return info && info.hasMapBtn ? info : null;
  }, 120000);
  check(Boolean(r2), 'result-2-map', r2 ? { text: r2.text.slice(0, 80) } : 'модалка результата повтора с «На карту» не появилась');
  const w2 = await wallet();
  check(w2.gold === w1.gold && w2.diamonds === w1.diamonds, 'no-rewards-replay', { after1: w1, after2: w2 });

  // 6. «На карту» закрывает результат.
  await clickText(/^На карту$/);
  await sleep(800);
  const closed = await page.evaluate(() => !document.querySelector('[role="dialog"][aria-modal="true"]'));
  check(closed, 'map-closes-result');

  check(errs.length === 0, 'no-errors', errs.slice(0, 5));
} catch (e) {
  check(false, 'fatal', String(e && e.message ? e.message : e));
} finally {
  const failed = checks.filter((c) => !c.ok);
  console.log(`\nИТОГ: ${failed.length === 0 ? `PASS (${checks.length}/${checks.length})` : `FAIL (${failed.length} из ${checks.length})`}`);
  await browser.close();
  if (server) server.close();
  process.exit(failed.length === 0 ? 0 : 1);
}