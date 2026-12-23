// 6.5 Тесты normalizeProgress: сейв без каждого поля → дефолт; прогон всех полей.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultProgress, normalizeProgress } from '../src/game/data.ts';

test('пустой сейв даёт дефолтный прогресс', () => {
  const n = normalizeProgress({});
  const expected = normalizeProgress(createDefaultProgress());
  // lastAfk зависит от Date.now() — сравниваем только тип
  assert.equal(typeof n.lastAfk, 'number');
  const strip = (o: Record<string, unknown>) => {
    const c = { ...o };
    delete c.lastAfk;
    return c;
  };
  assert.deepEqual(strip(n as unknown as Record<string, unknown>), strip(expected as unknown as Record<string, unknown>));
});

test('сейв без каждого поля по одному восстанавливает дефолт', () => {
  const def = normalizeProgress(createDefaultProgress()) as unknown as Record<string, unknown>;
  const keys = Object.keys(def);
  assert.ok(keys.length >= 40, `полей в сейве: ${keys.length}`);
  const problems: string[] = [];
  for (const k of keys) {
    const raw = { ...def };
    delete raw[k];
    const n = normalizeProgress(raw) as unknown as Record<string, unknown>;
    if (k === 'lastAfk') {
      if (typeof n.lastAfk !== 'number') problems.push(`${k}: не число (${String(n.lastAfk)})`);
      continue;
    }
    if (n[k] === undefined && def[k] === undefined) continue;
    try {
      assert.deepEqual(n[k], def[k]);
    } catch {
      problems.push(`${k}: ${JSON.stringify(n[k])} вместо ${JSON.stringify(def[k])}`);
    }
  }
  assert.deepEqual(problems, [], 'поля, потерявшие дефолт:\n' + problems.join('\n'));
});

test('все поля дефолта переживают круговой normalizeProgress', () => {
  const once = normalizeProgress(createDefaultProgress());
  const again = normalizeProgress(JSON.parse(JSON.stringify(once)));
  assert.deepEqual(JSON.parse(JSON.stringify(again)), JSON.parse(JSON.stringify(once)));
});

test('битые типы полей не ломают сейв', () => {
  const n = normalizeProgress({
    gold: 'много' as unknown as number,
    stage: -5,
    format: 7 as unknown as 3 | 5,
    renderMode: 'voxel' as unknown as '2d' | '3d',
    battleView: 'top' as unknown as 'side' | '3d',
    speedMode: 99 as unknown as 1 | 2 | 3,
    towerFloor: -10,
    factionTowers: { light: -1 } as never,
    eliteCleared: ['5', 6, null, 'abc'] as never,
    achievementsClaimed: 'нет' as never,
    season: 'сезон' as never,
    owned: { kaine: { level: -3, stars: 99, awakenTier: 99 } } as never,
  });
  assert.equal(typeof n.gold, 'number');
  assert.ok(n.gold >= 0);
  assert.ok(n.stage >= 1);
  assert.ok([3, 5].includes(n.format));
  assert.ok(['2d', '3d'].includes(n.renderMode ?? ''));
  assert.ok(['side', '3d'].includes(n.battleView ?? ''));
  assert.ok([1, 2, 3].includes(n.speedMode ?? 1));
  assert.ok((n.towerFloor ?? 0) >= 1);
  assert.ok((n.factionTowers?.light ?? 0) >= 1);
  assert.deepEqual(n.eliteCleared, [6]);
  assert.ok(Array.isArray(n.achievementsClaimed));
  assert.ok(n.season && typeof n.season === 'object');
  assert.equal(n.owned.kaine.level, 1);
  assert.equal(n.owned.kaine.stars, 10);
  assert.equal(n.owned.kaine.awakened, 0);
  // мусорные ключи вроде awakenTier не должны попадать в сейв
  assert.equal((n.owned.kaine as unknown as Record<string, unknown>).awakenTier, undefined);
});
