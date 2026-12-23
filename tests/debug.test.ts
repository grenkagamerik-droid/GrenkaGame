// 6.6 Debug-оверлей: чистые помощники (?debug=1, FPS, сид сейва).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultProgress } from '../src/game/data.ts';
import { debugSeedProgress, fpsFromFrames, isDebugEnabled } from '../src/game/debug.ts';

test('isDebugEnabled: только ?debug=1', () => {
  assert.equal(isDebugEnabled('?debug=1'), true);
  assert.equal(isDebugEnabled('?foo=2&debug=1'), true);
  assert.equal(isDebugEnabled(''), false);
  assert.equal(isDebugEnabled('?debug=0'), false);
  assert.equal(isDebugEnabled('?debug'), false);
  assert.equal(isDebugEnabled('?debug=true'), false);
  assert.equal(isDebugEnabled('?mydebug=1'), false);
});

test('fpsFromFrames: считает и не падает на мусоре', () => {
  assert.equal(fpsFromFrames(30, 500), 60);
  assert.equal(fpsFromFrames(60, 1000), 60);
  assert.equal(fpsFromFrames(25, 1000), 25);
  assert.equal(fpsFromFrames(1, 16.7), 60);
  assert.equal(fpsFromFrames(0, 500), 0);
  assert.equal(fpsFromFrames(30, 0), 0);
  assert.equal(fpsFromFrames(30, -5), 0);
  assert.equal(fpsFromFrames(NaN, 500), 0);
  assert.equal(fpsFromFrames(30, NaN), 0);
});

test('debugSeedProgress: детерминирован и усиливает сейв', () => {
  const base = createDefaultProgress();
  const a = debugSeedProgress(base);
  const b = debugSeedProgress(base);
  assert.deepEqual(a, b);
  assert.equal(a.gold, base.gold + 500_000);
  assert.equal(a.diamonds, base.diamonds + 20_000);
  assert.equal(a.scrolls, (base.scrolls ?? 0) + 30);
  assert.ok(a.stage >= 21);
  assert.ok((a.towerFloor ?? 0) >= 30);
  assert.equal(a.tutorialStep, 4);
  for (const id of Object.keys(base.owned) as Array<keyof typeof base.owned>) {
    const h = a.owned[id];
    assert.equal(h.unlocked, true, `${id} должен быть открыт`);
    assert.ok(h.level >= 60, `${id}: уровень ${h.level}`);
    assert.ok(h.stars >= 5, `${id}: звёзды ${h.stars}`);
    assert.ok((h.shards ?? 0) >= 200, `${id}: осколки ${h.shards}`);
    assert.ok((h.awakened ?? 0) >= 1, `${id}: пробуждение ${h.awakened}`);
  }
  // исходный сейв не мутирован
  assert.equal(base.gold, createDefaultProgress().gold);
  assert.equal(base.owned.bramor.level, createDefaultProgress().owned.bramor.level);
});

test('debugSeedProgress: не понижает уже прокачанных героев и стадию', () => {
  const base = createDefaultProgress();
  base.stage = 40;
  base.owned.bramor.level = 99;
  base.owned.bramor.stars = 9;
  base.gold = 10;
  const a = debugSeedProgress(base);
  assert.equal(a.stage, 40);
  assert.equal(a.owned.bramor.level, 99);
  assert.equal(a.owned.bramor.stars, 9);
  assert.equal(a.gold, 10 + 500_000);
});
