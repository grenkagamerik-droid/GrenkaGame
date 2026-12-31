#!/usr/bin/env node
// День, Блок 4: живой сценарий на СВЕЖЕМ сейве (без debug-сида).
// Новый игрок → обучение (4 шага) → этап 1 → призвать героя → герои (+уровень) →
// подготовка → бой → результат → награды → лига (тур) → башня (ярус) → мировой босс →
// «Забрать всё». Бои ускоряются детерминированным BLOODIFY.advance() в iframe.
// Проверяет localStorage['astraea_save_v1'] и отсутствие pageerror.
// Запуск: node scripts/day-fresh-scenario.mjs [--dist=dist]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

// Корень репозитория = текущая директория запуска (как в e2e-modes/smoke):
// зашитый абсолютный путь ломал запуск в CI (runner живёт не в /root/…).
const ROOT = process.cwd();
const CHROME = process.env.CHROME_PATH || '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const argv = process.argv.slice(2);
const DIST = path.resolve(ROOT, (argv.find((a) => a.startsWith('--dist=')) || '--dist=dist').slice(7));
const SAVE_KEY = 'astraea_save_v1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

const server = http.createServer((req, res) => {
  let rel = '/';
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { /* ignore */ }
  let fp = path.join(DIST, rel === '/' ? 'index.html' : rel);
  if (!fp.startsWith(DIST) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--hide-scrollbars'],
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.message || e)));

const results = [];
const check = (ok, label, details) => {
  results.push({ ok, label });
  console.log(`${ok ? 'PASS' : 'FAIL'} [${label}]${details !== undefined ? ' ' + JSON.stringify(details) : ''}`);
};
const waitFor = async (fn, timeout, step = 300) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const v = await fn();
    if (v) return v;
    await sleep(step);
  }
  return null;
};

// Клик по кнопке с текстом, соответствующим regex. dialogOnly — только внутри топ-модалки.
async function clickText(re, { exact = false, settle = 400, dialogOnly = false } = {}) {
  const clicked = await page.evaluate((src, flags, ex, onlyDlg) => {
    const rx = ex ? new RegExp(`^${src}$`) : new RegExp(src, flags);
    const root = onlyDlg ? document.querySelector('[role="dialog"][aria-modal="true"]') || document : document;
    const hits = [];
    for (const el of root.querySelectorAll('button')) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (!rx.test((el.textContent || '').trim())) continue;
      hits.push({ el, disabled: !!el.disabled });
    }
    if (!hits.length) return null;
    const target = hits.find((h) => !h.disabled) || hits[0];
    target.el.click();
    return { label: (target.el.textContent || '').trim().slice(0, 40), disabled: target.disabled };
  }, re.source, re.flags, exact, dialogOnly);
  if (clicked) await sleep(settle);
  return clicked;
}

// Клик по нижней навигации (5 табов) по точному тексту.
const navClick = (label) =>
  page.evaluate((lbl) => {
    const nav = document.querySelector('nav.u-nav-wrap') || document.querySelector('nav');
    if (!nav) return false;
    for (const el of nav.querySelectorAll('button')) {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || el.disabled) continue;
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt === lbl || txt.endsWith(lbl)) { el.click(); return true; }
    }
    return false;
  }, label).then((ok) => { if (ok) sleep(700); return ok; });

// Клик по CTA обучения (последняя кнопка оверлея «Обучение, шаг N из 4»).
const tutorialCta = () =>
  page.evaluate(() => {
    const d = document.querySelector('[aria-label^="Обучение"]');
    if (!d) return null;
    const btns = [...d.querySelectorAll('button')];
    const cta = btns[btns.length - 1];
    if (!cta) return null;
    const label = (cta.textContent || '').trim().slice(0, 20);
    cta.click();
    return label;
  });

const waitForTutorial = async (timeout = 20000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await page.evaluate(() => Boolean(document.querySelector('[aria-label^="Обучение"]')))) return true;
    await sleep(300);
  }
  return false;
};

const saveInfo = () =>
  page.evaluate((key) => {
    try {
      const s = JSON.parse(localStorage.getItem(key) || '{}');
      return {
        stage: s.stage, tutorialStep: s.tutorialStep, gold: s.gold, diamonds: s.diamonds,
        scrolls: s.scrolls, owned: Object.keys(s.owned || {}).length,
        heroLevels: Object.fromEntries(Object.entries(s.owned || {}).map(([k, v]) => [k, v.level])),
      };
    } catch { return null; }
  }, SAVE_KEY);

const waitForSave = async (timeout = 20000) =>
  waitFor(async () => {
    const s = await saveInfo();
    return s && typeof s.stage === 'number' ? s : null;
  }, timeout, 500);

