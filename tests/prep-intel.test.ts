// V11: чистые помощники экрана подготовки — награды, связки, фокус, досье.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COMBO_PAIRS,
  HERO_DB,
  createDefaultProgress,
  getEliteRewards,
  getLabyrinthRoomDef,
  getStageRewards,
  getTowerFloorDef,
  getFactionTowerFloorDef,
} from '../src/game/data.ts';
import {
  PREP_ORDERS,
  buildPrepBriefing,
  buildPrepCombos,
  buildPrepRewards,
  getPrepHeroBrief,
  getPrepFocusAdvice,
} from '../src/game/prepIntel.ts';
import { buildPreBattleContext } from '../src/game/data.ts';

test('V11 награды кампании: этап 4 даёт 2 свитка, золото/алмазы совпадают с getStageRewards', () => {
  const prog = createDefaultProgress();
  const ctx = buildPreBattleContext('campaign', prog, 4);
  const rewards = buildPrepRewards(prog, ctx);
  const base = getStageRewards(4);
  assert.equal(rewards.find((r) => r.kind === 'gold')?.value, base.goldReward.toLocaleString('ru-RU'));
  assert.equal(
    rewards.find((r) => r.kind === 'diamonds')?.value,
    base.diamondReward.toLocaleString('ru-RU')
  );
  assert.equal(rewards.find((r) => r.kind === 'scrolls')?.value, '×2');
  assert.equal(buildPrepRewards(prog, buildPreBattleContext('campaign', prog, 2)).some((r) => r.kind === 'scrolls'), false);
});

test('V11 награды сложности: первая победа показывает бонусные алмазы и осколки, повтор — нет', () => {
  const prog = createDefaultProgress();
  const firstCtx = buildPreBattleContext('campaign', prog, 5, undefined, 'hard');
  const first = buildPrepRewards(prog, firstCtx);
  assert.ok(first.some((r) => r.kind === 'shards' && r.firstClear === true));
  assert.ok(first.some((r) => r.kind === 'diamonds' && r.firstClear === true));

  const cleared = { ...prog, hardCleared: [5] };
  const again = buildPrepRewards(cleared, buildPreBattleContext('campaign', cleared, 5, undefined, 'hard'));
  assert.equal(again.some((r) => r.kind === 'shards'), false);
  assert.equal(again.some((r) => r.kind === 'diamonds' && r.firstClear), false);
});

test('V11 награды элиты: первая победа с осколками, повтор только золото', () => {
  const prog = createDefaultProgress();
  const firstCtx = buildPreBattleContext('elite', prog, 3);
  const first = buildPrepRewards(prog, firstCtx);
  const rw = getEliteRewards(3, true);
  assert.equal(first.find((r) => r.kind === 'gold')?.value, rw.gold.toLocaleString('ru-RU'));
  assert.ok(first.some((r) => r.kind === 'shards' && r.value.includes(HERO_DB[rw.shardHeroId].name)));
  assert.ok(first.some((r) => r.kind === 'diamonds'));

  const cleared = { ...prog, eliteCleared: [3] };
  const again = buildPrepRewards(cleared, buildPreBattleContext('elite', cleared, 3));
  assert.equal(again.some((r) => r.kind === 'shards'), false);
  assert.equal(again.some((r) => r.kind === 'diamonds'), false);
  assert.equal(again.find((r) => r.kind === 'gold')?.value, getEliteRewards(3, false).gold.toLocaleString('ru-RU'));
});

test('V11 награды башни, фракционной башни и лабиринта совпадают с правилами', () => {
  const prog = createDefaultProgress();
  const tower = buildPrepRewards(prog, buildPreBattleContext('tower', prog, 5));
  const tDef = getTowerFloorDef(5);
  assert.equal(tower.find((r) => r.kind === 'gold')?.value, tDef.goldReward.toLocaleString('ru-RU'));
  assert.equal(tower.find((r) => r.kind === 'info')?.value, tDef.modTitle);

  const ft = buildPrepRewards(prog, buildPreBattleContext('faction_tower', prog, 3, 'light'));
  const fDef = getFactionTowerFloorDef('light', 3);
  assert.equal(ft.find((r) => r.kind === 'gold')?.value, fDef.goldReward.toLocaleString('ru-RU'));
  if (fDef.shardReward) {
    assert.ok(ft.some((r) => r.kind === 'shards' && r.value.includes(HERO_DB[fDef.shardReward!.heroId].name)));
  }

  const labProg = {
    ...prog,
    labyrinth: {
      ...prog.labyrinth!,
      relics: ['ember_wrath' as const],
      mercenaryId: 'lumen' as const,
      branch: 'standard' as const,
    },
  };
  const lab = buildPrepRewards(labProg, buildPreBattleContext('labyrinth', labProg, 1));
  const lDef = getLabyrinthRoomDef(1, labProg, 'standard');
  assert.equal(lab.find((r) => r.kind === 'gold')?.value, lDef.goldReward.toLocaleString('ru-RU'));
  assert.ok(lab.some((r) => r.label === 'Реликвии' && r.note?.includes('Гнев Пламени')));
  assert.ok(lab.some((r) => r.label === 'Наёмник' && r.value === 'Люмен'));
});

