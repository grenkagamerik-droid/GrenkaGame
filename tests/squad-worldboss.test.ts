// Регрессии DOGFOOD_REPORT: сундуки Мирового Лорда (P1-1) и «Лучшие» с учётом
// синергий (P1-4). pickBestSquad обязан не уступить старому выбору топ-5 по
// личной мощи и максимизировать getSquadPower.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAYABLE_IDS,
  WORLD_BOSS_TIERS,
  WORLD_BOSS_PHASE_DMG,
  WORLD_BOSS_PHASES,
  getWorldBossPhase,
  createDefaultProgress,
  getActiveSynergies,
  getClaimedWorldBossTiers,
  getHeroPower,
  getSquadPower,
  getUnlockedHeroIds,
  getWorldBossClaimSummary,
  pickBestSquad,
} from '../src/game/data.ts';
import type { GameProgress, PlayableHeroId } from '../src/game/types.ts';

function topByIndividualPower(prog: GameProgress, size: number): PlayableHeroId[] {
  return [...getUnlockedHeroIds(prog)]
    .sort((a, b) => getHeroPower(prog, b) - getHeroPower(prog, a))
    .slice(0, size);
}

function squadPowerWith(prog: GameProgress, squad: PlayableHeroId[]): number {
  return getSquadPower({ ...prog, squad });
}

function allCombos(ids: PlayableHeroId[], size: number): PlayableHeroId[][] {
  const out: PlayableHeroId[][] = [];
  const cur: PlayableHeroId[] = [];
  const walk = (start: number, depth: number) => {
    if (depth === size) {
      out.push([...cur]);
      return;
    }
    for (let i = start; i <= ids.length - (size - depth); i++) {
      cur[depth] = ids[i];
      walk(i + 1, depth + 1);
    }
  };
  walk(0, 0);
  return out;
}

test('pickBestSquad: формат 5 учитывает синергии и бьёт топ-5 по личной мощи', () => {
  const prog = createDefaultProgress();
  prog.format = 5;

  const oldTop = topByIndividualPower(prog, 5);
  const picked = pickBestSquad(prog);

  assert.equal(picked.length, 5);
  assert.equal(new Set(picked).size, 5);
  for (const id of picked) assert.ok(getUnlockedHeroIds(prog).includes(id), `закрытый герой ${id}`);

  const oldPower = squadPowerWith(prog, oldTop);
  const newPower = squadPowerWith(prog, picked);
  assert.ok(
    newPower >= oldPower,
    `pickBestSquad (${newPower}) слабее старого топа по личной мощи (${oldPower})`
  );
  // В дефолтном прогрессе старый выбор терял синергию Технологий — новый обязан быть строго лучше.
  assert.ok(newPower > oldPower, 'синергия не дала прироста над топом по личной мощи');
  assert.ok(
    getActiveSynergies(picked).length >= getActiveSynergies(oldTop).length,
    'состав с меньшим числом синергий'
  );
});

test('pickBestSquad: формат 5 на дефолтном ростере совпадает с полным перебором', () => {
  const prog = createDefaultProgress();
  prog.format = 5;
  const unlocked = getUnlockedHeroIds(prog);
  assert.equal(unlocked.length, 10);

  let bruteBest = 0;
  for (const combo of allCombos(unlocked, 5)) {
    bruteBest = Math.max(bruteBest, squadPowerWith(prog, combo));
  }

  const picked = pickBestSquad(prog);
  assert.equal(squadPowerWith(prog, picked), bruteBest);
});

test('pickBestSquad: формат 3 держит размер 3 и не хуже топа по личной мощи', () => {
  const prog = createDefaultProgress();
  prog.format = 3;

  const picked = pickBestSquad(prog);
  assert.equal(picked.length, 3);
  assert.equal(new Set(picked).size, 3);

  const oldTop = topByIndividualPower(prog, 3);
  assert.ok(squadPowerWith(prog, picked) >= squadPowerWith(prog, oldTop));
  assert.ok(squadPowerWith(prog, picked) >= getSquadPower(prog));
});

test('pickBestSquad: 16 открытых героев, формат 5 — перебор C(16,5) без потери качества', () => {
  const prog = createDefaultProgress();
  prog.format = 5;
  for (const id of PLAYABLE_IDS) {
    prog.owned[id] = { ...prog.owned[id], unlocked: true, level: 1, stars: 1, item: null };
  }
  const picked = pickBestSquad(prog);
  assert.equal(picked.length, 5);
  assert.equal(new Set(picked).size, 5);

  const pickedPower = squadPowerWith(prog, picked);
  assert.ok(pickedPower >= squadPowerWith(prog, topByIndividualPower(prog, 5)));
  assert.ok(pickedPower >= getSquadPower(prog));
  // Известный сильный синергетический набор (Свет + Порядок + Хаос) не должен быть слабее.
  assert.ok(pickedPower >= squadPowerWith(prog, ['bramor', 'garvin', 'isolda', 'aevira', 'maltheon']));
});

