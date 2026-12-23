import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng, normalizeSeed, randomSeed, upperBoundEvent, type ReplayEvent } from '../src/game/rng.ts';

test('createRng: одинаковый сид даёт одинаковую последовательность', () => {
  const a = createRng(123456);
  const b = createRng(123456);
  const seqA = Array.from({ length: 200 }, () => a());
  const seqB = Array.from({ length: 200 }, () => b());
  assert.deepEqual(seqA, seqB);
  assert.ok(seqA.every((v) => v >= 0 && v < 1));
  assert.ok(new Set(seqA).size > 190, 'последовательность не вырождена');
});

test('createRng: разные сиды и сид 0 не ломают ГПСЧ', () => {
  const s1 = Array.from({ length: 20 }, createRng(1));
  const s2 = Array.from({ length: 20 }, createRng(2));
  assert.notDeepEqual(s1, s2);
  const zero = Array.from({ length: 20 }, createRng(0));
  assert.ok(zero.every((v) => Number.isFinite(v) && v >= 0 && v < 1));
  assert.ok(new Set(zero).size > 15);
});

test('normalizeSeed / randomSeed: целые 32-битные сиды', () => {
  assert.equal(normalizeSeed(42), 42);
  assert.equal(normalizeSeed(3.9), 3);
  assert.equal(normalizeSeed(-1), 0xffffffff);
  assert.equal(normalizeSeed('42'), undefined);
  assert.equal(normalizeSeed(NaN), undefined);
  assert.equal(normalizeSeed(0), undefined);
  for (let i = 0; i < 20; i += 1) {
    const s = randomSeed();
    assert.ok(Number.isInteger(s) && s >= 0 && s <= 0xffffffff);
  }
});

test('upperBoundEvent: находит первое событие позже clock', () => {
  const ev: ReplayEvent[] = [
    { t: 0.5, kind: 'ult', uid: 'a' },
    { t: 1.0, kind: 'spell' },
    { t: 1.0, kind: 'tap', uid: 'b' },
    { t: 2.25, kind: 'ult', uid: 'c', aimPt: { nx: 0.5, ny: 0.2 } },
  ];
  assert.equal(upperBoundEvent(ev, 0), 0);
  assert.equal(upperBoundEvent(ev, 0.5), 1);
  assert.equal(upperBoundEvent(ev, 0.99), 1);
  assert.equal(upperBoundEvent(ev, 1.0), 3);
  assert.equal(upperBoundEvent(ev, 3), 4);
  assert.equal(upperBoundEvent([], 1), 0);
});

test('реплей сериализуется в JSON без потерь', () => {
  const replay = {
    seed: 0xdeadbeef,
    autoUlt: true,
    events: [
      { t: 0.333, kind: 'ult' as const, uid: 'h1', aimPt: { nx: 0.25, ny: 0.75 } },
      { t: 2, kind: 'spell' as const },
      { t: 4.5, kind: 'tap' as const, uid: 'e2' },
    ],
  };
  assert.deepEqual(JSON.parse(JSON.stringify(replay)), replay);
});
