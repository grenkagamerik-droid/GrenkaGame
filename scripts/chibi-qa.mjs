#!/usr/bin/env node
// Лист поз скелетного рига чиби (public/chibi-rig.js): состояния × роли,
// галерея героев и боссы. Рендерит canvas в headless Chrome и сохраняет PNG.
//   node scripts/chibi-qa.mjs --out=/tmp/opencode/day-chibi
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import puppeteer from 'puppeteer-core';

const CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const argv = process.argv.slice(2);
const out = (argv.find((a) => a.startsWith('--out=')) || '--out=/tmp/opencode/day-chibi').slice(6);
fs.mkdirSync(out, { recursive: true });

const ROOT = process.cwd();
const src = fs.readFileSync(path.join(ROOT, 'public/chibi-rig.js'), 'utf8');

// Минимальные меты героев/боссов — зеркало HEROES/BOSSES из blood-battle.html.
const HEROES = [
  ['bramor', '#1d4ed8', '#fbbf24', 'light', 0], ['mirel', '#2563eb', '#7dd3fc', 'tech', 4],
  ['kairo', '#0284c7', '#38bdf8', 'tech', 2], ['aurel', '#059669', '#34d399', 'nature', 5],
  ['vespera', '#7e22ce', '#f43f5e', 'dark', 3], ['dorgal', '#b91c1c', '#f97316', 'dark', 1],
  ['garvin', '#0f766e', '#5eead4', 'light', 0], ['mirlo', '#db2777', '#f472b6', 'nature', 3],
  ['karsten', '#1e40af', '#60a5fa', 'light', 1], ['zaria', '#4338ca', '#a5b4fc', 'nature', 3],
  ['lumen', '#0d9488', '#fde047', 'tech', 5], ['talia', '#0369a1', '#7dd3fc', 'nature', 4],
  ['isolda', '#7c3aed', '#e879f9', 'light', 1], ['ferren', '#0f172a', '#22d3ee', 'dark', 2],
  ['maltheon', '#065f46', '#34d399', 'chaos', 1], ['aevira', '#581c87', '#fde047', 'order', 3],
  ['kaede', '#991b1b', '#fca5a5', 'chaos', 2], ['morveyn', '#312e81', '#a78bfa', 'dark', 1],
  ['erida', '#0369a1', '#fde68a', 'tech', 3], ['torn', '#14532d', '#fbbf24', 'nature', 0],
  ['kaine', '#92400e', '#fde68a', 'light', 4],
];
const BOSSES = [
  ['guardian', '#b45309', '#fef08a'], ['tide', '#1d4ed8', '#7dd3fc'], ['owl', '#4c1d95', '#c4b5fd'],
];

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 1400, deviceScaleFactor: 1 });
await page.setContent('<body style="margin:0"><canvas id="cv"></canvas></body>');
await page.addScriptTag({ content: src });

async function shot(file, w, h, data, draw) {
  await page.setViewport({ width: w, height: h });
  await page.evaluate((fn, w, h, d) => {
    window.__QA = d;
    // eslint-disable-next-line no-new-func
    const f = new Function('return (' + fn + ')')();
    const cv = document.getElementById('cv');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    f(g, w, h, window.ChibiRig);
  }, draw.toString(), w, h, data);
  await page.screenshot({ path: path.join(out, file), clip: { x: 0, y: 0, width: w, height: h } });
}

