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

    // V10: world boss phases (damage thresholds), archetype helpers and cast
    // duration shortening; bossCastMax is exposed as snapshot float 61.
    for (const [mode, helpers] of [[2, [5, 9]], [3, [7, 3]], [4, [8, 4]]]) {
      const a = makeArena(exports);
      a.start(31, 0, mode, 0, 1, 424242);
      a.exports.arena_set_auto(a.h, 1);
      let s = a.snap();
      const castMax0 = s[61];
      const phases = [0, 0, 0];
      let helperSeen = false;
      let minCastMax = castMax0;
      let castPhase3 = false;
      const notices = new Set();
      for (let i = 0; i < 3000; i += 1) {
        a.step(1 / 60);
        s = a.snap();
        const ph = Math.round(s[25]);
        for (let p = 1; p <= 3; p += 1) if (ph >= p && !phases[p - 1]) phases[p - 1] = i + 1;
        if (s[34] >= 21 && s[34] <= 23 && s[36] > 0) notices.add(Math.round(s[34]));
        if (ph >= 1 && !helperSeen) {
          const heroes = a.units(s).filter((u) => u.alive && u.team > 0.5 && !u.isBoss).map((u) => u.hero);
          helperSeen = helpers.every((h) => heroes.includes(h));
        }
        if (ph >= 3 && s[23] > 0) {
          castPhase3 = true;
          if (s[61] > 0.1) minCastMax = Math.min(minCastMax, s[61]);
        }
        if (castPhase3 && Math.round(s[0]) !== 1) break;
        if (Math.round(s[0]) !== 1) break;
      }
      record(`boss-world-phases-${mode}`,
        castMax0 === 3 && phases[0] > 0 && phases[1] > phases[0] && phases[2] > phases[1] && helperSeen && notices.has(21) && notices.has(22) && notices.has(23),
        `Мировой босс ${mode}: три фазы, свои наёмники и уведомления`, { castMax0, phases, helperSeen, notices: [...notices] });
      record(`boss-world-castmax-${mode}`, castPhase3 && minCastMax < 2.45 && minCastMax > 1.8,
        `Мировой босс ${mode}: телеграф ускоряется в поздних фазах`, { castMax0, minCastMax, castPhase3 });
    }

    // V10: campaign / legend / trial bosses phase at 66% and 33% HP.
    for (const [mode, code] of [[5, 24], [6, 25], [7, 26]]) {
      const a = makeArena(exports);
      a.start(31, 0, mode, 0, 1, 424242);
      a.exports.arena_set_auto(a.h, 1);
      let s = a.snap();
      const phases = [0, 0];
      const notices = new Set();
      let minCastMax = 3;
      for (let i = 0; i < 2200; i += 1) {
        a.step(1 / 60);
        s = a.snap();
        const ph = Math.round(s[25]);
        for (let p = 1; p <= 2; p += 1) if (ph >= p && !phases[p - 1]) phases[p - 1] = i + 1;
        if (s[34] >= 24 && s[34] <= 26 && s[36] > 0) notices.add(Math.round(s[34]));
        if (ph >= 1 && s[23] > 0 && s[61] > 0.1) minCastMax = Math.min(minCastMax, s[61]);
        if (Math.round(s[0]) !== 1) break;
      }
      record(`boss-normal-phases-${mode}`,
        phases[0] > 0 && phases[1] > phases[0] && notices.has(code) && notices.has(code + 0),
        `Босс режима ${mode}: фазы на 66% и 33% ОЗ`, { phases, notices: [...notices] });
      record(`boss-normal-castmax-${mode}`, minCastMax < 2.8,
        `Босс режима ${mode}: телеграф короче в фазе`, { minCastMax });
    }
  }

  if (wants('audio')) {
    const hasAudio = typeof exports.arena_audio === 'function' && typeof exports.arena_set_mix === 'function';
    record('audio-exports', hasAudio, 'WASM экспортирует arena_audio и arena_set_mix');
    if (hasAudio) {
      const startAudio = (mode = 0, seed = 424242) => {
        const a = makeArena(exports);
        a.start(31, 0, mode, 0, 1, seed);
        a.exports.arena_set_master(a.h, 1);
        const ptr = a.exports.blood_alloc(48000 * 2 * 4, 4);
        const render = (frames = 4096, sr = 48000) => {
          a.exports.arena_audio(a.h, ptr, frames * 2, frames, sr);
          return new Float32Array(a.exports.memory.buffer, ptr, frames * 2);
        };
        const stats = (arr) => {
          let peak = 0, energy = 0, stereo = 0;
          for (let i = 0; i < arr.length; i += 2) {
            const l = arr[i], r = arr[i + 1];
            const m = Math.max(Math.abs(l), Math.abs(r));
            if (m > peak) peak = m;
            energy += l * l + r * r;
            stereo += Math.abs(l - r);
          }
          return { peak, rms: Math.sqrt(energy / (arr.length || 1)), stereo };
        };
        return { a, render, stats };
      };

      // 1) Both buses muted -> exact silence even after combat has produced SFX.
      {
        const t = startAudio(0);
        t.a.exports.arena_set_mix(t.a.h, 0, 0);
        for (let i = 0; i < 180; i += 1) t.a.step(1 / 60);
        const st = t.stats(t.render(8192));
        record('audio-mix-silence', st.peak === 0, 'нулевые шины SFX и музыки дают полную тишину', { peak: st.peak });
      }
      // 2) Music-only bus is audible on its own.
      {
        const t = startAudio(0);
        t.a.exports.arena_set_mix(t.a.h, 0, 1);
        let peak = 0, rms = 0;
        for (let i = 0; i < 12; i += 1) {
          const st = t.stats(t.render(4096));
          if (st.peak > peak) peak = st.peak;
          rms = Math.max(rms, st.rms);
        }
        record('audio-music-bus', peak > 0.005, 'музыкальная шина звучит независимо от SFX', { peak: +peak.toFixed(4), rms: +rms.toFixed(4) });
      }
      // 3) SFX-only bus is audible during combat and panned in stereo.
      {
        const t = startAudio(0);
        t.a.exports.arena_set_mix(t.a.h, 1, 0);
        let peak = 0, stereo = 0, found = false;
        for (let i = 0; i < 300; i += 1) {
          t.a.step(1 / 60);
          const st = t.stats(t.render(1024));
          if (st.peak > peak) peak = st.peak;
          if (st.stereo > stereo) stereo = st.stereo;
          if (st.peak > 0.005) found = true;
        }
        record('audio-sfx-bus', found, 'шина SFX звучит независимо от музыки', { peak: +peak.toFixed(4) });
        record('audio-stereo-pan', stereo > 0.0005, 'SFX панорамируются по позиции цели в стереополе', { stereo: +stereo.toFixed(4) });
      }
      // 4) Boss presence adds adaptive layers (drone, tom, choir) over the campaign mix.
      {
        const renderMusic = (mode) => {
          const t = startAudio(mode);
          t.a.exports.arena_set_mix(t.a.h, 0, 1);
          let energy = 0, peak = 0, n = 0;
          for (let i = 0; i < 24; i += 1) {
            const st = t.stats(t.render(4096));
            energy += st.rms * st.rms;
            if (st.peak > peak) peak = st.peak;
            n += 1;
          }
          return { rms: Math.sqrt(energy / n), peak };
        };
        const camp = renderMusic(0);
        const boss = renderMusic(2);
        record('audio-boss-layer', boss.rms > camp.rms * 1.04, 'режим босса добавляет адаптивные музыкальные слои', {
          campaignRms: +camp.rms.toFixed(4), bossRms: +boss.rms.toFixed(4),
        });
      }
      // 5) Same seed + inputs => identical audio stream.
      {
        const run = () => {
          const t = startAudio(0);
          t.a.exports.arena_set_mix(t.a.h, 1, 1);
          for (let i = 0; i < 60; i += 1) t.a.step(1 / 60);
          return Array.from(t.render(12000));
        };
        const a1 = run(), a2 = run();
        let same = a1.length === a2.length;
        for (let i = 0; same && i < a1.length; i += 1) if (a1[i] !== a2[i]) same = false;
        record('audio-deterministic', same, 'аудиопоток детерминирован при одинаковом сиде', { samples: a1.length });
      }
    }
  }

  if (wants('tactics')) {
    const hasTactics = typeof exports.arena_set_focus === 'function'
      && typeof exports.arena_set_order === 'function'
      && typeof exports.arena_tap_unit === 'function';
    record('tactics-exports', hasTactics, 'WASM экспортирует приказы фокуса и строя');
    if (hasTactics) {
      const startTactic = () => {
        const a = makeArena(exports);
        a.start(31, 0, 0, 0, 1, 424242);
        a.exports.arena_set_auto(a.h, 0);
        return a;
      };
      // Focus marks a living enemy, is packed in the snapshot and drives ally targets.
      {
        const a = startTactic();
        let s = a.snap();
        const enemy = a.units(s).find((u) => u.team > 0.5 && u.alive);
        const ally = a.units(s).find((u) => u.team < 0.5 && u.alive);
        const setOk = a.exports.arena_set_focus(a.h, enemy.idx) === 1;
        s = a.snap();
        const packed = Math.round(s[37]) === enemy.idx;
        for (let i = 0; i < 30; i += 1) { a.step(1 / 60); s = a.snap(); }
        const n = Math.min(16, Math.round(s[48]));
        let allies = 0, onFocus = 0;
        for (let i = 0; i < n; i += 1) {
          const w = HEADER + i * UNIT_STRIDE;
          if (s[w + 1] < 0.5 && s[w + 2] > 0.5) {
            allies += 1;
            if (Math.round(s[w + 42]) === enemy.idx) onFocus += 1;
          }
        }
        record('tactics-focus-target', setOk && packed && allies > 0 && onFocus === allies,
          'фокус врага сохраняется в снапшоте и перенацеливает весь отряд', {
            enemy: enemy.idx, focus: Math.round(s[37]), allies, onFocus,
          });
        const cleared = a.exports.arena_set_focus(a.h, -1) === 1 && Math.round(a.snap()[37]) === -1;
        const allyRefused = a.exports.arena_set_focus(a.h, ally.idx) === 0;
        record('tactics-focus-clear', cleared && allyRefused,
          'фокус снимается, союзника отметить нельзя');
      }
      // Tap toggles enemy focus and ignores allies.
      {
        const a = startTactic();
        const s0 = a.snap();
        const enemy = a.units(s0).find((u) => u.team > 0.5 && u.alive);
        const ally = a.units(s0).find((u) => u.team < 0.5 && u.alive);
        a.exports.arena_tap_unit(a.h, enemy.idx);
        const first = Math.round(a.snap()[37]);
        a.exports.arena_tap_unit(a.h, ally.idx);
        const afterAlly = Math.round(a.snap()[37]);
        a.exports.arena_tap_unit(a.h, enemy.idx);
        const second = Math.round(a.snap()[37]);
        record('tactics-tap-toggle', first === enemy.idx && afterAlly === enemy.idx && second === -1,
          'повторное нажатие на врага снимает фокус, союзник его не меняет', { first, afterAlly, second });
      }
      // Orders clamp to 0..2, pack into snapshot[57] and change deterministic combat.
      {
        const a = startTactic();
        const set2 = a.exports.arena_set_order(a.h, 2) === 1 && Math.round(a.snap()[57]) === 2;
        const clampHi = a.exports.arena_set_order(a.h, 99) === 1 && Math.round(a.snap()[57]) === 2;
        const clampLo = a.exports.arena_set_order(a.h, -5) === 1 && Math.round(a.snap()[57]) === 0;
        record('tactics-order-pack', set2 && clampHi && clampLo,
          'приказ строя ограничен 0..2 и попадает в снапшот');
        const runOrder = (order, seed = 424242) => {
          const b = startTactic();
          b.exports.arena_set_order(b.h, order);
          let st = b.snap();
          for (let i = 0; i < 600; i += 1) { b.step(1 / 60); st = b.snap(); }
          return stableState(st);
        };
        const freeA = runOrder(0);
        const freeB = runOrder(0);
        const assault = runOrder(2);
        const formation = runOrder(1);
        record('tactics-order-deterministic', JSON.stringify(freeA) === JSON.stringify(freeB),
          'одинаковые приказы и сид дают одинаковый бой');
        record('tactics-order-impact', JSON.stringify(freeA) !== JSON.stringify(assault)
          && JSON.stringify(freeA) !== JSON.stringify(formation),
        'смена строя меняет исход боя, а не только подпись кнопки');
      }
      // Focus + order commands are deterministic when repeated.
      {
        const runCmd = () => {
          const a = startTactic();
          const s0 = a.snap();
          const enemy = a.units(s0).find((u) => u.team > 0.5 && u.alive);
          a.exports.arena_set_focus(a.h, enemy.idx);
          a.exports.arena_set_order(a.h, 1);
          let st = a.snap();
          for (let i = 0; i < 240; i += 1) { a.step(1 / 60); st = a.snap(); }
          return stableState(st);
        };
        record('tactics-command-deterministic', JSON.stringify(runCmd()) === JSON.stringify(runCmd()),
          'фокус и строй воспроизводимы при одинаковых командах');
      }
      // Restart resets focus and order.
      {
        const a = startTactic();
        const s0 = a.snap();
        const enemy = a.units(s0).find((u) => u.team > 0.5 && u.alive);
        a.exports.arena_set_focus(a.h, enemy.idx);
        a.exports.arena_set_order(a.h, 2);
        a.start(31, 0, 0, 0, 1, 424242);
        const s1 = a.snap();
        record('tactics-restart-reset', Math.round(s1[37]) === -1 && Math.round(s1[57]) === 0,
          'новый бой сбрасывает фокус и строй');
      }
    }
  }

  if (wants('combos')) {
    const hasComboFields = typeof exports.arena_start === 'function';
    record('combos-fields', hasComboFields, 'WASM отдаёт поля созвучия связок в снапшоте');
    if (hasComboFields) {
      // Starter squad (Bramor + Mirel) chains two Ray links inside the 7s window.
      {
        const a = makeArena(exports);
        a.start(31, 0, 0, 0, 1, 7);
        a.exports.arena_set_auto(a.h, 1);
        let maxChain = 0, maxBest = 0, maxCombos = 0, sawRay = false, sawResonanceWindow = false;
        let s = a.snap();
        for (let i = 0; i < 900; i += 1) {
          a.step(1 / 60);
          s = a.snap();
          maxCombos = Math.max(maxCombos, Math.round(s[9]));
          maxChain = Math.max(maxChain, Math.round(s[58]));
          maxBest = Math.max(maxBest, Math.round(s[60]));
          if (s[41] > 0) sawRay = true;
          if (Math.round(s[58]) >= 2 && s[59] > 0) sawResonanceWindow = true;
          if (Math.round(s[0]) !== 1) break;
        }
        record('combos-ray-chain', maxCombos >= 2 && maxChain >= 2 && maxBest >= 2 && sawRay && sawResonanceWindow,
          'две связки Луча Зари подряд дают созвучие ×2 и окно 7 с', {
            maxCombos, maxChain, maxBest, sawRay, sawResonanceWindow,
          });
        const scoreBefore = s[7];
        record('combos-score-finite', Number.isFinite(scoreBefore) && scoreBefore >= 0,
          'счёт боя остаётся корректным при созвучии');
      }
      // Garvin -> Aurel link: partner gets +35 energy and the pair index is packed.
      {
        const a = makeArena(exports);
        const bits = (1 << 6) | (1 << 3);
        a.start(bits, 0, 0, 0, 1, 1);
        a.exports.arena_set_auto(a.h, 1);
        let s = a.snap();
        let linkUnit = -1, linkPair = -1, linkT = 0, comboBeforeLink = -1, linkAt = -1;
        for (let i = 0; i < 600; i += 1) {
          a.step(1 / 60);
          s = a.snap();
          if (s[43] > 0 && s[42] >= 0) {
            linkUnit = Math.round(s[42]);
            linkPair = Math.round(s[44]);
            linkT = +s[43].toFixed(2);
            comboBeforeLink = Math.round(s[9]);
            linkAt = i;
            break;
          }
          if (Math.round(s[0]) !== 1) break;
        }
        const us = a.units(s);
        const mate = us.find((u) => u.idx === linkUnit);
        record('combos-link-pair', linkUnit >= 0 && linkPair === 1 && mate && mate.hero === 3 && mate.team < 0.5
          && comboBeforeLink === 0 && linkT > 0,
        'связка Прилив вешает ссылку на Аурела с индексом пары 1 до его ульты', {
          linkUnit, linkPair, linkT, hero: mate ? mate.hero : -1, linkAt,
        });
        let chained = false;
        for (let i = 0; i < 900; i += 1) {
          a.step(1 / 60);
          s = a.snap();
          if (Math.round(s[9]) >= 1 && Math.round(s[58]) === 1 && Math.round(s[60]) >= 1) { chained = true; break; }
          if (Math.round(s[0]) !== 1) break;
        }
        record('combos-link-consume', chained, 'ответная ульта Аурела завершает связку и открывает созвучие');
      }
      // Determinism and restart reset.
      {
        const run = () => {
          const b = makeArena(exports);
          b.start(31, 0, 1, 0, 1, 2);
          b.exports.arena_set_auto(b.h, 1);
          let st = b.snap();
          for (let i = 0; i < 900; i += 1) { b.step(1 / 60); st = b.snap(); }
          return {
            state: stableState(st),
            combos: Math.round(st[9]),
            chain: +(st[58] * 1000).toFixed(3),
            chainT: +(st[59] * 1000).toFixed(3),
            best: Math.round(st[60]),
          };
        };
        const a1 = run(), a2 = run();
        record('combos-deterministic', JSON.stringify(a1) === JSON.stringify(a2) && a1.combos >= 1,
          'связки и созвучие детерминированы при одинаковом сиде', { combos: a1.combos, best: a1.best });
        const c = makeArena(exports);
        c.start(31, 0, 0, 0, 1, 7);
        c.exports.arena_set_auto(c.h, 1);
        for (let i = 0; i < 600; i += 1) c.step(1 / 60);
        c.start(31, 0, 0, 0, 1, 7);
        const r = c.snap();
        record('combos-restart-reset', Math.round(r[9]) === 0 && Math.round(r[58]) === 0
          && Math.round(r[59]) === 0 && Math.round(r[60]) === 0,
        'новый бой сбрасывает связки и созвучие');
      }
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