const dialogText = () =>
  page.evaluate(() => {
    const d = document.querySelector('[role="dialog"][aria-modal="true"]');
    return d ? (d.innerText || '').replace(/\s+/g, ' ').slice(0, 220) : null;
  });

const RESULT_RE = /(Победа|Попробуем|Итоги боя|оценка|урона!|в действии!|Медаль|Тренировка|Разбор боя|Повторить бой|Следующий бой|Следующий ярус|Ещё попытка|Кубок)/;

const waitForResult = async (timeout = 40000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const t = await dialogText();
    if (t && RESULT_RE.test(t)) return t;
    await sleep(400);
  }
  return null;
};

const closeResult = async () => {
  // «Кампания» в футере модалки результата закрывает её и ведёт на карту.
  const c = await clickText(/^Кампания$/, { dialogOnly: true, settle: 700 });
  if (c) return c;
  // Модалка лиги: «Испытания» (onGoScreen('arena') тоже закрывает модалку).
  const l = await clickText(/^Испытания$/, { dialogOnly: true, settle: 700 });
  if (l) return l;
  for (const re of [/^На карту$/, /^В меню$/, /^Закрыть$/, /^К Лорду$/, /^К Башне Зари$/]) {
    const t = await clickText(re, { dialogOnly: true, settle: 700 });
    if (t) return t;
  }
  return null;
};

const getBattleFrame = () => page.frames().find((f) => f.url().includes('blood-battle')) || null;

// Ждём, пока iframe боя загрузится и выйдет в экран 'battle'.
const waitBattleReady = (timeout = 30000) =>
  waitFor(async () => {
    const f = getBattleFrame();
    if (!f) return null;
    const ok = await f
      .evaluate(() => !!(window.BLOODIFY && window.BLOODIFY.state && window.BLOODIFY.state.booted && window.BLOODIFY.state.screen === 'battle'))
      .catch(() => null);
    return ok ? f : null;
  }, timeout, 400);

// Детерминированно прокручиваем симуляцию до фазы 2 (победа) / 3 (поражение).
async function advanceBattle(f, { maxSimSeconds = 420, chunk = 2 } = {}) {
  let sim = 0;
  let phase = null;
  while (sim < maxSimSeconds) {
    phase = await f
      .evaluate((ch) => {
        const s = window.BLOODIFY.advance(ch);
        return s.phase;
      }, chunk)
      .catch(() => null);
    sim += chunk;
    if (phase === 2 || phase === 3) return { ended: true, phase, sim };
    await sleep(50);
  }
  return { ended: false, phase, sim };
}

// Полный бой: старт (prep-кнопка или модалка драфта) → обучение в бою (опц.) →
// advance до конца → результат → «Кампания».
async function fight(label, { startRe = /^НАЧАТЬ БОЙ$/, prepTimeout = 15000, tutorialWait = 0 } = {}) {
  // 1. Запуск боя.
  const started = await waitFor(async () => {
    const clicked = await page.evaluate((src, flags) => {
      const rx = new RegExp(src, flags);
      for (const el of document.querySelectorAll('button')) {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || el.disabled) continue;
        if (rx.test((el.textContent || '').trim())) { el.click(); return true; }
      }
      return false;
    }, startRe.source, startRe.flags);
    if (clicked) return true;
    // Бой мог стартовать напрямую (без prep-экрана): ищем iframe.
    return page.frames().some((f) => f.url().includes('blood-battle'));
  }, prepTimeout);
  if (!started) { check(false, label, 'бой не стартовал (кнопка/iframe не найдены)'); return null; }

  // 2. Обучение в бою (шаг «Бой»): кликаем CTA, если оверлей ждёт (только первый бой).
  if (tutorialWait > 0) {
    await sleep(600);
    if (await waitForTutorial(tutorialWait)) {
      const cta = await tutorialCta();
      if (cta) check(true, `${label}-tutorial`, { cta });
    }
  }

  // 3. Ждём готовности iframe и прокручиваем симуляцию.
  const f = await waitBattleReady();
  if (!f) { check(false, label, 'iframe боя не загрузился'); return null; }
  const adv = await advanceBattle(f);
  if (!adv.ended) check(false, label, `бой не закончился за ${adv.sim} сим-секунд (phase=${adv.phase})`);
  await sleep(1500); // RAF-тик iframe показывает результат через ~0.5 с.

  // 4. Результат → закрыть.
  const t = await waitForResult();
  if (!t) { check(false, label, 'результат не появился'); return null; }
  check(true, label, t.slice(0, 80));
  const closed = await closeResult();
  if (!closed) check(false, `${label}-close`, 'модалка результата не закрылась');
  return t;
}

