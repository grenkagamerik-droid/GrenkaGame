#!/usr/bin/env node
// A11Y probe (day-3 block 0): Tab order, focus-visible, focus trap in modals,
// ESC behavior, aria attributes, reduced-motion. Writes JSON to --out.
// Usage: node scripts/tmp-a11y.mjs --dist=dist --out=/tmp/opencode/day3/a11y.json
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const distArg = strArg('dist', 'dist');
const outPath = strArg('out', '');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.wasm': 'application/wasm',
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

const report = { checks: [], defects: [] };
const check = (name, ok, detail) => {
  report.checks.push({ name, ok, detail });
  if (!ok) report.defects.push({ name, detail });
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
  await page.goto(dist.url, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('button').length > 3, { timeout: 30000 });
  // Skip tutorial if present.
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /Пропустить/i.test(x.textContent || ''));
    if (b) b.click();
  });
  await sleep(600);

  // Helper in page: describe focused element.
  await page.evaluate(() => {
    window.__a11y = {
      focusInfo: () => {
        const el = document.activeElement;
        if (!el || el === document.body) return { tag: 'BODY', label: '' };
        const label = el.getAttribute('aria-label') || el.getAttribute('title') || (el.textContent || '').trim().slice(0, 40);
        const st = getComputedStyle(el);
        return { tag: el.tagName, label, outline: st.outlineStyle !== 'none' && parseFloat(st.outlineWidth) > 0, matchesFV: el.matches(':focus-visible'), cls: (el.className || '').toString().slice(0, 60) };
      },
      modalInfo: () => {
        const d = document.querySelector('[role="dialog"]');
        if (!d) return null;
        return {
          ariaModal: d.getAttribute('aria-modal'),
          labelledby: !!d.getAttribute('aria-labelledby'),
          ariaLabel: d.getAttribute('aria-label'),
          title: (d.querySelector('h2, h1, [class*="font-display"]')?.textContent || '').trim().slice(0, 50),
        };
      },
    };
  });

  const tabProbe = async (screenName, maxTabs = 25) => {
    const seq = [];
    await page.evaluate(() => { try { document.activeElement?.blur(); } catch {} document.body.focus?.(); });
    for (let i = 0; i < maxTabs; i += 1) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => window.__a11y.focusInfo());
      seq.push(info);
      if (info.tag === 'BODY' && i > 0) break;
    }
    const focusables = seq.filter((s) => s.tag !== 'BODY');
    const withLabel = focusables.filter((s) => s.label);
    const fvVisible = focusables.filter((s) => s.matchesFV).length;
    check(`tab:${screenName}:focusable-reachable`, focusables.length > 3, `${focusables.length} focusables in ${seq.length} tabs`);
    check(`tab:${screenName}:labeled`, withLabel.length === focusables.length, `${withLabel.length}/${focusables.length} have label/text; unlabeled: ${JSON.stringify(focusables.filter((s) => !s.label).slice(0, 5).map((s) => s.tag + ':' + s.cls))}`);
    check(`tab:${screenName}:focus-visible-style`, fvVisible === focusables.length, `focus-visible outline on ${fvVisible}/${focusables.length}`);
    return { screenName, seq: focusables.map((s) => `${s.tag}:${s.label}`.slice(0, 60)) };
  };

  const screens = {};
  screens.campaign = await tabProbe('campaign');

  // Heroes screen via bottom nav.
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button,a')].find((x) => /Герои/i.test(x.textContent || '') || (x.getAttribute('aria-label') || '') === 'Герои');
    if (b) b.click();
  });
  await sleep(900);
  screens.heroes = await tabProbe('heroes');

  // Squad board (team) via «Составы» button in hero studio (Block 2: ≥3 screens).
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button,a')].find((x) => /Составы/i.test(x.textContent || ''));
    if (b) b.click();
  });
  await sleep(900);
  screens.team = await tabProbe('team');

  // Back to map, open a modal (settings via profile or «Ещё»).
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button,a')].find((x) => /Карта|Кампания/i.test(x.textContent || '') || (x.getAttribute('aria-label') || '') === 'Карта');
    if (b) b.click();
  });
  await sleep(600);

  const openModalProbe = async (modalName, openerRe, maxTabs = 30) => {
    let opened = await page.evaluate(() => !!document.querySelector('[role="dialog"]'));
    if (!opened) {
      opened = await page.evaluate((reSrc) => {
        const re = new RegExp(reSrc, 'i');
        const b = [...document.querySelectorAll('button,a')].find((x) => re.test(x.textContent || '') || re.test(x.getAttribute('aria-label') || ''));
        if (!b) return false;
        b.focus(); b.click();
        return true;
      }, openerRe);
    }
    if (!opened) {
      check(`modal:${modalName}:opens`, false, 'opener not found');
      return null;
    }
    await sleep(700);
    const info = await page.evaluate(() => window.__a11y.modalInfo());
    check(`modal:${modalName}:role-dialog`, !!info && info.ariaModal === 'true', JSON.stringify(info));
    check(`modal:${modalName}:labelled`, !!info && (!!info.labelledby || !!info.ariaLabel), `aria-labelledby=${info?.labelledby} aria-label=${!!info?.ariaLabel}`);
    // Focus trap: Tab many times; focus must stay inside dialog.
    await page.keyboard.press('Tab');
    let inside = await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"]');
      return !!(d && d.contains(document.activeElement));
    });
    let escaped = !inside;
    let firstFocusInModal = inside;
    for (let i = 0; i < maxTabs && !escaped; i += 1) {
      await page.keyboard.press('Tab');
      inside = await page.evaluate(() => {
        const d = document.querySelector('[role="dialog"]');
        return !!(d && d.contains(document.activeElement));
      });
      if (!inside) escaped = true;
    }
    check(`modal:${modalName}:focus-trap`, !escaped, escaped ? 'focus escaped the dialog while tabbing' : 'focus stayed inside');
    check(`modal:${modalName}:initial-focus`, firstFocusInModal, firstFocusInModal ? 'focus moved into dialog on open' : 'focus did NOT move into dialog on open (no autofocus)');
    // ESC closes (where semantically allowed).
    const before = await page.evaluate(() => !!document.querySelector('[role="dialog"]'));
    await page.keyboard.press('Escape');
    await sleep(400);
    const after = await page.evaluate(() => !!document.querySelector('[role="dialog"]'));
    check(`modal:${modalName}:esc-closes`, before && !after, before ? (after ? 'ESC did not close' : 'ESC closed') : 'no dialog was open');
    // Focus return to trigger after close.
    const returned = await page.evaluate(() => {
      const el = document.activeElement;
      return el && el !== document.body;
    });
    check(`modal:${modalName}:focus-returned`, returned, returned ? 'focus returned to a control' : 'focus fell to body after close');
    return info;
  };

  // Settings modal via «Ещё»/profile. Try known labels.
  // Реальный клик по кнопке в Chrome ставит на неё фокус — эмулируем это,
  // иначе у триггера модалки нет фокуса и проверять возврат некому.
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button,a')].find((x) => /Ещё|Профиль|Настройки/i.test(x.textContent || '') || /Настройки/.test(x.getAttribute('aria-label') || ''));
    if (b) { b.focus(); b.click(); }
  });
  await sleep(800);
  // If a "more" screen opened, click Настройки.
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button,a')].find((x) => /Настройки/i.test(x.textContent || ''));
    if (b) { b.focus(); b.click(); }
  });
  await sleep(700);
  await openModalProbe('settings', '^(?!$).');

  // Quests modal (from campaign card) — go back to map first.
  await page.evaluate(() => { try { document.querySelector('[role="dialog"]')?.querySelector('[aria-label="Закрыть"]')?.click(); } catch {} });
  await sleep(500);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button,a')].find((x) => /Квесты|Задания/i.test(x.textContent || '') || /Квесты/.test(x.getAttribute('aria-label') || ''));
    if (b) b.click();
  });
  await sleep(700);
  const hasQuests = await page.evaluate(() => !!document.querySelector('[role="dialog"]'));
  if (hasQuests) await openModalProbe('quests', '^$');

  // Reduced motion: emulate and check animations are none.
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await sleep(300);
  const rm = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.animate-screen-in, .animate-drift, .animate-confetti')];
    return els.map((e) => getComputedStyle(e).animationName).filter((n) => n && n !== 'none').length;
  });
  check('reduced-motion:animations-off', rm === 0, `${rm} animated elements still animating`);
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);

  report.screens = screens;
  report.measuredAt = new Date().toISOString();
  const out = JSON.stringify(report, null, 2);
  if (outPath) fs.writeFileSync(outPath, out);
  console.log(out);
} catch (e) {
  console.error('A11Y FAIL:', e.stack || e.message);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (dist) dist.server.close();
}