// 6.3: движок боя в Node с фиксированным шагом — детерминизм по сиду и реплей.
// Без canvas: подменяем DOM/2D-контекст заглушками, render() движка — no-op.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const gameDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/game');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !path.extname(specifier) &&
      context.parentURL?.startsWith('file:')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      if (existsSync(path.join(parentDir, specifier + '.ts'))) {
        return { url: new URL(specifier + '.ts', context.parentURL).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (/\.(webp|png|jpe?g|svg|gif|css)(\?|$)/.test(url)) {
      return { format: 'module', source: 'export default "";', shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

function stubCtx(): any {
  const grad = { addColorStop() {} };
  const target: any = { canvas: null };
  return new Proxy(target, {
    get(t, p) {
      if (p in t) return t[p];
      if (p === 'measureText') return () => ({ width: 12 });
      if (p === 'createLinearGradient' || p === 'createRadialGradient' || p === 'createPattern') {
        return () => grad;
      }
      if (p === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      return () => undefined;
    },
    set(t, p, v) {
      t[p] = v;
      return true;
    },
  });
}
function stubCanvas(): any {
  return {
    width: 420,
    height: 760,
    style: {},
    getContext: () => stubCtx(),
    getBoundingClientRect: () => ({ width: 420, height: 760, left: 0, top: 0, right: 420, bottom: 760 }),
    toDataURL: () => 'data:,',
    addEventListener() {},
    removeEventListener() {},
  };
}

(globalThis as any).window = globalThis;
(globalThis as any).devicePixelRatio = 1;
(globalThis as any).document = {
  hidden: false,
  createElement: (tag: string) => (tag === 'canvas' ? stubCanvas() : { style: {}, appendChild() {} }),
  getElementById: () => null,
  querySelector: () => null,
  addEventListener() {},
  body: { appendChild() {} },
};
(globalThis as any).Image = class {};

let rafQueue: ((t: number) => void)[] = [];
(globalThis as any).requestAnimationFrame = (cb: (t: number) => void) => {
  rafQueue.push(cb);
  return rafQueue.length;
};
(globalThis as any).cancelAnimationFrame = () => {};

const { CombatEngine } = await import('../src/game/engine.ts');
const { createDefaultProgress } = await import('../src/game/data.ts');
(CombatEngine.prototype as any).render = () => {};

const STEP_MS = 25;
const DT = STEP_MS / 1000;

interface RunOpts {
  seed?: number;
  replay?: any;
  autoUlt: boolean;
  /** Ручные действия по игровому времени: {t, fn(engine)} */
  script?: { t: number; fn: (e: any) => void }[];
}

function runBattle(opts: RunOpts) {
  rafQueue = [];
  let result: any = null;
  const prog = { ...createDefaultProgress(), auto: opts.autoUlt };
  const canvas = stubCanvas();
  const engine = new CombatEngine(
    canvas,
    () => {},
    (r: any) => {
      result = r;
    }
  );
  engine.start({
    prog,
    training: true,
    practice: 1,
    trial: -1,
    leagueMatch: null,
    ...(opts.seed !== undefined ? { seed: opts.seed } : {}),
    ...(opts.replay ? { replay: opts.replay } : {}),
  });
  let now = (engine as any).lastTime as number;
  const script = [...(opts.script || [])].sort((a, b) => a.t - b.t);
  let si = 0;
  let steps = 0;
  while (!result && steps < 4000) {
    if (si < script.length) {
      const clock = (engine as any).combatClock as number;
      if (clock >= script[si].t - 1e-9) {
        script[si].fn(engine);
        si += 1;
        continue;
      }
    }
    now += STEP_MS;
    const cb = rafQueue.shift();
    assert.ok(cb, 'очередь rAF опустела до конца боя');
    cb(now);
    steps += 1;
  }
  assert.ok(result, 'бой должен завершиться за 4000 шагов');
  return { engine, result, steps };
}

function outcome(r: any) {
  return {
    win: r.win,
    timerLeft: r.timerLeft,
    gold: r.goldEarned,
    allies: r.allies.map((a: any) => [a.id, a.hpPct, a.dmgDealt, a.healDone]),
    enemies: r.enemies.map((e: any) => [e.id, e.dmgDealt]),
    events: r.events,
    interrupts: r.interrupts,
  };
}

/** Скрипт как живой игрок: заклинание и ульт, когда энергия реально набралась. */
function manualScript(aim: { nx: number; ny: number }) {
  const castIfReady = (e: any) => {
    const u = e.getAllies().find((x: any) => x.alive && x.energy >= 100 && x.stunTimer <= 0 && x.polyTimer <= 0);
    if (u) e.triggerUlt(u.uid, aim);
  };
  return [
    { t: 0.5, fn: (e: any) => e.castBattleSpell() },
    { t: 1.2, fn: castIfReady },
    { t: 1.8, fn: castIfReady },
    { t: 2.4, fn: castIfReady },
    { t: 3.0, fn: castIfReady },
    { t: 3.6, fn: castIfReady },
    { t: 4.2, fn: castIfReady },
  ];
}

test('бой с сидом воспроизводится в Node: одинаковый сид → одинаковый исход', () => {
  const script = manualScript({ nx: 0.5, ny: 0.3 });
  const a = runBattle({ seed: 424242, autoUlt: false, script });
  const b = runBattle({ seed: 424242, autoUlt: false, script });
  assert.deepEqual(outcome(b.result), outcome(a.result));
  assert.equal(a.result.replay.seed, 424242);
  assert.ok(Array.isArray(a.result.replay.events));
  // разные сиды должны давать другой ход боя хотя бы на одном из трёх
  const others = [424243, 424244, 424245].map((seed) => outcome(runBattle({ seed, autoUlt: false, script }).result));
  assert.ok(
    others.some((o) => JSON.stringify(o) !== JSON.stringify(outcome(a.result))),
    'смена сида должна менять ход боя'
  );
});

test('реплей: записанный бой проигрывается заново без наград и совпадает с оригиналом', () => {
  const script = manualScript({ nx: 0.4, ny: 0.35 });
  const orig = runBattle({ seed: 777001, autoUlt: false, script });
  const replay = orig.result.replay;
  assert.ok(replay.events.length >= 2, 'в записи есть ручные события');
  const rep = runBattle({ replay, autoUlt: false });
  assert.equal(rep.result.isReplay, true);
  assert.equal(rep.result.goldEarned, orig.result.goldEarned);
  assert.deepEqual(outcome(rep.result), outcome(orig.result));
  assert.equal(rep.result.replay, replay, 'реплей возвращает исходную запись');
});

test('события реплея: время растёт, ручной ульт и заклинание попали в запись', () => {
  const script = manualScript({ nx: 0.4, ny: 0.35 });
  const { result } = runBattle({ seed: 9001, autoUlt: false, script });
  const ev: any[] = result.replay.events;
  assert.equal(result.replay.autoUlt, false);
  const kinds = ev.map((e) => e.kind);
  assert.ok(kinds.includes('spell'), 'заклинание записано');
  assert.ok(kinds.includes('ult'), 'ульт записан');
  for (let i = 1; i < ev.length; i += 1) assert.ok(ev[i].t >= ev[i - 1].t, 'время событий не убывает');
  const ult = ev.find((e) => e.kind === 'ult');
  assert.ok(ult.uid && ult.aimPt && Math.abs(ult.aimPt.nx - 0.4) < 1e-6);
});
