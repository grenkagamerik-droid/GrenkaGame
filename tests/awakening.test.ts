// Пробуждение героя (awakening): ступени 0..3, требования, стоимость, статы.
// Движок (engine.ts) в Node не инстанцируется (canvas) — проводка awakened
// в бою проверяется браузерной пробой; здесь чистая логика data.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AWAKEN_MAX,
  AWAKEN_MIN_STARS,
  AWAKEN_STAT_PER_TIER,
  AWAKEN_TIER_GOLD_COST,
  AWAKEN_TIER_LEVEL_REQ,
  AWAKEN_TIER_SHARD_COST,
  AWAKEN_ULT_PER_TIER,
  clampAwakenTier,
  createDefaultProgress,
  getAwakenCheck,
  getAwakenStatMult,
  getAwakenUltMult,
  getAwakenedTier,
  getHeroEffectiveStatsAtLevel,
  getHeroPower,
  getHeroStat,
  normalizeProgress,
} from '../src/game/data.ts';
import type { GameProgress } from '../src/game/types.ts';

function progWith(heroes: Partial<Record<string, { level: number; stars: number; shards?: number; awakened?: number }>>, gold = 100000): GameProgress {
  const p = createDefaultProgress();
  p.gold = gold;
  for (const [id, o] of Object.entries(heroes)) {
    if (!o) continue;
    const key = id as keyof GameProgress['owned'];
    p.owned[key] = {
      ...p.owned[key],
      unlocked: true,
      level: o.level,
      stars: o.stars,
      shards: o.shards ?? 0,
      awakened: o.awakened ?? 0,
    };
  }
  return p;
}

test('awakening: константы и множители', () => {
  assert.equal(AWAKEN_MAX, 3);
  assert.equal(AWAKEN_MIN_STARS, 3);
  assert.equal(AWAKEN_STAT_PER_TIER, 0.08);
  assert.equal(AWAKEN_ULT_PER_TIER, 0.06);
  assert.deepEqual(AWAKEN_TIER_LEVEL_REQ, [0, 20, 40, 60]);
  assert.deepEqual([...AWAKEN_TIER_GOLD_COST], [0, 12000, 24000, 40000]);
  assert.deepEqual([...AWAKEN_TIER_SHARD_COST], [0, 15, 30, 50]);

  assert.equal(getAwakenStatMult(0), 1);
  assert.equal(getAwakenStatMult(1), 1.08);
  assert.ok(Math.abs(getAwakenStatMult(2) - 1.16) < 1e-9);
  assert.ok(Math.abs(getAwakenStatMult(3) - 1.24) < 1e-9);
  // Выше максимума не растёт.
  assert.equal(getAwakenStatMult(99), getAwakenStatMult(AWAKEN_MAX));

  assert.equal(getAwakenUltMult(0), 1);
  assert.ok(Math.abs(getAwakenUltMult(3) - 1.18) < 1e-9);
});

test('awakening: clampAwakenTier и getAwakenedTier санитизируют мусор', () => {
  assert.equal(clampAwakenTier(undefined), 0);
  assert.equal(clampAwakenTier(null), 0);
  assert.equal(clampAwakenTier('abc'), 0);
  assert.equal(clampAwakenTier(-5), 0);
  assert.equal(clampAwakenTier(1.9), 1);
  assert.equal(clampAwakenTier(99), AWAKEN_MAX);
  assert.equal(clampAwakenTier(NaN), 0);
  assert.equal(getAwakenedTier(undefined), 0);
  assert.equal(getAwakenedTier({}), 0);
  assert.equal(getAwakenedTier({ awakened: 2 }), 2);
});

test('awakening: normalizeProgress заполняет и чистит awakened', () => {
  // Старый сейв без поля — 0, без падений.
  const old = normalizeProgress({ stage: 5 } as Partial<GameProgress>);
  for (const id of Object.keys(old.owned)) {
    assert.equal(old.owned[id as keyof typeof old.owned]?.awakened, 0, `${id}: awakened по умолчанию 0`);
  }

  const raw = createDefaultProgress();
  raw.owned.tigreal = { ...raw.owned.tigreal, awakened: 2 };
  raw.owned.saber = { ...raw.owned.saber, awakened: 99 as unknown as number };
  raw.owned.layla = { ...raw.owned.layla, awakened: 'x' as unknown as number };
  const norm = normalizeProgress(raw);
  assert.equal(norm.owned.tigreal.awakened, 2);
  assert.equal(norm.owned.saber.awakened, AWAKEN_MAX);
  assert.equal(norm.owned.layla.awakened, 0);
});

