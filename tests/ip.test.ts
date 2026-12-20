import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = await import('../src/game/data.ts');
const storage = await import('../src/game/storage.ts');
const {
  HERO_DB,
  PLAYABLE_IDS,
  ARTIFACTS,
  ITEM_MAP,
  SAVE_KEY,
  SAVE_BACKUPS_KEY,
  LEGACY_HERO_IDS,
  LEGACY_ITEM_IDS,
  normalizeProgress,
  createDefaultProgress,
  getStageEnemyIds,
  LEGEND_HERO_IDS,
  SSR_LEGEND_IDS,
  NEW_HERO_IDS,
} = data;

const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const walk = (dir: string): string[] => {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(rel));
    else if (/\.(ts|tsx|css|js|mjs|html|json|webmanifest|md)$/.test(entry.name)) out.push(rel);
  }
  return out;
};

test('бренд: в исходниках и публичных файлах нет чужих названий и старого бренда', () => {
  const files = [
    ...walk('src'),
    'index.html',
    'README.md',
    'public/manifest.webmanifest',
    'public/sw.js',
  ];
  const banned = /mlbb|mobile\s+legends|moonton|land\s+of\s+dawn|земл[ия]\s+рассвета|рассвет/i;
  const hits: string[] = [];
  for (const rel of files) {
    if (rel.endsWith('tests/ip.test.ts')) continue;
    const text = read(rel);
    const m = text.match(banned);
    if (m) hits.push(`${rel}: ${m[0]}`);
  }
  assert.deepEqual(hits, [], `найдены следы старого бренда: ${hits.join('; ')}`);
});

