// 4.4 Тесты сундуков главы и лиги.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LEAGUE_CHEST_DIAMONDS,
  LEAGUE_CHEST_SCROLLS,
  applyLeagueSeasonResult,
  createDefaultProgress,
  getChapterEliteClearedCount,
  getLeagueSeason,
  getLeagueSeasonSchedule,
  isChapterChestReady,
  isLeagueChestClaimed,
  isLeagueChestReady,
  normalizeProgress,
} from '../src/game/data.ts';
import { claimAllReadyRewards, getClaimAllCount } from '../src/game/claimAll.ts';

test('getChapterEliteClearedCount считает только элиты своей главы', () => {
  const prog = createDefaultProgress();
  assert.equal(getChapterEliteClearedCount(prog, 0), 0);
  prog.eliteCleared = [1, 2, 4, 5, 8];
  assert.equal(getChapterEliteClearedCount(prog, 0), 3);
  assert.equal(getChapterEliteClearedCount(prog, 1), 2);
  assert.equal(getChapterEliteClearedCount(prog, -1), 0);
  prog.eliteCleared = [1, 2, 3, 4];
  assert.equal(getChapterEliteClearedCount(prog, 0), 4);
  assert.equal(isChapterChestReady(prog, 0), false, 'сама по себе элита без пройденной главы не открывает сундук');
  prog.stage = 5;
  assert.equal(isChapterChestReady(prog, 0), true);
});

test('сундук лиги: открывается после 10 туров сезона и даёт награды один раз', () => {
  const now = 1_800_000_000_000;
  let prog = createDefaultProgress();
  prog.stage = 5;
  // Пока туры не отыграны — не готов.
  assert.equal(isLeagueChestReady(prog, now), false);
  const seasonKey = getLeagueSeason(prog, now).seasonKey;
  const schedule = getLeagueSeasonSchedule(seasonKey);
  assert.equal(schedule.length, 10);

  for (let t = 0; t < 9; t += 1) {
    const r = applyLeagueSeasonResult(prog, schedule[t], true, now);
    prog = { ...prog, league: r.league };
    assert.equal(isLeagueChestReady(prog, now), false, `после ${t + 1} туров ещё рано`);
  }
  const last = applyLeagueSeasonResult(prog, schedule[9], true, now);
  prog = { ...prog, league: last.league };
  assert.equal(getLeagueSeason(prog, now).status, 'playoff');
  assert.equal(isLeagueChestReady(prog, now), true, '10/10 туров открывают сундук лиги');

  const beforeCount = getClaimAllCount(prog);
  const diaBefore = prog.diamonds;
  const scrBefore = prog.scrolls ?? 0;
  const res = claimAllReadyRewards(prog, now);
  assert.ok(res);
  assert.ok(res.categories.some((c) => c.includes('Сундук лиги ×1')), `категории: ${res.categories.join(', ')}`);
  assert.equal(res.prog.diamonds - diaBefore, res.diamonds, 'сумма алмазов = дельте сейва');
  assert.equal((res.prog.scrolls ?? 0) - scrBefore, res.scrolls, 'сумма свитков = дельте сейва');
  assert.ok(res.diamonds >= LEAGUE_CHEST_DIAMONDS);
  assert.ok(res.scrolls >= LEAGUE_CHEST_SCROLLS);
  assert.ok(!res.categories.some((c) => c.includes('Сундуки глав')), 'глав без элит нет');
  assert.equal(isLeagueChestClaimed(res.prog, seasonKey), true);
  assert.equal(isLeagueChestReady(res.prog, now), false, 'повторно не открывается');
  assert.ok(getClaimAllCount(res.prog) < beforeCount + 1);
});

test('normalizeProgress сохраняет leagueChestsClaimed и чистит мусор', () => {
  const p = normalizeProgress({ leagueChestsClaimed: [123, -1, 'x', 2.5, 456] as never });
  assert.deepEqual(p.leagueChestsClaimed, [123, 456]);
  const empty = normalizeProgress({});
  assert.deepEqual(empty.leagueChestsClaimed, []);
});
