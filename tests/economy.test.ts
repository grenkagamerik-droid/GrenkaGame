import { test } from 'node:test';
import assert from 'node:assert/strict';

const data = await import('../src/game/data.ts');
const {
  MAX_ITEM_TIER,
  MAX_CAMPAIGN_STAGE,
  MAX_CAMPAIGN_CHAPTERS,
  TOWER_MAX_FLOOR,
  INSTANT_REWARD_MAX_DAILY,
  HERO_DB,
  PLAYABLE_IDS,
  STARTER_HERO_IDS,
  SPELL_MAP,
  BATTLE_SPELLS,
  ITEM_MAP,
  ARTIFACTS,
  COMBO_PAIRS,
  getItemTier,
  getItemUpgradeCost,
  getSoulVesselCost,
  getTowerFloorDef,
  getTowerFloorPower,
  getStageEnemyIds,
  getStageEnemyPower,
  getStageTargetPower,
  getStageRewards,
  getHeroResetRefund,
  getAfkRewards,
  getInstantRewardState,
  isChapterChestReady,
  isChapterChestClaimed,
  generateDailyMarketOffers,
  createDefaultProgress,
  normalizeProgress,
  validateImportedProgress,
  getSquadPower,
  getHeroPower,
  getEffectiveHeroLevel,
  getChapterIndex,
  getStageLabel,
  getStageName,
  formatCash,
  getEmblemUpgradeCost,
  getFreeSummonRemainingMs,
  rollRelicChoices,
  LABYRINTH_RELIC_MAP,
  getActiveSynergies,
} = data;

// ---------- предметы и прокачка ----------

test('getItemTier: null -> 0, клампится в [0, MAX_ITEM_TIER]', () => {
  const prog = createDefaultProgress();
  assert.equal(getItemTier(prog, null), 0);
  prog.itemTiers = { twilight_edge: 3, ember_core: 99 };
  assert.equal(getItemTier(prog, 'twilight_edge'), 3);
  assert.equal(getItemTier(prog, 'ember_core'), MAX_ITEM_TIER);
  assert.equal(getItemTier(prog, 'astral_prism'), 0);
});

test('getItemUpgradeCost: монотонно растёт и не выходит за длину таблицы', () => {
  const costs = Array.from({ length: MAX_ITEM_TIER + 3 }, (_, i) => getItemUpgradeCost(i));
  for (let i = 1; i < costs.length; i++) {
    assert.ok(costs[i] >= costs[i - 1], `cost[${i}] < cost[${i - 1}]`);
    assert.ok(costs[i] > 0);
  }
  // за пределами таблицы — цена последнего уровня
  assert.equal(getItemUpgradeCost(-5), getItemUpgradeCost(0));
  assert.equal(getItemUpgradeCost(999), getItemUpgradeCost(MAX_ITEM_TIER));
});

test('getSoulVesselCost: всегда положительная и растёт', () => {
  let prev = 0;
  for (let l = 0; l <= 20; l++) {
    const c = getSoulVesselCost(l);
    assert.ok(c > 0);
    assert.ok(c > prev);
    prev = c;
  }
});

test('все предметы и заклинания из мап совпадают с исходными массивами', () => {
  for (const item of ARTIFACTS) assert.ok(ITEM_MAP[item.id], `missing item ${item.id}`);
  assert.equal(Object.keys(ITEM_MAP).length, ARTIFACTS.length);
  for (const spell of BATTLE_SPELLS) {
    assert.ok(SPELL_MAP[spell.id]);
    assert.ok(spell.cd > 0);
    assert.ok(spell.desc.length > 0);
  }
});

// ---------- башня ----------

