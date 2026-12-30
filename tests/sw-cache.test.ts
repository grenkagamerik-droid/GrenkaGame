// Кэш боевой арены в service worker: blood-battle.html — отдельный документ
// внутри iframe, его навигация не должна перетирать index.html оболочки.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

test('SW: blood-battle.html в предзагрузке и отдельной ветке кэша', () => {
  assert.match(sw, /'\.\/blood-battle\.html'/, 'blood-battle.html должен быть в PRECACHE');
  assert.match(sw, /const isBattlePage = \(url\) => \/\\\/blood-battle\\\.html\$\/\.test\(url\.pathname\)/);
  const battleBranch = sw.indexOf('if (isBattlePage(url))');
  const navigateBranch = sw.indexOf("if (req.mode === 'navigate')");
  assert.ok(battleBranch > 0 && navigateBranch > battleBranch, 'ветка арены должна идти до навигации');
  assert.match(sw, /caches\.match\('\.\/blood-battle\.html'\)/, 'офлайн-фолбэк для арены');
});

test('SW: навигация оболочки кладёт в кэш только index.html', () => {
  assert.match(sw, /const isShell =/);
  assert.match(sw, /if \(isShell && res && res\.status === 200\)/);
});

test('SW: версионированный арт арены (.webp) идёт через cache-first', () => {
  assert.match(sw, /blood-art\//, 'в sw.js должна быть отмечена версионированная папка арта');
  assert.match(sw, /const isAsset =[\s\S]*webp\|png/, 'webp должен попадать в isAsset (cache-first)');
});


test('бандл арены: HTML лёгкий, арт вынесен в версионированные файлы', () => {
  const url = new URL('../public/blood-battle.html', import.meta.url);
  const html = readFileSync(url, 'utf8');
  assert.ok(Buffer.byteLength(html) < 1024 * 1024, 'blood-battle.html должен быть меньше 1 МБ');
  assert.doesNotMatch(html, /data:image\/webp;base64,/, 'webp-арт не должен инлайниться в battle.html');
  const m = html.match(/window\.__HERO_ART__=(\{.*?\});/);
  assert.ok(m, 'в battle.html должен быть window.__HERO_ART__');
  const art = JSON.parse(m[1]);
  assert.match(art.base, /^blood-art\/[0-9a-f]{10}\/$/);
  for (const group of ['heroes', 'portraits', 'heroesHd']) {
    const ids = Object.keys(art[group]);
    assert.equal(ids.length, 24, `в ${group} должно быть 24 файла`);
    for (const id of ids) {
      const rel = art[group][id];
      assert.ok(rel.startsWith(art.base + group + '/'), `путь ${rel} должен лежать в ${art.base}${group}/`);
      assert.ok(existsSync(new URL('../public/' + rel, import.meta.url)), `нет файла public/${rel}`);
    }
  }
});
