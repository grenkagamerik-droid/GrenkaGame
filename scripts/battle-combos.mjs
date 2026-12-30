#!/usr/bin/env node
// V09: проверка связок и созвучия Blood-арены в браузере.
// Запуск после сборки: node scripts/battle-combos.mjs --dist=dist [--json]
// Проверяет альманах связок в подготовке, чип/баннер/подсветку карточек в бою,
// рост цепочки созвучия, строку результата и отсутствие ошибок страницы.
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
    const visible = (el) => {
      if (!el) return false;
      const st = getComputedStyle(el);
      return !el.classList.contains('hidden') && st.display !== 'none' && st.visibility !== 'hidden';
    };

    // 1. Подготовка: альманах связок.
    Object.assign(B.state, { squad: [0, 1, 2, 3, 4], stage: 1, difficulty: 0, mode: 0 });
    if (typeof renderComboHints === 'function') renderComboHints();
    const hintsEl = document.getElementById('combo-hints');
    const hints = Array.from(hintsEl.querySelectorAll('.combo-hint'));
    const readyHints = hints.filter((h) => h.dataset.ready === '1');
    const countEl = document.getElementById('combo-count');
    const firstRect = hints[0] ? hints[0].getBoundingClientRect() : null;
    const menuInfo = {
      total: hints.length,
      ready: readyHints.length,
      readyPairs: readyHints.map((h) => h.dataset.pair),
      countText: countEl ? countEl.textContent.trim() : '',
      firstHeight: firstRect ? firstRect.height : 0,
      hasDesc: hints.every((h) => (h.querySelector('.ch-desc')?.textContent || '').trim().length > 8),
      hasTitle: hints.every((h) => (h.title || '').trim().length > 8),
      pair63Ready: hints.find((h) => h.dataset.pair === '6-3')?.dataset.ready,
    };

    // 2. Бой: мировой босс, стартовая пятёрка, сид 2 — несколько связок подряд.
    Object.assign(B.state, { squad: [0, 1, 2, 3, 4], stage: 1, difficulty: 0, mode: 1 });
    B.startBattle({ seed: 2, auto: true });
    const bannerEl = document.getElementById('combo-banner');
    const chipEl = document.getElementById('combo-chip');
    const battle = {
      bannerSeen: false,
      bannerText: '',
      chipSeen: false,
      chipText: '',
      rayCard: false,
      chain2Seen: false,
      chainState: null,
      maxCombos: 0,
      maxChain: 0,
      maxBest: 0,
      phases: [],
    };
    for (let i = 0; i < 1600; i += 1) {
      const s = B.advance(0.05);
      renderScene(s);
      battle.maxCombos = Math.max(battle.maxCombos, Math.round(s.combos));
      battle.maxChain = Math.max(battle.maxChain, Math.round(s.comboChain));
      battle.maxBest = Math.max(battle.maxBest, Math.round(s.comboChainBest));
      if (s.comboBanner >= 0 && s.comboBannerT < s.comboBannerMax && visible(bannerEl) && !battle.bannerSeen) {
        battle.bannerSeen = true;
        battle.bannerText = bannerEl.textContent.trim();
      }
      if (visible(chipEl) && chipEl.textContent.trim() && !battle.chipSeen) {
        battle.chipSeen = true;
        battle.chipText = chipEl.textContent.trim();
      }
      if (s.phase === 1 && s.rayT > 0) {
        const mirelCard = document.querySelector('.ult-card[data-hero="1"]');
        if (mirelCard && mirelCard.classList.contains('ray')) battle.rayCard = true;
      }
      if (s.phase === 1 && Math.round(s.comboChain) >= 2 && s.comboChainT > 0 && !battle.chain2Seen) {
        battle.chain2Seen = true;
        battle.chainState = B.comboState();
        battle.chainChip = { visible: visible(chipEl), text: chipEl.textContent.trim(), kind: chipEl.dataset.kind };
      }
      if (Math.round(s.phase) !== 1) {
        battle.phases.push(Math.round(s.phase));
        break;
      }
    }
    const finalSnap = B.snapshot();
    battle.finalCombos = Math.round(finalSnap.combos);
    battle.finalBest = Math.round(finalSnap.comboChainBest);
    battle.finalChain = Math.round(finalSnap.comboChain);

    // 3. Экран результата: строка «Созвучие».
    if (typeof showResult === 'function') showResult(finalSnap);
    const resultEl = document.getElementById('result');
    const statsText = document.getElementById('result-stats')?.textContent || '';
    const resultInfo = {
      visible: visible(resultEl),
      hasResonance: /Созвучие/.test(statsText),
      hasMultiplier: /×\s*\d/.test(statsText),
      statsText,
    };
    return { menuInfo, battle, resultInfo };
  });

  record('combos-menu-almanac', result.menuInfo.total === 8 && result.menuInfo.ready === 1
    && result.menuInfo.readyPairs.includes('0-1') && /1 \/ 8/.test(result.menuInfo.countText)
    && result.menuInfo.firstHeight >= 44 && result.menuInfo.hasDesc && result.menuInfo.hasTitle
    && result.menuInfo.pair63Ready === '0',
  'альманах связок показывает 8 пар, готовую пару стартового отряда и описание', result.menuInfo);
  record('combos-banner', result.battle.bannerSeen && /СВЯЗКА/.test(result.battle.bannerText)
    && /ЛУЧ ЗАРИ/.test(result.battle.bannerText),
  'баннер связки появляется с названием пары', { bannerText: result.battle.bannerText });
  record('combos-chip', result.battle.chipSeen && /Луч Зари|Созвучие|Связка/.test(result.battle.chipText),
    'чип связки показывает активную ссылку или созвучие', { chipText: result.battle.chipText });
  record('combos-card-highlight', result.battle.rayCard,
    'карточка Мирели подсвечена во время окна Луча Зари');
  record('combos-resonance-chain', result.battle.chain2Seen && result.battle.chainState
    && result.battle.chainState.chain >= 2 && result.battle.chainState.t > 0
    && result.battle.chainState.best >= 2 && /Созвучие/.test(result.battle.chainState.text)
    && result.battle.chainChip && result.battle.chainChip.visible
    && /Созвучие/.test(result.battle.chainChip.text),
  'вторая связка подряд поднимает созвучие и показывает его в чипе', {
    chainState: result.battle.chainState, chainChip: result.battle.chainChip,
    maxCombos: result.battle.maxCombos, maxChain: result.battle.maxChain, maxBest: result.battle.maxBest,
  });
  record('combos-result-row', result.resultInfo.visible && result.resultInfo.hasResonance
    && result.resultInfo.hasMultiplier && result.battle.finalBest >= 2,
  'результат боя содержит строку «Созвучие» с максимальной цепочкой', {
    result: result.resultInfo, finalBest: result.battle.finalBest,
  });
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
