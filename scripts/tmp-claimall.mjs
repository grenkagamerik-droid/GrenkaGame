#!/usr/bin/env node
// Живая проверка 4.3 «Забрать всё»: кнопка «Собрать» с бейджем на хабе, клик → награды, бейдж исчез.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const DIST = '/root/projects/GrenkaGame/dist';
const OUT = '/root/.hermes/cache/scratch/claimall';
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
const run = async (w, h, tag) => {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h });
  page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
  await page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
  await sleep(2600);
  const res = { tag };
  const grab = () => page.evaluate(() => {
    const b = document.querySelector('button[aria-label^="Забрать всё"]');
    const header = document.querySelector('header');
    const txt = (header?.innerText || '').replace(/\s+/g, ' ').trim();
    return { label: b ? b.getAttribute('aria-label') : null, header: txt.slice(0, 120) };
  });
  res.before = await grab();
  await page.screenshot({ path: `${OUT}-${tag}-before.png` });
  if (res.before.label) {
    await page.evaluate(() => document.querySelector('button[aria-label^="Забрать всё"]')?.click());
    await sleep(900);
    res.after = await grab();
    res.toast = await page.evaluate(() => {
      const els = [...document.querySelectorAll('div,span')].filter((e) => /Собрано наград/.test(e.textContent || '') && e.children.length === 0);
      return els.length ? els[els.length - 1].textContent.trim().slice(0, 200) : null;
    });
    await page.screenshot({ path: `${OUT}-${tag}-after.png` });
  }
  await page.close();
  return res;
};
const out = [await run(390, 844, 'm'), await run(1280, 860, 'd')];
console.log(JSON.stringify({ out, errs: errs.slice(0, 4) }, null, 1));
await browser.close();
server.close();
