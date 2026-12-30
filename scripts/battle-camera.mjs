#!/usr/bin/env node
// V07: проверка кинематографичной камеры и звукового микса Blood-арены.
// Запуск после сборки: node scripts/battle-camera.mjs --dist=dist [--json]
// Проверяет: наезд камеры на кат-ин ульты относительно fit-all, возврат к
// общему кадру, отключение фокуса при reduced-motion, а также независимость
// шин SFX/музыки и передачу настроек оболочки.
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
  const run = async (mode) => {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    if (mode === 'reduced') await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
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
      for (let i = 0; i < 20; i += 1) step();
      let cast = false;
      for (let i = 0; i < 800; i += 1) {
        const s = step();
        if (s.phase !== 1) break;
        const ready = s.units.find((u) => u.team < 0.5 && u.alive > 0.5 && u.energy >= 99.5 && u.stun <= 0 && u.poly <= 0);
        if (ready) {
          cast = !!B.castUlt(ready.idx);
          if (cast) break;
        }
      }
      let maxZoom = 0, maxFocus = 0, maxFit = 0, sawCutin = false;
      for (let i = 0; i < 30; i += 1) {
        const s = step(0.025);
        if (s.cutinHero >= 0) sawCutin = true;
        if (CAM.zoom > maxZoom) maxZoom = CAM.zoom;
        if (CAM.focus > maxFocus) maxFocus = CAM.focus;
        if (CAM.fitZoom > maxFit) maxFit = CAM.fitZoom;
      }
      for (let i = 0; i < 160; i += 1) step(0.05);
      const settled = { zoom: CAM.zoom, fit: CAM.fitZoom, focus: CAM.focus };
      return {
        cast, sawCutin, maxZoom, maxFocus, maxFit,
        ratio: maxZoom / (maxFit || 1),
        settled,
        reduced: CAM.reduced,
        zoomCap: CAM_ZOOM_MAX,
      };
    });
    await page.close();
    return { ...result, errors };
  };

  const normal = await run('normal');
  record('camera-cutin-focus', normal.cast && normal.sawCutin && normal.maxFocus > 0.9
    && normal.ratio > 1.12 && normal.maxZoom <= normal.zoomCap + 0.001,
  'кат-ин ульты приближает камеру сильнее общего кадра', {
    ratio: +normal.ratio.toFixed(3), maxZoom: +normal.maxZoom.toFixed(3),
    maxFit: +normal.maxFit.toFixed(3), cap: normal.zoomCap,
  });
  record('camera-return', normal.settled.focus === 0
    && normal.settled.zoom <= normal.settled.fit + 0.05,
  'после кат-ина камера возвращается к общему кадру', {
    zoom: +normal.settled.zoom.toFixed(3), fit: +normal.settled.fit.toFixed(3),
  });

  const reduced = await run('reduced');
  record('camera-reduced-motion', reduced.reduced && reduced.maxFocus === 0
    && reduced.maxZoom <= reduced.maxFit + 0.002,
  'reduced-motion отключает фокусный наезд камеры', {
    ratio: +reduced.ratio.toFixed(3), maxZoom: +reduced.maxZoom.toFixed(3), maxFit: +reduced.maxFit.toFixed(3),
  });

  // Аудио: микс оболочки и панорама SFX проверяются на живом WASM.
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => { window.requestAnimationFrame = () => 0; });
  await page.goto(pathToFileURL(resolve(root, 'blood-battle.html')).href);
  await page.waitForFunction(() => window.BLOODIFY?.state.booted, { polling: 100 });
  const audio = await page.evaluate(() => {
    const B = window.BLOODIFY;
    const render = (frames = 4096) => {
      const ptr = B.wasm.blood_alloc(frames * 2 * 4, 4);
      B.wasm.arena_audio(B.handle, ptr, frames * 2, frames, 48000);
      return new Float32Array(B.wasm.memory.buffer, ptr, frames * 2);
    };
    const stats = (arr) => {
      let peak = 0, stereo = 0;
      for (let i = 0; i < arr.length; i += 2) {
        peak = Math.max(peak, Math.abs(arr[i]), Math.abs(arr[i + 1]));
        stereo += Math.abs(arr[i] - arr[i + 1]);
      }
      return { peak, stereo };
    };
    B.setAudioMix({ sfxVolume: 0.5, musicEnabled: false, muted: false });
    const mixMusicOff = B.audioMix();
    B.startBattle({ seed: 424242, auto: true, mode: 0 });
    for (let i = 0; i < 60; i += 1) B.advance(1 / 60);
    const musicOff = stats(render());
    B.setAudioMix({ sfxVolume: 1, musicEnabled: true, muted: false });
    const mixBoth = B.audioMix();
    const both = stats(render());
    B.setAudioMix({ sfxVolume: 1, musicEnabled: true, muted: true });
    const mixMuted = B.audioMix();
    const muted = stats(render());
    return { mixMusicOff, musicOff, mixBoth, both, mixMuted, muted };
  });
  await page.close();
  record('audio-shell-mix', audio.mixMusicOff.music === 0 && audio.mixMusicOff.sfx === 0.5
    && audio.mixBoth.music > 0 && audio.mixBoth.sfx === 1 && audio.mixMuted.sfx === 0 && audio.mixMuted.music === 0,
  'настройки оболочки раздельно управляют SFX и музыкой', {
    musicOff: audio.mixMusicOff, both: audio.mixBoth, muted: audio.mixMuted,
  });
  record('audio-live-silence', audio.muted.peak === 0, 'mute оболочки глушит оба канала', { peak: audio.muted.peak });
  record('audio-live-stereo', audio.both.stereo > 0 && audio.both.peak > 0.005, 'живой бой даёт стереофонический звук', {
    peak: +audio.both.peak.toFixed(4), stereo: +audio.both.stereo.toFixed(4),
  });
  record('no-errors', normal.errors.length === 0 && reduced.errors.length === 0, 'нет pageerror', {
    normal: normal.errors.slice(0, 2), reduced: reduced.errors.slice(0, 2),
  });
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
