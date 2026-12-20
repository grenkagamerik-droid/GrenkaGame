// «Сезон Пламени»: календарь, ранги, сезон-пасс (30 уровней), награды,
// премиум, титулы и миссии. Чистая логика data.ts/season.ts, без движка.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addSeasonGp,
  applySeasonMissionProgress,
  buySeasonPremium,
  claimSeasonMission,
  claimSeasonRanks,
  claimSeasonRewards,
  createDefaultProgress,
  getBaseGpForEvent,
  getClaimableSeasonCounts,
  getDailyBonusMode,
  getSeasonInfo,
  getSeasonKey,
  getSeasonLevel,
  getSeasonLevelProgress,
  getSeasonPassReward,
  getSeasonPassStatus,
  getSeasonRank,
  getWeeklyMissions,
  getWeeklyMissionStatus,
  getWeekNumber,
  getWeeklyTrialHero,
  isWeeklyTrialHero,
  WEEKLY_TRIAL_HERO_POOL,
  WEEKLY_TRIAL_BONUS,
  WEEKLY_TRIAL_REWARD,
  getLeagueSeason,
  getLeagueSeasonSchedule,
  getLeagueSeasonOpponent,
  getLeagueTier,
  applyLeagueSeasonResult,
  LEAGUE_TOURS,
  LEAGUE_PLAYOFF_MIN_WINS,
  LEAGUE_TIERS,
  normalizeProgress,
  syncSeasonState,
  DAILY_BONUS_MODES,
  SEASON_DAILY_GP_CAP,
  SEASON_LEVEL_THRESHOLDS,
  SEASON_MISSIONS,
  SEASON_PASS_LEVELS,
  SEASON_PASS_REWARDS,
  SEASON_EPOCH,
  SEASON_LENGTH_MS,
  SEASON_PREMIUM_COST,
  SEASON_RANKS,
  WEEKLY_MISSION_POOL,
  getSeasonMissionStatus,
} from '../src/game/data.ts';
import type { GameProgress } from '../src/game/types.ts';

const DAY = 24 * 60 * 60 * 1000;
const T0 = SEASON_EPOCH + 1000; // начало 1-го сезона
const withGp = (gp: number, now = T0) => {
  const p = createDefaultProgress();
  return { ...p, season: { ...p.season!, key: getSeasonKey(now), gp } };
};
const NOW = T0 + 1000; // все выдачи/запросы в тестах — в первый день первого сезона

test('season: границы сезона, день 1..28, неделя 1..4, daysLeft', () => {
  assert.equal(getSeasonKey(SEASON_EPOCH), 0);
  assert.equal(getSeasonKey(SEASON_EPOCH + SEASON_LENGTH_MS - 1), 0);
  assert.equal(getSeasonKey(SEASON_EPOCH + SEASON_LENGTH_MS), 1);

  const d1 = getSeasonInfo(SEASON_EPOCH);
  assert.equal(d1.number, 1);
  assert.equal(d1.day, 1);
  assert.equal(d1.week, 1);
  assert.equal(d1.daysLeft, 28);

  const d7 = getSeasonInfo(SEASON_EPOCH + 6 * DAY + 1000);
  assert.equal(d7.day, 7);
  assert.equal(d7.week, 1);
  assert.equal(d7.daysLeft, 22);

  const d8 = getSeasonInfo(SEASON_EPOCH + 7 * DAY + 1000);
  assert.equal(d8.day, 8);
  assert.equal(d8.week, 2);

  const d28 = getSeasonInfo(SEASON_EPOCH + 27 * DAY + 5000);
  assert.equal(d28.day, 28);
  assert.equal(d28.week, 4);
  assert.equal(d28.daysLeft, 1);
  assert.equal(d28.weekKey, 3);

  const next = getSeasonInfo(SEASON_EPOCH + 28 * DAY + 1000);
  assert.equal(next.number, 2);
  assert.equal(next.day, 1);
  assert.equal(next.week, 1);
  assert.equal(next.weekKey, 4);
});