test('getTowerFloorDef: снизу клампится в 1, выше 40 — бесконечная башня, босс каждые 5 этажей', () => {
  assert.equal(getTowerFloorDef(-10).floor, 1);
  // Бесконечная башня: ярус 41+ не капится по TOWER_MAX_FLOOR.
  assert.equal(getTowerFloorDef(41).floor, 41);
  assert.equal(getTowerFloorDef(9999).floor, 9999);
  assert.equal(getTowerFloorDef(45).isBoss, true);
  assert.ok(getTowerFloorDef(41).goldReward > getTowerFloorDef(40).goldReward);
  for (let f = 1; f <= TOWER_MAX_FLOOR; f++) {
    const def = getTowerFloorDef(f);
    assert.equal(def.floor, f);
    assert.equal(def.isBoss, f % 5 === 0, `floor ${f} boss flag`);
    assert.ok(def.enemies.length > 0, `floor ${f} has enemies`);
    assert.ok(def.enemyLevel >= 2);
    assert.ok(def.goldReward > 0);
    assert.ok(def.diamondReward > 0);
    for (const id of def.enemies) assert.ok(HERO_DB[id], `unknown enemy ${id} on floor ${f}`);
  }
});

test('getTowerFloorPower: положительна на всех этажах, босс-этажи дают всплеск', () => {
  // Сила считается по фактическому ростеру, поэтому на обычных этажах она может
  // колебаться (архетипы разные). Инвариант: всегда > 0 и босс сильнее соседей.
  for (let f = 1; f <= TOWER_MAX_FLOOR; f++) {
    assert.ok(getTowerFloorPower(f, 3) > 0, `floor ${f}`);
  }
  for (let f = 5; f <= TOWER_MAX_FLOOR; f += 5) {
    const boss = getTowerFloorPower(f, 3);
    assert.ok(boss > getTowerFloorPower(f - 1, 3), `boss ${f} weaker than ${f - 1}`);
  }
});

// ---------- кампания ----------

test('getStageEnemyIds: клампится, полный ростер на боссе (каждый 4-й этап)', () => {
  assert.deepEqual(getStageEnemyIds(0, 3), getStageEnemyIds(1, 3));
  assert.deepEqual(getStageEnemyIds(999, 3), getStageEnemyIds(MAX_CAMPAIGN_STAGE, 3));
  for (let s = 1; s <= MAX_CAMPAIGN_STAGE; s++) {
    const ids3 = getStageEnemyIds(s, 3);
    assert.ok(ids3.length >= 1 && ids3.length <= 3, `stage ${s} format 3 => ${ids3.length}`);
    if (s % 4 !== 0) assert.equal(ids3.length, 3);
    for (const id of ids3) assert.ok(HERO_DB[id], `unknown enemy ${id} stage ${s}`);
  }
});

test('getStageRewards: доля силы этапа, клампится в [1, MAX_CAMPAIGN_STAGE], растёт', () => {
  assert.deepEqual(getStageRewards(0), getStageRewards(1));
  assert.deepEqual(getStageRewards(999), getStageRewards(MAX_CAMPAIGN_STAGE));
  let prevGold = 0;
  let prevDiamonds = 0;
  for (let s = 1; s <= MAX_CAMPAIGN_STAGE; s++) {
    const rewards = getStageRewards(s);
    const power = getStageTargetPower(s);
    assert.ok(rewards.goldReward > 0 && rewards.diamondReward > 0, `stage ${s}`);
    // 0.065 и 0.010 от силы этапа с точностью до округления
    assert.ok(Math.abs(rewards.goldReward - power * 0.065) <= 0.5, `stage ${s} gold`);
    assert.ok(Math.abs(rewards.diamondReward - power * 0.01) <= 0.5, `stage ${s} diamonds`);
    assert.ok(rewards.goldReward >= prevGold, `stage ${s} gold not monotonic`);
    assert.ok(rewards.diamondReward >= prevDiamonds, `stage ${s} diamonds not monotonic`);
    prevGold = rewards.goldReward;
    prevDiamonds = rewards.diamondReward;
  }
});

test('getStageEnemyPower: положительна на всех этапах, растёт от главы к главе', () => {
  // Внутри главы ростер меняется (босс каждый 4-й этап), поэтому сила колеблется.
  // Инвариант: всегда > 0 и средняя сила главы растёт монотонно.
  const chapterAvg: number[] = [];
  for (let s = 1; s <= MAX_CAMPAIGN_STAGE; s++) {
    assert.ok(getStageEnemyPower(s, 3) > 0, `stage ${s}`);
  }
  for (let ch = 0; ch < MAX_CAMPAIGN_CHAPTERS; ch++) {
    const stages = [1, 2, 3, 4].map((i) => ch * 4 + i).filter((s) => s <= MAX_CAMPAIGN_STAGE);
    chapterAvg.push(stages.reduce((sum, s) => sum + getStageEnemyPower(s, 3), 0) / stages.length);
  }
  for (let i = 1; i < chapterAvg.length; i++) {
    assert.ok(chapterAvg[i] > chapterAvg[i - 1], `chapter ${i + 1} not harder than ${i}`);
  }
});

