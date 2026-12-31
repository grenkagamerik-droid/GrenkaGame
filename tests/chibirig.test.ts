// Тесты скелетного рига чиби (public/chibi-rig.js) — чистый модуль: позы и стили.
// Файл — classic script (UMD-обвязка), в Node (type:module) наполняет globalThis.ChibiRig.
import { test } from 'node:test';
import assert from 'node:assert/strict';

await import('../public/chibi-rig.js');
const R = (globalThis as unknown as { ChibiRig: any }).ChibiRig as {
  VERSION: number;
  STATES: string[];
  styleFor: (meta: Record<string, unknown>, roleId: number, isBoss: boolean, idx: number) => Record<string, any>;
  pose: (inp: Record<string, any>) => Record<string, any>;
};

function flat(o: unknown, out: number[] = []): number[] {
  if (o && typeof o === 'object') {
    for (const k of Object.keys(o as Record<string, unknown>)) {
      const v = (o as Record<string, unknown>)[k];
      if (typeof v === 'number') out.push(v);
      else flat(v, out);
    }
  }
  return out;
}

const HERO_IDS = [
  'bramor', 'mirel', 'kairo', 'aurel', 'vespera', 'dorgal', 'garvin', 'mirlo', 'karsten', 'zaria',
  'lumen', 'talia', 'isolda', 'ferren', 'maltheon', 'aevira', 'kaede', 'morveyn', 'erida', 'torn', 'kaine',
];

test('модуль отдаёт API и версию', () => {
  assert.ok(R.VERSION >= 1);
  assert.ok(Array.isArray(R.STATES) && R.STATES.length >= 8);
});

test('поза детерминирована: один вход — одна поза', () => {
  const inp = { state: 'run', stepPhase: 1.2, time: 3.4, seed: 7, spec: { stance: 'ready', moveLean: 0.12 } };
  assert.deepEqual(R.pose(inp), R.pose(inp));
});

test('поза всех состояний и фаз без NaN/Inf', () => {
  for (const st of R.STATES) {
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const nums = flat(
        R.pose({
          state: st, tp: t, stepPhase: t * 6.28, deadT: t * 1.5, time: t * 5,
          seed: t, stun: 1, poly: 1, hit: t, role: 1, spec: { stance: 'guard' },
        }),
      );
      assert.ok(nums.every((n) => Number.isFinite(n)), `состояние ${st} при t=${t}`);
    }
  }
});

test('бег: ноги в противофазе (шаг читается как перестановка, не полёт)', () => {
  for (let t = 0; t < 6.28; t += 0.3) {
    const p = R.pose({ state: 'run', stepPhase: t, seed: 1, spec: {} });
    assert.ok(Math.abs(p.legL.hip + p.legR.hip) < 1e-9, `stepPhase=${t}`);
  }
});

test('reduced motion: поза не зависит от времени', () => {
  const a = R.pose({ state: 'run', time: 1, stepPhase: 1, seed: 3, reduced: true });
  const b = R.pose({ state: 'run', time: 9, stepPhase: 1, seed: 3, reduced: true });
  assert.deepEqual(a, b);
});

test('смерть: корпус складывается вперёд по мере deadT', () => {
  const a = R.pose({ state: 'death', deadT: 0.05, seed: 2 });
  const b = R.pose({ state: 'death', deadT: 1.0, seed: 2 });
  assert.ok(b.torso.rot > a.torso.rot + 0.5, `${a.torso.rot} -> ${b.torso.rot}`);
});

test('styleFor: все 21 герой и 3 босса получают стиль; у боссов своё оружие', () => {
  for (const id of HERO_IDS) {
    const s = R.styleFor({ id, color: '#2d6cff', accent: '#f6c453', faction: 'dark' }, 1, false, id.length);
    assert.ok(s.weapon && s.hair && s.eyes, id);
    assert.match(s.color, /^#[0-9a-f]{6}$/i);
    assert.match(s.hairColor, /^#[0-9a-f]{6}$/i);
  }
  const g = R.styleFor({ id: 'guardian', color: '#b45309', accent: '#fef08a' }, 0, true, 21);
  const t = R.styleFor({ id: 'tide', color: '#1d4ed8', accent: '#7dd3fc' }, 0, true, 22);
  const o = R.styleFor({ id: 'owl', color: '#4c1d95', accent: '#c4b5fd' }, 0, true, 23);
  assert.equal(g.weapon, 'greatsword');
  assert.equal(t.weapon, 'trident');
  assert.equal(o.weapon, 'scythe');
  assert.ok(g.boss && t.boss && o.boss);
});

test('моргание в [0,1] и не замирает навсегда', () => {
  let seen = 0;
  for (let t = 0; t < 20; t += 0.017) {
    const b = R.pose({ state: 'idle', time: t, seed: 5 }).face.blink;
    assert.ok(b >= 0 && b <= 1);
    if (b > 0.5) seen++;
  }
  assert.ok(seen > 0, 'за 20 секунд должен быть хотя бы один морг');
});