test('season: дневной бонус режима ×2 ротации по дате (5 дней по кругу)', () => {
  const seen: string[] = [];
  for (let i = 0; i < 5; i++) seen.push(getDailyBonusMode(SEASON_EPOCH + i * DAY + 5000));
  assert.deepEqual(seen, [...DAILY_BONUS_MODES]);
  // Через 5 дней цикл повторяется.
  assert.equal(getDailyBonusMode(SEASON_EPOCH + 5 * DAY + 5000), seen[0]);
  // Ротация не зависит от времени суток в пределах дня.
  assert.equal(getDailyBonusMode(SEASON_EPOCH + 3 * DAY + 5000), getDailyBonusMode(SEASON_EPOCH + 3 * DAY + DAY - 5000));
});

test('season: GP-формулы по режимам (кампания, элита, башня, фракции, лабиринт, босс, лига, испытание)', () => {
  assert.equal(getBaseGpForEvent('campaign', { stage: 1 }), 12);
  assert.equal(getBaseGpForEvent('campaign', { stage: 20 }), 50);
  assert.equal(getBaseGpForEvent('campaign', { stage: 10, difficulty: 'hard' }), 60);
  assert.equal(getBaseGpForEvent('campaign', { stage: 10, difficulty: 'night' }), 90);
  assert.equal(getBaseGpForEvent('elite', { stage: 5 }), 40);
  assert.equal(getBaseGpForEvent('tower', { floor: 10 }), 14);
  assert.equal(getBaseGpForEvent('tower', { floor: 41 }), 33);
  assert.equal(getBaseGpForEvent('faction_tower', { floor: 3 }), 15);
  assert.equal(getBaseGpForEvent('labyrinth'), 15);
  assert.equal(getBaseGpForEvent('world_boss'), 20);
  assert.equal(getBaseGpForEvent('league'), 15);
  assert.equal(getBaseGpForEvent('league_cup'), 20);
  assert.equal(getBaseGpForEvent('trial'), 10);
  assert.equal(getBaseGpForEvent('training'), 0);
});

test('season: addSeasonGp начисляет GP, учитывает дневной бонус ×2 и дневной кап 500', () => {
  const prog = createDefaultProgress();
  // Берём день, где бонус — Башня, и день без бонуса для кампании.
  const bonusDay = (() => {
    for (let i = 0; i < 5; i++) if (getDailyBonusMode(T0 + i * DAY) === 'tower') return T0 + i * DAY;
    throw new Error('no tower day');
  })();
  const plainDay = (() => {
    for (let i = 0; i < 5; i++) {
      const m = getDailyBonusMode(T0 + i * DAY);
      if (m !== 'tower' && m !== 'labyrinth' && m !== 'world_boss' && m !== 'league' && m !== 'trial') return T0 + i * DAY;
    }
    // Все 5 режимов бонусные — возьмём день, где бонус не campaign (их всегда 5 из 5).
    const i = [0, 1, 2, 3, 4].find((k) => getDailyBonusMode(T0 + k * DAY) === 'trial')!;
    return T0 + i * DAY;
  })();

  const r1 = addSeasonGp(prog, 12, 'campaign', plainDay);
  assert.equal(r1.gpAwarded, 12);
  assert.equal(r1.prog.season!.gp, 12);
  assert.equal(r1.doubled, false);

  // День Башни: GP башни удваивается.
  const r2 = addSeasonGp(r1.prog, 14, 'tower', bonusDay);
  assert.equal(r2.doubled, true);
  assert.equal(r2.gpAwarded, 28);
  assert.equal(r2.prog.season!.gp, 12 + 28);

  // Кап 500 за день: сумма дневных начислений не превышает 500.
  let acc = r2.prog;
  let total = 0;
  for (let i = 0; i < 60; i++) {
    const r = addSeasonGp(acc, 20, 'campaign', plainDay);
    acc = r.prog;
    total += r.gpAwarded;
    if (r.gpAwarded === 0) break;
  }
  assert.equal(total, SEASON_DAILY_GP_CAP);
  assert.equal(acc.season!.dailyGp.got, SEASON_DAILY_GP_CAP);
  // Следующий день — кап снова открыт.
  const nextDay = addSeasonGp(acc, 10, 'campaign', plainDay + DAY);
  assert.equal(nextDay.gpAwarded, 10);
  assert.equal(nextDay.prog.season!.dailyGp.got, 10);
});