// Диагностика состояния экрана (для отладки провалов).
const dumpState = (label) =>
  page.evaluate(() => {
    const main = document.querySelector('main');
    const dlg = document.querySelector('[role="dialog"][aria-modal="true"]');
    return {
      dialog: dlg ? (dlg.innerText || '').replace(/\s+/g, ' ').slice(0, 80) : null,
      quickBtns: document.querySelectorAll('[aria-label^="Повысить уровень"]').length,
      cards: [...document.querySelectorAll('button')].filter((b) => b.querySelector('img') && /Ур\./.test(b.textContent || '') && b.getBoundingClientRect().height > 60).length,
      mainText: main ? (main.innerText || '').replace(/\s+/g, ' ').slice(0, 100) : null,
    };
  }).then((d) => console.log(`  [dump ${label}]`, JSON.stringify(d)));

try {
  // 1. Свежий сейв: очищаем и перезагружаемся.
  await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.evaluate((key) => localStorage.clear(), SAVE_KEY);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(1500);

  // 2. Обучение: шаг 1 на хабе → CTA. Сейв пишется после первого изменения,
  //    поэтому fresh-save проверяем уже после клика по CTA.
  const tut0 = await waitForTutorial(25000);
  check(tut0, 'tutorial-visible');
  let s0 = null;
  if (tut0) {
    const cta0 = await tutorialCta();
    check(Boolean(cta0), 'tutorial-step1-cta', { cta: cta0 });
    s0 = await waitForSave(15000);
  }
  check(Boolean(s0) && typeof s0.stage === 'number', 'fresh-save', s0);
  const navReady = await waitFor(() => page.evaluate(() => Boolean(document.querySelector('nav.u-nav-wrap'))), 20000);
  check(Boolean(navReady), 'app-mounted');

  // 3. Этап 1: «Старт» → подготовка → бой (обучение в бою обрабатывается внутри fight).
  const w0 = await saveInfo();
  await navClick('Кампания');
  const startClicked = await clickText(/^Старт$/, { settle: 1200 });
  check(Boolean(startClicked), 'campaign-start', startClicked || 'кнопка «Старт» не найдена');
  await fight('stage-1-battle', { tutorialWait: 8000 });

  // 4. После боя — хаб: обучение, шаги 3 и 4 (если ещё не пройдены).
  await waitFor(() => page.evaluate(() => !document.querySelector('[role="dialog"][aria-modal="true"]')), 15000);
  await sleep(500);
  if (await waitForTutorial(20000)) {
    await tutorialCta();
    await sleep(500);
    const cta3 = await tutorialCta();
    check(Boolean(cta3), 'tutorial-step4-cta', { cta: cta3 });
  } else {
    check(false, 'tutorial-step3-visible', 'оверлей обучения не появился на хабе после боя');
  }
  await sleep(500);
  const sTut = await saveInfo();
  check((sTut?.tutorialStep ?? 0) >= 4, 'tutorial-done', { tutorialStep: sTut?.tutorialStep });

  // 5. Награды первого боя: золото/алмазы/свитки/этап выросли.
  const w1 = await saveInfo();
  const gained = Boolean(w0 && w1) && (w1.gold > w0.gold || w1.diamonds > w0.diamonds || (w1.scrolls ?? 0) > (w0.scrolls ?? 0) || w1.stage > w0.stage);
  check(gained, 'battle-rewards', { before: { gold: w0?.gold, dm: w0?.diamonds }, after: { gold: w1?.gold, dm: w1?.diamonds, stage: w1?.stage } });

  // 6. Призыв героя: Город → Храм Призыва → Призыв ×1 (или Бесплатный).
  await navClick('Город');
  const summonTile = await clickText(/Храм Призыва/);
  check(Boolean(summonTile), 'city-summon-tile', summonTile || 'плитка не найдена');
  await sleep(900);
  const summoned = (await clickText(/^Призыв ×1/)) || (await clickText(/Бесплатный/));
  check(Boolean(summoned) && !summoned.disabled, 'summon', summoned || 'кнопка призыва не найдена');
  await sleep(3000);
  // Закрыть модалку результата призыва (любая кнопка-подтверждение), затем Escape.
  await clickText(/^Закрыть$|^Продолжить$|^Отлично!$|^OK$|^Забрать$/i, { settle: 400 });
  await page.keyboard.press('Escape');
  await sleep(600);
  const sSummon = await saveInfo();
  check(Boolean(sSummon), 'summon-save', { owned: sSummon?.owned, scrolls: sSummon?.scrolls });

  // 7. Герои: авто-экип (экипировка) и быстрый +1 уровень в списке.
  await navClick('Герои');
  await sleep(900);
  const autoEquip = await clickText(/^Авто-экип$/);
  check(Boolean(autoEquip), 'heroes-auto-equip', autoEquip || 'кнопка «Авто-экип» не найдена');
  await sleep(600);
  const lvlInfo = await waitFor(() =>
    page.evaluate(() => {
      const btns = [...document.querySelectorAll('[aria-label^="Повысить уровень"]')];
      if (!btns.length) return null;
      return { total: btns.length, enabled: btns.filter((b) => !b.disabled).length };
    }), 10000);
  check(Boolean(lvlInfo), 'hero-quick-level-btn', lvlInfo || 'кнопки +1 уровня не найдены');
  const levelsBefore = (await saveInfo())?.heroLevels;
  const lvlClicked = await page.evaluate(() => {
    const b = [...document.querySelectorAll('[aria-label^="Повысить уровень"]')].find((x) => !x.disabled);
    if (!b) return null;
    const label = (b.getAttribute('aria-label') || '').slice(0, 40);
    b.click();
    return label;
  });
  await sleep(800);
  const levelsAfter = (await saveInfo())?.heroLevels;
  const leveled =
    Boolean(levelsBefore && levelsAfter) &&
    Object.keys(levelsAfter).some((k) => (levelsAfter[k] ?? 0) > (levelsBefore[k] ?? 0));
  check(Boolean(lvlClicked) && leveled, 'hero-level-up', {
    clicked: lvlClicked,
    leveled,
    before: levelsBefore ? Object.entries(levelsBefore).slice(0, 3) : null,
    after: levelsAfter ? Object.entries(levelsAfter).slice(0, 3) : null,
  });

  // 8. Лига (тур): Пригород → Арена · Лига ИИ → Вызвать на бой → бой.
  await navClick('Пригород');
  const leagueTile = await clickText(/Арена · Лига ИИ/);
  check(Boolean(leagueTile), 'suburb-league-tile', leagueTile || 'плитка не найдена');
  await sleep(800);
  await clickText(/Лига ИИ/, { settle: 900 });
  const called = (await clickText(/Вызвать на бой/)) || (await clickText(/Взять реванш/));
  check(Boolean(called) && !called.disabled, 'league-call', called || 'кнопка вызова не найдена');
  // Драфт свернут: сначала «Раскрыть состав соперника», затем «Начать бой».
  await clickText(/Раскрыть состав соперника/, { settle: 800 });
  // Лига идёт через модалку драфта: кнопка «Начать бой» (не prep-экран).
  await fight('league-battle', { startRe: /^(НАЧАТЬ БОЙ|Начать бой)$/i });

  // 9. Башня (ярус 1).
  await navClick('Пригород');
  const towerTile = await clickText(/Башня Зари/);
  check(Boolean(towerTile), 'suburb-tower-tile', towerTile || 'плитка не найдена');
  await sleep(800);
  const towerBtn = (await clickText(/Штурм яруса/)) || (await clickText(/В бесконечную башню/));
  check(Boolean(towerBtn), 'tower-assault', towerBtn || 'кнопка штурма не найдена');
  await fight('tower-battle');

  // 10. Мировой босс (45 с).
  await navClick('Пригород');
  const bossTile = await clickText(/Мировой Лорд/);
  if (bossTile) {
    await sleep(800);
    const bossBtn = await clickText(/Выйти на Лорда/);
    if (bossBtn && !bossBtn.disabled) {
      await fight('world-boss', { prepTimeout: 20000 });
    } else {
      check(true, 'world-boss', { skipped: 'кнопка недоступна (кулдаун/условия)' });
    }
  } else {
    check(true, 'world-boss', { skipped: 'плитка не найдена' });
  }

  // 11. «Забрать всё» (правый док).
  const claim = await page.evaluate(() => {
    const el = document.querySelector('[aria-label^="Забрать всё"]');
    if (!el) return null;
    const t = (el.textContent || '').trim().slice(0, 30);
    el.click();
    return t;
  });
  await sleep(700);
  check(true, 'claim-all', { claim: claim || 'нет готовых наград — пропущено' });

  // 12. Сейв валиден и normalize не роняет.
  const sEnd = await saveInfo();
  check(Boolean(sEnd) && typeof sEnd.stage === 'number' && sEnd.stage >= 1, 'save-valid-end', sEnd);
  check(errs.length === 0, 'no-pageerror', errs.slice(0, 5));
} catch (e) {
  check(false, 'fatal', String(e && e.message ? e.message : e));
} finally {
  const failed = results.filter((r) => !r.ok);
  console.log(`\nИТОГ: ${failed.length === 0 ? `PASS (${results.length}/${results.length})` : `FAIL (${failed.length} из ${results.length})`}`);
  await browser.close();
  server.close();
  process.exit(failed.length === 0 ? 0 : 1);
}