// Лист 1: состояния × роли (0..5).
await shot('sheet-states.png', 1250, 1000, { heroes: HEROES, bosses: BOSSES }, (g, W, H, R) => {
  const HEROES = window.__QA.heroes;
  g.fillStyle = '#17122b'; g.fillRect(0, 0, W, H);
  const states = [
    ['idle', { state: 'idle', time: 1.3, seed: 2 }],
    ['run', { state: 'run', stepPhase: 2.1, time: 1.3, seed: 2 }],
    ['windup', { state: 'attack', tp: 0.16, time: 1.3, seed: 2 }],
    ['strike', { state: 'attack', tp: 0.42, time: 1.3, seed: 2 }],
    ['hit', { state: 'hit', hit: 0.8, time: 1.3, seed: 2 }],
    ['cast', { state: 'cast', ult: false, time: 1.3, seed: 2 }],
    ['ult', { state: 'cast', ult: true, time: 1.3, seed: 2 }],
    ['death', { state: 'death', deadT: 0.5, time: 1.3, seed: 2 }],
    ['stun', { state: 'stun', stun: 1, time: 1.3, seed: 2 }],
  ];
  const cell = 132, hp = 96;
  for (let r = 0; r < states.length; r++) {
    for (let c = 0; c < 6; c++) {
      const x = 90 + c * cell, y = 60 + r * cell;
      g.save();
      g.translate(x, y + hp * 0.55);
      const meta = { id: 'h' + c, color: HEROES[c][1], accent: HEROES[c][2], faction: HEROES[c][3] };
      const st = R.styleFor(meta, HEROES[c][4], false, c);
      const inp = Object.assign({}, states[r][1], { role: HEROES[c][4] });
      R.drawBody(g, { style: st, input: inp, hpx: hp, q: 1 });
      g.restore();
      g.strokeStyle = 'rgba(255,255,255,0.08)';
      g.strokeRect(x - hp * 0.62, y - hp * 0.72, hp * 1.24, hp * 1.24);
    }
    g.fillStyle = '#cfc6ee';
    g.font = '700 15px monospace';
    g.fillText(states[r][0], 8, 60 + r * cell + 40);
  }
  const ROLES = ['танк', 'стрелок', 'убийца', 'поддержка', 'маг', 'боец'];
  g.fillStyle = '#8f86b8';
  g.font = '700 14px monospace';
  g.fillText('колонки: ' + HEROES.slice(0, 6).map((h, i) => ROLES[h[4]] + '/' + h[0]).join(' '), 90, 30);
});

// Лист 2: галерея 21 героя (idle + strike пополам) и 3 босса.
await shot('sheet-heroes.png', 1250, 760, { heroes: HEROES, bosses: BOSSES }, (g, W, H, R) => {
  const HEROES = window.__QA.heroes;
  const BOSSES = window.__QA.bosses;
  g.fillStyle = '#17122b'; g.fillRect(0, 0, W, H);
  const hp = 86;
  for (let i = 0; i < HEROES.length; i++) {
    const [id, color, accent, faction, role] = HEROES[i];
    const x = 70 + (i % 7) * 170, y = 90 + Math.floor(i / 7) * 220;
    const meta = { id, color, accent, faction };
    const st = R.styleFor(meta, role, false, i);
    g.save(); g.translate(x, y);
    R.drawBody(g, { style: st, input: { state: 'idle', time: 0.8, seed: i }, hpx: hp, q: 1 });
    g.restore();
    g.save(); g.translate(x + 62, y);
    R.drawBody(g, { style: st, input: { state: 'attack', tp: 0.42, role, time: 0.8, seed: i }, hpx: hp, q: 1 });
    g.restore();
    g.fillStyle = '#cfc6ee'; g.font = '600 12px monospace';
    g.fillText(id, x - 30, y + 16);
  }
  for (let b = 0; b < BOSSES.length; b++) {
    const [id, color, accent] = BOSSES[b];
    const x = 70 + b * 170, y = 90 + 3 * 220 - 40;
    const st = R.styleFor({ id, color, accent }, 0, true, 21 + b);
    g.save(); g.translate(x, y);
    R.drawBody(g, { style: st, input: { state: 'attack', tp: 0.42, role: 0, time: 0.8, seed: 9 }, hpx: hp * 1.35, q: 1 });
    g.restore();
    g.fillStyle = '#ffd15c'; g.font = '700 12px monospace';
    g.fillText('BOSS ' + id, x - 34, y + 20);
  }
});

await browser.close();
console.log('OK: листы поз сохранены в ' + out);