#!/usr/bin/env node
// Проверка фаз мирового босса (3.3) в живом движке: включаем флаг worldBoss
// в обычном бою, поднимаем суммарный dmgDealt союзников к порогам и смотрим,
// что фаза растёт, наёмники появляются, HUD-снимок отдаёт worldBossPhase.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const DIST = '/root/projects/GrenkaGame/dist';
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
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844 });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
await page.goto(target, { waitUntil: 'networkidle2', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
await sleep(2000);
await page.evaluate(() => {
  try {
    const s = JSON.parse(localStorage.getItem('astraea_save_v1') || '{}');
    s.battleView = 'side';
    localStorage.setItem('astraea_save_v1', JSON.stringify(s));
  } catch {}
});
await page.reload({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
await sleep(1700);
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
  const ok = await page.evaluate(() => !!window.__combatEngine);
  if (ok) break; await sleep(200);
}

const readState = () => page.evaluate(() => {
  const e = window.__combatEngine;
  const units = e.units || [];
  const adds = units.filter((u) => String(u.uid).startsWith('wb_add_'));
  const boss = units.find((u) => u.isBoss);
  return {
    phase: e.wbPhase,
    hudPhase: window.__lastHud ? window.__lastHud.worldBossPhase : null,
    units: units.length,
    adds: adds.map((a) => ({ uid: a.uid, id: a.id, nx: +a.nx.toFixed(2), ny: +a.ny.toFixed(2) })),
    shield: boss ? Math.round(boss.shield) : null,
    atk: boss ? boss.atk : null,
  };
});

// Готовим сцену: бой не должен закончиться (врагам — огромное HP), один враг
// помечен боссом (чтобы проверить щит и ярость), хуки HUD перехватываем.
await page.evaluate(() => {
  const e = window.__combatEngine;
  e.speed = 0.4;
  const orig = e.onHudUpdate;
  e.onHudUpdate = (s) => { window.__lastHud = s; if (orig) orig(s); };
  e.units.filter((u) => u.team === 'enemy').forEach((u, i) => {
    u.hp = 9e9; u.maxHp = 9e9;
    if (i === 0) u.isBoss = true;
  });
});
// Включаем флаг мирового босса и сразу поднимаем урон союзников к порогам.
const out = [];
const step = async (label, sum) => {
  await page.evaluate((v) => {
    const e = window.__combatEngine;
    e.worldBoss = true;
    const allies = e.units.filter((u) => u.team === 'ally');
    if (allies.length) {
      allies[0].dmgDealt = v;
      for (let i = 1; i < allies.length; i += 1) allies[i].dmgDealt = 0;
    }
    // Заставляем союзников ударить прямо сейчас — applyDamage вызовет проверку фаз.
    allies.forEach((u) => { u.atkCd = 0.01; });
  }, sum);
  await sleep(1700);
  out.push({ label, ...(await readState()) });
};
await step('0k', 0);
await step('70k', 70_000);
await step('150k', 150_000);
await step('230k', 230_000);
console.log(JSON.stringify({ out, errs: errs.slice(0, 3) }, null, 1));
await browser.close();
server.close();
