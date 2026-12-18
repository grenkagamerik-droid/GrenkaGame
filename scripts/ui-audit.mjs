#!/usr/bin/env node
// DOM-аудит интерфейса: ищет обрезанные подписи, горизонтальный оверфлоу,
// вылезающие за экран элементы и слишком мелкие кнопки на основных экранах.
//
// Запуск:  node scripts/ui-audit.mjs [url] [--width=420] [--height=820]
// Chrome:  CHROME_PATH=/path/to/chrome (по умолчанию — кэш, см. ниже)
//
// Зачем: визуальную оценку делает человек, но геометрию текста и кнопок
// можно проверить объективно — getBoundingClientRect + scrollWidth честнее
// глаза и ловят регрессию после каждой правки вёрстки.
import puppeteer from 'puppeteer-core';

const DEFAULT_CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const url = process.argv.find((a) => /^https?:\/\//.test(a)) || 'https://grenkagamerik-droid.github.io/GrenkaGame/';
const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? Number(hit.split('=')[1]) : fallback;
};
const WIDTH = arg('width', 420);
const HEIGHT = arg('height', 820);

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || DEFAULT_CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.setViewport({ width: WIDTH, height: HEIGHT });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });

await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle2' });
await new Promise((r) => setTimeout(r, 2500));

const click = async (fn, a) => { await page.evaluate(fn, a); await new Promise((r) => setTimeout(r, 1100)); };

async function audit(label) {
  const res = await page.evaluate(() => {
    const vw = window.innerWidth;
    const docOverflow = document.documentElement.scrollWidth - vw;
    const clipped = [];
    const tiny = [];
    const offscreen = [];
    for (const el of document.querySelectorAll('button, span, div, p')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const text = (el.textContent || '').trim();
      // Элемент внутри горизонтально прокручиваемого контейнера — обрезка
      // ожидаемая, это не ошибка.
      let scrollableAncestor = null;
      for (let p = el.parentElement; p; p = p.parentElement) {
        const ps = getComputedStyle(p);
        if ((ps.overflowX === 'auto' || ps.overflowX === 'scroll' || ps.overflowX === 'hidden') && p.scrollWidth > p.clientWidth + 2) {
          scrollableAncestor = p;
          break;
        }
      }
      const leaf = el.children.length === 0;
      if (!scrollableAncestor && leaf && text && (r.right > vw + 1.5 || r.left < -1.5)) {
        offscreen.push(`${el.tagName} "${text.slice(0, 24)}" L=${r.left.toFixed(0)} R=${r.right.toFixed(0)}`);
      }
      if (!scrollableAncestor && leaf && text && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== 'visible') {
        clipped.push(`${el.tagName} "${text.slice(0, 28)}" needs=${el.scrollWidth} has=${el.clientWidth}`);
      }
      if (el.tagName === 'BUTTON' && !el.getAttribute('aria-label') && text && (r.height < 32 || r.width < 28)) {
        tiny.push(`${r.width.toFixed(0)}x${r.height.toFixed(0)} "${text.slice(0, 24)}"`);
      }
    }
    return {
      overflow: docOverflow,
      clipped: [...new Set(clipped)].slice(0, 8),
      offscreen: [...new Set(offscreen)].slice(0, 6),
      tiny: [...new Set(tiny)].slice(0, 8),
    };
  });
  const clean = res.overflow <= 0 && res.clipped.length === 0 && res.offscreen.length === 0;
  console.log(`${clean ? 'OK  ' : 'FAIL'} ${label}`, JSON.stringify(res));
  return clean;
}

const results = [];
results.push(await audit('map'));
await click(() => { const b = [...document.querySelectorAll('button')].find((x) => /^Старт/.test((x.innerText || '').trim())); b && b.click(); });
results.push(await audit('prebattle'));
await click(() => { const b = document.querySelector('button[aria-label="Закрыть расстановку"]'); b && b.click(); });
for (const [label, re] of [['city', /Город/], ['suburb', /^!? ?Пригород/], ['heroes', /Герои/], ['codex', /Кодекс/]]) {
  await click((src) => {
    const rx = new RegExp(src);
    const b = [...document.querySelectorAll('button')].find((x) => rx.test((x.innerText || '').trim()));
    b && b.click();
  }, re.source);
  results.push(await audit(label));
}
console.log('ERRORS', JSON.stringify(errs.slice(0, 8)));
await browser.close();
process.exitCode = results.every(Boolean) && errs.length === 0 ? 0 : 1;
