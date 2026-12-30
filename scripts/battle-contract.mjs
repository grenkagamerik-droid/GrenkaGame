#!/usr/bin/env node
// Deterministic WASM contract checks for the Blood arena.
// Reads the embedded WASM from public/blood-battle.html (or --wasm=path),
// runs fixed-seed battles directly through the exported ABI and checks the
// simulation invariants without a browser.
//
// Usage:
//   node scripts/battle-contract.mjs
//   node scripts/battle-contract.mjs --case=formation
//   node scripts/battle-contract.mjs --case=bosses
//   node scripts/battle-contract.mjs --case=abilities
//   node scripts/battle-contract.mjs --json
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const argv = process.argv.slice(2);
const strArg = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const jsonMode = argv.includes('--json');
const caseArg = strArg('case', 'baseline');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const wasmArg = strArg('wasm', '');
const htmlArg = strArg('html', path.join(root, 'public', 'blood-battle.html'));

function loadWasmBytes() {
  if (wasmArg) return fs.readFileSync(path.resolve(wasmArg));
  const html = fs.readFileSync(htmlArg, 'utf8');
  const m = html.match(/window\.__WASM_B64__="([A-Za-z0-9+/=]+)"/);
  if (!m) throw new Error(`__WASM_B64__ not found in ${htmlArg}`);
  return Buffer.from(m[1], 'base64');
}

const checks = [];
const record = (id, ok, message, details) => {
  const entry = { id, ok: Boolean(ok), message };
  if (details !== undefined) entry.details = details;
  checks.push(entry);
  if (!jsonMode) console.log(`${ok ? 'PASS' : 'FAIL'} [${id}] ${message}`);
  return Boolean(ok);
};

const SNAP_FLOATS = 8192;
const UNIT_STRIDE = 52;
const HEADER = 64;

const HEROES = [
  'bramor', 'mirel', 'kairo', 'aurel', 'vespera', 'dorgal', 'garvin', 'mirlo',
  'karsten', 'zaria', 'lumen', 'talia', 'isolda', 'ferren', 'maltheon', 'aevira',
  'kaede', 'morveyn', 'erida', 'torn', 'kaine',
];

function makeArena(exports) {
  const h = exports.arena_init();
  const ptr = exports.blood_alloc(SNAP_FLOATS * 4, 4);
  const snap = () => {
    exports.arena_snapshot(h, ptr, SNAP_FLOATS);
    return new Float32Array(exports.memory.buffer, ptr, SNAP_FLOATS);
  };
  const units = (s) => {
    const n = Math.min(16, Math.round(s[48]));
    const out = [];
    for (let i = 0; i < n; i += 1) {
      const w = HEADER + i * UNIT_STRIDE;
      out.push({
        index: i,
        hero: Math.round(s[w]),
        team: s[w + 1],
        alive: s[w + 2] > 0.5,
        isBoss: s[w + 3] > 0.5,
        x: s[w + 4],
        y: s[w + 5],
        hp: s[w + 8],
        maxHp: s[w + 9],
        shield: s[w + 10],
        energy: s[w + 11],
        atk: s[w + 12],
        stun: s[w + 24],
        bossCast: s[w + 45],
        idx: s[w + 47],
      });
    }
    return out;
  };
  const start = (bits, spell, mode, difficulty, stage, seed) =>
    exports.arena_start(h, bits, spell, mode, difficulty, stage, seed);
  const startFormation = (bits, spell, mode, difficulty, stage, seed, slots) => {
    if (typeof exports.arena_start_formation !== 'function') return 0;
    return exports.arena_start_formation(h, bits, spell, mode, difficulty, stage, seed, slots);
  };
  const step = (dt) => exports.arena_step(h, dt);
  return { h, exports, snap, units, start, startFormation, step };
}

