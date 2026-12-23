#!/usr/bin/env node
// 5.2 Код сохранения: «Получить код» → копирование → битый код даёт ошибку →
// на изменённом сейве импорт по коду возвращает исходный этап через подтверждение.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const DIST = '/root/projects/GrenkaGame/dist';
const OUT = '/root/.hermes/cache/scratch/savecode';
const CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
const root = path.resolve(DIST);
const server = http.createServer((req, res) => {
  let rel; try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { rel = '/'; }
  let fp = path.join(root, rel === '/' ? 'index.html' : rel);
  if (!fp.startsWith(root) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(root, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const target = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const errs = [];
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844 });
page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
const boot = async () => { await page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 }); await sleep(2400); };
const setTextarea = (sel, val) => page.evaluate(({ sel, val }) => {
  const el = document.querySelector(sel);
  if (!el) return false;
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  set.call(el, val);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}, { sel, val });
const clickText = (rx) => page.evaluate((src) => {
  const r = new RegExp(src);
  const b = [...document.querySelectorAll('button')].find((x) => r.test((x.textContent || '').trim()) && x.getBoundingClientRect().width > 0);
  if (!b) return false; b.click(); return true;
}, rx.source);
const openSettings = async () => {
  await page.evaluate(() => { const b = document.querySelector('button[aria-label="Настройки и сохранения"]'); if (b) b.click(); });
  await sleep(700);
};
const out = {};
await boot();
await page.evaluate(() => { const b = document.querySelector('button[aria-label="Пропустить обучение"]'); if (b) b.click(); });
await sleep(400);
out.stageBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('astraea_save_v1') || '{}').stage);
await openSettings();
out.openSettings = await clickText(/^Получить код$/);
await sleep(900);
out.codeInfo = await page.evaluate(() => {
  const ta = document.querySelector('#save-code-out');
  if (!ta) return null;
  const r = ta.getBoundingClientRect();
  return { len: ta.value.length, head: ta.value.slice(0, 14), box: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } };
});
out.code = await page.evaluate(() => (document.querySelector('#save-code-out') || {}).value || '');
await clickText(/^Копировать$/);
await sleep(350);
out.copyLabel = await page.evaluate(() => ([...document.querySelectorAll('button')].map((b) => (b.textContent || '').trim()).find((t) => /Скопировано/.test(t)) || null));
// битый код
await setTextarea('#save-code-in', 'ZEMLI1.Z.xxxx!!');
await sleep(200);
await clickText(/^Проверить код$/);
await sleep(600);
out.badCodeAlert = await page.evaluate(() => { const a = document.querySelector('[role="alert"]'); return a ? a.textContent : null; });
// скриншот блока
await page.evaluate(() => { const ta = document.querySelector('#save-code-out'); if (ta) ta.scrollIntoView({ block: 'center' }); });
await sleep(350);
await page.screenshot({ path: `${OUT}-m.png` });
// ломаем этап и перезагружаем
await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('astraea_save_v1') || '{}'); p.stage = 9; localStorage.setItem('astraea_save_v1', JSON.stringify(p)); });
await boot();
out.stageAfterHack = await page.evaluate(() => JSON.parse(localStorage.getItem('astraea_save_v1') || '{}').stage);
await openSettings();
await setTextarea('#save-code-in', out.code);
await sleep(250);
await clickText(/^Проверить код$/);
await sleep(800);
out.confirmText = await page.evaluate(() => {
  const el = [...document.querySelectorAll('div')].find((d) => /Заменить текущий прогресс/.test(d.textContent || '') && d.children.length <= 5);
  return el ? el.textContent.slice(0, 180) : null;
});
out.replaceClicked = await clickText(/^Заменить$/);
await sleep(900);
out.stageAfterImport = await page.evaluate(() => JSON.parse(localStorage.getItem('astraea_save_v1') || '{}').stage);
console.log(JSON.stringify({ ...out, code: out.code ? `${out.code.length} симв.` : '', errs: errs.slice(0, 4) }, null, 1));
await browser.close();
server.close();
