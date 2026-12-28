#!/usr/bin/env node
// Сканшоты живого боя: вход в бой, серия скриншотов + DOM-детект (баннер, счёт).
import process from 'node:process';
import puppeteer from 'puppeteer-core';

const CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const URL = process.argv[2] || 'https://grenkagamerik-droid.github.io/GrenkaGame/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.setViewport({ width: 420, height: 820 });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
await page.goto(URL, { waitUntil: 'networkidle2', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle2', timeout: 60000 });
await sleep(2500);
const clickByText = async (re, settle = 1200) => {
  const ok = await page.evaluate((src) => {
    const rx = new RegExp(src);
    const b = [...document.querySelectorAll('button')].find((x) => rx.test((x.innerText || '').trim()));
    if (!b) return false;
    b.click();
    return true;
  }, re);
  if (ok) await sleep(settle);
  return ok;
};
const a = await clickByText('^Старт', 1300);
const b = a && (await clickByText('НАЧАТЬ БОЙ', 1300));
if (b) await clickByText('Пропустить', 900);
const ready = await page
  .waitForFunction(() => !!document.querySelector('button[aria-label="Пауза"]'), { timeout: 20000 })
  .then(() => true)
  .catch(() => false);
console.log('entered:', a, b, ready);
const detected = [];
// Плотная серия: transient-эффекты (ghost-полоса, баннер «ПЕРВАЯ КРОВЬ», пульс ульты)
// живут ~1-2 с, шаг 3 с их мажет; 12 кадров раз в 1.2 с ловят начало боя целиком.
for (let i = 0; i < 12; i += 1) {
  await sleep(1200);
  const dom = await page.evaluate(() => {
    const t = document.body.innerText || '';
    const score = t.match(/\b\d+\s*:\s*\d+\b/);
    return { score: score ? score[0] : null, firstBlood: /ПЕРВАЯ КРОВЬ/i.test(t) };
  });
  detected.push({ i, ...dom });
  await page.screenshot({ path: `/root/screenshots/battle_shot_${i}.png` });
}
console.log(JSON.stringify(detected));
console.log('errors:', errs.length ? errs.slice(0, 3).join(' | ') : 'none');
await browser.close();