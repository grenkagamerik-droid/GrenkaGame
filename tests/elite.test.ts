// Элитные этапы кампании: прогресс eliteCleared, доступность, уровень, награды
// и контекст подготовки. Движок (engine.ts) в Node не инстанцируется (canvas),
// поэтому его проводка eliteStage проверяется смоук-прогоном в браузере
// (scripts/smoke-battle.mjs / probe), а здесь — чистая логика data.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ELITE_FIRST_CLEAR_DIAMONDS_BASE,
  ELITE_FIRST_CLEAR_SHARDS,
  LEGEND_HERO_IDS,
  MAX_CAMPAIGN_STAGE,
  STAGE_ELITE_LEVEL_BONUS,
  buildPreBattleContext,
  createDefaultProgress,
  getBattleAdvice,
  getCampfireQuote,
  getChapterIndex,
  getEliteRewards,
  getStageEliteLevel,
  getStageElitePower,
  getStageEnemyIds,
  getStageEnemyLevel,
  getStageEnemyPower,
  getStageLabel,
  getStageRewards,
  isStageEliteCleared,
  isStageEliteUnlocked,
  normalizeProgress,
} from '../src/game/data.ts';
import type { BattleResultData, GameProgress } from '../src/game/types.ts';

function progAt(stage: number, eliteCleared?: number[]): GameProgress {
  const p = createDefaultProgress();
  p.stage = stage;
  if (eliteCleared) p.eliteCleared = eliteCleared;
  return p;
}

test('elite: createDefaultProgress содержит пустой eliteCleared', () => {
  assert.deepEqual(createDefaultProgress().eliteCleared, []);
});

test('elite: normalizeProgress санитизирует eliteCleared', () => {
  // Старый сейв без поля → [].
  const oldSave = normalizeProgress({ stage: 4 } as Partial<GameProgress>);
  assert.deepEqual(oldSave.eliteCleared, []);

  // Мусор, дубли, дроби, отрицательные, ноль и выход за MAX_CAMPAIGN_STAGE отбрасываются.
  const dirty = normalizeProgress({
    stage: 10,
    eliteCleared: [3, 'x', 2.5, 0, -1, MAX_CAMPAIGN_STAGE + 1, 1, 3, 2, null, NaN] as unknown as number[],
  } as Partial<GameProgress>);
  assert.deepEqual(dirty.eliteCleared, [1, 2, 3]);

  // Валидный список сохраняется отсортированным по возрастанию.
  const clean = normalizeProgress({ stage: 10, eliteCleared: [5, 1, 4] } as Partial<GameProgress>);
  assert.deepEqual(clean.eliteCleared, [1, 4, 5]);
});

test('elite: элита открывается только на пройденных этапах', () => {
  const p = progAt(5);
  assert.equal(isStageEliteUnlocked(p, 1), true);
  assert.equal(isStageEliteUnlocked(p, 4), true);
  assert.equal(isStageEliteUnlocked(p, 5), false, 'текущий этап ещё не пройден');
  assert.equal(isStageEliteUnlocked(p, 6), false, 'будущий этап недоступен');
  assert.equal(isStageEliteUnlocked(p, 0), false);
  assert.equal(isStageEliteUnlocked(p, -1), false);
  assert.equal(isStageEliteUnlocked(p, 1.5), false);
  assert.equal(isStageEliteUnlocked(p, MAX_CAMPAIGN_STAGE + 1), false);

  // В самом начале кампании элиты нет.
  const start = progAt(1);
  for (let s = 1; s <= MAX_CAMPAIGN_STAGE; s++) {
    assert.equal(isStageEliteUnlocked(start, s), false, `этап ${s} не должен быть доступен на старте`);
  }
  // После полного прохождения доступны все 20.
  const done = progAt(MAX_CAMPAIGN_STAGE + 1);
  for (let s = 1; s <= MAX_CAMPAIGN_STAGE; s++) {
    assert.equal(isStageEliteUnlocked(done, s), true, `этап ${s} должен быть доступен в финале`);
  }
});

test('elite: isStageEliteCleared читает eliteCleared', () => {
  const p = progAt(6, [1, 3]);
  assert.equal(isStageEliteCleared(p, 1), true);
  assert.equal(isStageEliteCleared(p, 3), true);
  assert.equal(isStageEliteCleared(p, 2), false);
  // Без поля (старый сейв) — false, без исключений.
  const legacy = progAt(6);
  delete legacy.eliteCleared;
  assert.equal(isStageEliteCleared(legacy, 1), false);
});

test('elite: уровень врагов элиты = обычный уровень + 5', () => {
  assert.equal(STAGE_ELITE_LEVEL_BONUS, 5);
  for (let s = 1; s <= MAX_CAMPAIGN_STAGE; s++) {
    assert.equal(getStageEliteLevel(s), getStageEnemyLevel(s) + 5, `этап ${s}`);
    assert.equal(
      getStageEliteLevel(s) - getStageEnemyLevel(s),
      STAGE_ELITE_LEVEL_BONUS,
      `этап ${s}: разница уровней`
    );
  }
  // Клампится как обычный уровень.
  assert.equal(getStageEliteLevel(0), getStageEliteLevel(1));
  assert.equal(getStageEliteLevel(999), getStageEliteLevel(MAX_CAMPAIGN_STAGE));
});