test('season: устаревший dailyGp другого дня сбрасывается', () => {
  const p = createDefaultProgress();
  const a = addSeasonGp(p, 300, 'campaign', T0);
  assert.equal(a.prog.season!.dailyGp.got, 300);
  const b = addSeasonGp(a.prog, 50, 'campaign', T0 + DAY);
  assert.equal(b.gpAwarded, 50);
  assert.equal(b.prog.season!.dailyGp.got, 50);
});

test('season: пороги уровней пасса (60 + 12n), 30 уровней, сумма ~6500 GP', () => {
  assert.equal(SEASON_LEVEL_THRESHOLDS.length, 30);
  // xp(l) = sum_{k=1..l}(60 + 12k) = 66l + 6l(l+1) = 72l + 6l^2 -> 78, 168, 270 ...
  assert.equal(SEASON_LEVEL_THRESHOLDS[0], 78);
  assert.equal(SEASON_LEVEL_THRESHOLDS[1], 168);
  assert.equal(SEASON_LEVEL_THRESHOLDS[2], 270);
  // шаг уровня: 60 + 12·(i+1) — от 84 до 432
  const total = SEASON_LEVEL_THRESHOLDS[29];
  assert.equal(total, 7560);
  assert.equal(getSeasonLevel(0), 0);
  assert.equal(getSeasonLevel(77), 0);
  assert.equal(getSeasonLevel(78), 1);
  assert.equal(getSeasonLevel(167), 1);
  assert.equal(getSeasonLevel(168), 2);
  assert.equal(getSeasonLevel(total), 30);
  assert.equal(getSeasonLevel(999999), 30);
  const pr = getSeasonLevelProgress(100);
  assert.deepEqual(pr, { level: 1, into: 22, need: 68, nextAt: 168 });
  assert.equal(getSeasonLevelProgress(total).nextAt, null);
});

test('season: таблица наград 30 уровней — free и premium на каждом, финал крупный', () => {
  assert.equal(SEASON_PASS_REWARDS.length, 30);
  for (const rw of SEASON_PASS_REWARDS) {
    assert.ok((rw.free.gold ?? 0) > 0, `free gold at ${rw.level}`);
    assert.ok((rw.premium.gold ?? 0) > (rw.free.gold ?? 0), `premium gold > free at ${rw.level}`);
    assert.ok((rw.premium.diamonds ?? 0) > 0);
  }
  const last = getSeasonPassReward(30)!;
  assert.equal(last.premium.shards!.count, 10);
  assert.equal(last.premium.diamonds, 500);
  assert.equal(getSeasonPassReward(31), null);
  // Премиум-награды всегда «лучше» бесплатных по золоту суммарно.
  const freeSum = SEASON_PASS_REWARDS.reduce((s, r) => s + (r.free.gold ?? 0), 0);
  const premSum = SEASON_PASS_REWARDS.reduce((s, r) => s + (r.premium.gold ?? 0), 0);
  assert.ok(premSum > freeSum * 1.5);
});

