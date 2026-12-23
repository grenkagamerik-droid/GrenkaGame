// Тесты чистых боевых правил: контр-система фракций, тип урона, MDEF и константы механик.
// Импортируют только combatRules.ts (без DOM/Canvas), поэтому работают в Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COUNTER_BONUS,
  KAEDE_BLEED_DUR,
  KAEDE_BLEED_HEAL_PCT,
  KAEDE_BLEED_MAX_STACKS,
  KAEDE_BLEED_PCT,
  MORVEYN_EXEC_BONUS,
  MORVEYN_EXEC_THRESHOLD,
  MORVEYN_KILL_ENERGY,
  MORVEYN_ULT_LOW_BONUS,
  MORVEYN_ULT_LOW_THRESHOLD,
  BATTLE_TIME_LIMIT,
  BATTLE_STAR_TIME,
  BATTLE_STAR3_GP,
  BOSS_TAP_RADIUS,
  BOSS_TAP_STUN,
  pickBoxAt,
  projKindForRole,
  roleBadge,
  canTapInterrupt,
  battleStarsReward,
  battleStars,
  battleStarKey,
  PERFECT_ULT_BONUS,
  PERFECT_ULT_LOW_HP,
  TEMPO_ATK,
  effectiveAtkInt,
  SELESTA_MARK_DUR,
  SELESTA_MARK_STACKS_STUN,
  SELESTA_MARK_VULN,
  SELESTA_STUN_DUR,
  TORN_CORA_DR,
  TORN_CORA_THRESHOLD,
  TORN_REGEN_CD,
  TORN_REGEN_PCT,
  VEIL_ENERGY_PER_HIT,
  VEIL_MARK_BONUS,
  counterMult,
  defaultMdef,
  factionBeats,
  isPerfectUltWindow,
  resolveDmgType,
} from '../src/game/combatRules.ts';

test('counter: цепочка Стихии > Техно > Свет > Тьма > Стихии даёт ×1.3', () => {
  assert.equal(counterMult({ faction: 'nature' }, { faction: 'tech' }), COUNTER_BONUS);
  assert.equal(counterMult({ faction: 'tech' }, { faction: 'light' }), COUNTER_BONUS);
  assert.equal(counterMult({ faction: 'light' }, { faction: 'dark' }), COUNTER_BONUS);
  assert.equal(counterMult({ faction: 'dark' }, { faction: 'nature' }), COUNTER_BONUS);
  assert.equal(COUNTER_BONUS, 1.3);
});

test('counter: обратные пары без превосходства возвращают 1', () => {
  assert.equal(counterMult({ faction: 'tech' }, { faction: 'nature' }), 1);
  assert.equal(counterMult({ faction: 'light' }, { faction: 'tech' }), 1);
  assert.equal(counterMult({ faction: 'dark' }, { faction: 'light' }), 1);
  assert.equal(counterMult({ faction: 'nature' }, { faction: 'dark' }), 1);
  // Одна и та же фракция — без бонуса.
  assert.equal(counterMult({ faction: 'light' }, { faction: 'light' }), 1);
  // Порядок и Хаос не превосходят стихийные фракции.
  assert.equal(counterMult({ faction: 'order' }, { faction: 'light' }), 1);
  assert.equal(counterMult({ faction: 'chaos' }, { faction: 'nature' }), 1);
});

test('counter: Порядок ↔ Хаос взаимны ×1.3', () => {
  assert.equal(counterMult({ faction: 'order' }, { faction: 'chaos' }), COUNTER_BONUS);
  assert.equal(counterMult({ faction: 'chaos' }, { faction: 'order' }), COUNTER_BONUS);
});

test('counter: гибрид-защитник (faction2) бонуса контр не получает', () => {
  // Стихии бьют Техно, но у защитника есть вторая фракция → 1.
  assert.equal(counterMult({ faction: 'nature' }, { faction: 'tech', faction2: 'light' }), 1);
  assert.equal(counterMult({ faction: 'light' }, { faction: 'dark', faction2: 'nature' }), 1);
  // Даже Порядок↔Хаос не срабатывает по гибриду.
  assert.equal(counterMult({ faction: 'order' }, { faction: 'chaos', faction2: 'light' }), 1);
});