test('бренд: название мира, кампания и сезон в index.html, манифесте и README', () => {
  const html = read('index.html');
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  const readme = read('README.md');
  assert.match(html, /<title>.*Астрея/);
  assert.match(manifest.name, /Астрея/);
  assert.match(manifest.short_name, /Астрея/);
  assert.match(readme, /# Астрея/);
  assert.match(html, /Астрея/);
  assert.match(readme, /Астрея/);
});

test('бренд: старые кириллические имена героев и предметов не встречаются в src', () => {
  const files = walk('src');
  const banned = /Тигрил|Лейла|Сабер|Эстес|Алиса|Бальмонд|Франко|\bНана\b|Алукард|Эйдора|Ангела|\bМия\b|Гвиневра|Госсен|Аргус|Люнокс|Селеста|\bВейл\b|Клинок Отчаяния|Когти Хааса|Крылья Королевы|Щит Афины|Кираса Грубой Силы/;
  const hits: string[] = [];
  for (const rel of files) {
    const m = read(rel).match(banned);
    if (m) hits.push(`${rel}: ${m[0]}`);
  }
  assert.deepEqual(hits, [], `найдены старые имена: ${hits.join('; ')}`);
});

// 18 переименованных героев: класс, фракция, тир и базовые статы сохранены.
const RENAMED = [
  ['tigreal', 'bramor', 'Брамор', 'Танк', 'light', 'SR', 3850, 215],
  ['layla', 'mirel', 'Мирель', 'Стрелок', 'tech', 'SR', 2200, 340],
  ['saber', 'kairo', 'Кайро', 'Убийца', 'tech', 'SR', 2500, 350],
  ['estes', 'aurel', 'Аурел', 'Поддержка', 'nature', 'SSR', 2550, 210],
  ['alice', 'vespera', 'Веспера', 'Маг', 'dark', 'SSR', 2700, 300],
  ['balmond', 'dorgal', 'Доргал', 'Боец', 'dark', 'SR', 3750, 245],
  ['franco', 'garvin', 'Гарвин', 'Танк', 'light', 'SR', 4100, 220],
  ['nana', 'mirlo', 'Мирло', 'Маг', 'nature', 'SR', 2250, 275],
  ['alucard', 'karsten', 'Карстен', 'Боец', 'light', 'SSR', 2800, 330],
  ['eudora', 'zaria', 'Зария', 'Маг', 'nature', 'SR', 2150, 355],
  ['angela', 'lumen', 'Люмен', 'Поддержка', 'tech', 'SSR', 2680, 255],
  ['miya', 'talia', 'Талия', 'Стрелок', 'nature', 'SSR', 2380, 375],
  ['guinevere', 'isolda', 'Изольда', 'Боец', 'light', 'SSR', 3250, 345],
  ['gusion', 'ferren', 'Феррен', 'Убийца', 'dark', 'SSR', 2620, 395],
  ['argus', 'maltheon', 'Мальтеон', 'Боец', 'chaos', 'UR', 3650, 420],
  ['lunox', 'aevira', 'Эвира', 'Маг', 'order', 'UR', 2950, 430],
  ['selesta', 'erida', 'Эрида', 'Маг', 'tech', 'SSR', 2650, 380],
  ['veil', 'kaine', 'Кейн', 'Стрелок', 'light', 'SSR', 2360, 385],
] as const;

test('HERO_DB: 18 героев переименованы с сохранением класса, фракции, тира и статов', () => {
  assert.equal(PLAYABLE_IDS.length, 21);
  assert.equal(new Set(PLAYABLE_IDS).size, 21);
  for (const [, id, name, role, faction, tier, hp, atk] of RENAMED) {
    const h = HERO_DB[id];
    assert.ok(h, `нет героя ${id}`);
    assert.equal(h.name, name);
    assert.equal(h.role, role);
    assert.equal(h.faction, faction);
    assert.equal(h.tier, tier);
    assert.equal(h.hp, hp);
    assert.equal(h.atk, atk);
  }
  // Три исходных героя не переименовывались.
  assert.equal(HERO_DB.kaede.name, 'Каэдэ');
  assert.equal(HERO_DB.morveyn.name, 'Морвейн');
  assert.equal(HERO_DB.torn.name, 'Торн');
  // Старых id в HERO_DB нет.
  for (const oldId of Object.keys(LEGACY_HERO_IDS)) {
    assert.equal((HERO_DB as any)[oldId], undefined, `старый id ${oldId} остался в HERO_DB`);
  }
});

test('HERO_DB: все герои имеют новые уникальные ульты и пассивки, списки героев согласованы', () => {
  const ults = new Set<string>();
  for (const id of PLAYABLE_IDS) {
    const h = HERO_DB[id];
    assert.ok(h.ultName && h.ultName.length > 2, `нет ульта у ${id}`);
    assert.ok(h.passiveName && h.passiveName.length > 2, `нет пассивки у ${id}`);
    ults.add(h.ultName);
  }
  assert.equal(ults.size, PLAYABLE_IDS.length);
  assert.ok(LEGEND_HERO_IDS.every((id: string) => (PLAYABLE_IDS as string[]).includes(id)));
  assert.ok(SSR_LEGEND_IDS.every((id: string) => (PLAYABLE_IDS as string[]).includes(id)));
  assert.ok(NEW_HERO_IDS.every((id: string) => (PLAYABLE_IDS as string[]).includes(id)));
  assert.equal(NEW_HERO_IDS.length, 5);
});

test('ARTIFACTS: 8 предметов с новыми id и названиями, ARTIFACTS согласован с ITEM_MAP', () => {
  const ids = ARTIFACTS.map((a: any) => a.id);
  assert.equal(ids.length, 8);
  assert.equal(new Set(ids).size, 8);
  const expected: Record<string, string> = {
    ember_core: 'Тлеющее Ядро',
    bastion_shield: 'Щит Бастиона',
    twilight_edge: 'Клинок Сумерек',
    blood_fangs: 'Алые Клыки',
    astral_prism: 'Астральная Призма',
    ironhide_cuirass: 'Кираса Железной Шкуры',
    gilded_scepter: 'Позолоченный Скипетр',
    sovereign_plume: 'Оперение Владычицы',
  };
  for (const [id, name] of Object.entries(expected)) {
    assert.equal((ITEM_MAP as any)[id]?.name, name);
    assert.ok((ARTIFACTS as any[]).find((a) => a.id === id), `нет в ARTIFACTS: ${id}`);
  }
  for (const oldId of Object.keys(LEGACY_ITEM_IDS)) {
    assert.equal((ARTIFACTS as any[]).find((a) => a.id === oldId), undefined, `старый предмет ${oldId} остался`);
    assert.equal((ITEM_MAP as any)[oldId], undefined, `старый предмет ${oldId} остался в ITEM_MAP`);
  }
});

test('сейв: SAVE_KEY переименован, LEGACY_* покрывают ровно 18 героев и 8 предметов', () => {
  assert.equal(SAVE_KEY, 'astraea_save_v1');
  assert.equal(SAVE_BACKUPS_KEY, 'astraea_backups_v1');
  assert.equal(Object.keys(LEGACY_HERO_IDS).length, 18);
  assert.equal(Object.keys(LEGACY_ITEM_IDS).length, 8);
  for (const newId of Object.values(LEGACY_HERO_IDS)) {
    assert.ok(HERO_DB[newId], `легаси-герой ведёт в несуществующий ${newId}`);
  }
  for (const newId of Object.values(LEGACY_ITEM_IDS)) {
    assert.ok(ITEM_MAP[newId], `легаси-предмет ведёт в несуществующий ${newId}`);
  }
});

test('миграция: старый сейв с прежними id героев, предметов, реликвий и брендом', () => {
  const legacy: any = {
    stage: 12,
    gold: 777,
    owned: {
      tigreal: { level: 10, shards: 5, stars: 2, awakened: 1, item: 'haas', unlocked: true },
      layla: { level: 8, shards: 2, stars: 1, awakened: 0, item: 'immortality', unlocked: true },
      veil: { level: 5, shards: 0, stars: 0, awakened: 0, item: 'athena', unlocked: true },
      nana: { level: 4, shards: 0, stars: 0, awakened: 0, item: 'queens_wings', unlocked: true },
      bogus: { level: 99, unlocked: true },
    },
    squad: ['tigreal', 'layla', 'veil', 'nana', 'kaede', 'bogus', 'tigreal'],
    savedTeams: {
      A: { format: 3, ids: ['tigreal', 'layla', 'kaede'], layout: [[0, 0], [1, 0], [2, 0]] },
      B: { format: 5, ids: ['veil', 'bogus'], layout: 'bad' },
    },
    layouts: { '3': [[0, 0], [1, 1]], '5': 'bad' },
    flagshipHero: 'layla',
    summonWish: 'miya',
    summonFaction: 'light',
    itemTiers: { immortality: 2, 'haas': 3, queens_wings: 1, junk: 4 },
    titles: ['Титул: Серебро Рассвета', 'Титул: Золото Рассвета'],
    galleryClaimed: ['tigreal', 'layla', 'tigreal', 'bogus'],
    achievementsClaimed: ['a', 1, 'a'],
    chapterChestsClaimed: [1, 'x', 2],
    stats: {
      heroUsage: { tigreal: 3, layla: 2, bogus: 1 },
      discoveredCombos: ['Рассветный луч', 'Рассветный луч', 5],
    },
    history: [{ mvpId: 'layla', mvpName: 'Лейла', title: 'Победа Рассвета' }],
    labyrinth: {
      relics: ['dawn_wrath'],
      pendingChoices: ['dawn_wrath'],
      allyHpPct: { tigreal: 55, bogus: 10 },
      mercenaryId: 'nana',
      mercenaryPool: ['franco', 'alucard', 'bogus'],
    },
    market: {
      offers: [{ heroId: 'tigreal', title: 'Осколки героя' }, { heroId: 'bogus' }],
      purchasedIds: ['x'],
    },
  };
  const p = normalizeProgress(legacy) as any;
  assert.equal(p.stage, 12);
  assert.equal(p.gold, 777);
  // owned: ключи только актуальные, старые перенесены с прокачкой и экипировкой
  assert.equal(p.owned.tigreal, undefined);
  assert.equal(p.owned.bramor.level, 10);
  assert.equal(p.owned.bramor.item, 'blood_fangs');
  assert.equal(p.owned.mirel.item, 'ember_core');
  assert.equal(p.owned.kaine.item, 'bastion_shield');
  assert.equal(p.owned.mirlo.item, 'sovereign_plume');
  assert.deepEqual(Object.keys(p.owned).sort(), [...PLAYABLE_IDS].sort());
  // squad/savedTeams
  assert.deepEqual(p.squad, ['bramor', 'mirel', 'kaine', 'mirlo', 'kaede']);
  assert.deepEqual(p.savedTeams?.A?.ids, ['bramor', 'mirel', 'kaede']);
  assert.deepEqual(p.savedTeams?.B?.ids, ['kaine']);
  assert.equal(p.savedTeams?.B?.format, 5);
  assert.deepEqual(p.savedTeams?.B?.layout, []);
  assert.deepEqual(p.layouts?.['3'], [[0, 0], [1, 1]]);
  assert.deepEqual(p.layouts?.['5'], []);
  // одиночные ссылки и тиры
  assert.equal(p.flagshipHero, 'mirel');
  assert.equal(p.summonWish, 'talia');
  assert.equal(p.itemTiers.ember_core, 2);
  assert.equal(p.itemTiers.blood_fangs, 3);
  assert.equal(p.itemTiers.sovereign_plume, 1);
  assert.equal((p.itemTiers as any).junk, undefined);
  assert.equal((p.itemTiers as any).immortality, undefined);
  assert.deepEqual(p.itemTiers, { ember_core: 2, blood_fangs: 3, sovereign_plume: 1 });
  // титулы и бренд
  assert.deepEqual(p.titles, ['Титул: Серебро Пламени', 'Титул: Золото Пламени']);
  // списки
  assert.deepEqual(p.galleryClaimed, ['bramor', 'mirel']);
  assert.deepEqual(p.achievementsClaimed, ['a']);
  assert.deepEqual(p.chapterChestsClaimed, [1, 2]);
  // статистика и история
  assert.deepEqual((p.stats as any).heroUsage, { bramor: 3, mirel: 2 });
  assert.deepEqual(p.stats.discoveredCombos, ['Луч Зари']);
  assert.equal(p.history[0].mvpId, 'mirel');
  assert.equal(p.history[0].mvpName, 'Мирель');
  // лабиринт
  assert.deepEqual(p.labyrinth.relics, ['ember_wrath']);
  assert.deepEqual(p.labyrinth.pendingChoices, ['ember_wrath']);
  assert.deepEqual((p.labyrinth as any).allyHpPct, { bramor: 55 });
  assert.equal(p.labyrinth.mercenaryId, 'mirlo');
  assert.deepEqual(p.labyrinth.mercenaryPool, ['garvin', 'karsten']);
  // маркет
  assert.equal((p.market.offers[0] as any).heroId, 'bramor');
});

test('миграция: битые поля старого/чужого сейва не роняют normalizeProgress', () => {
  const broken: any = {
    stage: 'abc',
    gold: NaN,
    owned: 'oops',
    squad: 'not-array',
    savedTeams: 'bad',
    layouts: 42,
    emblems: 'bad',
    factionTowers: [],
    itemTiers: [1, 2, 3],
    titles: 5,
    galleryClaimed: 7,
    roadClaimed: 'x',
    achievementsClaimed: { a: 1 },
    chapterChestsClaimed: 'x',
    stats: { heroUsage: 'bad', discoveredCombos: 9 },
    history: 'bad',
    labyrinth: 'bad',
    market: 5,
    flagshipHero: 'bogus',
    summonWish: 42,
    summonFaction: 'nope',
  };
  let p: any;
  assert.doesNotThrow(() => {
    p = normalizeProgress(broken);
  });
  assert.equal(p.stage, 1);
  assert.ok(p.gold >= 0);
  assert.deepEqual(Object.keys(p.owned).sort(), [...PLAYABLE_IDS].sort());
  assert.ok(p.squad.length >= 1 && p.squad.length <= 5);
  assert.ok(p.squad.every((id: string) => (PLAYABLE_IDS as string[]).includes(id)));
  assert.deepEqual(p.itemTiers, {});
  assert.deepEqual(p.titles, []);
  assert.deepEqual(p.galleryClaimed, []);
  assert.deepEqual(p.roadClaimed, []);
  assert.deepEqual(p.achievementsClaimed, []);
  assert.deepEqual(p.chapterChestsClaimed, []);
  assert.deepEqual(p.stats.heroUsage, {});
  assert.deepEqual(p.stats.discoveredCombos, []);
  assert.deepEqual(p.history, []);
  assert.deepEqual(p.labyrinth.relics, []);
  assert.equal(p.labyrinth.mercenaryId, null);
  assert.equal(p.flagshipHero, createDefaultProgress().flagshipHero);
  assert.equal(p.summonWish, createDefaultProgress().summonWish);
  assert.equal(p.summonFaction, createDefaultProgress().summonFaction);
  // весь прогресс остаётся играбельным
  const stageEnemies = getStageEnemyIds(p.stage, 3);
  assert.ok(Array.isArray(stageEnemies) && stageEnemies.length > 0);
});

test('миграция: id в сейве новых героев/предметов остаются без изменений', () => {
  const fresh = createDefaultProgress();
  fresh.owned.bramor.item = 'blood_fangs';
  fresh.squad = ['bramor', 'mirel', 'kaine'];
  fresh.titles = ['Титул: Платины Пламени'];
  (fresh.labyrinth as any).relics = ['ember_wrath'];
  const p = normalizeProgress(JSON.parse(JSON.stringify(fresh))) as any;
  assert.equal(p.owned.bramor.item, 'blood_fangs');
  assert.deepEqual(p.squad, ['bramor', 'mirel', 'kaine']);
  assert.deepEqual(p.titles, ['Титул: Платины Пламени']);
  assert.deepEqual(p.labyrinth.relics, ['ember_wrath']);
});

test('storage: читает прогресс из ключа прошлой версии и переносит в актуальный ключ', () => {
  const store = new Map<string, string>();
  const fake = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
  };
  const g: any = globalThis;
  const had = Object.prototype.hasOwnProperty.call(g, 'localStorage');
  const prev = g.localStorage;
  g.localStorage = fake;
  try {
    const legacyKey = 'ml' + 'bb_mla_25d_save_v2';
    const legacyBackupsKey = 'ml' + 'bb_mla_25d_backups_v1';
    store.set(legacyKey, JSON.stringify({ stage: 7, gold: 123, owned: { tigreal: { level: 3, item: 'haas', unlocked: true } }, squad: ['tigreal'] }));
    store.set(legacyBackupsKey, JSON.stringify([{ id: 'b1', ts: 1, label: 'old', progress: { stage: 1 } }]));
    storage.configureStorageKeys('test_new_save', 'test_new_backups', legacyKey, legacyBackupsKey);
    storage.resetStorageCache();
    const res = storage.readProgressSync();
    assert.equal(res.source, 'localStorage');
    assert.ok(res.value);
    assert.ok(store.has('test_new_save'), 'прогресс не перенесён в новый ключ');
    assert.equal(JSON.parse(store.get('test_new_save')!).stage, 7);
    const backups = storage.readBackupsSync();
    assert.equal(backups.length, 1);
    assert.ok(store.has('test_new_backups'), 'бэкапы не перенесены в новый ключ');
    // После миграции id переводятся normalizeProgress.
    const p = normalizeProgress(res.value);
    assert.equal(p.stage, 7);
    assert.equal(p.owned.bramor.item, 'blood_fangs');
    assert.deepEqual(p.squad, ['bramor']);
    // Возвращаем боевые ключи, чтобы не влиять на другие тесты.
    storage.configureStorageKeys(SAVE_KEY, SAVE_BACKUPS_KEY, 'ml' + 'bb_mla_25d_save_v2', 'ml' + 'bb_mla_25d_backups_v1');
    storage.resetStorageCache();
  } finally {
    if (had) g.localStorage = prev;
    else delete g.localStorage;
  }
});