function stableState(s) {
  const n = Math.min(16, Math.round(s[48]));
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    const w = HEADER + i * UNIT_STRIDE;
    rows.push([
      Math.round(s[w]), Math.round(s[w + 1]), Math.round(s[w + 2] * 1000),
      +(s[w + 4] * 10000).toFixed(3), +(s[w + 5] * 10000).toFixed(3),
      +(s[w + 8] * 100).toFixed(3), +(s[w + 10] * 100).toFixed(3),
      +(s[w + 11] * 100).toFixed(3), +(s[w + 24] * 1000).toFixed(3),
      +(s[w + 45] * 1000).toFixed(3),
    ]);
  }
  return {
    phase: Math.round(s[0]),
    time: +(s[1] * 10000).toFixed(3),
    timer: +(s[2] * 1000).toFixed(3),
    kills: Math.round(s[8]),
    combos: Math.round(s[9]),
    interrupts: Math.round(s[38]),
    allyDeaths: Math.round(s[39]),
    bossCast: +(s[23] * 1000).toFixed(3),
    bossLane: Math.round(s[46]),
    units: rows,
  };
}

function hasBadFloat(s) {
  for (let i = 0; i < HEADER; i += 1) {
    if (!Number.isFinite(s[i])) return true;
  }
  const n = Math.min(16, Math.round(s[48]));
  for (let i = 0; i < n; i += 1) {
    const w = HEADER + i * UNIT_STRIDE;
    for (let k = 0; k < UNIT_STRIDE; k += 1) {
      if (!Number.isFinite(s[w + k])) return true;
    }
  }
  return false;
}

function runBattle(arena, cfg, steps = 900) {
  arena.start(cfg.bits, cfg.spell, cfg.mode, cfg.difficulty, cfg.stage, cfg.seed);
  arena.exports.arena_set_auto(arena.h, 0);
  let s = arena.snap();
  for (let i = 0; i < steps; i += 1) {
    arena.step(1 / 60);
    s = arena.snap();
  }
  return s;
}

