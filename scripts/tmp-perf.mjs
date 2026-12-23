#!/usr/bin/env node
// 6.2 Замер: отклик списка героев на переключение фракционных фильтров (avg/median/max мс до отрисовки).
// Запуск: node scripts/tmp-perf.mjs [distDir]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const DIST = process.argv[2] || '/root/projects/GrenkaGame/dist';
const CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const root = path.resolve(DIST);
const server = http.createServer((req, res) => {
  let rel; try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { rel = '/'; }
  let fp = path.join(root, rel === '/' ? 'index.html' : rel);
  if (!fp.startsWith(root) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(root, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const page = await b.newPage();
await page.setViewport({ width: 390, height: 844 });
await page.goto(base + '/?debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await sleep(1800);
const click = async (re) => page.evaluate((src) => {
  const rx = new RegExp(src, 'i');
  for (const el of document.querySelectorAll('button')) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || el.disabled) continue;
    if (!rx.test((el.textContent || '').trim())) continue;
    el.scrollIntoView({ block: 'center' });
    el.click();
    return (el.textContent || '').trim().slice(0, 40);
  }
  return null;
}, re.source);
await click(/Пропустить обучение/);
await sleep(500);
await click(/Сид сейва/);
await sleep(800);
const nav = await click(/Герои/);
await sleep(1200);
const info = await page.evaluate(() => ({
  nav: document.body.innerText.includes('Герои'),
  filters: [...document.querySelectorAll('button')].map((x) => (x.textContent || '').trim()).filter((t) => ['Свет', 'Техно', 'Стихии', 'Тьма', 'Порядок', 'Хаос', 'Все'].includes(t)),
  cards: document.querySelectorAll('img[src^="data:image"]').length,
  btns: [...document.querySelectorAll('button')].map((x) => (x.textContent || '').trim()).filter(Boolean).slice(0, 40),
}));
await page.screenshot({ path: '/root/.hermes/cache/scratch/perf-heroes.png' });
const seq = ['Свет', 'Техно', 'Стих.', 'Тьма', 'Поряд.', 'Хаос', 'ALL'];
const res = await page.evaluate(async (seqArr) => {
  const findBtn = (t) => [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === t);
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const times = [];
  for (let k = 0; k < 28; k++) {
    const t = seqArr[k % seqArr.length];
    const btn = findBtn(t);
    if (!btn) continue;
    const t0 = performance.now();
    btn.click();
    await frame();
    times.push(performance.now() - t0);
    if (k < 4) times.pop(); // прогрев
  }
  const sorted = [...times].sort((a, b) => a - b);
  const avg = times.reduce((a, b) => a + b, 0) / Math.max(1, times.length);
  if (!times.length) return { n: 0 };
  return { n: times.length, avg: +avg.toFixed(2), p50: +sorted[Math.floor(sorted.length * 0.5)].toFixed(2), p95: +sorted[Math.floor(sorted.length * 0.95)].toFixed(2), max: +Math.max(...times).toFixed(2) };
}, seq);
console.log(JSON.stringify({ dist: DIST, nav, info, res }));
await b.close();
server.close();
