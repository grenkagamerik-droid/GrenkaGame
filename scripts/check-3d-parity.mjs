// Проверка 3D-паритета боя: эмблемы ролей, снаряды по виду, тап-выбор юнита.
// Запуск: npm run build && node scripts/check-3d-parity.mjs [--shots]
// Требует собранный dist с base '/' (как после локального npm run build).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const shots = process.argv.includes('--shots');
const shotDir = '/root/.hermes/cache/scratch';
const root = path.resolve('dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = path.resolve(root, '.' + rel);
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) f = path.join(root, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--window-size=420,820'] });
const page = await browser.newPage();
await page.setViewport({ width: 420, height: 820 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); };
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0', timeout: 60000 });
await sleep(2000);
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0' });
await sleep(2000);
const clickText = async (re) => {
  const ok = await page.evaluate((src) => {
    const rx = new RegExp(src);
    const b = [...document.querySelectorAll('button')].find((x) => rx.test((x.innerText || '').trim()));
    if (!b) return false;
    b.click();
    return true;
  }, re);
  await sleep(1300);
  return ok;
};
check(await clickText('^Старт'), 'кнопка «Старт» не найдена');
check(await clickText('НАЧАТЬ БОЙ'), 'кнопка «НАЧАТЬ БОЙ» не найдена');
await sleep(3000);

// 1. Тап-пик: клик в центр рамки юнита должен выделять именно его.
const dbg = await page.evaluate(() => {
  const a = window.__arena3d;
  return a ? { boxes: a.getUnitBoxes(), cw: a.canvasW, ch: a.canvasH } : null;
});
check(!!dbg && dbg.boxes.length >= 4, '3D-арена не отдала рамки юнитов (window.__arena3d)');
for (const b of dbg?.boxes || []) {
  const x = (b.x0 + b.x1) / 2;
  const y = (b.y0 + b.y1) / 2;
  await page.mouse.click(x, y);
  await sleep(350);
  const res = await page.evaluate((px, py) => {
    const hit = window.__arena3d?.pickUnit(px, py) ?? null;
    const e = window.__combatEngine;
    return { hit, focus: e ? e.focus?.uid ?? null : 'no-engine' };
  }, x, y);
  if (b.team === 'enemy') {
    // Тап по врагу ставит цель (если он не в замахе с прерыванием).
    check(res.hit === b.uid, `pickUnit по центру ${b.uid} вернул ${res.hit}`);
  } else {
    check(res.focus === null, `тап по союзнику ${b.uid} не сбросил фокус (${res.focus})`);
  }
  console.log('tap', b.uid, b.team, '→ pick:', res.hit, '| focus:', res.focus);
}

// 2. Снаряды: ждём кадр с летящими снарядами, проверяем вид и роли в состоянии.
const allowed = new Set(['arrow', 'orb', 'bolt', 'undefined']);
let proj = null;
for (let i = 0; i < 200 && !(proj && proj.n > 0); i++) {
  await sleep(80);
  proj = await page.evaluate(() => {
    const st = window.__combatEngine?.getRenderState?.();
    if (!st) return null;
    return { n: st.projs.length, kinds: st.projs.map((p) => p.kind ?? 'undefined'), roles: st.units.map((u) => u.role) };
  });
}
check(!!proj && proj.n > 0, 'не поймали кадр с летящими снарядами');
check((proj?.kinds || []).every((k) => allowed.has(k)), `неизвестный вид снаряда: ${JSON.stringify(proj?.kinds)}`);
check((proj?.roles || []).every((r) => !!r), 'в состоянии рендера есть юнит без role');
console.log('projs frame:', JSON.stringify(proj));

if (shots) {
  await page.screenshot({ path: `${shotDir}/check3d-battle.png` });
}
if (errs.length) fails.push(`ошибки консоли: ${JSON.stringify(errs.slice(0, 5))}`);
console.log(fails.length ? `FAIL (${fails.length}):\n - ${fails.join('\n - ')}` : 'OK: 3D-паритет боя проверен');
await browser.close();
server.close();
process.exit(fails.length ? 1 : 0);
