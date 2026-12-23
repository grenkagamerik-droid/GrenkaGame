import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEGEND_BOSSES,
  LEGEND_HERO_IDS,
  HERO_DB,
  MAX_CAMPAIGN_CHAPTERS,
  createDefaultProgress,
  getNextLegendBoss,
  isLegendBossCleared,
  isLegendBossUnlocked,
  normalizeProgress,
} from '../src/game/data.ts';

test('3.4: пять боссов-легенд с валидными составами, наградами и титулами', () => {
  assert.equal(LEGEND_BOSSES.length, 5);
  const ids = new Set<string>();
  const titles = new Set<string>();
  for (const b of LEGEND_BOSSES) {
    assert.ok(!ids.has(b.id), `дубликат id ${b.id}`);
    ids.add(b.id);
    assert.ok(!titles.has(b.title), `дубликат титула ${b.title}`);
    titles.add(b.title);
    assert.ok(b.chapter >= 0 && b.chapter < MAX_CAMPAIGN_CHAPTERS);
    assert.equal(b.stage % 4, 0, 'фон берётся у босс-этапа главы');
    assert.ok(b.enemyLevel >= 10 && b.enemyLevel <= 30);
    assert.ok(b.roster.length >= 3 && b.roster.length <= 5);
    for (const id of b.roster) assert.ok(HERO_DB[id], `неизвестный враг ${id}`);
    assert.ok(b.roster.some((id) => HERO_DB[id].isBoss), 'в составе есть босс');
    assert.equal(b.roster[0], b.roster[0]);
    assert.ok(LEGEND_HERO_IDS.includes(b.shardHeroId));
    assert.equal(b.shards, 20);
    assert.ok(b.gold > 0 && b.diamonds > 0 && b.scrolls >= 1);
    assert.ok(b.title.length > 3 && b.title.length <= 64);
  }
  // Главы идут по порядку 0..4 — босс на каждую из первых пяти глав.
  assert.deepEqual(LEGEND_BOSSES.map((b) => b.chapter), [0, 1, 2, 3, 4]);
  // Осколки — разные легенды, ни один герой не повторяется дважды.
  assert.equal(new Set(LEGEND_BOSSES.map((b) => b.shardHeroId)).size, 5);
});

test('3.4: босс открывается только после полного прохождения своей главы', () => {
  const p = createDefaultProgress();
  for (let i = 0; i < LEGEND_BOSSES.length; i++) {
    assert.equal(isLegendBossUnlocked({ ...p, stage: 1 }, i), false);
  }
  // Глава 1 (этапы 1..4): после этапа 4 ещё закрыт (порог — stage > 4), после 5 открыт.
  assert.equal(isLegendBossUnlocked({ ...p, stage: 4 }, 0), false);
  assert.equal(isLegendBossUnlocked({ ...p, stage: 5 }, 0), true);
  assert.equal(isLegendBossUnlocked({ ...p, stage: 5 }, 1), false);
  assert.equal(isLegendBossUnlocked({ ...p, stage: 9 }, 1), true);
  assert.equal(isLegendBossUnlocked({ ...p, stage: 21 }, 4), true);
  assert.equal(isLegendBossUnlocked({ ...p, stage: 24 }, 9), false, 'мусорный индекс не падает');
});

test('3.4: отметка о победе и следующий непобеждённый босс', () => {
  const p = { ...createDefaultProgress(), stage: 13 };
  assert.equal(isLegendBossCleared(p, 0), false);
  assert.equal(getNextLegendBoss(p), 0);
  const p1 = { ...p, legendCleared: [0] };
  assert.equal(isLegendBossCleared(p1, 0), true);
  assert.equal(getNextLegendBoss(p1), 1);
  const all = { ...p, legendCleared: [0, 1, 2, 3, 4] };
  assert.equal(getNextLegendBoss(all), null);
});

test('3.4: normalizeProgress чистит legendCleared (индексы, дубли, мусор)', () => {
  const def = createDefaultProgress();
  assert.deepEqual(normalizeProgress({}).legendCleared, def.legendCleared ?? []);
  const dirty = normalizeProgress({
    legendCleared: [3, 3, -1, 99, 1.5, '2', null, 0, 4],
  } as never);
  assert.deepEqual(dirty.legendCleared, [0, 3, 4]);
  // JSON-roundtrip сохраняет отметки.
  const clean = normalizeProgress({ ...def, legendCleared: [2, 4] });
  const rt = normalizeProgress(JSON.parse(JSON.stringify(clean)));
  assert.deepEqual(rt.legendCleared, [2, 4]);
});