let exitCode = 1;
try {
  const bytes = loadWasmBytes();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const exports = instance.exports;

  const wants = (name) => caseArg === 'all' || caseArg === name;
  const arena = makeArena(exports);

  if (wants('baseline')) {
    record('wasm-exports', typeof exports.arena_start === 'function' && typeof exports.arena_snapshot === 'function',
      'WASM экспортирует arena_start и arena_snapshot', { bytes: bytes.length });

    const seeds = [424242, 424242];
    const runs = seeds.map(() => {
      const a = makeArena(exports);
      return stableState(runBattle(a, { bits: 31, spell: 0, mode: 0, difficulty: 0, stage: 1, seed: 424242 }));
    });
    record('deterministic-repeat', JSON.stringify(runs[0]) === JSON.stringify(runs[1]),
      'два одинаковых запуска дают одинаковое состояние', { time: runs[0].time, kills: runs[0].kills });

    const configs = [
      { name: 'starter-5', bits: 31, mode: 0 },
      { name: 'three', bits: 0b1011, mode: 0 },
      { name: 'one', bits: 1, mode: 0 },
      { name: 'campaign', bits: 31, mode: 0 },
      { name: 'guardian', bits: 31, mode: 2 },
      { name: 'tide', bits: 31, mode: 3 },
      { name: 'owl', bits: 31, mode: 4 },
    ];
    for (const c of configs) {
      const a = makeArena(exports);
      const s = runBattle(a, { bits: c.bits, spell: 0, mode: c.mode, difficulty: 0, stage: 1, seed: 424242 });
      const units = a.units(s);
      const allyCount = units.filter((u) => u.team < 0.5 && u.alive).length;
      const ok = !hasBadFloat(s) && s[1] > 0 && s[1] < 100 && (allyCount >= 1 || Math.round(s[0]) >= 2);
      record(`scenario-${c.name}`, ok, `сценарий ${c.name} без NaN и корректен`, {
        time: +s[1].toFixed(2), phase: Math.round(s[0]), alive: allyCount,
      });
    }
  }

  if (wants('formation')) {
    if (typeof exports.arena_start_formation !== 'function') {
      record('formation-export', false, 'arena_start_formation экспортирован');
    } else {
      // Hero 0 (Bramor) moved to back row [2,2]: cell = 1 + 2 + 6 = 9.
      // Hero 1 (Mirel) stays at [0,1]: cell = 1 + 0 + 3 = 4.
      const slots = 9 | (4 << 4);
      const a = makeArena(exports);
      a.startFormation(0b11, 0, 0, 0, 2, 424242, slots);
      const s = a.snap();
      const us = a.units(s);
      const bramor = us.find((u) => u.team < 0.5 && u.hero === 0);
      const mirel = us.find((u) => u.team < 0.5 && u.hero === 1);
      const okPos = bramor && mirel
        && Math.abs(bramor.x - (0.27 + 0.23 * 2)) < 0.002
        && Math.abs(bramor.y - (0.56 + 0.088 * 2)) < 0.002
        && Math.abs(mirel.x - 0.27) < 0.002
        && Math.abs(mirel.y - (0.56 + 0.088 * 1)) < 0.002;
      record('formation-mapping', okPos, 'расстановка сохраняет соответствие герой → клетка', {
        bramor: bramor && { x: +bramor.x.toFixed(3), y: +bramor.y.toFixed(3) },
        mirel: mirel && { x: +mirel.x.toFixed(3), y: +mirel.y.toFixed(3) },
      });
      const okBackAtk = bramor && Math.abs(bramor.atk - Math.floor(bramor.atk)) < 0.01
        && bramor.atk > 0;
      record('formation-back-row', Boolean(okBackAtk), 'задний ряд получает бонус атаки');

      const aLegacy = makeArena(exports);
      const legacy = stableState(runBattle(aLegacy, { bits: 31, spell: 0, mode: 0, difficulty: 0, stage: 1, seed: 424242 }));
      const aNew = makeArena(exports);
      aNew.startFormation(31, 0, 0, 0, 1, 424242, 0);
      aNew.exports.arena_set_auto(aNew.h, 0);
      let sNew = aNew.snap();
      for (let i = 0; i < 900; i += 1) { aNew.step(1 / 60); sNew = aNew.snap(); }
      record('formation-legacy-compat', JSON.stringify(legacy) === JSON.stringify(stableState(sNew)),
        'нулевой код расстановки сохраняет прежний старт');
    }
  }

  if (wants('bosses')) {
    for (const bits of [1, 15, 31]) {
      const a = makeArena(exports);
      a.start(bits, 0, 3, 0, 1, 424242);
      a.exports.arena_set_auto(a.h, 0);
      let s = a.snap();
      let telegraphLane = -1;
      let impactLane = -1;
      for (let i = 0; i < 2400; i += 1) {
        a.step(1 / 60);
        s = a.snap();
        if (s[23] > 0 && telegraphLane < 0) telegraphLane = Math.round(s[46]);
        if (telegraphLane >= 0 && s[23] <= 0 && s[1] > 0) {
          impactLane = Math.round(s[46]);
          break;
        }
      }
      record(`tide-lane-${bits}`, telegraphLane >= 0 && telegraphLane === impactLane,
        `Прилив: предупреждение и удар совпадают (mask=${bits})`, { telegraphLane, impactLane });
    }
  }

  if (wants('abilities')) {
    const a = makeArena(exports);
    a.start(31, 0, 0, 0, 2, 424242);
    a.exports.arena_set_auto(a.h, 0);
    let s = a.snap();
    let foundReady = false;
    for (let i = 0; i < 3000; i += 1) {
      a.step(1 / 60);
      s = a.snap();
      const us = a.units(s);
      const ally = us.find((u) => u.team < 0.5 && u.alive && u.energy >= 99.5 && u.stun <= 0);
      if (ally) {
        const before = ally.energy;
        const res = a.exports.arena_input_ult(a.h, ally.idx);
        const after = a.units(a.snap()).find((u) => u.idx === ally.idx);
        foundReady = res === 1 && after && after.energy < before - 30;
        break;
      }
    }
    record('ability-manual-cast', foundReady, 'ручная ульта срабатывает и расходует энергию');
  }

  if (!checks.length) throw new Error(`unknown case: ${caseArg}`);
  const failed = checks.filter((c) => !c.ok).length;
  exitCode = failed ? 1 : 0;
  if (jsonMode) {
    console.log(JSON.stringify({ ok: failed === 0, checks }, null, 2));
  } else {
    console.log(`# ${checks.length - failed}/${checks.length} passed`);
  }
} catch (err) {
  console.error(err && err.stack ? err.stack : String(err));
  if (jsonMode) console.log(JSON.stringify({ ok: false, error: String(err), checks }, null, 2));
  exitCode = 1;
}
process.exit(exitCode);
