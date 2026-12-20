// Сейв: поле battleView (вид боя) — новый дефолт «2D-сцена» ('side'), 3D — опцией.
// Старые сейвы с renderMode:'3d' (бывший дефолт) открываются в новой 2D-сцене.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeProgress } from '../src/game/data.ts';

test('battleView: новый сейв по умолчанию — 2D-сцена (side)', () => {
  const p = normalizeProgress({});
  assert.equal(p.battleView, 'side');
});

test('battleView: старый сейв без поля, но с renderMode:"3d" — остаётся на 2D-сцене', () => {
  const p = normalizeProgress({ renderMode: '3d', gold: 123 });
  assert.equal(p.battleView, 'side');
  assert.equal(p.gold, 123);
});

test('battleView: битое значение сбрасывается в side', () => {
  for (const bad of ['iso', 42, null, {}, [], 'SIDE', '3D']) {
    const p = normalizeProgress({ battleView: bad as never });
    assert.equal(p.battleView, 'side', `battleView=${JSON.stringify(bad)} → side`);
  }
});

test('battleView: явный выбор 3D сохраняется', () => {
  const p = normalizeProgress({ battleView: '3d' });
  assert.equal(p.battleView, '3d');
});