test('counter: гибрид-атакующий использует любую свою фракцию с превосходством', () => {
  // Основная фракция (Порядок) ничего не бьёт, но вторая (Стихии) бьёт Техно.
  assert.equal(counterMult({ faction: 'order', faction2: 'nature' }, { faction: 'tech' }), COUNTER_BONUS);
  assert.equal(counterMult({ faction: 'chaos', faction2: 'light' }, { faction: 'dark' }), COUNTER_BONUS);
  // Ни одна из фракций не превосходит — 1.
  assert.equal(counterMult({ faction: 'order', faction2: 'tech' }, { faction: 'nature' }), 1);
});

test('factionBeats: таблица превосходства', () => {
  assert.equal(factionBeats('nature', 'tech'), true);
  assert.equal(factionBeats('tech', 'light'), true);
  assert.equal(factionBeats('light', 'dark'), true);
  assert.equal(factionBeats('dark', 'nature'), true);
  assert.equal(factionBeats('order', 'chaos'), true);
  assert.equal(factionBeats('chaos', 'order'), true);
  assert.equal(factionBeats('tech', 'nature'), false);
  assert.equal(factionBeats('light', 'nature'), false);
  assert.equal(factionBeats('order', 'light'), false);
});

test('resolveDmgType: явное поле имеет приоритет, иначе роль', () => {
  assert.equal(resolveDmgType({ role: 'Маг' }), 'magic');
  assert.equal(resolveDmgType({ role: 'Поддержка' }), 'magic');
  assert.equal(resolveDmgType({ role: 'Танк' }), 'phys');
  assert.equal(resolveDmgType({ role: 'Боец' }), 'phys');
  assert.equal(resolveDmgType({ role: 'Стрелок' }), 'phys');
  assert.equal(resolveDmgType({ role: 'Убийца' }), 'phys');
  assert.equal(resolveDmgType({ role: 'Босс' }), 'phys');
  // Явное поле перебивает роль в обе стороны.
  assert.equal(resolveDmgType({ role: 'Маг', dmgType: 'phys' }), 'phys');
  assert.equal(resolveDmgType({ role: 'Танк', dmgType: 'magic' }), 'magic');
});

test('defaultMdef: 85% от DEF с округлением', () => {
  assert.equal(defaultMdef(100), 85);
  assert.equal(defaultMdef(88), 75);
  assert.equal(defaultMdef(50), 43);
  assert.equal(defaultMdef(0), 0);
  // Урон по magic идёт через mdef, а не def.
  assert.ok(defaultMdef(80) < 80);
});

test('константы механик положительны и в разумных пределах', () => {
  assert.ok(KAEDE_BLEED_PCT > 0 && KAEDE_BLEED_PCT < 1);
  assert.ok(KAEDE_BLEED_DUR > 0);
  assert.ok(KAEDE_BLEED_MAX_STACKS >= 1);
  assert.ok(KAEDE_BLEED_HEAL_PCT > 0 && KAEDE_BLEED_HEAL_PCT < 1);

  assert.ok(MORVEYN_EXEC_THRESHOLD > 0 && MORVEYN_EXEC_THRESHOLD < 1);
  assert.ok(MORVEYN_EXEC_BONUS > 0);
  assert.ok(MORVEYN_ULT_LOW_THRESHOLD > 0 && MORVEYN_ULT_LOW_THRESHOLD < 1);
  assert.ok(MORVEYN_ULT_LOW_BONUS > 0);
  assert.ok(MORVEYN_KILL_ENERGY > 0);

  assert.ok(SELESTA_MARK_VULN > 0 && SELESTA_MARK_VULN < 1);
  assert.ok(SELESTA_MARK_DUR > 0);
  assert.ok(SELESTA_MARK_STACKS_STUN >= 2);
  assert.ok(SELESTA_STUN_DUR > 0);

  assert.ok(TORN_CORA_THRESHOLD > 0 && TORN_CORA_THRESHOLD < 1);
  assert.ok(TORN_CORA_DR > 0 && TORN_CORA_DR < 1);
  assert.ok(TORN_REGEN_PCT > 0 && TORN_REGEN_PCT < 1);
  assert.ok(TORN_REGEN_CD > 0);

  assert.ok(VEIL_MARK_BONUS > 0 && VEIL_MARK_BONUS < 1);
  assert.ok(VEIL_ENERGY_PER_HIT > 0 && VEIL_ENERGY_PER_HIT <= 100);
});