test('season: выдача free-наград и «Забрать всё» — только доступные уровни', () => {
  const prog = withGp(SEASON_LEVEL_THRESHOLDS[2]); // 3 уровня
  const st = getSeasonPassStatus(prog, T0);
  assert.equal(st.level, 3);
  assert.deepEqual(st.claimableFree, [1, 2, 3]);
  assert.deepEqual(st.claimablePremium, []);

  const r = claimSeasonRewards(prog, 'free', undefined, T0);
  assert.ok(r);
  assert.deepEqual(r.levels, [1, 2, 3]);
  assert.ok(r.gold > 0);
  assert.deepEqual(r.prog.season!.claimedFree, [1, 2, 3]);
  assert.equal(r.prog.gold, prog.gold + r.gold);
  // Повторно забирать нечего.
  assert.equal(claimSeasonRewards(r.prog, 'free', undefined, T0), null);
  assert.equal(getClaimableSeasonCounts(r.prog, T0).total, 0);
});

test('season: премиум покупается один раз за сезон за 500 алмазов', () => {
  const prog = { ...withGp(SEASON_LEVEL_THRESHOLDS[0]), diamonds: 800 };
  const bought = buySeasonPremium(prog, T0);
  assert.ok(bought);
  assert.equal(bought!.diamonds, 800 - SEASON_PREMIUM_COST);
  assert.equal(bought!.season!.premium, true);
  // Повторная покупка — null, алмазы не списываются.
  assert.equal(buySeasonPremium(bought!, T0), null);
  // Нехватка алмазов — null.
  assert.equal(buySeasonPremium({ ...withGp(0), diamonds: 100 }, T0), null);
  // Премиум-награды теперь доступны для всех пройденных уровней.
  const st = getSeasonPassStatus(bought!, T0);
  assert.deepEqual(st.claimablePremium, [1]);
  const r = claimSeasonRewards(bought!, 'premium', undefined, T0);
  assert.ok(r);
  assert.deepEqual(r.prog.season!.claimedPremium, [1]);
  assert.ok(r.diamonds > 0);
  // Повтор после выдачи — null.
  assert.equal(claimSeasonRewards(r.prog, 'premium', undefined, T0), null);
});

