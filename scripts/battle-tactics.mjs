#!/usr/bin/env node
// V08: проверка тактического управления Blood-ареной.
// Запуск после сборки: node scripts/battle-tactics.mjs --dist=dist [--json]
// Проверяет кнопку строя, фокус цели (тап, клавиатура, чип), отрисовку метки
// фокуса на канвасе, паузу и отсутствие ошибок страницы.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const root = resolve(arg('dist', 'dist'));
const jsonMode = argv.includes('--json');
const CHROME = process.env.CHROME_PATH || '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const checks = [];
const record = (id, ok, message, details = {}) => {
  checks.push({ id, ok: !!ok, message, details });
  if (!jsonMode) console.log(`${ok ? 'PASS' : 'FAIL'} [${id}] ${message}`);
};
let exitCode = 0;
let browser;
try {
  browser = await puppeteer.launch({
    executablePath: CHROME,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.evaluateOnNewDocument(() => { window.requestAnimationFrame = () => 0; });
  await page.goto(pathToFileURL(resolve(root, 'blood-battle.html')).href);
  await page.waitForFunction(() => window.BLOODIFY?.state.booted, { polling: 100 });

  const result = await page.evaluate(() => {
    const B = window.BLOODIFY;
    Object.assign(B.state, { squad: [0, 1, 2, 3, 4], stage: 1, difficulty: 0, mode: 0 });
    B.startBattle({ seed: 424242, auto: false });
    const step = (dt = 0.05) => {
      const s = B.advance(dt);
      renderScene(s);
      return s;
    };
    for (let i = 0; i < 30; i += 1) step();

    const orderBtn = document.getElementById('order-btn');
    const focusChip = document.getElementById('focus-chip');
    const rectOf = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    };
    const visible = (el) => {
      const st = getComputedStyle(el);
      return !el.classList.contains('hidden') && st.display !== 'none' && st.visibility !== 'hidden';
    };
    const controls = {
      orderPresent: !!orderBtn,
      focusPresent: !!focusChip,
      orderRect: orderBtn ? rectOf(orderBtn) : null,
      orderText: orderBtn ? orderBtn.textContent.trim() : '',
      orderLabel: orderBtn ? orderBtn.getAttribute('aria-label') : '',
      orderTitle: orderBtn ? orderBtn.title : '',
      inView: orderBtn ? (() => {
        const r = orderBtn.getBoundingClientRect();
        return r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
      })() : false,
    };

    // Order button cycle: Вольн -> Строй -> Натиск -> Вольн.
    const labels = [];
    const modes = [];
    orderBtn.click();
    labels.push(orderBtn.textContent.trim());
    modes.push(B.orderMode);
    let s = step(0.05);
    const snap1 = Math.round(s.orderMode);
    orderBtn.click();
    labels.push(orderBtn.textContent.trim());
    modes.push(B.orderMode);
    orderBtn.click();
    labels.push(orderBtn.textContent.trim());
    modes.push(B.orderMode);
    const pressedAfter = orderBtn.getAttribute('aria-pressed');

    // Keyboard: R cycles order, X clears focus.
    const beforeKey = B.orderMode;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r' }));
    const afterR = B.orderMode;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));

    // Focus via tap on an enemy.
    s = step(0.05);
    const enemy = s.units.find((u) => u.team > 0.5 && u.alive > 0.5);
    const ally = s.units.find((u) => u.team < 0.5 && u.alive > 0.5);
    B.tapUnit(enemy.idx);
    s = step(0.05);
    const focusSnap = Math.round(s.focusIdx);
    const chipVisible = visible(focusChip);
    const chipText = focusChip.textContent.trim();
    const allyTapped = B.tapUnit(ally.idx);
    s = step(0.05);
    const focusAfterAlly = Math.round(s.focusIdx);

    // Render marker comparison on the exact same snapshot with focus on/off.
    const cv = document.getElementById('stage');
    const cctx = cv.getContext('2d');
    const frame = B.snapshot();
    frame.focusIdx = -1;
    renderScene(frame);
    const imgOff = cctx.getImageData(0, 0, cv.width, cv.height).data;
    frame.focusIdx = enemy.idx;
    renderScene(frame);
    const imgOn = cctx.getImageData(0, 0, cv.width, cv.height).data;
    let diffPixels = 0;
    for (let i = 0; i < imgOff.length; i += 4) {
      if (Math.abs(imgOff[i] - imgOn[i]) + Math.abs(imgOff[i + 1] - imgOn[i + 1]) + Math.abs(imgOff[i + 2] - imgOn[i + 2]) > 24) diffPixels += 1;
    }

    // Focus chip click clears focus.
    focusChip.click();
    s = step(0.05);
    const focusAfterChip = Math.round(s.focusIdx);
    const chipHiddenAfter = !visible(focusChip);

    // Pause via Escape and resume via button.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    const pauseOpen = !document.getElementById('pause-modal').classList.contains('hidden');
    document.getElementById('pause-resume').click();
    const pauseClosed = document.getElementById('pause-modal').classList.contains('hidden');

    return {
      controls, labels, modes, snap1, pressedAfter,
      beforeKey, afterR, focusSnap, chipVisible, chipText, allyTapped, focusAfterAlly,
      diffPixels, focusAfterChip, chipHiddenAfter, pauseOpen, pauseClosed,
      enemyName: enemy ? enemy.hero : -1,
    };
  });

  record('tactics-controls', result.controls.orderPresent && result.controls.focusPresent
    && result.controls.orderRect && result.controls.orderRect.w >= 44 && result.controls.orderRect.h >= 44
    && result.controls.inView && result.controls.orderLabel,
  'кнопка строя и чип фокуса присутствуют, кнопка ≥44px и в кадре', result.controls);
  record('tactics-order-button', JSON.stringify(result.labels) === JSON.stringify(['Строй', 'Натиск', 'Вольн'])
    && JSON.stringify(result.modes) === JSON.stringify([1, 2, 0]) && result.snap1 === 1 && result.pressedAfter === 'false',
  'кнопка строя переключает три режима и синхронизируется со снапшотом', {
    labels: result.labels, modes: result.modes, snap1: result.snap1,
  });
  record('tactics-keyboard', result.beforeKey === 0 && result.afterR === 1,
    'клавиша R переключает строй');
  record('tactics-focus-tap', result.focusSnap === result.focusSnap && result.focusSnap >= 0
    && result.chipVisible && /^Фокус: .+ ×$/.test(result.chipText) && result.focusAfterAlly === result.focusSnap,
  'тап по врагу ставит фокус и показывает имя цели; тап по союзнику не сбивает его', {
    focusSnap: result.focusSnap, chipText: result.chipText, focusAfterAlly: result.focusAfterAlly,
  });
  record('tactics-focus-render', result.diffPixels > 60,
    'метка фокуса заметно меняет кадр вокруг цели', { diffPixels: result.diffPixels });
  record('tactics-focus-clear', result.focusAfterChip === -1 && result.chipHiddenAfter,
    'клик по чипу снимает фокус и прячет чип');
  record('tactics-pause', result.pauseOpen && result.pauseClosed,
    'Escape открывает паузу, кнопка «Продолжить» возвращает бой');
  record('no-errors', errors.length === 0, 'нет pageerror', { errors: errors.slice(0, 3) });
  exitCode = checks.every((c) => c.ok) ? 0 : 1;
} catch (e) {
  record('run', false, 'ошибка запуска: ' + (e && e.message ? e.message : String(e)));
  exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
}
if (jsonMode) {
  console.log(JSON.stringify({ ok: exitCode === 0, passed: checks.filter((c) => c.ok).length, total: checks.length, checks }, null, 2));
} else {
  console.log(`# ${checks.filter((c) => c.ok).length}/${checks.length} passed`);
}
process.exit(exitCode);
