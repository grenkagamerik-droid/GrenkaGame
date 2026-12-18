// Тесты новых героев (kaede / morveyn / selesta / torn / veil):
// HERO_DB, LEGEND_HERO_IDS / PLAYABLE_IDS, фракции гибрида, тип урона,
// синергии, прогресс по умолчанию и допуск в Башни фракций.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const data = await import('../src/game/data.ts');
const {
  HERO_DB,
  LEGEND_HERO_IDS,
  PLAYABLE_IDS,
  STARTER_HERO_IDS,
  getActiveSynergies,
  getHeroFactions,
  getHeroDmgType,
  createDefaultProgress,
  normalizeProgress,
  validateImportedProgress,
  getFactionTowerEligibleIds,
  getDailyBlessing,
  isHeroBlessedToday,
} = data;

const NEW_HEROES = ['kaede', 'morveyn', 'selesta', 'torn', 'veil'] as const;
const VALID_ROLES = ['Танк', 'Боец', 'Убийца', 'Маг', 'Стрелок', 'Поддержка'];
const VALID_TIERS = ['SR', 'SSR', 'UR'];
const VALID_ULT_TYPES = ['aoe', 'line'];
const VALID_DMG_TYPES = ['phys', 'magic'];

test('heroes: все 5 новых героев есть в HERO_DB, PLAYABLE_IDS и LEGEND_HERO_IDS', () => {
  for (const id of NEW_HEROES) {
    assert.ok(HERO_DB[id], `HERO_DB missing ${id}`);
    assert.ok(PLAYABLE_IDS.includes(id), `PLAYABLE_IDS missing ${id}`);
    assert.ok(LEGEND_HERO_IDS.includes(id), `LEGEND_HERO_IDS missing ${id}`);
    assert.ok(!STARTER_HERO_IDS.includes(id), `${id} must not be a starter`);
  }
  // PLAYABLE_IDS = стартеры + легенды, без дублей.
  assert.equal(PLAYABLE_IDS.length, STARTER_HERO_IDS.length + LEGEND_HERO_IDS.length);
  assert.equal(new Set(PLAYABLE_IDS).size, PLAYABLE_IDS.length);
  assert.ok(PLAYABLE_IDS.length >= 16 + NEW_HEROES.length);
});

