// 4.3 «Забрать всё»: единая выдача готовых наград (квесты, достижения, Путь,
// галерея, сундуки глав, Мировой Лорд, Сезон-пасс) и счётчик для бейджа хаба.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultProgress,
  getClaimableSeasonCounts,
  getDailyQuests,
  getUnlockedHeroIds,
  getWorldBossClaimSummary,
  WORLD_BOSS_TIERS,
} from '../src/game/data.ts';
import { claimAllReadyRewards, getClaimAllCount } from '../src/game/claimAll.ts';
import type { GameProgress } from '../src/game/types.ts';

function richProgress(): GameProgress {
  const base = createDefaultProgress();
  const q = getDailyQuests(base);
  return {
    ...base,
    stage: 6,
    eliteCleared: [1, 2, 3, 4],
    quests: { ...q, battlesWon: 9, summonsDone: 9, upgradesOrCombos: 9, claimed: [false, false, false] },
    worldBossBest: 80_000,
    worldBossClaimedTier: 0,
  };
}

test('getClaimAllCount: на свежем сейве считает только галерею, на прокачанном — больше', () => {
  const fresh = createDefaultProgress();
  const rich = richProgress();
  const freshCount = getClaimAllCount(fresh);
  const richCount = getClaimAllCount(rich);
  assert.ok(freshCount > 0, 'в свежем сейве должна быть награда галереи');
  assert.ok(richCount >= freshCount + 10, `богатый сейв должен иметь больше наград (${richCount} vs ${freshCount})`);
  // Богатый сейв: 3 квеста + 10 галереи + сундук главы + сундуки Мирового Лорда.
  assert.ok(richCount >= 14, `ожидали ≥14 готовых наград, получили ${richCount}`);
});

test('claimAllReadyRewards: суммы в результате совпадают с прибавкой к сейву', () => {
  const p = richProgress();
  const res = claimAllReadyRewards(p);
  assert.ok(res, 'награды должны найтись');
  assert.equal(res.prog.gold - p.gold, res.gold);
  assert.equal(res.prog.diamonds - p.diamonds, res.diamonds);
  assert.equal((res.prog.scrolls ?? 0) - (p.scrolls ?? 0), res.scrolls);
  assert.ok(res.count > 0 && res.categories.length > 0);
  for (const c of res.categories) assert.ok(c.includes('×'), `подпись категории с количеством: ${c}`);
});

test('claimAllReadyRewards: забирает квесты, галерею, сундук главы и сундуки Мирового Лорда', () => {
  const p = richProgress();
  const res = claimAllReadyRewards(p);
  assert.ok(res);
  const cats = res.categories.join(' | ');
  assert.match(cats, /Квесты ×3/);
  assert.match(cats, /Галерея ×10/);
  assert.match(cats, /Сундуки глав ×1/);
  assert.match(cats, /Мировой Лорд ×2/, '80k урона открывают бронзовый и серебряный сундуки');

  const q = getDailyQuests(res.prog);
  assert.deepEqual(q.claimed, [true, true, true], 'все квесты помечены забранными');
  assert.ok(!(res.prog.chapterChestsClaimed || []).includes(-1));
  assert.ok((res.prog.chapterChestsClaimed || []).includes(0), 'сундук 1-й главы забран');
  assert.equal(res.prog.worldBossClaimedTier, 2, 'забраны оба доступных тира (1 и 2)');
  // Сундуки Мирового Лорда начислены по таблице тиров 1–2.
  const claim = getWorldBossClaimSummary(p, WORLD_BOSS_TIERS[1].tier);
  assert.ok(claim);
  assert.equal(claim.tiers.length, 2);
  const unlocked = getUnlockedHeroIds(res.prog);
  for (const id of unlocked) {
    assert.ok((res.prog.galleryClaimed || []).includes(id), `герой ${id} должен быть в галерее забран`);
  }
});

test('после «Забрать всё»: счётчик обнуляется, повторный вызов возвращает null', () => {
  const p = richProgress();
  const res = claimAllReadyRewards(p);
  assert.ok(res);
  assert.equal(getClaimAllCount(res.prog), 0, 'готовых наград больше нет');
  assert.equal(claimAllReadyRewards(res.prog), null);
});

test('Сезон-пасс учитывается и в счётчике, и в выдаче', () => {
  const base = createDefaultProgress();
  const gp = 12_000;
  const p: GameProgress = {
    ...base,
    season: { ...base.season!, gp },
  };
  const passCount = getClaimableSeasonCounts(p).total;
  assert.ok(passCount > 0, 'на 12k GP есть незабранные уровни пасса');
  const before = getClaimAllCount(p);
  const res = claimAllReadyRewards(p);
  assert.ok(res);
  assert.ok(res.categories.some((c) => c.startsWith('Сезон-пасс ×')), `нет категории сезон-пасса: ${res.categories.join(', ')}`);
  assert.equal(getClaimableSeasonCounts(res.prog).total, 0, 'все уровни пасса забраны');
  assert.equal(getClaimAllCount(res.prog), 0);
  assert.ok(res.count >= passCount && before >= passCount);
});