test('pickBestSquad: открытых меньше формата — возвращает всех открытых', () => {
  const prog = createDefaultProgress();
  prog.format = 5;
  for (const id of PLAYABLE_IDS) {
    prog.owned[id] = { ...prog.owned[id], unlocked: id === 'bramor' || id === 'mirel' };
  }
  const picked = pickBestSquad(prog);
  assert.deepEqual([...picked].sort(), ['bramor', 'mirel']);
});

// ---------- Мировой Лорд: награды всех младших сундуков ----------

test('getWorldBossClaimSummary: взятие tier 2 начисляет награды tier 1 и tier 2', () => {
  const prog = createDefaultProgress();
  prog.worldBossBest = 108_569;
  prog.worldBossClaimedTier = 0;

  const claim = getWorldBossClaimSummary(prog, 2);
  assert.ok(claim);
  assert.equal(claim.tier, 2);
  assert.deepEqual(claim.tiers, [1, 2]);
  assert.equal(claim.gold, 900 + 1800);
  assert.equal(claim.diamonds, 180 + 320);
  assert.equal(claim.scrolls, 1 + 2);
  assert.equal(getClaimedWorldBossTiers(prog).length, 0);
});

test('getWorldBossClaimSummary: после взятия tier 2 младшие больше не начисляются, счётчик = 2', () => {
  const prog = createDefaultProgress();
  prog.worldBossBest = 108_569;
  const first = getWorldBossClaimSummary(prog, 2);
  assert.ok(first);
  const after = { ...prog, worldBossClaimedTier: first.tier };

  assert.deepEqual(getClaimedWorldBossTiers(after), [1, 2]);
  assert.equal(getClaimedWorldBossTiers(after).length, 2);
  assert.equal(getWorldBossClaimSummary(after, 1), null);
  assert.equal(getWorldBossClaimSummary(after, 2), null);
  // tier 3 ещё не достигнут по урону
  assert.equal(getWorldBossClaimSummary(after, 3), null);

  // Добрали урон до золотого сундука — начисляется только он.
  const strong = { ...after, worldBossBest: 140_000 };
  const third = getWorldBossClaimSummary(strong, 3);
  assert.ok(third);
  assert.deepEqual(third.tiers, [3]);
  assert.equal(third.gold, 3200);
  assert.equal(third.tier, 3);
  assert.deepEqual(getClaimedWorldBossTiers({ ...strong, worldBossClaimedTier: third.tier }), [1, 2, 3]);
});

test('getWorldBossClaimSummary: взятие tier 4 с нуля суммирует все 4 сундука', () => {
  const prog = createDefaultProgress();
  prog.worldBossBest = 270_000;
  prog.worldBossClaimedTier = 0;

  const claim = getWorldBossClaimSummary(prog, 4);
  assert.ok(claim);
  assert.deepEqual(claim.tiers, [1, 2, 3, 4]);
  assert.equal(claim.tier, 4);
  assert.equal(claim.gold, WORLD_BOSS_TIERS.reduce((s, t) => s + t.gold, 0));
  assert.equal(claim.diamonds, WORLD_BOSS_TIERS.reduce((s, t) => s + t.diamonds, 0));
  assert.equal(claim.scrolls, WORLD_BOSS_TIERS.reduce((s, t) => s + t.scrolls, 0));
  assert.equal(getClaimedWorldBossTiers({ ...prog, worldBossClaimedTier: claim.tier }).length, 4);
});

test('getWorldBossClaimSummary: недостигнутый/несуществующий сундук возвращает null', () => {
  const prog = createDefaultProgress();
  prog.worldBossBest = 30_000;
  prog.worldBossClaimedTier = 0;

  assert.ok(getWorldBossClaimSummary(prog, 1));
  assert.equal(getWorldBossClaimSummary(prog, 2), null);
  assert.equal(getWorldBossClaimSummary(prog, 99), null);
  assert.equal(getWorldBossClaimSummary({ ...prog, worldBossBest: 0 }, 1), null);
});

test('мировой босс: 3 фазы по урону отряда (пороги 70k/150k/230k) и метаданные фаз', () => {
  const [t1, t2, t3] = WORLD_BOSS_PHASE_DMG;
  assert.equal(WORLD_BOSS_PHASE_DMG.length, 3);
  assert.equal(WORLD_BOSS_PHASES.length, 4);
  // До первого порога — базовая фаза «Натиск».
  assert.equal(getWorldBossPhase(0), 0);
  assert.equal(getWorldBossPhase(t1 - 1), 0);
  // Порог включительный: ровно на пороге фаза уже следующая.
  assert.equal(getWorldBossPhase(t1), 1);
  assert.equal(getWorldBossPhase(t2 - 1), 1);
  assert.equal(getWorldBossPhase(t2), 2);
  assert.equal(getWorldBossPhase(t3), 3);
  // Выше последнего порога фаза не растёт.
  assert.equal(getWorldBossPhase(9_999_999), 3);
  // Названия фаз заданы (1 — призыв, 2 — щит, 3 — ярость).
  assert.match(WORLD_BOSS_PHASES[1].name, /наёмник/i);
  assert.match(WORLD_BOSS_PHASES[2].name, /щит/i);
  assert.match(WORLD_BOSS_PHASES[3].name, /ярость/i);
});