test('идеальная ульта: цель ниже 30% ОЗ даёт окно +30%', () => {
  assert.equal(PERFECT_ULT_LOW_HP, 0.3);
  assert.equal(PERFECT_ULT_BONUS, 0.3);
  assert.equal(isPerfectUltWindow({ hp: 29, maxHp: 100 }), true);
  // Ровно на пороге — ещё не «идеально» (строгое <).
  assert.equal(isPerfectUltWindow({ hp: 30, maxHp: 100 }), false);
  assert.equal(isPerfectUltWindow({ hp: 90, maxHp: 100 }), false);
});

test('идеальная ульта: босс в телеграфе ловит окно на любом ОЗ', () => {
  assert.equal(isPerfectUltWindow({ hp: 100, maxHp: 100, isBoss: true, casting: true }), true);
  // Босс без каста — окно закрыто.
  assert.equal(isPerfectUltWindow({ hp: 100, maxHp: 100, isBoss: true, casting: false }), false);
  // Обычный враг «кастует» — это не окно.
  assert.equal(isPerfectUltWindow({ hp: 100, maxHp: 100, isBoss: false, casting: true }), false);
  // Защита от нулевого maxHp.
  assert.equal(isPerfectUltWindow({ hp: 0, maxHp: 0, isBoss: false, casting: false }), false);
});

test('темп боя: автоатаки ×0.85 и лимит боя 60 с', () => {
  assert.equal(TEMPO_ATK, 0.85);
  assert.equal(BATTLE_TIME_LIMIT, 60);
  assert.equal(effectiveAtkInt(1.0), 0.85);
  assert.equal(effectiveAtkInt(3.0), 2.55);
  // Быстрее не стало меньше нуля и не ломает дробные значения.
  assert.ok(effectiveAtkInt(0.76) < 0.76);
});

test('звёзды боя: победа, без потерь и быстрота', () => {
  assert.equal(battleStars({ win: false, allyDeaths: 0, elapsedSec: 10 }), 0);
  assert.equal(battleStars({ win: true, allyDeaths: 2, elapsedSec: 50 }), 1);
  assert.equal(battleStars({ win: true, allyDeaths: 0, elapsedSec: 50 }), 2);
  assert.equal(battleStars({ win: true, allyDeaths: 2, elapsedSec: BATTLE_STAR_TIME }), 2);
  assert.equal(battleStars({ win: true, allyDeaths: 0, elapsedSec: BATTLE_STAR_TIME }), 3);
  assert.equal(battleStars({ win: true, allyDeaths: 0, elapsedSec: 12 }), 3);
});

test('ключ рекорда звёзд различает режимы', () => {
  assert.equal(battleStarKey({ stage: 5 }), 'campaign:5');
  assert.equal(battleStarKey({ stage: 5, difficulty: 'hard' }), 'hard:5');
  assert.equal(battleStarKey({ stage: 5, difficulty: 'night' }), 'night:5');
  assert.equal(battleStarKey({ stage: 5, eliteStage: 2 }), 'elite:5');
});

test('награда за 3★: 30 GP один раз, когда рекорд впервые доходит до трёх звёзд', () => {
  assert.equal(BATTLE_STAR3_GP, 30);
  assert.equal(battleStarsReward(0, 3), 30);
  assert.equal(battleStarsReward(2, 3), 30);
  // Уже было 3★ или звёзд меньше трёх — бонуса нет.
  assert.equal(battleStarsReward(3, 3), 0);
  assert.equal(battleStarsReward(0, 2), 0);
  assert.equal(battleStarsReward(2, 1), 0);
});