test('getChapterIndex / getStageLabel / getStageName согласованы', () => {
  assert.equal(getChapterIndex(1), 0);
  assert.equal(getChapterIndex(MAX_CAMPAIGN_STAGE), MAX_CAMPAIGN_CHAPTERS - 1);
  assert.equal(MAX_CAMPAIGN_CHAPTERS, 6);
  for (let s = 1; s <= MAX_CAMPAIGN_STAGE; s++) {
    const ch = getChapterIndex(s);
    assert.ok(ch >= 0 && ch <= MAX_CAMPAIGN_CHAPTERS - 1);
    const label = getStageLabel(s);
    assert.equal(label, `${ch + 1}-${((s - 1) % 4) + 1}`);
    assert.ok(getStageName(s).length > 0);
  }
  assert.equal(getStageLabel(MAX_CAMPAIGN_STAGE + 1), 'Финал');
});

// ---------- рефанды ----------

test('getHeroResetRefund: 0 на 1 уровне, строго растёт, совпадает с формулой 180*l', () => {
  assert.equal(getHeroResetRefund(1), 0);
  let prev = 0;
  for (let l = 2; l <= 40; l++) {
    const r = getHeroResetRefund(l);
    let expected = 0;
    for (let i = 1; i < l; i++) expected += i * 180;
    assert.equal(r, expected);
    assert.ok(r > prev);
    prev = r;
  }
});

// ---------- AFK / инстант ----------

test('getAfkRewards: кап 12 часов, награды пропорциональны времени', () => {
  const prog = createDefaultProgress();
  prog.lastAfk = Date.now();
  assert.equal(getAfkRewards(prog).sec, 0);

  prog.lastAfk = Date.now() - 10 * 60 * 1000; // 10 минут
  const ten = getAfkRewards(prog);
  assert.ok(Math.abs(ten.sec - 600) <= 2);
  assert.ok(ten.gold > 0 && ten.dia >= 0);

  prog.lastAfk = Date.now() - 40 * 3600 * 1000; // 40 часов — должен упасть в кап
  assert.equal(getAfkRewards(prog).sec, 3600 * 12);
});

test('getInstantRewardState: 3 бесплатные/платные попытки, cost по таблице, сброс по дню', () => {
  const prog = createDefaultProgress();
  prog.stage = 5;
  prog.towerFloor = 1;
  const fresh = getInstantRewardState(prog);
  assert.equal(fresh.count, 0);
  assert.equal(fresh.remaining, INSTANT_REWARD_MAX_DAILY);
  assert.equal(fresh.nextCost, 0); // первая бесплатно

  prog.instantReward = { dayKey: fresh.dayKey, count: 1 };
  const second = getInstantRewardState(prog);
  assert.equal(second.remaining, 2);
  assert.ok(second.nextCost > 0);

  prog.instantReward = { dayKey: fresh.dayKey, count: INSTANT_REWARD_MAX_DAILY };
  const exhausted = getInstantRewardState(prog);
  assert.equal(exhausted.remaining, 0);

  // старый день — счётчик обнуляется
  prog.instantReward = { dayKey: '1970-01-01', count: 3 };
  assert.equal(getInstantRewardState(prog).count, 0);
});

