// Кэш боевой арены в service worker: blood-battle.html — отдельный документ
// внутри iframe, его навигация не должна перетирать index.html оболочки.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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