test('тап-прерывание замаха босса: правило и параметры', () => {
  assert.equal(BOSS_TAP_STUN, 2.4);
  assert.equal(BOSS_TAP_RADIUS, 68);
  assert.equal(canTapInterrupt({ isBoss: true, id: 'guardian', bossCasting: 1.2, alive: true }), true);
  // Не босс, не в замахе, уже мёртв или замах снимается щитом (tide/owl) — тап не прерывает.
  assert.equal(canTapInterrupt({ isBoss: false, id: 'guardian', bossCasting: 1.2, alive: true }), false);
  assert.equal(canTapInterrupt({ isBoss: true, id: 'guardian', bossCasting: 0, alive: true }), false);
  assert.equal(canTapInterrupt({ isBoss: true, id: 'guardian', bossCasting: 2, alive: false }), false);
  assert.equal(canTapInterrupt({ isBoss: true, id: 'tide', bossCasting: 2, alive: true }), false);
  assert.equal(canTapInterrupt({ isBoss: true, id: 'owl', bossCasting: 2, alive: true }), false);
});

test('3D-паритет: вид снаряда по роли', () => {
  assert.equal(projKindForRole('Стрелок'), 'arrow');
  assert.equal(projKindForRole('Маг'), 'orb');
  assert.equal(projKindForRole('Поддержка'), 'orb');
  assert.equal(projKindForRole('Танк'), 'bolt');
  assert.equal(projKindForRole('Убийца'), 'bolt');
  assert.equal(projKindForRole('Боец'), 'bolt');
  assert.equal(projKindForRole('Босс'), 'bolt');
});

test('3D-паритет: эмблема роли (буква и цвет)', () => {
  assert.deepEqual(roleBadge('Танк'), { letter: 'Т', color: '#60a5fa' });
  assert.deepEqual(roleBadge('Стрелок'), { letter: 'С', color: '#f59e0b' });
  assert.deepEqual(roleBadge('Убийца'), { letter: 'У', color: '#ef4444' });
  assert.deepEqual(roleBadge('Маг'), { letter: 'М', color: '#a78bfa' });
  assert.deepEqual(roleBadge('Поддержка'), { letter: 'П', color: '#34d399' });
  assert.deepEqual(roleBadge('Боец'), { letter: 'Б', color: '#fb923c' });
  assert.deepEqual(roleBadge('Босс'), { letter: '★', color: '#fbbf24' });
  assert.equal(roleBadge('Неизвестно').letter, '?');
});

test('3D-паритет: пик юнита по экранным прямоугольникам', () => {
  const boxes = [
    { uid: 'big', x0: 0, x1: 200, y0: 0, y1: 200 },
    { uid: 'small', x0: 50, x1: 90, y0: 50, y1: 120 },
    { uid: 'left', x0: 10, x1: 40, y0: 10, y1: 40 },
  ];
  // Внутри пересечения побеждает ближайший по центру (в долях полурамки):
  // (68,80) ближе к центру small (70,85), а (60,60) — к центру big (100,100).
  assert.equal(pickBoxAt(boxes, 68, 80), 'small');
  assert.equal(pickBoxAt(boxes, 60, 60), 'big');
  // Центр small → small, даже если по площади он меньше/больше.
  assert.equal(pickBoxAt(boxes, 70, 85), 'small');
  // Внутри большого, но вне малых.
  assert.equal(pickBoxAt(boxes, 150, 150), 'big');
  // Вне всех.
  assert.equal(pickBoxAt(boxes, -5, 20), null);
  assert.equal(pickBoxAt(boxes, 60, 130), 'big');
  assert.equal(pickBoxAt([], 10, 10), null);
  // Перекрытие рамок как в 3D: тап в центр bramor не должен уходить в mirel.
  const overlap = [
    { uid: 'bramor', x0: 43, x1: 189, y0: 258, y1: 396 },
    { uid: 'mirel', x0: -3, x1: 119, y0: 246, y1: 374 },
    { uid: 'dorgal', x0: 215, x1: 358, y0: 275, y1: 419 },
    { uid: 'kairo', x0: 241, x1: 385, y0: 253, y1: 391 },
  ];
  assert.equal(pickBoxAt(overlap, 116, 327), 'bramor');
  assert.equal(pickBoxAt(overlap, 58, 311), 'mirel');
  assert.equal(pickBoxAt(overlap, 287, 347), 'dorgal');
  assert.equal(pickBoxAt(overlap, 313, 323), 'kairo');
});