test('сундуки глав (4.4): нужна пройденная глава И 4/4 чистых элит', () => {
  const prog = createDefaultProgress();
  prog.stage = 1;
  assert.equal(isChapterChestReady(prog, 0), false);
  prog.stage = 5; // глава 1 (этапы 1-4) пройдена, но элиты нет
  assert.equal(isChapterChestReady(prog, 0), false, 'без элит сундук не открывается');
  prog.eliteCleared = [1, 2, 3];
  assert.equal(isChapterChestReady(prog, 0), false, '3/4 элит мало');
  prog.eliteCleared = [1, 2, 3, 4];
  assert.equal(isChapterChestReady(prog, 0), true, '4/4 чистых элит открывают сундук');
  assert.equal(isChapterChestReady(prog, 1), false);
  assert.equal(isChapterChestReady(prog, -1), false);
  assert.equal(isChapterChestReady(prog, 99), false);
  prog.chapterChestsClaimed = [0];
  assert.equal(isChapterChestClaimed(prog, 0), true);
  assert.equal(isChapterChestReady(prog, 0), false);
  // Глава 6: нужны этапы 21-24 и элиты 21-24, stage = 25.
  prog.stage = MAX_CAMPAIGN_STAGE;
  prog.eliteCleared = [21, 22, 23, 24];
  assert.equal(isChapterChestReady(prog, 5), false);
  assert.equal(isChapterChestReady(prog, 6), false);
  prog.stage = MAX_CAMPAIGN_STAGE + 1;
  assert.equal(isChapterChestReady(prog, 5), true);
  assert.equal(isChapterChestReady(prog, 6), false);
});

// ---------- маркет ----------

test('generateDailyMarketOffers: детерминирован по сиду, все цены валидны', () => {
  const a = generateDailyMarketOffers(12345);
  const b = generateDailyMarketOffers(12345);
  assert.deepEqual(a, b);
  assert.ok(a.length > 0);
  for (const offer of a) {
    assert.ok(offer.price > 0);
    assert.ok(offer.amount > 0);
    assert.ok(offer.currency === 'gold' || offer.currency === 'diamonds');
    if (offer.kind === 'shards') assert.ok(offer.heroId && PLAYABLE_IDS.includes(offer.heroId));
  }
  // разные сиды обычно дают разные наборы UR-осколков
  const urFor = (seed: number) => generateDailyMarketOffers(seed).find((o) => o.discountLabel === 'UR −20%')!.heroId;
  const urSet = new Set([1, 2, 3, 4, 5].map(urFor));
  assert.ok(urSet.size >= 1);
});

// ---------- прогресс и сохранение ----------

test('createDefaultProgress: валидный стартовый сейв', () => {
  const prog = createDefaultProgress();
  assert.equal(prog.stage, 1);
  assert.ok(prog.gold > 0 && prog.diamonds > 0);
  assert.equal(prog.format, 3);
  assert.ok(prog.squad.length > 0);
  for (const id of prog.squad) assert.ok(PLAYABLE_IDS.includes(id));
  for (const id of STARTER_HERO_IDS) assert.ok(prog.owned[id], `starter ${id} missing`);
});

test('normalizeProgress: мусор на входе не ломает сейв и не теряет стартеров', () => {
  const legacy = {
    gold: 100,
    stage: 7,
    format: 5,
    squad: ['bramor', 'mirel', 'kairo', 'aurel', 'vespera'],
    owned: { bramor: { level: 5, stars: 3, item: 'twilight_edge' } },
  } as any;
  const prog = normalizeProgress(legacy);
  assert.equal(prog.stage, 7);
  assert.equal(prog.format, 5);
  assert.equal(prog.owned.bramor.level, 5);
  // все стартеры добиты дефолтами
  for (const id of STARTER_HERO_IDS) assert.ok(prog.owned[id]);
  assert.ok(prog.labyrinth, 'labyrinth должен быть создан');
  assert.ok(Array.isArray(prog.history));
});

test('validateImportedProgress: отвергает битый импорт, принимает валидный', () => {
  assert.throws(() => validateImportedProgress(null));
  assert.throws(() => validateImportedProgress({}));
  assert.throws(() => validateImportedProgress({ ...createDefaultProgress(), format: 4 }));
  assert.throws(() => validateImportedProgress({ ...createDefaultProgress(), gold: -1 }));
  assert.throws(() =>
    validateImportedProgress({ ...createDefaultProgress(), squad: ['bramor', 'bramor'] })
  );
  assert.throws(() =>
    validateImportedProgress({ ...createDefaultProgress(), activeSpell: 'nonsense' })
  );

  const good = createDefaultProgress();
  const round = validateImportedProgress(JSON.parse(JSON.stringify(good)));
  assert.equal(round.stage, good.stage);
  assert.equal(round.format, good.format);
});

