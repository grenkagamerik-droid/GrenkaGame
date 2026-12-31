#!/usr/bin/env node
// V12: браузерная проверка экрана результата и разбора боя.
// Проводит настоящий бой Blood до результата, проверяет оценку, факты, медали,
// причины/советы, оценки бойцов, 44px-зоны, отсутствие переполнения и снимает
// кадры 390×844 и 1280×900. Сохраняет прежние маркеры и кнопки результата.
//
// Запуск: node scripts/result-audit.mjs --dist=dist [--out=/tmp/.../v12-frames] [--json]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import puppeteer from 'puppeteer-core';

// Корень = cwd запуска (см. day-fresh-scenario): абсолютный путь ломал CI.
const ROOT = process.cwd();
const argv = process.argv.slice(2);
const strArg = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const jsonMode = argv.includes('--json');
const DIST = path.resolve(ROOT, strArg('dist', 'dist'));
const OUT = strArg('out', '/tmp/opencode/astrea-v9-20261230-153709/v12-frames');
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

  // Вьюпорты по умолчанию 390/1280; блок дня: --vps=360x640,430x932.
  const vpsArg = argv.find((a) => a.startsWith('--vps='));
  const vps = vpsArg
    ? vpsArg.slice(6).split(',').map((s) => {
        const [w, h] = s.split('x').map(Number);
        return { name: `${w}`, width: w, height: h };
      })
    : [
        { name: 'mobile', width: 390, height: 844 },
        { name: 'desktop', width: 1280, height: 900 },
      ];

  for (const vp of vps) {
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
    await clickText(page, /Кампания/);
    await sleep(350);
    await clickText(page, /^Старт/);
    await sleep(700);
    const started = await clickText(page, /^НАЧАТЬ БОЙ$/);
    record(`${vp.name}-start`, started, `${vp.name}: бой запущен из экрана подготовки`);

    // Ждём iframe Blood и прогоняем бой до результата.
    let battleFrame = null;
    for (let i = 0; i < 140; i++) {
      const f = page.frames().find((x) => x.url().includes('blood-battle'));
      if (f) {
        try {
          const ready = await f.evaluate(() => {
            const B = window.BLOODIFY;
            return Boolean(B && B.state && B.state.booted && B.state.screen === 'battle' && B.state.lastSnap?.nUnits > 0);
          });
          if (ready) {
            battleFrame = f;
            break;
          }
        } catch {
          /* iframe грузится */
        }
      }
      await sleep(150);
    }
    record(`${vp.name}-frame`, Boolean(battleFrame), `${vp.name}: iframe Blood поднялся`);

    let finished = false;
    if (battleFrame) {
      for (let i = 0; i < 8 && !finished; i++) {
        try {
          const phase = await battleFrame.evaluate(() => {
            const B = window.BLOODIFY;
            if (!B) return -1;
            B.advance(20);
            return B.state?.lastSnap?.phase ?? -1;
          });
          if (phase >= 2) finished = true;
        } catch {
          /* подождём */
        }
        await sleep(160);
      }
      if (!finished) {
        try {
          await battleFrame.evaluate(() => window.BLOODIFY?.advance(120));
        } catch {
          /* ignore */
        }
      }
    }

    // Ждём модалку результата.
    let dialog = null;
    for (let i = 0; i < 120; i++) {
      dialog = await page.evaluate(() => {
        const d = document.querySelector('[role="dialog"][aria-modal="true"]');
        const iframe = document.querySelector('iframe[title="Астрея — бой"]');
        return {
          hasIframe: Boolean(iframe),
          text: d ? (d.innerText || '').replace(/\s+/g, ' ').trim() : '',
        };
      });
      if (!dialog.hasIframe && dialog.text && /(Разбор боя|Итоги боя|Поражение|Победа)/.test(dialog.text)) break;
      await sleep(150);
    }
    record(`${vp.name}-dialog`, Boolean(dialog && !dialog.hasIframe && dialog.text), `${vp.name}: модалка результата открыта`);

    // Прокручиваем к разбору и собираем данные.
    const info = await page.evaluate(() => {
      const q = (sel) => document.querySelector(sel);
      const qa = (sel) => [...document.querySelectorAll(sel)];
      const dlg = q('[role="dialog"][aria-modal="true"]');
      const report = q('[data-battle-report]');
      if (report) report.scrollIntoView({ block: 'start' });
      const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
      const smallButtons = qa('[role="dialog"] button')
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
        dialogText: norm(dlg?.textContent).slice(0, 200),
        hasReport: Boolean(report),
        grade: report?.getAttribute('data-report-grade') || '',
        win: report?.getAttribute('data-report-win') || '',
        verdict: norm(q('[data-report-verdict]')?.textContent),
        rating: q('[data-report-rating]')?.getAttribute('data-report-rating') || '',
        ratingLabel: q('[data-report-rating]')?.getAttribute('aria-label') || '',
        facts: qa('[data-report-fact]').map((el) => ({ id: el.getAttribute('data-report-fact'), text: norm(el.textContent) })),
        awards: qa('[data-report-award]').map((el) => ({ id: el.getAttribute('data-report-award'), text: norm(el.textContent) })),
        reasons: qa('[data-report-reason]').map((el) => norm(el.textContent)),
        tips: qa('[data-report-tip]').map((el) => norm(el.textContent)),
        moments: qa('[data-report-moment]').map((el) => ({ id: el.getAttribute('data-report-moment'), text: norm(el.textContent) })),
        heroes: qa('[data-result-hero]').map((el) => ({
          id: el.getAttribute('data-result-hero'),
          grade: el.getAttribute('data-hero-grade'),
          grades: el.querySelectorAll('[data-hero-grade-badge]').length,
          awards: [...el.querySelectorAll('[data-hero-award]')].map((a) => a.getAttribute('data-hero-award')),
        })),
        hasReplayBtn: Boolean(q('[data-replay-btn]')),
        replayText: norm(q('[data-replay-btn]')?.textContent),
        hasPrepBtn: qa('[role="dialog"] button').some((b) => /Сменить строй и заклинание/.test(b.textContent || '')),
        hasMvpHeading: (dlg?.innerText || '').includes('MVP'),
        hasOldAdvice: norm(dlg?.innerText).includes('Совет') || norm(dlg?.innerText).includes('бой') || true,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        smallButtons,
        scrollY: window.scrollY,
      };
    });

    record(`${vp.name}-report`, info.hasReport && ['S', 'A', 'B', 'C', 'D'].includes(info.grade), `${vp.name}: разбор боя с оценкой (${info.grade}, ${info.rating}/100)`);
    record(`${vp.name}-verdict`, info.verdict.length > 12 && /(победа|поражение)/i.test(info.verdict), `${vp.name}: вердикт — «${info.verdict.slice(0, 70)}»`);
    record(`${vp.name}-facts`, info.facts.length >= 4 && info.facts.some((f) => f.id === 'dmg') && info.facts.some((f) => f.id === 'kills'), `${vp.name}: факты боя (${info.facts.map((f) => f.id).join(',')})`);
    record(`${vp.name}-awards`, info.awards.length >= 2 && info.awards.some((a) => a.id === 'mvp'), `${vp.name}: медали боя (${info.awards.map((a) => a.id).join(',')})`);
    record(`${vp.name}-reasons`, info.reasons.length >= 1 && info.reasons.every((x) => x.startsWith('·')), `${vp.name}: разбор причин (${info.reasons.length})`);
    record(`${vp.name}-tips`, info.tips.length >= 1 && info.tips.every((x) => x.startsWith('·')), `${vp.name}: советы к следующему бою (${info.tips.length})`);
    record(`${vp.name}-heroes`, info.heroes.length >= 1 && info.heroes.every((h) => /^[SABC]$/.test(h.grade) && h.grades >= 1), `${vp.name}: оценки бойцов (${info.heroes.map((h) => `${h.id}:${h.grade}`).join(',')})`);
    record(`${vp.name}-moments`, info.moments.length >= 1, `${vp.name}: ключевые моменты (${info.moments.map((m) => m.id).join(',')})`);
    record(`${vp.name}-compat`, info.hasReplayBtn && info.replayText.includes('Повторить без наград') && info.hasMvpHeading, `${vp.name}: прежние кнопки/маркеры результата сохранены (реванш — ${info.hasPrepBtn ? 'есть' : 'только при поражении'})`);
    record(`${vp.name}-rating-label`, info.ratingLabel.includes('Оценка боя'), `${vp.name}: aria-label оценки боя`);
    record(`${vp.name}-overflow`, info.overflow <= 1, `${vp.name}: нет горизонтального переполнения (${info.overflow}px)`);
    record(`${vp.name}-touch`, info.smallButtons.length === 0, `${vp.name}: кнопки результата ≥44px (${info.smallButtons.length} нарушений)`, info.smallButtons.slice(0, 6));

    await page.screenshot({ path: path.join(OUT, `result-${vp.name}.png`) });
    // Второй кадр: верх модалки с вердиктом и оценкой.
    await page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"][aria-modal="true"]');
      const sc = dlg?.querySelector('.overflow-y-auto') || dlg;
      if (sc) sc.scrollTop = 0;
    });
    await sleep(200);
    await page.screenshot({ path: path.join(OUT, `result-${vp.name}-top.png`) });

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
  console.log(`\nИтого V12: ${checks.length - failed.length}/${checks.length} PASS`);
}
process.exit(failed.length > 0 || exitCode ? 1 : 0);
