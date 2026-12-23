#!/usr/bin/env node
// 5.5 Свайп вниз: тач-эмуляция через CDP Input.dispatchTouchEvent.
// 1) свайп за шапку настроек закрывает модалку; 2) свайп из середины содержимого — нет;
// 3) карточка «Совет дня» тоже закрывается свайпом; 4) короткий/горизонтальный жест не закрывает.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const DIST = '/root/projects/GrenkaGame/dist';
const CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const root = path.resolve(DIST);
const server = http.createServer((req, res) => {
  let rel; try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { rel = '/'; }
  let fp = path.join(root, rel === '/' ? 'index.html' : rel);
  if (!fp.startsWith(root) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(root, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const page = await b.newPage();
await page.setViewport({ width: 390, height: 844, hasTouch: true, isMobile: true });
const cdp = await page.createCDPSession();
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });

const swipe = async (x, y, dy, steps = 6, ms = 140, dx = 0) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= steps; i++) {
    await sleep(ms / steps);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(500);
};
const dialogOpen = () => page.evaluate(() => !!document.querySelector('[role="dialog"]'));
const panelRect = () => page.evaluate(() => {
  const p = document.querySelector('[role="dialog"] [data-swipe-close]');
  if (!p) return null;
  const r = p.getBoundingClientRect();
  return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), mode: p.getAttribute('data-swipe-close') };
});

await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(2400);
await page.evaluate(() => { const x = document.querySelector('button[aria-label="Пропустить обучение"]'); if (x) x.click(); });
await sleep(400);
const out = {};
const openSettings = async () => {
  await page.evaluate(() => { const x = document.querySelector('button[aria-label="Настройки и сохранения"]'); if (x) x.click(); });
  await sleep(700);
};

// 1) свайп за шапку закрывает
await openSettings();
out.rect1 = await panelRect();
if (out.rect1) await swipe(out.rect1.x + out.rect1.w / 2, out.rect1.y + 28, 130);
out.afterHeaderSwipe = await dialogOpen();

// 2) свайп из середины содержимого НЕ закрывает
await openSettings();
out.rect2 = await panelRect();
if (out.rect2) await swipe(out.rect2.x + out.rect2.w / 2, out.rect2.y + Math.min(420, out.rect2.h - 80), 150);
out.afterBodySwipe = await dialogOpen();

// 3) короткий медленный свайп за шапку НЕ закрывает (40 px, 600 мс)
if (out.rect2) await swipe(out.rect2.x + out.rect2.w / 2, out.rect2.y + 28, 40, 6, 600);
out.afterShortSwipe = await dialogOpen();

// 4) быстрый рывок 44 px за 60 мс закрывает
if (out.rect2) await swipe(out.rect2.x + out.rect2.w / 2, out.rect2.y + 28, 70, 2, 4);
out.afterFlick = await dialogOpen();

// 5) карточка «Совет дня» — свайп за шапку
await page.evaluate(() => { const x = document.querySelector('button[aria-label="Совет дня"]'); if (x) x.click(); });
await sleep(600);
out.tipOpened = await dialogOpen();
out.tipRect = await page.evaluate(() => { const p = document.querySelector('[role="dialog"][aria-label="Совет дня"] > div'); if (!p) return null; const r = p.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; });
if (out.tipRect) await swipe(out.tipRect.x + out.tipRect.w / 2, out.tipRect.y + 30, 120);
out.tipAfterSwipe = await dialogOpen();

console.log(JSON.stringify({ ...out, errs: errs.slice(0, 4) }, null, 1));
await b.close();
server.close();