test('heroes: id совпадает с ключом, tier SSR, unlockShards 30, валидные role/tier/ultType', () => {
  for (const id of NEW_HEROES) {
    const h = HERO_DB[id];
    assert.equal(h.id, id, `id mismatch for ${id}`);
    assert.equal(h.tier, 'SSR', `${id} tier`);
    assert.equal(h.unlockShards, 30, `${id} unlockShards`);
    assert.equal(h.baseFacing, 1, `${id} baseFacing`);
    assert.ok(VALID_ROLES.includes(h.role), `${id} role "${h.role}" invalid`);
    assert.ok(VALID_TIERS.includes(h.tier), `${id} tier invalid`);
    assert.ok(VALID_ULT_TYPES.includes(h.ultType), `${id} ultType "${h.ultType}" invalid`);
    assert.ok(VALID_DMG_TYPES.includes(h.dmgType ?? getHeroDmgType(id)));
    assert.ok(h.hp > 0 && h.atk > 0 && h.def > 0 && h.spd > 0 && h.atkInt > 0, `${id} stats positive`);
    assert.ok(h.range > 0 && h.ultR > 0, `${id} range/ultR positive`);
    assert.ok(h.name.length > 0 && h.ultName.length > 0, `${id} names non-empty`);
    assert.ok(typeof h.passiveName === 'string' && h.passiveName.length > 0, `${id} passiveName`);
    assert.ok(typeof h.passiveDesc === 'string' && h.passiveDesc.length > 0, `${id} passiveDesc`);
    assert.match(h.color, /^#[0-9a-f]{6}$/i, `${id} color`);
    assert.match(h.accent, /^#[0-9a-f]{6}$/i, `${id} accent`);
    assert.ok(h.emblem.length > 0, `${id} emblem`);
  }
});

test('heroes: роль/фракция/тип урона по спецификации', () => {
  assert.equal(HERO_DB.kaede.role, 'Убийца');
  assert.equal(HERO_DB.morveyn.role, 'Боец');
  assert.equal(HERO_DB.selesta.role, 'Маг');
  assert.equal(HERO_DB.torn.role, 'Танк');
  assert.equal(HERO_DB.veil.role, 'Стрелок');

  // Флаги как у существующих аналогов: убийцы (gusion/saber/alucard) помечаются assassin,
  // лекарей среди новых нет (healer только у estes/angela).
  assert.equal(HERO_DB.kaede.assassin, true);
  assert.equal(HERO_DB.gusion.assassin, true);
  for (const id of ['morveyn', 'selesta', 'torn', 'veil'] as const) {
    assert.ok(!HERO_DB[id].assassin, `${id} should not dash like an assassin`);
    assert.ok(!HERO_DB[id].healer, `${id} is not a healer`);
  }

  // Статовые ориентиры Каэдэ из ТЗ.
  assert.equal(HERO_DB.kaede.faction, 'chaos');
  assert.equal(HERO_DB.kaede.faction2, 'dark');
  assert.equal(HERO_DB.kaede.hp, 2580);
  assert.equal(HERO_DB.kaede.atk, 415);
  assert.equal(HERO_DB.kaede.ultType, 'line');
  assert.equal(HERO_DB.kaede.ultR, 0.18);
});

test('heroes: getHeroFactions возвращает основную и вторую фракцию гибрида', () => {
  assert.deepEqual(getHeroFactions('kaede'), ['chaos', 'dark']);
  assert.deepEqual(getHeroFactions('morveyn'), ['dark']);
  assert.deepEqual(getHeroFactions('selesta'), ['tech']);
  assert.deepEqual(getHeroFactions('torn'), ['nature']);
  assert.deepEqual(getHeroFactions('veil'), ['light']);
  for (const id of PLAYABLE_IDS) {
    assert.ok(getHeroFactions(id).length >= 1, `no factions for ${id}`);
  }
});

test('heroes: синергии — Каэдэ даёт chaos и считается в Тьме вместе с Алисой', () => {
  assert.ok(getActiveSynergies(['kaede']).includes('chaos'));

  // Гибрид учитывается и во второй фракции: Каэдэ + Алиса = 2 тёмных → dark.
  const withAlice = getActiveSynergies(['kaede', 'alice']);
  assert.ok(withAlice.includes('dark'), `expected dark in ${JSON.stringify(withAlice)}`);
  assert.ok(withAlice.includes('chaos'));

  // Одна Алиса без Каэдэ Тьму не активирует — счёт реально изменился от гибрида.
  assert.ok(!getActiveSynergies(['alice']).includes('dark'));
  // Затмение Эонов (Порядок + Хаос) доступно с Каэдэ и Люнокс.
  assert.ok(data.hasEclipseResonance(['kaede', 'lunox']));
});

test('heroes: getHeroDmgType — Маг/Поддержка = magic, стрелки и убийцы = phys', () => {
  assert.equal(getHeroDmgType('selesta'), 'magic');
  assert.equal(getHeroDmgType('kaede'), 'phys');
  assert.equal(getHeroDmgType('morveyn'), 'phys');
  assert.equal(getHeroDmgType('torn'), 'phys');
  assert.equal(getHeroDmgType('veil'), 'phys');
  // Фолбэк по роли для старых героев без dmgType.
  assert.equal(getHeroDmgType('eudora'), 'magic');
  assert.equal(getHeroDmgType('angela'), 'magic');
  assert.equal(getHeroDmgType('layla'), 'phys');
});

test('heroes: createDefaultProgress — новые герои закрыты и с 0 осколков', () => {
  const prog = createDefaultProgress();
  for (const id of NEW_HEROES) {
    const owned = prog.owned[id];
    assert.ok(owned, `default owned missing ${id}`);
    assert.equal(owned.unlocked, false, `${id} must start locked`);
    assert.equal(owned.shards, 0, `${id} must start with 0 shards`);
    assert.equal(owned.level, 1, `${id} level`);
    assert.equal(owned.item, null, `${id} item`);
  }
  // Стартеры по-прежнему открыты.
  for (const id of STARTER_HERO_IDS) assert.equal(prog.owned[id].unlocked, true);
});

test('heroes: normalizeProgress и validateImportedProgress подхватывают новых героев', () => {
  const def = createDefaultProgress();

  // Старый сейв без новых легенд: normalizeProgress дозаполняет их closed/0.
  const oldSave = JSON.parse(JSON.stringify(def));
  for (const id of NEW_HEROES) delete oldSave.owned[id];
  const normalized = normalizeProgress(oldSave);
  for (const id of NEW_HEROES) {
    assert.ok(normalized.owned[id], `normalizeProgress lost ${id}`);
    assert.equal(normalized.owned[id].unlocked, false);
    assert.equal(normalized.owned[id].shards, 0);
  }

  // Импорт валидного сейва с новым героем в отряде принимается.
  const withNew = createDefaultProgress();
  withNew.owned.kaede = { ...withNew.owned.kaede, unlocked: true, level: 5, stars: 2 };
  withNew.squad = ['kaede', 'tigreal', 'layla'];
  const imported = validateImportedProgress(JSON.parse(JSON.stringify(withNew)));
  assert.equal(imported.owned.kaede.unlocked, true);
  assert.ok(imported.squad.includes('kaede'));
});

test('heroes: гибрид проходит в Башню Тьмы и получает благословение своей фракции', () => {
  const prog = createDefaultProgress();
  prog.owned.kaede = { ...prog.owned.kaede, unlocked: true };
  const dark = getFactionTowerEligibleIds(prog, 'dark');
  const light = getFactionTowerEligibleIds(prog, 'light');
  const tech = getFactionTowerEligibleIds(prog, 'tech');
  const nature = getFactionTowerEligibleIds(prog, 'nature');
  assert.ok(dark.includes('kaede'), 'kaede (chaos + dark) must be eligible for dark tower');
  assert.ok(!light.includes('kaede'));
  assert.ok(!tech.includes('kaede'));
  assert.ok(!nature.includes('kaede'));
  // Вторые фракции остальных новых героев не заданы — они только в своей башне.
  prog.owned.torn = { ...prog.owned.torn, unlocked: true };
  assert.ok(getFactionTowerEligibleIds(prog, 'nature').includes('torn'));
  assert.ok(!getFactionTowerEligibleIds(prog, 'dark').includes('torn'));

  // Благословение дня выдаётся только стандартным фракциям, поэтому Каэдэ
  // благословлена ровно в день Тьмы (её вторая фракция).
  const blessing = getDailyBlessing();
  assert.equal(isHeroBlessedToday('kaede'), blessing.faction === 'dark');
});
