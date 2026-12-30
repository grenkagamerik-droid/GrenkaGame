// V13: браузерная проверка детерминированного повтора боя.
// Записывает ввод в бою с фиксированным сидом, затем воспроизводит запись:
// состояние симуляции в конце обоих боёв, число шагов и сама запись ввода
// должны совпасть точно. rAF отключён — симуляция движется только явными
// вызовами advance(), поэтому шаг за шагом оба боя идентичны.
//
// Запуск:
//   node scripts/battle-replay.mjs [dist]
//   Chrome: CHROME_PATH=/path/to/chrome (по умолчанию — кэш, см. battle-frames.mjs)
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = process.argv[2] || 'dist';
const SEED = 777001;
const MAX_LOOPS = 1200; // 1200 × advance(0.05) = 60 с симуляции

const browser = await puppeteer.launch({
  executablePath:
    process.env.CHROME_PATH ||
    '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'],
});
const errors = [];
let fail = false;
const check = (ok, label, details) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} [${label}]${details !== undefined ? ' ' + JSON.stringify(details) : ''}`);
  if (!ok) fail = true;
};

try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text());
  });
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  // Полностью гасим кадровый цикл: симуляция только через advance().
  await page.evaluateOnNewDocument(() => {
    window.requestAnimationFrame = () => 0;
  });
  await page.goto(pathToFileURL(resolve(root, 'blood-battle.html')).href);
  await page.waitForFunction(() => window.BLOODIFY?.state.booted, { polling: 100 });

  const out = await page.evaluate(
    (seed, maxLoops) => {
      const B = window.BLOODIFY;
      const S = B.state;
      Object.assign(S, { squad: [0, 1, 2, 3, 4], stage: 4, difficulty: 0, mode: 0, spell: 0 });
      // Компактный ключ состояния: позиции, HP, энергия, живость, команда, фаза.
      const snapKey = (s) =>
        s.units
          .map((u) =>
            [
              u.idx,
              Math.round(u.x * 1e4),
              Math.round(u.y * 1e4),
              Math.round(u.hp * 1e3),
              Math.round(u.energy * 1e2),
              u.alive,
              u.team,
            ].join(':')
          )
          .join('|') +
        '#' +
        s.phase;

      // Бой A: запись ввода. Вводы детерминированы состоянием (полная энергия),
      // поэтому в бое B решения не принимаются — запись применяется сама.
      B.startBattle({ seed, auto: false });
      let endA = null;
      for (let i = 0; i < maxLoops; i++) {
        const s = B.advance(0.05);
        if (i === 10) B.setOrder(1);
        if (i === 24) B.setFocus(5);
        if (i === 30) B.tapUnit(6);
        if (i % 17 === 5) {
          const ready = s.units.find((u) => u.team === 0 && u.alive > 0.5 && u.energy >= 99.5);
          if (ready) B.castUlt(Math.round(ready.idx));
        }
        if (i === 60) B.setOrder(2);
        if (s.phase !== 1) {
          endA = s;
          break;
        }
      }
      if (!endA) endA = B.snapshot();
      const repA = B.replayData();
      const stepsA = B.simSteps;
      const keyA = snapKey(endA);

      // Бой B: повтор записи. Никаких вводов извне — applyReplayBeforeStep
      // применяет запись на тех же шагах симуляции.
      B.startBattle({ seed: repA.seed, auto: repA.autoUlt, replay: repA });
      const isReplayB = B.isReplay;
      let endB = null;
      for (let i = 0; i < maxLoops; i++) {
        const s = B.advance(0.05);
        if (s.phase !== 1) {
          endB = s;
          break;
        }
      }
      if (!endB) endB = B.snapshot();
      const repB = B.replayData();
      return {
        seed: repA.seed,
        autoUltA: repA.autoUlt,
        eventsA: repA.events,
        eventsB: repB && repB.events ? repB.events : null,
        isReplayB,
        stepsA,
        stepsB: B.simSteps,
        keyA,
        keyB: snapKey(endB),
        phaseA: endA.phase,
        phaseB: endB.phase,
      };
    },
    SEED,
    MAX_LOOPS
  );

  check(out.seed === SEED, 'сид повтора равен сиду записи', { seed: out.seed });
  check(out.isReplayB === true, 'бой B запущен в режиме повтора');
  check(Array.isArray(out.eventsA) && out.eventsA.length >= 2, 'бой A записал ввод', {
    events: out.eventsA?.length,
    kinds: out.eventsA?.map((e) => e.kind),
  });
  check(
    out.eventsB && JSON.stringify(out.eventsA) === JSON.stringify(out.eventsB),
    'запись повтора идентична записи оригинала',
    { eventsA: out.eventsA?.length, eventsB: out.eventsB?.length }
  );
  check(out.stepsA === out.stepsB, 'число шагов симуляции совпало', {
    stepsA: out.stepsA,
    stepsB: out.stepsB,
  });
  check(out.phaseA === out.phaseB, 'фаза боя на момент остановки совпала', {
    phaseA: out.phaseA,
    phaseB: out.phaseB,
  });
  check(out.keyA === out.keyB, 'состояние юнитов (позиции, HP, энергия) совпало точно');
  if (out.keyA !== out.keyB) {
    const a = out.keyA.split('|');
    const b = out.keyB.split('|');
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i] !== b[i]) console.log(`  юнит ${i}: A=${a[i]} B=${b[i]}`);
    }
  }
  check(errors.length === 0, 'нет console errors и pageerror', errors.slice(0, 5));
} catch (err) {
  fail = true;
  console.error('Ошибка проверки:', err);
} finally {
  await browser.close();
}
console.log(fail ? 'REPLAY CHECK: FAIL' : 'REPLAY CHECK: OK');
process.exit(fail ? 1 : 0);