test('V11 награды Мирового Лорда: сундуки, следующий порог и фазы', () => {
  const prog = { ...createDefaultProgress(), worldBossBest: 30_000 };
  const boss = buildPrepRewards(prog, buildPreBattleContext('boss', prog));
  assert.ok(boss.some((r) => r.kind === 'chest' && r.value.includes('25к')));
  const chest = boss.find((r) => r.kind === 'chest');
  assert.ok(chest?.note?.includes('Серебряный сундук'));
  assert.ok(boss.some((r) => r.kind === 'info' && r.label === 'Фазы Лорда' && r.value === '70к / 150к / 230к'));
});

test('V11 альманах связок: готовые, частичные и закрытые пары', () => {
  const all = buildPrepCombos(['bramor', 'mirel', 'garvin', 'kairo', 'dorel' as never]);
  assert.equal(all.total, COMBO_PAIRS.length);
  const ray = all.all.find((c) => c.from === 'bramor' && c.to === 'mirel')!;
  assert.equal(ray.state, 'ready');
  assert.equal(ray.fromPos, 0);
  assert.equal(ray.toPos, 1);
  const tide = all.all.find((c) => c.from === 'garvin' && c.to === 'aurel')!;
  assert.equal(tide.state, 'partial');
  assert.deepEqual(tide.missing, ['aurel']);
  const storm = all.all.find((c) => c.from === 'kairo' && c.to === 'zaria')!;
  assert.equal(storm.state, 'partial');
  assert.equal(all.count, 1);
  assert.equal(all.sorted[0].state, 'ready');
  // все 8 пар на месте и без дублей
  assert.equal(new Set(all.all.map((c) => `${c.from}-${c.to}`)).size, COMBO_PAIRS.length);
});

test('V11 фокус: лекарь важнее танка и босса; пустой враг — null', () => {
  assert.equal(getPrepFocusAdvice([]), null);
  const advice = getPrepFocusAdvice(['bramor', 'aurel', 'kairo']);
  assert.equal(advice?.id, 'aurel');
  assert.ok(advice?.reason.includes('Лекарь'));
  assert.equal(getPrepFocusAdvice(['guardian'])?.id, 'guardian');
});

test('V11 сводка: приказы Blood с точными цифрами, активные заклинание/план и заметки режимов', () => {
  assert.equal(PREP_ORDERS.length, 3);
  assert.ok(PREP_ORDERS[1].desc.includes('−10%'));
  assert.ok(PREP_ORDERS[2].desc.includes('+12%'));
  const prog = { ...createDefaultProgress(), activeSpell: 'inspire' as const, plan: 2 as const };
  const briefing = buildPrepBriefing(prog, buildPreBattleContext('boss', prog));
  assert.equal(briefing.spell.id, 'inspire');
  assert.equal(briefing.plan.name, 'Импульс');
  assert.ok(briefing.notes.some((n) => n.includes('70')));
  const towerBrief = buildPrepBriefing(prog, buildPreBattleContext('tower', prog, 5));
  assert.ok(towerBrief.notes.some((n) => n.includes('Модификатор яруса')));
});

test('V11 досье героя: ульта, пассивка, тактика и надетый артефакт', () => {
  const prog = createDefaultProgress();
  const brief = getPrepHeroBrief(prog, 'bramor');
  assert.ok(brief);
  assert.equal(brief!.name, HERO_DB.bramor.name);
  assert.equal(brief!.ultName, HERO_DB.bramor.ultName);
  assert.equal(brief!.passiveName, HERO_DB.bramor.passiveName);
  assert.ok(brief!.tactic.length > 10);
  assert.ok(brief!.itemName && brief!.itemName.length > 2);
  assert.equal(getPrepHeroBrief(prog, 'nobody' as never), null);
});