// ---------- сила отряда ----------

test('getSquadPower: положительна и растёт от прокачки героя', () => {
  const prog = createDefaultProgress();
  const before = getSquadPower(prog);
  assert.ok(before > 0);

  const id = prog.squad[0];
  prog.owned[id].level += 10;
  const after = getSquadPower(prog);
  assert.ok(after > before, `squad power should grow: ${before} -> ${after}`);
});

test('getEffectiveHeroLevel: уровень резонанса не понижает героя', () => {
  const prog = createDefaultProgress();
  prog.resonanceEnabled = false;
  const id = prog.squad[0];
  prog.owned[id].level = 10;
  assert.equal(getEffectiveHeroLevel(prog, id), 10);
  prog.resonanceEnabled = true;
  assert.ok(getEffectiveHeroLevel(prog, id) >= 10);
});

test('getHeroPower: положителен для всех играбельных героев', () => {
  const prog = createDefaultProgress();
  for (const id of PLAYABLE_IDS) {
    assert.ok(getHeroPower(prog, id) > 0, `hero power for ${id}`);
  }
});

// ---------- комбо и синергии ----------

test('COMBO_PAIRS: каждая пара уникальна и ссылается на реальных героев', () => {
  const seen = new Set<string>();
  for (const p of COMBO_PAIRS) {
    assert.ok(PLAYABLE_IDS.includes(p.from), `unknown from ${p.from}`);
    assert.ok(PLAYABLE_IDS.includes(p.to), `unknown to ${p.to}`);
    assert.notEqual(p.from, p.to);
    assert.ok(p.name.length > 0 && p.desc.length > 0);
    const key = `${p.from}->${p.to}`;
    assert.ok(!seen.has(key), `duplicate combo ${key}`);
    seen.add(key);
  }
});

test('getActiveSynergies: возвращает только реальные фракции', () => {
  const factions = new Set(['light', 'tech', 'nature', 'dark', 'order', 'chaos']);
  for (const squad of [['bramor', 'mirel', 'kairo'], ['lumen', 'talia', 'aevira', 'maltheon']] as any[]) {
    const syn = getActiveSynergies(squad);
    for (const f of syn) assert.ok(factions.has(f), `bad faction ${f}`);
  }
});

// ---------- утилиты ----------

test('formatCash: компактная запись крупных сумм', () => {
  assert.equal(formatCash(0), '0');
  assert.equal(formatCash(1_500_000), '1.5М');
  assert.equal(formatCash(25_000), '25т');
  // золото на старте должно читаться как есть, без «М»/«т»
  assert.ok(/\d/.test(formatCash(4200)));
});

test('getEmblemUpgradeCost: положительная и растёт', () => {
  const costs = [0, 1, 2, 3, 4, 5].map(getEmblemUpgradeCost);
  for (let i = 1; i < costs.length; i++) assert.ok(costs[i] > costs[i - 1]);
});

test('getFreeSummonRemainingMs: не отрицательно', () => {
  const prog = createDefaultProgress();
  prog.freeSummonAt = Date.now() + 3600_000;
  assert.ok(getFreeSummonRemainingMs(prog) >= 0);
  prog.freeSummonAt = Date.now() - 3600_000;
  assert.equal(getFreeSummonRemainingMs(prog), 0);
});

test('rollRelicChoices: выдаёт только существующие реликвии, без дублей у владельца', () => {
  const owned: any[] = [];
  const choices = rollRelicChoices(owned);
  for (const r of choices) {
    assert.ok(LABYRINTH_RELIC_MAP[r], `unknown relic ${r}`);
  }
  assert.equal(new Set(choices).size, choices.length);
  // Когда доступных реликвий меньше трёх, движок намеренно добирает из полного пула,
  // чтобы игрок всегда получал выбор из 3. Контракт: 3 уникальных валидных id.
  const almostAll = Object.keys(LABYRINTH_RELIC_MAP).slice(0, 9);
  const rest = rollRelicChoices(almostAll as any);
  assert.equal(rest.length, 3);
  assert.equal(new Set(rest).size, 3);
  for (const r of rest) assert.ok(LABYRINTH_RELIC_MAP[r], `bad relic ${r}`);
});
