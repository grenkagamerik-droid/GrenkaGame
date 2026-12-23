// 5.6 «Что нового»: список изменений, парсер ответа SW и сверка с public/sw.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FALLBACK_RELEASE, parseRelease } from '../src/game/changelog.ts';

test('запасной список изменений корректный', () => {
  assert.match(FALLBACK_RELEASE.version, /^grenka-v\d+$/);
  assert.ok(FALLBACK_RELEASE.title.length > 0);
  assert.ok(FALLBACK_RELEASE.items.length >= 3 && FALLBACK_RELEASE.items.length <= 6);
  for (const item of FALLBACK_RELEASE.items) {
    assert.ok(item.length >= 20 && item.length <= 140, `длина пункта: ${item}`);
  }
  assert.equal(new Set(FALLBACK_RELEASE.items).size, FALLBACK_RELEASE.items.length);
});

test('parseRelease отбрасывает мусор и чистит список', () => {
  assert.equal(parseRelease(null), null);
  assert.equal(parseRelease('строка'), null);
  assert.equal(parseRelease({ items: ['a'] }), null);
  assert.equal(parseRelease({ version: 'v', items: [] }), null);
  assert.equal(parseRelease({ version: 'v', items: 'нет' }), null);
  const ok = parseRelease({ version: 'grenka-v9', title: '  ', items: [' раз ', '', 5, 'два'] });
  assert.deepEqual(ok, { version: 'grenka-v9', title: 'Обновление игры', items: [' раз ', 'два'] });
  const many = parseRelease({ version: 'v', items: Array.from({ length: 20 }, (_, i) => `п${i}`) });
  assert.equal(many?.items.length, 8);
});

test('копия в src/game/changelog.ts совпадает с public/sw.js', () => {
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  const ver = sw.match(/const CACHE_VERSION = '([^']+)'/)?.[1];
  assert.equal(ver, FALLBACK_RELEASE.version, 'CACHE_VERSION в sw.js должен совпадать с версией в changelog.ts');
  for (const item of FALLBACK_RELEASE.items) {
    assert.ok(sw.includes(item), `пункт отсутствует в RELEASE из sw.js: ${item}`);
  }
  assert.ok(sw.includes("type === 'get-release'"), 'sw.js должен отвечать на get-release');
});
