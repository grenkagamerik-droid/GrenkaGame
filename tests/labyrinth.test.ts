import test from 'node:test';
import assert from 'node:assert/strict';
import * as data from '../src/game/data.ts';

const {
  LABYRINTH_MAX_ROOMS,
  LABYRINTH_RELICS,
  LABYRINTH_EVENT_ROOMS,
  LABYRINTH_CAMPFIRE_HEAL_PCT,
  LABYRINTH_MERCHANT_RELIC_GOLD,
  LABYRINTH_MERCHANT_HEAL_GOLD,
  LABYRINTH_CURSE_HP_PENALTY,
  createDefaultLabyrinthRun,
  getLabyrinthRoomDef,
  getLabyrinthRoomEvent,
  getLabyrinthMerchantOffer,
  getLabyrinthCurseReward,
  normalizeProgress,
  createDefaultProgress,
} = data as any;

test('labyrinth 2.0: комнаты-события и элитный рубеж', () => {
  assert.equal(LABYRINTH_MAX_ROOMS, 7);
  assert.equal(getLabyrinthRoomEvent(2), 'campfire');
  assert.equal(getLabyrinthRoomEvent(3), 'merchant');
  assert.equal(getLabyrinthRoomEvent(5), 'curse');
  assert.equal(getLabyrinthRoomEvent(1), null);
  assert.equal(getLabyrinthRoomEvent(7), null);
  assert.equal(LABYRINTH_EVENT_ROOMS[2], 'campfire');

  const room4 = getLabyrinthRoomDef(4);
  assert.equal(room4.kind, 'elite');
  assert.equal(room4.isBoss, false);
  assert.ok(room4.scrollReward >= 1);
  assert.equal(getLabyrinthRoomDef(7).kind, 'boss');
  assert.equal(getLabyrinthRoomDef(7).isBoss, true);
  assert.equal(getLabyrinthRoomDef(3).kind, 'normal');
  assert.equal(getLabyrinthRoomDef(5).kind, 'normal');
  // событие прокинуто в описание зала
  assert.equal(getLabyrinthRoomDef(2).event, 'campfire');
  assert.equal(getLabyrinthRoomDef(3).event, 'merchant');
  assert.equal(getLabyrinthRoomDef(5).event, 'curse');
  assert.equal(getLabyrinthRoomDef(1).event, null);
});

test('labyrinth 2.0: новые поля забега и нормализация старого сейва', () => {
  const fresh = createDefaultLabyrinthRun();
  assert.deepEqual(fresh.eventsDone, []);
  assert.equal(LABYRINTH_CAMPFIRE_HEAL_PCT, 0.3);
  assert.equal(LABYRINTH_CURSE_HP_PENALTY, 0.15);
  assert.equal(LABYRINTH_MERCHANT_RELIC_GOLD, 1400);
  assert.equal(LABYRINTH_MERCHANT_HEAL_GOLD, 650);

  // старый сейв без eventsDone
  const base = createDefaultProgress();
  const oldSave = {
    ...base,
    labyrinth: {
      room: 3,
      completed: false,
      clears: 1,
      relics: [],
      pendingChoices: [],
      allyHpPct: {},
      healsLeft: 1,
    },
  };
  const normOld = normalizeProgress(oldSave);
  assert.deepEqual(normOld.labyrinth.eventsDone, []);

  // мусор в eventsDone отбрасывается
  const junk = normalizeProgress({
    ...base,
    labyrinth: { ...createDefaultLabyrinthRun(), eventsDone: [2, 'x', 99, 3, 3, 0] },
  });
  assert.deepEqual(junk.labyrinth.eventsDone, [2, 3]);
});

test('labyrinth 2.0: торговец предлагает детерминированную реликвию за золото', () => {
  const lab = createDefaultLabyrinthRun();
  lab.clears = 2;
  lab.room = 3;
  const a = getLabyrinthMerchantOffer(lab);
  const b = getLabyrinthMerchantOffer(lab);
  assert.deepEqual(a, b);
  assert.ok(a.relicId);
  assert.equal(a.relicPrice, LABYRINTH_MERCHANT_RELIC_GOLD);
  assert.equal(a.healPrice, LABYRINTH_MERCHANT_HEAL_GOLD);
  assert.ok(LABYRINTH_RELICS.some((r: any) => r.id === a.relicId));

  // уже собранную не предложит
  for (const r of LABYRINTH_RELICS.slice(0, LABYRINTH_RELICS.length - 1)) {
    lab.relics = [...lab.relics, r.id];
  }
  const last = getLabyrinthMerchantOffer(lab);
  assert.ok(last.relicId);
  assert.ok(!lab.relics.includes(last.relicId));
  // все собраны — реликвии нет
  lab.relics = LABYRINTH_RELICS.map((r: any) => r.id);
  assert.equal(getLabyrinthMerchantOffer(lab).relicId, null);
});

test('labyrinth 2.0: проклятие даёт сильную (мифическую) реликвию', () => {
  const lab = createDefaultLabyrinthRun();
  const reward = getLabyrinthCurseReward(lab);
  assert.ok(reward);
  const def = LABYRINTH_RELICS.find((r: any) => r.id === reward);
  assert.ok(def);
  assert.equal(def.tier, 'mythic');

  // если все мифические собраны — эпическая
  lab.relics = LABYRINTH_RELICS.filter((r: any) => r.tier === 'mythic').map((r: any) => r.id);
  const epicReward = getLabyrinthCurseReward(lab);
  assert.ok(epicReward);
  const epicDef = LABYRINTH_RELICS.find((r: any) => r.id === epicReward);
  assert.equal(epicDef.tier, 'epic');

  lab.relics = LABYRINTH_RELICS.map((r: any) => r.id);
  assert.equal(getLabyrinthCurseReward(lab), null);
});
