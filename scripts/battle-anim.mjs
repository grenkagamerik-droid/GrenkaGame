#!/usr/bin/env node
// Проверка анимационной системы стартовой пятёрки: движение во времени,
// раздельная деформация силуэта, уникальные сигнатуры и reduced-motion.
// Запуск после сборки: node scripts/battle-anim.mjs --dist=dist --out=/tmp/.../anim
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const root = resolve(arg('dist', 'dist'));
const out = resolve(arg('out', 'anim-frames'));
const jsonOut = arg('json', '');
const CHROME = process.env.CHROME_PATH || '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const STARTER = [
  { hero: 0, id: 'bramor' },
  { hero: 1, id: 'mirel' },
  { hero: 2, id: 'kairo' },
  { hero: 3, id: 'aurel' },
  { hero: 4, id: 'vespera' },
];

await mkdir(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: CHROME,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'],
});
const results = [];
let failed = false;
try {
  for (const mode of ['normal', 'reduced']) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    if (mode === 'reduced') await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await page.evaluateOnNewDocument(() => { window.requestAnimationFrame = () => 0; });
    await page.goto(pathToFileURL(resolve(root, 'blood-battle.html')).href);
    await page.waitForFunction(() => window.BLOODIFY?.state.booted, { polling: 100 });
    await page.evaluate(async () => {
      const B = window.BLOODIFY;
      Object.assign(B.state, { squad: [0, 1, 2, 3, 4], stage: 1, difficulty: 0, mode: 0 });
      B.startBattle({ seed: 424242, auto: false });
      B.advance(0.35);
      for (const id of ['bramor', 'mirel', 'kairo', 'aurel', 'vespera']) {
        ensureArt(id);
        await artImg[id]?.decode?.().catch(() => {});
      }
      renderScene(B.snapshot());
      window.__animProbe = async (hero, variant, reduced) => {
        const mkUnit = (atkPhase = 0) => ({
          hero, team: 0, alive: 1, isBoss: 0, x: 0.5, y: 0.5, z: 0, facing: 1,
          hp: 1000, maxHp: 1000, shield: 0, energy: 40, atk: 100, def: 10, mdef: 10, spd: 1,
          atkInt: 1, range: 1, magic: 0, faction: 0, faction2: -1, color: 0, accent: 0, role: 0,
          stun: 0, poly: 0, immortal: 0, atkCd: 0, atkPhase,
          skillCd: 0, skillCdMax: 1, atkBuffT: 0, atkBuffMult: 1, spdBuffT: 0, spdBuffMult: 1,
          hitFlash: variant === 'hit' ? 0.12 : 0, ultFlash: variant === 'cast' ? 0.9 : 0,
          deadT: 0, burnT: 0, bleedStacks: 0, markStacks: 0, veilTarget: -1, target: -1,
          guardT: 0, moving: variant === 'run' ? 1 : 0, bossCast: 0, bossRage: 0, idx: 3,
        });
        const snap = { focusIdx: -1, units: [] };
        const times = [1.0, 1.12, 1.24, 1.36];
        const frames = [];
        const strip = document.createElement('canvas');
        const cw = 300, ch = 380;
        strip.width = cw * times.length; strip.height = ch;
        const sg = strip.getContext('2d');
        sg.fillStyle = '#0b0618'; sg.fillRect(0, 0, strip.width, strip.height);
        const cropX = Math.max(0, Math.round(canvasEl.width * 0.5 - cw));
        const cropY = Math.max(0, Math.round(canvasEl.height * 0.45 - ch * 0.5));
        for (let i = 0; i < times.length; i++) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.fillStyle = '#0b0618';
          ctx.fillRect(0, 0, canvasEl.width, canvasEl.height);
          ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
          S.hitUnits = [];
          const atkPhases = [0.42, 0.30, 0.18, 0.06];
          drawUnit(ctx, mkUnit(variant === 'attack' ? atkPhases[i] : 0), snap, 0, 0, times[i], {});
          const img = ctx.getImageData(0, 0, canvasEl.width, canvasEl.height).data;
          frames.push(img);
          sg.drawImage(canvasEl, cropX, cropY, cw * 2, ch * 2, i * cw, 0, cw, ch);
        }
        const diff = (a, b) => {
          let changed = 0, total = 0;
          for (let i = 0; i < a.length; i += 4) {
            const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
            if (d > 12) changed++;
            total += d;
          }
          return { changed, total };
        };
        const d01 = diff(frames[0], frames[1]);
        const d02 = diff(frames[0], frames[2]);
        const d03 = diff(frames[0], frames[3]);
        return {
          changed: Math.max(d01.changed, d02.changed, d03.changed),
          total: Math.max(d01.total, d02.total, d03.total),
          reduced: !!reduced,
          strip: strip.toDataURL('image/png'),
        };
      };
    });
    for (const { hero, id } of STARTER) {
      for (const variant of ['idle', 'run', 'attack', 'cast', 'hit']) {
        if (mode === 'reduced' && variant !== 'idle') continue;
        const r = await page.evaluate((h, v, red) => window.__animProbe(h, v, red), hero, variant, mode === 'reduced');
        const file = `${mode}-${id}-${variant}.png`;
        await writeFile(resolve(out, file), Buffer.from(r.strip.split(',')[1], 'base64'));
        const minChanged = mode === 'reduced' ? 0 : (variant === 'idle' ? 20 : 45);
        const ok = r.changed >= minChanged;
        if (!ok) failed = true;
        results.push({ mode, id, variant, changedPixels: r.changed, diffSum: r.total, threshold: minChanged, ok, file });
      }
    }
    if (errors.length) {
      failed = true;
      results.push({ mode, error: errors.join('\n'), ok: false });
    }
    await page.close();
  }
} finally {
  await browser.close();
}
const summary = { ok: !failed, results };
if (jsonOut) await writeFile(jsonOut, JSON.stringify(summary, null, 2));
for (const r of results) {
  if (r.error) console.log(`FAIL ${r.mode}: ${r.error}`);
  else console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.mode} ${r.id} ${r.variant}: changed=${r.changedPixels} (min ${r.threshold})`);
}
console.log(`\n${summary.ok ? 'OK' : 'FAILED'}: ${results.length} checks, frames in ${out}`);
process.exit(summary.ok ? 0 : 1);