test('season: ранги по GP (Бронза 0 → Заря 4500) и цвета', () => {
  assert.equal(getSeasonRank(0).name, 'Бронза');
  assert.equal(getSeasonRank(299).name, 'Бронза');
  assert.equal(getSeasonRank(300).name, 'Серебро');
  assert.equal(getSeasonRank(900).name, 'Золото');
  assert.equal(getSeasonRank(1799).name, 'Золото');
  assert.equal(getSeasonRank(1800).name, 'Платина');
  assert.equal(getSeasonRank(3000).name, 'Алмаз');
  assert.equal(getSeasonRank(4499).name, 'Алмаз');
  assert.equal(getSeasonRank(4500).name, 'Заря');
  assert.equal(getSeasonRank(99999).tier, 5);
  assert.equal(SEASON_RANKS.length, 6);
  for (const r of SEASON_RANKS) assert.match(r.color, /^#[0-9a-f]{6}$/i);
});

test('season: ранги выдают титулы/алмазы/золото разово и сохраняют лучший ранг', () => {
  const prog = withGp(950); // Золото (tier 2)
  const r = claimSeasonRanks(prog, T0);
  assert.ok(r);
  assert.deepEqual(r.tiers, [1, 2]);
  assert.equal(r.titles.length, 2);
  assert.ok(r.titles.includes('Титул: Серебро Пламени'));
  assert.ok(r.titles.includes('Титул: Золото Пламени'));
  assert.equal(r.prog.bestSeasonRank, 2);
  assert.ok(r.diamonds >= 280);
  assert.deepEqual(r.prog.titles, r.titles);
  // Повторно — нечего.
  assert.equal(claimSeasonRanks(r.prog, T0), null);
  // Следующий ранг добавляет титул, старые сохраняются.
  const more = claimSeasonRanks({ ...r.prog, season: { ...r.prog.season!, gp: 1900 } }, T0);
  assert.ok(more);
  assert.ok(more!.titles.includes('Титул: Платина Пламени'));
  assert.ok(more!.prog.titles!.includes('Титул: Серебро Пламени'));
});

test('season: недельные миссии — 4 из пула, детерминированы по weekKey, прогресс и выдача', () => {
  const w1 = getWeeklyMissions(0);
  const w1b = getWeeklyMissions(0);
  assert.equal(w1.length, 4);
  assert.deepEqual(w1.map((m) => m.id), w1b.map((m) => m.id));
  assert.equal(new Set(w1.map((m) => m.id)).size, 4);
  assert.ok(WEEKLY_MISSION_POOL.length >= 8);
  assert.ok(w1.some((m) => m.kind === 'elite_clear'));

  let s = applySeasonMissionProgress(createDefaultProgress().season, 'elite_clear', 3, T0);
  const prog = { ...createDefaultProgress(), season: s };
  const st = getWeeklyMissionStatus(prog, T0);
  const m = st.defs.find((d) => d.kind === 'elite_clear')!;
  assert.equal(st.progress[m.id], 3);
  const claimed = claimSeasonMission(prog, m.id, 'weekly', T0);
  assert.ok(claimed);
  assert.ok(claimed!.gp > 0);
  assert.deepEqual(claimed!.prog.season!.weekly.claimed, [m.id]);
  assert.equal(claimed!.prog.gold, prog.gold + (m.gold ?? 0));
  // Повторно — нельзя; невыполненные — тоже.
  assert.equal(claimSeasonMission(claimed!.prog, m.id, 'weekly', T0), null);
  const other = st.defs.find((d) => d.id !== m.id)!;
  assert.equal(claimSeasonMission(prog, other.id, 'weekly', T0), null);
});

test('season: недельный сброс миссий при смене недели сезона', () => {
  let s = applySeasonMissionProgress(createDefaultProgress().season, 'elite_clear', 3, T0);
  const prog = { ...createDefaultProgress(), season: s };
  const w1 = getWeeklyMissionStatus(prog, T0);
  assert.ok(Object.values(w1.progress).some((v) => v > 0));
  // Неделя 2 (день 8): недельный прогресс сброшен, сезонный — нет.
  const nextWeek = getWeeklyMissionStatus(prog, SEASON_EPOCH + 7 * DAY + 1000);
  assert.ok(Object.values(nextWeek.progress).every((v) => v === 0));
  assert.deepEqual(nextWeek.claimed, []);
  assert.equal(nextWeek.season.weekly.weekKey, getSeasonInfo(SEASON_EPOCH + 7 * DAY + 1000).weekKey);
  // Сезонная миссия на элиту сохранила прогресс, полученный на неделе 1.
  assert.equal(nextWeek.season.missions.progress['s_elite8'], 3);
});

test('season: сезонные миссии — прогресс копится через недели, выдача крупная', () => {
  let s = applySeasonMissionProgress(createDefaultProgress().season, 'league_battles', 10, T0);
  s = applySeasonMissionProgress(s, 'league_battles', 5, SEASON_EPOCH + 10 * DAY);
  const prog = { ...createDefaultProgress(), season: s };
  const st = getSeasonMissionStatus(prog, SEASON_EPOCH + 10 * DAY);
  const m = SEASON_MISSIONS.find((d) => d.kind === 'league_battles')!;
  assert.equal(st.progress[m.id], 15);
  const r = claimSeasonMission(prog, m.id, 'season', SEASON_EPOCH + 10 * DAY);
  assert.ok(r);
  assert.ok(r!.gp >= 100);
  assert.ok((r!.diamonds ?? 0) > 0);
  assert.ok(r!.prog.season!.missions.claimed.includes(m.id));
});

test('season: смена сезона сбрасывает сезонный прогресс, сохраняет титулы и лучший ранг', () => {
  const prog0 = createDefaultProgress();
  const withSeason = {
    ...prog0,
    titles: ['Титул: Золото Пламени'],
    bestSeasonRank: 2,
    season: {
      ...prog0.season!,
      key: getSeasonKey(T0),
      gp: 2000,
      premium: true,
      claimedFree: [1, 2, 3],
      weekly: { weekKey: getSeasonInfo(T0).weekKey, progress: { x: 5 }, claimed: ['x'] },
      missions: { progress: { s_tower15: 4 }, claimed: [] },
      ranksClaimed: [1, 2],
      dailyGp: { dayKey: '', got: 500 },
    },
  };
  // Тот же сезон — прогресс сохраняется (ключ сезона = ключ T0).
  const same = syncSeasonState(withSeason.season, T0);
  assert.equal(same.gp, 2000);
  assert.equal(same.premium, true);
  assert.deepEqual(same.claimedFree, [1, 2, 3]);
  // Ключ другого сезона — всё сезонное сброшено.
  const later = syncSeasonState({ ...withSeason.season, key: -1 }, T0);
  assert.equal(later.gp, 0);
  assert.equal(later.premium, false);
  assert.deepEqual(later.claimedFree, []);
  assert.deepEqual(later.weekly.claimed, []);
  assert.deepEqual(later.ranksClaimed, []);
  // Через normalizeProgress: titles/bestSeasonRank остаются в профиле, сезон сброшен на текущий.
  const normalized = normalizeProgress({ ...withSeason, season: { ...withSeason.season, key: -1 } });
  assert.deepEqual(normalized.titles, ['Титул: Золото Пламени']);
  assert.equal(normalized.bestSeasonRank, 2);
  assert.equal(normalized.season!.gp, 0);
});

test('season: normalizeProgress — старый сейв без полей, битые поля и новый сезон', () => {
  // Старый сейв (без season и новых полей) → дефолты.
  const old = normalizeProgress({ stage: 5, gold: 100, diamonds: 50 });
  assert.ok(old.season);
  assert.equal(old.season!.gp, 0);
  assert.equal(old.season!.premium, false);
  assert.deepEqual(old.hardCleared, []);
  assert.deepEqual(old.nightCleared, []);
  assert.deepEqual(old.titles, []);
  assert.equal(old.bestSeasonRank, 0);
  assert.equal(old.towerBest, 0);

  // Битые значения → безопасные дефолты.
  const broken = normalizeProgress({
    season: { key: 0, gp: -50, claimedFree: 'x', claimedPremium: [1, 'a', null], premium: 'yes', weekly: null, missions: null, dailyGp: { dayKey: 5, got: 'many' }, ranksClaimed: [0, -1] } as never,
    hardCleared: [1, 2, 2, 99, 'a', 0] as never,
    nightCleared: 'oops' as never,
    titles: ['', 123, 'Титул: Заря', 'Титул: Заря'] as never,
    bestSeasonRank: 99,
    towerBest: -3,
    towerFloor: 41,
  });
  assert.ok(broken.season!.gp >= 0);
  assert.equal(broken.bestSeasonRank, 5);
  assert.equal(broken.towerBest, 0);
  assert.equal(broken.towerFloor, 41); // бесконечная башня не клампится
  assert.deepEqual(broken.titles, ['Титул: Заря']);
  assert.deepEqual(broken.hardCleared, [1, 2]);
  assert.deepEqual(broken.nightCleared, []);
  assert.equal(broken.season!.weekly.progress && typeof broken.season!.weekly.progress, 'object');
});

test('2.4: герой недели испытаний ротируется по дате', () => {
  const dayIdx = Math.floor(T0 / DAY);
  const weekStart = T0 - ((dayIdx + 3) % 7) * DAY;
  // Внутри одной недели герой не меняется.
  assert.equal(getWeekNumber(weekStart), getWeekNumber(weekStart + 6 * DAY));
  assert.equal(getWeeklyTrialHero(weekStart), getWeeklyTrialHero(weekStart + 6 * DAY));
  assert.equal(getWeekNumber(weekStart + 7 * DAY), getWeekNumber(weekStart) + 1);
  // Ротация: следующая неделя даёт другого героя.
  assert.notEqual(getWeeklyTrialHero(weekStart), getWeeklyTrialHero(weekStart + 7 * DAY));
  // Пул: только играбельные герои, бонус +30% БМ и доп. награда.
  const hero = getWeeklyTrialHero(weekStart);
  assert.ok(WEEKLY_TRIAL_HERO_POOL.includes(hero));
  assert.equal(isWeeklyTrialHero(hero, weekStart), true);
  assert.equal(isWeeklyTrialHero(WEEKLY_TRIAL_HERO_POOL.find((id) => id !== hero)!, weekStart), false);
  assert.equal(WEEKLY_TRIAL_BONUS, 0.3);
  assert.ok(WEEKLY_TRIAL_REWARD.gold > 0 && WEEKLY_TRIAL_REWARD.diamonds > 0);
  // Через полный цикл пула герой повторяется.
  const cycle = WEEKLY_TRIAL_HERO_POOL.length * 7 * DAY;
  assert.equal(getWeeklyTrialHero(weekStart + cycle), hero);
});

test('2.5: сезон лиги — 10 туров, плей-офф, повышение и титул', () => {
  const prog: GameProgress = createDefaultProgress();
  const start = getLeagueSeason(prog, T0);
  assert.deepEqual(start, {
    seasonKey: getSeasonInfo(T0).key,
    tour: 0,
    wins: 0,
    losses: 0,
    status: 'active',
  });
  assert.equal(start.titleEarned, undefined);
  const schedule = getLeagueSeasonSchedule(start.seasonKey);
  assert.equal(schedule.length, LEAGUE_TOURS);
  assert.ok(schedule.every((i) => i >= 0 && i < 7));
  assert.equal(getLeagueSeasonOpponent(prog, T0), schedule[0]);

  // Чужая неделя сезона сбрасывает прогресс лиги.
  const stale = {
    ...prog,
    league: { log: [], wins: [], rounds: [], order: 0 as const, season: { ...start, tour: 5 } },
  };
  assert.equal(getLeagueSeason(stale, T0 + SEASON_LENGTH_MS + DAY).tour, 0);

  // 6 побед из 10 → плей-офф.
  let current = prog;
  for (let i = 0; i < LEAGUE_TOURS; i++) {
    assert.equal(getLeagueSeasonOpponent(current, T0), schedule[i]);
    const res = applyLeagueSeasonResult(current, schedule[i], i < LEAGUE_PLAYOFF_MIN_WINS, T0);
    assert.equal(res.reward, null);
    current = { ...current, league: res.league };
  }
  let season = getLeagueSeason(current, T0);
  assert.equal(season.tour, LEAGUE_TOURS);
  assert.equal(season.wins, LEAGUE_PLAYOFF_MIN_WINS);
  assert.equal(season.losses, LEAGUE_TOURS - LEAGUE_PLAYOFF_MIN_WINS);
  assert.equal(season.status, 'playoff');
  // Результат не из календаря не засчитывается.
  const bogusRival = ((schedule[0] + 1) % 7 + 1) % 7;
  if (bogusRival !== getLeagueTier(0).playoffRival) {
    const ignored = applyLeagueSeasonResult(current, bogusRival, true, T0);
    assert.equal(ignored.reward, null);
  }
  // Победа в плей-офф → повышение, награда и титул.
  const playoffOpponent = getLeagueSeasonOpponent(current, T0);
  assert.equal(playoffOpponent, LEAGUE_TIERS[0].playoffRival);
  const win = applyLeagueSeasonResult(current, playoffOpponent!, true, T0);
  assert.deepEqual(win.reward, LEAGUE_TIERS[0].reward);
  assert.equal(win.title, LEAGUE_TIERS[0].title);
  assert.equal(win.league.order, 1);
  assert.equal(win.league.season!.status, 'promoted');
  assert.equal(win.league.season!.titleEarned, LEAGUE_TIERS[0].title);
  assert.equal(win.league.season!.seasonKey, start.seasonKey);
  assert.equal(getLeagueSeasonOpponent({ ...current, league: win.league }, T0), null);

  // Поражение в плей-офф → сезон закрыт без награды.
  const loseSeason = { ...current, league: { ...current.league!, season: { ...season, status: 'playoff' as const } } };
  const lose = applyLeagueSeasonResult(loseSeason, playoffOpponent!, false, T0);
  assert.equal(lose.reward, null);
  assert.equal(lose.title, null);
  assert.equal(lose.league.season!.status, 'finished');
  assert.equal(lose.league.order, 0);

  // Мало побед (5 из 10) → сезон завершён без плей-офф.
  let weak = prog;
  for (let i = 0; i < LEAGUE_TOURS; i++) {
    weak = { ...weak, league: applyLeagueSeasonResult(weak, schedule[i], i < LEAGUE_PLAYOFF_MIN_WINS - 1, T0).league };
  }
  season = getLeagueSeason(weak, T0);
  assert.equal(season.status, 'finished');
  assert.equal(getLeagueSeasonOpponent(weak, T0), null);

  // Золотая лига: титул гранд-чемпиона без повышения выше.
  const goldPlayoff = {
    ...prog,
    league: {
      log: [],
      wins: [],
      rounds: [],
      order: 2 as const,
      season: {
        seasonKey: start.seasonKey,
        tour: LEAGUE_TOURS,
        wins: LEAGUE_PLAYOFF_MIN_WINS,
        losses: LEAGUE_TOURS - LEAGUE_PLAYOFF_MIN_WINS,
        status: 'playoff' as const,
      },
    },
  };
  const crown = applyLeagueSeasonResult(goldPlayoff, LEAGUE_TIERS[2].playoffRival, true, T0);
  assert.equal(crown.title, LEAGUE_TIERS[2].title);
  assert.deepEqual(crown.reward, LEAGUE_TIERS[2].reward);
  assert.equal(crown.league.order, 2);
  assert.equal(crown.league.season!.status, 'champion');
});

test('2.5: старый сейв без сезона лиги и битые данные лиги нормализуются', () => {
  const old = normalizeProgress({ stage: 5, gold: 100 });
  assert.equal(old.league, undefined);

  const legacyLeague = normalizeProgress({
    stage: 5,
    league: { log: [], wins: [3, 'x', 3], rounds: [], order: 1 } as never,
  });
  assert.ok(legacyLeague.league);
  assert.equal(legacyLeague.league!.order, 1);
  assert.deepEqual(legacyLeague.league!.wins, [3, 3]);
  assert.equal(legacyLeague.league!.season!.seasonKey, getSeasonInfo().key);
  assert.equal(legacyLeague.league!.season!.tour, 0);
  assert.equal(legacyLeague.league!.season!.status, 'active');

  const broken = normalizeProgress({
    league: {
      order: 9,
      wins: 'oops',
      rounds: [-1, 'a', 2.7],
      log: [{ id: 'x', win: 1, text: 42 }, null],
      season: { seasonKey: getSeasonInfo().key, tour: 999, wins: -5, losses: 'z', status: 'bogus' },
    } as never,
  });
  assert.equal(broken.league!.order, 0);
  assert.deepEqual(broken.league!.rounds, [2]);
  assert.equal(broken.league!.season!.tour, LEAGUE_TOURS);
  assert.equal(broken.league!.season!.wins, 0);
  assert.equal(broken.league!.season!.losses, 0);
  assert.equal(broken.league!.season!.status, 'active');
  assert.equal(broken.league!.log[0].id, 0);
  assert.equal(broken.league!.log[0].text, '');
});

test('season: премиум-награды не выдаются без премиума', () => {
  const prog = withGp(SEASON_LEVEL_THRESHOLDS[5]); // 6 уровней, без премиума
  const st = getSeasonPassStatus(prog, T0);
  assert.equal(st.level, 6);
  assert.deepEqual(st.claimablePremium, []);
  assert.equal(claimSeasonRewards(prog, 'premium', undefined, T0), null);
  assert.equal(getClaimableSeasonCounts(prog, T0).premium, 0);
  assert.equal(getClaimableSeasonCounts(prog, T0).free, 6);
});