test('awakening: getAwakenCheck проверяет требования по порядку', () => {
  // Не 3★.
  let p = progWith({ tigreal: { level: 20, stars: 2, shards: 999 } });
  let c = getAwakenCheck(p, 'tigreal');
  assert.equal(c.ok, false);
  assert.match(c.reason, /3★/);

  // 3★, но уровень мал (ступень 1 требует 20).
  p = progWith({ tigreal: { level: 19, stars: 3, shards: 999 } });
  c = getAwakenCheck(p, 'tigreal');
  assert.equal(c.ok, false);
  assert.match(c.reason, /уровень 20/);
  assert.equal(c.tier, 1);
  assert.equal(c.needLevel, 20);

  // Уровень есть, нет золота.
  p = progWith({ tigreal: { level: 20, stars: 3, shards: 999 } }, 11999);
  c = getAwakenCheck(p, 'tigreal');
  assert.equal(c.ok, false);
  assert.match(c.reason, /золот/);

  // Золото есть, нет осколков.
  p = progWith({ tigreal: { level: 20, stars: 3, shards: 14 } });
  c = getAwakenCheck(p, 'tigreal');
  assert.equal(c.ok, false);
  assert.match(c.reason, /осколк/);
  assert.equal(c.shards, 15);
  assert.equal(c.haveShards, 14);

  // Всё есть — можно, цена ступени 1.
  p = progWith({ tigreal: { level: 20, stars: 3, shards: 15 } }, 12000);
  c = getAwakenCheck(p, 'tigreal');
  assert.equal(c.ok, true);
  assert.equal(c.tier, 1);
  assert.equal(c.gold, 12000);
  assert.equal(c.shards, 15);
  assert.equal(c.maxed, false);

  // Закрытый герой — нельзя.
  const closed = createDefaultProgress();
  closed.gold = 1e6;
  closed.owned.angela = { level: 60, stars: 3, item: null, unlocked: false, shards: 999, awakened: 0 };
  const cc = getAwakenCheck(closed, 'angela');
  assert.equal(cc.ok, false);
  assert.match(cc.reason, /не открыт/);
});

test('awakening: ступени 2 и 3 требуют уровень 40/60 и больше ресурсов; после 3 — максимум', () => {
  let p = progWith({ tigreal: { level: 40, stars: 3, shards: 30, awakened: 1 } });
  let c = getAwakenCheck(p, 'tigreal');
  assert.equal(c.ok, true);
  assert.equal(c.tier, 2);
  assert.equal(c.gold, 24000);
  assert.equal(c.shards, 30);

  p = progWith({ tigreal: { level: 59, stars: 3, shards: 999, awakened: 2 } });
  c = getAwakenCheck(p, 'tigreal');
  assert.equal(c.ok, false);
  assert.match(c.reason, /уровень 60/);

  p = progWith({ tigreal: { level: 60, stars: 3, shards: 50, awakened: 2 } }, 40000);
  c = getAwakenCheck(p, 'tigreal');
  assert.equal(c.ok, true);
  assert.equal(c.tier, 3);
  assert.equal(c.gold, 40000);

  p = progWith({ tigreal: { level: 60, stars: 3, shards: 999, awakened: 3 } });
  c = getAwakenCheck(p, 'tigreal');
  assert.equal(c.ok, false);
  assert.equal(c.maxed, true);
  assert.equal(c.current, AWAKEN_MAX);
  assert.match(c.reason, /Максимальное/);
});

test('awakening: статы и сила героя растут на 8% за ступень', () => {
  const base = getHeroStat('tigreal', 'hp', 20, 3, 0, 0);
  const aw1 = getHeroStat('tigreal', 'hp', 20, 3, 0, 1);
  const aw3 = getHeroStat('tigreal', 'hp', 20, 3, 0, 3);
  assert.ok(Math.abs(aw1 / base - 1.08) < 0.01, `ступень 1: ${aw1}/${base}`);
  assert.ok(Math.abs(aw3 / base - 1.24) < 0.01, `ступень 3: ${aw3}/${base}`);
  // Монотонность по ступеням и отсутствие влияния на вещи/звёзды.
  assert.ok(aw1 > base && aw3 > aw1);

  const p0 = progWith({ tigreal: { level: 20, stars: 3, awakened: 0 } });
  const p1 = progWith({ tigreal: { level: 20, stars: 3, awakened: 1 } });
  const s0 = getHeroEffectiveStatsAtLevel(p0, 'tigreal', 20);
  const s1 = getHeroEffectiveStatsAtLevel(p1, 'tigreal', 20);
  assert.ok(Math.abs(s1.hp / s0.hp - 1.08) < 0.01);
  assert.ok(Math.abs(s1.atk / s0.atk - 1.08) < 0.01);
  assert.ok(Math.abs(s1.def / s0.def - 1.08) < 0.01);

  // Сила героя (БМ) тоже учитывает пробуждение.
  assert.ok(getHeroPower(p1, 'tigreal') > getHeroPower(p0, 'tigreal'));
  // Пробуждение не меняет общие статы других героев.
  const pOther = progWith({ tigreal: { level: 20, stars: 3, awakened: 3 }, saber: { level: 20, stars: 3, awakened: 0 } });
  assert.equal(
    getHeroStat('saber', 'atk', 20, 3, 0, 0),
    getHeroStat('saber', 'atk', 20, 3, 0, getAwakenedTier(pOther.owned.saber))
  );
});
