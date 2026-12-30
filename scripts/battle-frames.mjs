// Fixed-seed review frames of the local arena document. Run after a build:
// node scripts/battle-frames.mjs dist /tmp/frames [390] [reduce]
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const [root = 'dist', out = 'frames', only, motion] = process.argv.slice(2);
const sizes = [[360, 640], [390, 844], [420, 820], [430, 932]];
await mkdir(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'],
});
try {
  for (const [width, height] of sizes) {
    if (only && Number(only) !== width) continue;
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({ width, height, isMobile: true, hasTouch: true });
    if (motion === 'reduce') await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: motion }]);
    // Drive the existing WASM stepper explicitly between stills.
    await page.evaluateOnNewDocument(() => { window.requestAnimationFrame = () => 0; });
    await page.goto(pathToFileURL(resolve(root, 'blood-battle.html')).href);
    await page.waitForFunction(() => window.BLOODIFY?.state.booted, { polling: 100 });
    await page.evaluate(async () => {
      const B = window.BLOODIFY;
      for (const id of Object.keys(ART.heroes)) ensureArt(id);
      await Promise.all(Object.values(artImg).map(im => im.decode()));
      window.start = (stage, squad = [0, 1, 2, 3, 4], difficulty = 0, mode = 0) => {
        Object.assign(B.state, { squad, stage, difficulty, mode });
        B.startBattle({ seed: 424242, auto: false });
      };
      window.until = test => {
        for (let i = 0; i < 1400; i++) {
          const s = B.advance(0.05);
          if (test(s)) return s;
          if (s.phase !== 1) break;
        }
        throw Error(`Missing event: ${test}`);
      };
    });
    async function shot(name) {
      await page.evaluate(async () => {
        const s = BLOODIFY.snapshot();
        S.lastSnap = s;
        updateHud(s);
        if (s.cutinHero >= 0) {
          getArtHd(HEROES[s.cutinHero].id);
          await Promise.all(Object.values(artHdImg).map(im => im.decode()));
        }
        renderScene(s);
        await document.fonts.ready;
      });
      await page.screenshot({ path: resolve(out, `${width}-${name}.png`) });
    }
    await page.evaluate(() => { start(1); BLOODIFY.advance(1.2); });
    await shot('start');
    await page.evaluate(() => {
      const B = window.BLOODIFY;
      const cards = Array.from(document.querySelectorAll('.ult-card'), c => c.getBoundingClientRect());
      if (cards.length !== 5 || cards.some((r,i) => r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth || (i && cards[i-1].right > r.left))) throw Error('Card bounds');
      B.openPause();
      if (!B.state.paused || B.castAllyUltByHero(0)) throw Error('Pause');
      B.closePause();
      for (const speed of [2,4,1]) {
        B.setSpeed(speed);
        if ($('speed-btn').textContent !== `×${speed}`) throw Error('Speed');
      }
    });
    await page.evaluate(() => { BLOODIFY.advance(1.2); });
    await shot('combat');
    await page.evaluate(() => { until(s => s.units.some(u => !u.team && u.alive && u.energy >= 99.5 && u.stun <= 0 && u.poly <= 0)); });
    await shot('ready');
    await page.evaluate(() => {
      document.querySelector('.ult-card.ready').click();
      until(s => s.cutinHero >= 0 && s.cutinT > 0.22);
    });
    await shot('ult');
    for (const [stage, name] of [[4, 'guardian'], [8, 'tide'], [12, 'owl']]) {
      await page.evaluate(stage => { start(stage); until(s => s.bossCast > 1 && s.bossCast < 2.4); }, stage);
      await shot(name);
      await page.evaluate(stage => {
        const B = window.BLOODIFY;
        B.setSpeed(4);
        if ($('speed-btn').textContent !== '×2' || B.state.speed !== 4) throw Error('Boss speed');
        B.setSpeed(1);
        const tel = $('boss-telegraph');
        if ((tel.role === 'button') !== (stage === 4) || !$('notice').classList.contains('hidden')) throw Error('Warning priority');
        if (stage === 4 && tel.getBoundingClientRect().height < 44) throw Error('Interrupt area');
        if (stage === 8 && !S.lastSnap.units.some(u => !u.team && u.alive && S.spawnColumns[u.idx] === S.lastSnap.bossLane)) throw Error('Lane');
      }, stage);
      if (stage === 4) {
        await page.evaluate(() => {
          document.getElementById('boss-telegraph').click();
          if (!BLOODIFY.advance(0.1).interrupts) throw Error('Interrupt missed');
        });
        await shot('interrupt');
      }
    }
    await page.evaluate(() => {
      for (const mode of [2,3,4]) {
        start(1, undefined, 0, mode);
        const s = until(s => s.bossCast > 0);
        S.lastSnap = s;
        updateHud(s);
        if (mode === 4 && !$('boss-telegraph').textContent.includes('без связи')) throw Error('Solo owl');
        for (const quality of [0.35,0.6,1]) {
          setFxQuality(quality);
          renderScene(s);
          if (CAM.reduced !== matchMedia('(prefers-reduced-motion: reduce)').matches || !Number.isFinite(CAM.zoom)) throw Error('Camera');
        }
      }
    });
    await page.evaluate(() => { start(24, [1], 2); until(s => s.allyDeaths > 0); });
    await shot('death');
    await page.evaluate(() => { showResult(until(s => s.phase === 3)); });
    await shot('loss');
    await page.evaluate(() => { start(1); BLOODIFY.setAuto(true); showResult(until(s => s.phase === 2)); });
    await shot('win');
    if (errors.length) throw new Error(errors.join('\n'));
    console.log(`${width}×${height}: captured`);
    await page.close();
  }
} finally {
  await browser.close();
}
