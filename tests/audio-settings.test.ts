// 5.3 Настройки звука и боя: нормализация громкости и «тихого хаба».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultProgress, normalizeProgress } from '../src/game/data.ts';

const norm = (patch: Record<string, unknown>) =>
  normalizeProgress({ ...createDefaultProgress(), ...patch } as never);

test('громкость эффектов: дефолт 1, значения зажимаются в 0..1 с шагом 0.01', () => {
  assert.equal(createDefaultProgress().sfxVolume, 1);
  assert.equal(norm({}).sfxVolume, 1);
  assert.equal(norm({ sfxVolume: 0 }).sfxVolume, 0);
  assert.equal(norm({ sfxVolume: 0.4 }).sfxVolume, 0.4);
  assert.equal(norm({ sfxVolume: 0.456 }).sfxVolume, 0.46);
  assert.equal(norm({ sfxVolume: 5 }).sfxVolume, 1);
  assert.equal(norm({ sfxVolume: -3 }).sfxVolume, 0);
  assert.equal(norm({ sfxVolume: Number.NaN }).sfxVolume, 1);
  assert.equal(norm({ sfxVolume: 'громко' }).sfxVolume, 1);
});

test('тихий хаб: дефолт false, сохраняется только как boolean true', () => {
  assert.equal(createDefaultProgress().quietHub, false);
  assert.equal(norm({}).quietHub, false);
  assert.equal(norm({ quietHub: true }).quietHub, true);
  assert.equal(norm({ quietHub: 'да' }).quietHub, false);
});

test('настройки звука переживают нормализацию старого сейва', () => {
  const base = createDefaultProgress();
  const old = { ...base } as Record<string, unknown>;
  delete old.sfxVolume;
  delete old.quietHub;
  const out = normalizeProgress(old as never);
  assert.equal(out.sfxVolume, 1);
  assert.equal(out.quietHub, false);
});
