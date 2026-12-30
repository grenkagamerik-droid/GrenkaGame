#!/usr/bin/env node
// V10: проверка многофазных боссов Blood-арены в браузере.
// Запуск после сборки: node scripts/battle-bosses.mjs --dist=dist [--json]
// Проверяет три фазы мировых боссов, наёмников по архетипу, фазы 66%/33% у
// легенд, ускорение телеграфа (bossCastMax), фазовые карточки, HUD и итоги.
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
    const out = {};
    const visible = (el) => {
      if (!el) return false;
      const st = getComputedStyle(el);
      return !el.classList.contains('hidden') && st.display !== 'none' && st.visibility !== 'hidden';
    };
    const startMode = (mode) => {
      Object.assign(B.state, { squad: [0, 1, 2, 3, 4], stage: 1, difficulty: 0, mode });
      B.startBattle({ seed: 424242, auto: true });
    };
    const bossOf = (s) => s.units.find((u) => u.isBoss > 0.5 && u.alive > 0.5) || s.units.find((u) => u.isBoss > 0.5);
    const enemyHeroes = (s) => s.units
      .filter((u) => u.alive > 0.5 && u.team > 0.5 && u.isBoss < 0.5)
      .map((u) => Math.round(u.hero));

    const runBoss = (mode, { maxIter = 1400, wantPhases = 3 } = {}) => {
      startMode(mode);
      const info = {
        mode,
        phaseTexts: [],
        phases: [],
        notices: [],
        helpersByPhase: {},
        shieldsByPhase: {},
        cards: [],
        telegraphs: [],
        castMaxByPhase: {},
        castPhase: -1,
        castMaxDuringCast: 3,
        finalPhase: 0,
        endPhase: 0,
        bossState: null,
      };
      let lastPhase = -1;
      let lastCast = 0;
      let lastNotice = '';
      for (let i = 0; i < maxIter; i += 1) {
        const s = B.advance(0.05);
        const ph = Math.round(s.bossPhase || 0);
        const bs = B.bossState();
        if (bs) {
          info.castMaxByPhase[ph] = Math.min(info.castMaxByPhase[ph] ?? 99, bs.castMax);
          info.bossState = bs;
        }
        if (ph !== lastPhase) {
          renderScene(s);
          lastPhase = ph;
          info.phases.push(ph);
          info.phaseTexts.push((document.getElementById('boss-phase')?.textContent || '').trim());
          const boss = bossOf(s);
          info.helpersByPhase[ph] = enemyHeroes(s);
          info.shieldsByPhase[ph] = boss ? Math.round(boss.shield || 0) : 0;
          if (ph > 0) {
            info.cards.push({
              phase: ph,
              title: typeof RFX !== 'undefined' ? RFX.phaseTitle : '',
              sub: typeof RFX !== 'undefined' ? RFX.phaseSub : '',
              banner: typeof RFX !== 'undefined' ? RFX.phaseBannerT > 0 : false,
            });
          }
        }
        const code = Math.round(s.noticeCode || 0);
        const nkey = code >= 21 && code <= 26 && s.noticeT > 0 ? `${code}:${Math.round(s.noticeArg || 0)}` : '';
        if (nkey && nkey !== lastNotice && !info.notices.includes(nkey)) {
          info.notices.push(nkey);
          lastNotice = nkey;
        }
        const casting = (s.bossCast || 0) > 0;
        if (casting && (ph !== info.castPhase || !info.castMaxDuringCast || info.castMaxDuringCast === 3)) {
          info.castPhase = ph;
          const tel = document.getElementById('boss-telegraph');
          const bsNow = B.bossState();
          if (bsNow) info.castMaxDuringCast = bsNow.castMax;
          const text = (tel?.textContent || '').trim();
          if (text && !info.telegraphs.some((t) => t.phase === ph && t.text === text)) {
            renderScene(s);
            info.telegraphs.push({
              phase: ph,
              text,
              visible: visible(tel),
              role: tel?.getAttribute('role') || '',
              height: tel ? Math.round(tel.getBoundingClientRect().height) : 0,
              barPhase: document.getElementById('boss-bar')?.dataset.phase || '',
              world: document.getElementById('boss-bar')?.dataset.world || '',
              castLabel: (document.getElementById('boss-cast-label')?.textContent || '').trim(),
            });
          }
        }
        lastCast = s.bossCast || 0;
        if (Math.round(s.phase) !== 1) { info.endPhase = Math.round(s.phase); break; }
      }
      const fs = B.snapshot();
      info.finalPhase = Math.round(fs.bossPhase || 0);
      info.finalSnap = fs;
      return info;
    };

    // 1. Мировые боссы: три фазы, уникальные наёмники, телеграфы и HUD.
    const worldSpecs = [
      { mode: 2, hero: 21, helpers: [5, 9], phaseNames: ['Натиск', 'Небесные клинки', 'Щит бездны', 'Ярость бездны'], telNeedle: 'пламя' },
      { mode: 3, hero: 22, helpers: [7, 3], phaseNames: ['Натиск', 'Свита прилива', 'Приливный щит', 'Потоп'], telNeedle: 'потоп' },
      { mode: 4, hero: 23, helpers: [8, 4], phaseNames: ['Натиск', 'Тени ночи', 'Полночная мгла', 'Затмение'], telNeedle: 'затмение' },
    ];
    out.world = {};
    for (const spec of worldSpecs) {
      const info = runBoss(spec.mode, { maxIter: 1400, wantPhases: 3 });
      const hasPhases = [0, 1, 2, 3].every((p) => info.phases.includes(p));
      const helpers = spec.helpers.every((h) => (info.helpersByPhase[1] || []).includes(h));
      const notice1 = info.notices.includes(`21:${spec.hero}`) || info.notices.includes(`22:${spec.hero}`) || info.notices.includes(`23:${spec.hero}`);
      const phaseNotices = [21, 22, 23].every((c) => info.notices.includes(`${c}:${spec.hero}`));
      const cardAt1 = info.cards.find((c) => c.phase === 1);
      const cardOk = !!cardAt1 && cardAt1.banner && cardAt1.title === 'ФАЗА 2' && cardAt1.sub.includes(spec.phaseNames[1].toUpperCase());
      const barPhaseOk = info.telegraphs.some((t) => t.world === '1' && t.barPhase === '3');
      const castMax3 = info.castMaxByPhase[3] ?? 99;
      const tel3 = info.telegraphs.find((t) => t.phase >= 3 && t.visible);
      const telOk = !!tel3 && tel3.text.includes(spec.telNeedle) && (spec.mode !== 2 || (tel3.role === 'button' && tel3.height >= 44));
      const shield2 = info.shieldsByPhase[2] || 0;
      const state = info.bossState || {};
      const bsOk = state.world === true && state.phaseCount === 4 && state.hero === spec.hero
        && state.phaseName === spec.phaseNames[3] && state.phaseDesc.length > 4;
      out.world[spec.mode] = {
        hasPhases, helpers, notice1, phaseNotices, cardOk, barPhaseOk, castMax3, tel3, telOk, shield2, bsOk,
        phases: info.phases, notices: info.notices, cards: info.cards, phaseTexts: info.phaseTexts,
        helpersByPhase: info.helpersByPhase, shieldsByPhase: info.shieldsByPhase,
        telegraphs: info.telegraphs, castMaxByPhase: info.castMaxByPhase, bossState: info.bossState,
        endPhase: info.endPhase, finalPhase: info.finalPhase,
      };
    }

    // 2. Боссы-легенды: фазы на 66% и 33% ОЗ, фазовые карточки и HUD.
    const legendSpecs = [
      { mode: 5, hero: 21, code: 24, names: ['Натиск', 'Каменная кожа', 'Небесный гнев'], castLimit: 2.5 },
      { mode: 6, hero: 22, code: 25, names: ['Натиск', 'Приливный покров', 'Гнев глубин'], castLimit: 2.7 },
      { mode: 7, hero: 23, code: 26, names: ['Натиск', 'Сумерки', 'Затмение'], castLimit: 2.8 },
    ];
    out.legends = {};
    for (const spec of legendSpecs) {
      const info = runBoss(spec.mode, { maxIter: 900, wantPhases: 2 });
      const hasPhases = [0, 1, 2].every((p) => info.phases.includes(p));
      const notices = info.notices.includes(`${spec.code}:1`) && info.notices.includes(`${spec.code}:2`);
      const card1 = info.cards.find((c) => c.phase === 1);
      const cardOk = !!card1 && card1.banner && card1.title === 'ФАЗА 2' && card1.sub.includes(spec.names[1].toUpperCase());
      const card2 = info.cards.find((c) => c.phase === 2);
      const card2Ok = !!card2 && card2.banner && card2.title === 'ФАЗА 3' && card2.sub.includes(spec.names[2].toUpperCase());
      const phaseText = info.phaseTexts[info.phaseTexts.length - 1] || '';
      const hudOk = phaseText.includes('Фаза 3/3') && phaseText.includes(spec.names[2]);
      const state = info.bossState || {};
      const bsOk = state.world === false && state.phaseCount === 3 && state.hero === spec.hero
        && state.phaseName === spec.names[2];
      const castMax2 = info.castMaxByPhase[2] ?? 99;
      const tel = info.telegraphs.find((t) => t.visible && t.world === '0');
      const telOk = !!tel && tel.role === (spec.hero === 21 ? 'button' : 'status');
      out.legends[spec.mode] = {
        hasPhases, notices, cardOk, card2Ok, hudOk, bsOk, castMax2, castLimit: spec.castLimit,
        telOk, tel, phaseText, phases: info.phases, noticesList: info.notices,
        cards: info.cards, telegraphs: info.telegraphs, bossState: info.bossState,
        endPhase: info.endPhase, finalPhase: info.finalPhase,
      };
      if (spec.mode === 5 && info.finalSnap) {
        if (typeof showResult === 'function') showResult(info.finalSnap);
        const text = document.getElementById('result-stats')?.textContent || '';
        out.result = { text, shown: !document.getElementById('result')?.classList.contains('hidden') };
      }
    }
    return out;
  });

  for (const [mode, r] of Object.entries(result.world)) {
    record(`boss-world-phases-${mode}`, r.hasPhases && r.helpers && r.phaseNotices,
      `Мировой босс ${mode}: фазы 1–3, наёмники архетипа и уведомления`, {
        phases: r.phases, helpersByPhase: r.helpersByPhase, notices: r.notices,
      });
    record(`boss-world-card-${mode}`, r.cardOk,
      `Мировой босс ${mode}: карточка новой фазы с названием`, { cards: r.cards });
    record(`boss-world-shield-${mode}`, r.shield2 > 0,
      `Мировой босс ${mode}: щит бездны на фазе 3`, { shield2: r.shield2 });
    record(`boss-world-castmax-${mode}`, r.castMax3 < 2.45 && r.bsOk,
      `Мировой босс ${mode}: ускоренный телеграф и состояние фазы`, {
        castMaxByPhase: r.castMaxByPhase, bossState: r.bossState,
      });
    record(`boss-world-telegraph-${mode}`, r.telOk && r.barPhaseOk,
      `Мировой босс ${mode}: предупреждение поздней фазы и HUD`, {
        tel3: r.tel3, barPhaseOk: r.barPhaseOk, telegraphs: r.telegraphs,
      });
  }
  for (const [mode, r] of Object.entries(result.legends)) {
    record(`boss-legend-phases-${mode}`, r.hasPhases && r.notices && r.bsOk,
      `Босс-легенда ${mode}: фазы на 66% и 33% ОЗ`, {
        phases: r.phases, notices: r.noticesList, bossState: r.bossState,
      });
    record(`boss-legend-cards-${mode}`, r.cardOk && r.card2Ok && r.hudOk,
      `Босс-легенда ${mode}: карточки фаз и подпись HUD`, {
        cards: r.cards, phaseText: r.phaseText,
      });
    record(`boss-legend-castmax-${mode}`, r.castMax2 < r.castLimit,
      `Босс-легенда ${mode}: телеграф ускоряется в финальной фазе`, {
        castMax2: r.castMax2, castLimit: r.castLimit,
      });
    record(`boss-legend-telegraph-${mode}`, r.telOk,
      `Босс-легенда ${mode}: телеграф сохраняет роль управления`, { tel: r.tel });
  }
  record('boss-result-phase', !!result.result && result.result.shown
    && result.result.text.includes('Фаза босса')
    && result.result.text.includes('3 / 3')
    && result.result.text.includes('Небесный гнев'),
    'Итоги боя показывают достигнутую фазу босса', result.result || {});
  record('no-errors', errors.length === 0, 'нет pageerror', { errors });
  if (errors.length) exitCode = 1;
  if (checks.some((c) => !c.ok)) exitCode = 1;
} catch (err) {
  record('fatal', false, 'сбой проверки боссов', { error: String(err && err.stack || err) });
  exitCode = 1;
} finally {
  if (browser) await browser.close();
}
if (jsonMode) {
  console.log(JSON.stringify({ checks, passed: checks.filter((c) => c.ok).length, total: checks.length }, null, 2));
} else {
  const passed = checks.filter((c) => c.ok).length;
  console.log(`# ${passed}/${checks.length} passed`);
  if (passed !== checks.length) {
    for (const c of checks.filter((x) => !x.ok)) console.log('FAIL DETAIL', c.id, JSON.stringify(c.details));
  }
}
process.exit(exitCode);
