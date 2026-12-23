#!/usr/bin/env node
// Временный QA-скрипт: снимает ульт-катсцену. Открывает бой, жмёт «Ульта»,
// делает серию кадров с малым шагом (ловим flash/портрет/название).
// Запуск: node scripts/tmp-ult.mjs [--out=prefix] [--n=10] [--step=110]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import puppeteer from 'puppeteer-core';

const argv = process.argv.slice(2);
const strArg = (n, d) => { const h = argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const OUT = strArg('out', '/root/.hermes/cache/scratch/anim/ult');
const N = Number(strArg('n', '10'));
const STEP = Number(strArg('step', '110'));
const DIST = '/root/projects/GrenkaGame/dist';
const CHROME = '/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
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
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844 });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
await page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
await sleep(1800);
const clickByText = async (src, settle = 1200) => {
  const ok = await page.evaluate((s) => {
    const rx = new RegExp(s);
    const b = [...document.querySelectorAll('button')].find((x) => rx.test((x.innerText || '').trim()));
    if (!b) return false; b.click(); return true;
  }, src);
  if (ok) await sleep(settle);
  return ok;
};
await clickByText('^Старт');
await clickByText('НАЧАТЬ БОЙ');
for (let i = 0; i < 60; i += 1) {
  const ok = await page.evaluate(() => !!document.querySelector('button[aria-label="Режим боя"]'));
  if (ok) break; await sleep(200);
}
await sleep(600);
// ставим паузу и запускаем ульту из движка (авто-бой выключен по умолчанию)
await page.evaluate(() => { window.__combatEngine?.setPaused?.(true); });
const before = await page.evaluate(() => {
  const e = window.__combatEngine;
  const cards = [...document.querySelectorAll('button')].map((b) => (b.innerText || '').trim()).filter((t) => /Ульта/.test(t));
  return { ultButtons: cards.slice(0, 3), hasEngine: Boolean(e) };
});
const castRet = await page.evaluate(() => { const e = window.__combatEngine; if (!e) return 'no-engine'; e.setPaused?.(false); if (typeof e.triggerUltByIndex === 'function') { e.triggerUltByIndex(0); return 'triggerUltByIndex'; } return e.castAllReadyUlts?.() ?? 'no-fn'; });
console.log('castReturn', castRet);
const shots = [];
for (let i = 0; i < N; i += 1) {
  await page.screenshot({ path: `${OUT}-${String(i).padStart(2, '0')}.png` });
  const st = await page.evaluate(() => {
    const el = document.querySelector('.ult-cutin');
    return {
      cut: el ? { name: el.querySelector('.ult-name')?.textContent?.trim() || '', img: Boolean(el.querySelector('img')) } : null,
      hasFlash: Boolean(document.querySelector('.ult-flash')),
    };
  });
  shots.push(st);
  await sleep(STEP);
}
console.log(JSON.stringify({ before, shots, errs: errs.slice(0, 5) }, null, 1));
await browser.close();
server.close();