test('elite: превью силы элиты выше обычного этапа на всех 20 этапах', () => {
  // Кривая элиты повторяет кривую силы этапа, поэтому на границе глав элита
  // боссового этапа сильнее элиты следующего обычного — это ожидаемо;
  // проверяем только, что элита всегда сильнее своего обычного этапа.
  for (const fmt of [3, 5] as const) {
    for (let s = 1; s <= MAX_CAMPAIGN_STAGE; s++) {
      const base = getStageEnemyPower(s, fmt);
      const elite = getStageElitePower(s, fmt);
      assert.ok(elite > base, `этап ${s}/${fmt}: элита (${elite}) должна быть сильнее (${base})`);
      const ratio = elite / base;
      assert.ok(ratio >= 1.25 && ratio <= 1.75, `этап ${s}/${fmt}: непривычный коэффициент элиты ${ratio}`);
    }
  }
  // Повторный вызов даёт то же значение (чистая функция).
  assert.equal(getStageElitePower(1, 3), getStageElitePower(1, 3));
});

test('elite: награды первого прохождения и повтора', () => {
  assert.equal(ELITE_FIRST_CLEAR_DIAMONDS_BASE, 60);
  assert.equal(ELITE_FIRST_CLEAR_SHARDS, 10);

  for (let s = 1; s <= MAX_CAMPAIGN_STAGE; s++) {
    const base = getStageRewards(s);
    const first = getEliteRewards(s, true);
    const repeat = getEliteRewards(s, false);
    const expectedHero = LEGEND_HERO_IDS[(s - 1) % LEGEND_HERO_IDS.length];

    // Первое прохождение: золото ×2, алмазы 60 + 10×глава, 10 осколков нужной легенды.
    assert.equal(first.gold, base.goldReward * 2, `этап ${s}: золото ×2`);
    assert.equal(first.diamonds, 60 + 10 * getChapterIndex(s), `этап ${s}: алмазы`);
    assert.equal(first.shards, 10, `этап ${s}: осколки`);
    assert.equal(first.shardHeroId, expectedHero, `этап ${s}: герой осколков`);

    // Повтор: только золото этапа, без алмазов и осколков.
    assert.equal(repeat.gold, base.goldReward, `этап ${s}: золото повтора`);
    assert.equal(repeat.diamonds, 0, `этап ${s}: алмазы повтора`);
    assert.equal(repeat.shards, 0, `этап ${s}: осколки повтора`);
  }

  // Конкретные опорные значения (docs/BALANCE.md, «Элитные этапы»).
  assert.deepEqual(getEliteRewards(1, true), {
    gold: 1092,
    diamonds: 60,
    shards: 10,
    shardHeroId: 'angela',
  });
  assert.deepEqual(getEliteRewards(20, true), {
    gold: 4064,
    diamonds: 100,
    shards: 10,
    shardHeroId: LEGEND_HERO_IDS[19 % LEGEND_HERO_IDS.length],
  });
  assert.deepEqual(getEliteRewards(20, false), {
    gold: 2032,
    diamonds: 0,
    shards: 0,
    shardHeroId: LEGEND_HERO_IDS[19 % LEGEND_HERO_IDS.length],
  });
});

test('elite: buildPreBattleContext("elite") даёт элитный контекст и подсказку про первую награду', () => {
  const p = progAt(5);
  p.format = 3;
  const ctx = buildPreBattleContext('elite', p, 3);
  assert.equal(ctx.mode, 'elite');
  assert.equal(ctx.stageNum, 3);
  assert.equal(ctx.enemyLevel, getStageEliteLevel(3));
  assert.deepEqual(ctx.enemies, getStageEnemyIds(3, 3));
  assert.equal(ctx.enemyPower, getStageElitePower(3, 3));
  assert.match(ctx.title, /Элита/);
  assert.ok(ctx.title.includes(getStageLabel(3)));
  // До первого прохождения подсказка обещает награду, после — только золото.
  assert.match(ctx.tip, /Первая победа/);

  const cleared = progAt(5, [3]);
  cleared.format = 3;
  const again = buildPreBattleContext('elite', cleared, 3);
  assert.match(again.tip, /только золото/);
  // Враги/уровень не зависят от факта прохождения.
  assert.equal(again.enemyLevel, ctx.enemyLevel);
  assert.deepEqual(again.enemies, ctx.enemies);
});

test('elite: советы и костровые цитаты не путают элиту с обычной кампанией', () => {
  const base: BattleResultData = {
    win: true,
    stage: 4,
    training: false,
    trial: -1,
    practice: 1,
    goldEarned: 0,
    diamondsEarned: 0,
    interrupts: 0,
    events: { combo: 0, slam: 0, wave: 0, jump: 0, blocks: 0, protected: 0, volley: 0, first: '', rear: 0 },
    timerLeft: 30,
    allies: [],
    enemies: [],
  };
  const p = progAt(6);

  const winAdvice = getBattleAdvice({ ...base, eliteStage: 1, win: true }, p);
  assert.match(winAdvice, /Элитный этап/);
  assert.match(winAdvice, new RegExp(getStageLabel(1).replace('-', '-')));
  const loseAdvice = getBattleAdvice({ ...base, eliteStage: 20, win: false }, p);
  assert.match(loseAdvice, /Элита/);

  // Обычная победа на 1-4 по-прежнему ведёт к следующему этапу.
  assert.match(getBattleAdvice(base, p), /Далее/);

  // Цитата у костра только для обычной кампании, не для элиты.
  assert.ok(getCampfireQuote(base) !== null);
  assert.equal(getCampfireQuote({ ...base, eliteStage: 4 }), null);
});
