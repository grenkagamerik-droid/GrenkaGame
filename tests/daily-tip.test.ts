// 5.7 Совет дня: ротация по UTC-дню, детерминированность, полнота списка.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAILY_TIPS, getDailyTip } from '../src/game/data.ts';

const DAY = 86_400_000;

test('DAILY_TIPS: 24 непустых уникальных совета', () => {
  assert.equal(DAILY_TIPS.length, 24);
  const set = new Set(DAILY_TIPS);
  assert.equal(set.size, DAILY_TIPS.length, 'советы не должны повторяться');
  for (const t of DAILY_TIPS) {
    assert.ok(t.length >= 30 && t.length <= 140, `длина совета ${t.length}: ${t}`);
    assert.ok(t.endsWith('.') || t.endsWith('!') || t.endsWith('?'), `без знака конца: ${t}`);
  }
});

test('getDailyTip: один и тот же день — один и тот же совет', () => {
  const a = getDailyTip(Date.UTC(2026, 11, 24, 3, 15));
  const b = getDailyTip(Date.UTC(2026, 11, 24, 23, 59));
  assert.equal(a.text, b.text);
  assert.equal(a.index, b.index);
  assert.equal(a.total, DAILY_TIPS.length);
  assert.equal(a.text, DAILY_TIPS[a.index]);
});

test('getDailyTip: соседние сутки дают следующий совет, индекс идёт по кругу', () => {
  const day1 = Date.UTC(2026, 11, 24, 12);
  const day2 = day1 + DAY;
  const a = getDailyTip(day1);
  const b = getDailyTip(day2);
  assert.equal(b.index, (a.index + 1) % DAILY_TIPS.length);
  assert.notEqual(a.text, b.text);
  // Через полный круг (24 дня) совет возвращается.
  const c = getDailyTip(day1 + DAILY_TIPS.length * DAY);
  assert.equal(c.index, a.index);
  assert.equal(c.text, a.text);
});

test('getDailyTip: 24 дня подряд обходят все советы без повторов', () => {
  const start = Date.UTC(2026, 0, 5, 8);
  const seen = new Set<string>();
  for (let i = 0; i < DAILY_TIPS.length; i += 1) {
    const tip = getDailyTip(start + i * DAY);
    assert.ok(!seen.has(tip.text), `повтор совета на дне ${i}: ${tip.text}`);
    seen.add(tip.text);
  }
  assert.equal(seen.size, DAILY_TIPS.length);
});
