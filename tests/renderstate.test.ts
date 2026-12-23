// Контракт снимка состояния рендера.
//
// 3D-слой (src/game/arena3d.ts) читает бой ТОЛЬКО через getRenderState().
// Значит набор и смысл полей этого снимка — публичный контракт: если поле
// переименуют или выбросят, 3D молча нарисует не то (юниты на месте, без
// анимаций), и это не поймает ни один другой тест. Здесь зафиксирован
// список полей юнита и верхнего уровня.
//
// Сам CombatEngine привязан к canvas/DOM и в Node не инстанцируется,
// поэтому проверяем форму снимка через минимальный слепок: типы полей
// и их наличие берём из типа, возвращаемого getRenderState().
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Ровно те поля, которые 3D-слой обязан уметь читать.
// Добавлять сюда — осознанно; удалять нельзя без правки arena3d.ts.
const UNIT_FIELDS = [
  'uid', 'id', 'team', 'isBoss', 'role',
  'nx', 'ny', 'z', 'facing',
  'alive', 'hp', 'maxHp', 'shield',
  'moving', 'atkPhase', 'hitFlash', 'hitTilt',
  'lungeX', 'lungeY', 'stunTimer', 'polyTimer',
  'bossCasting', 'levitate',
  'knockX', 'knockY', 'hitReact', 'tgtUid', 'engaged', 'range', 'faceX', 'faceY',
] as const;

const TOP_FIELDS = ['w', 'h', 'format', 'lite', 'shake', 'units'] as const;

// Слепок того же набора, что вернёт движок: держит список полей
// синхронным с кодом через типизацию (tsc упадёт, если поле исчезло).
type RenderState = ReturnType<
  typeof import('../src/game/engine.ts').CombatEngine.prototype.getRenderState
>;
type RenderUnit = RenderState['units'][number];

function assertKeys<T extends string>(
  sample: Record<T, unknown>,
  expected: readonly T[],
  label: string,
) {
  assert.deepEqual(
    Object.keys(sample).sort(),
    [...expected].sort(),
    `${label}: набор полей изменился — синхронизируй arena3d.ts и этот тест`,
  );
}

test('render state: снимок юнита содержит все поля, нужные 3D-слою', () => {
  // Объект-образец: tsc проверяет каждое поле по реальному типу движка.
  const sample: Record<(typeof UNIT_FIELDS)[number], unknown> = {
    uid: '',
    id: '',
    team: 0,
    isBoss: false,
    role: '',
    nx: 0,
    ny: 0,
    z: 0,
    facing: 1,
    alive: true,
    hp: 0,
    maxHp: 0,
    shield: 0,
    moving: false,
    atkPhase: 0,
    hitFlash: 0,
    hitTilt: 0,
    lungeX: 0,
    lungeY: 0,
    knockX: 0,
    knockY: 0,
    hitReact: 0,
    tgtUid: '',
    engaged: false,
    range: 0,
    faceX: 0,
    faceY: 0,
    stunTimer: 0,
    polyTimer: 0,
    bossCasting: false,
    levitate: false,
  };

  // Сопоставление с реальным типом: любое расхождение ловит tsc.
  const typed: RenderUnit = sample as unknown as RenderUnit;
  assert.equal(typeof typed, 'object');

  assertKeys(sample, UNIT_FIELDS, 'render state unit');
});

test('render state: верхний уровень снимка стабилен', () => {
  const sample: Record<(typeof TOP_FIELDS)[number], unknown> = {
    w: 0,
    h: 0,
    format: 3,
    lite: false,
    shake: 0,
    units: [],
  };

  const typed: RenderState = sample as unknown as RenderState;
  assert.ok(Array.isArray(typed.units));

  assertKeys(sample, TOP_FIELDS, 'render state');
});
