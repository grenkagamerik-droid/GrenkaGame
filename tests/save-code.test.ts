// 5.2 Код сохранения: кодирование/декодирование строкой, устойчивость к мусору и переносам строк.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultProgress, normalizeProgress } from '../src/game/data.ts';
import {
  SAVE_CODE_PREFIX,
  decodeSaveCode,
  describeSaveCode,
  encodeSaveCode,
} from '../src/game/savecode.ts';

test('код сохранения: туда-обратно без потерь, формат ZEMLI1.Z.<base64url>', async () => {
  const prog = createDefaultProgress();
  const code = await encodeSaveCode(prog, 1_790_000_000_000);
  assert.ok(code.startsWith(`${SAVE_CODE_PREFIX}Z.`), code.slice(0, 16));
  assert.ok(/^[A-Za-z0-9._-]+$/.test(code), 'в коде нет пробелов и +/= — его удобно копировать');
  assert.ok(code.length < 5000, `код слишком длинный: ${code.length}`);
  const res = await decodeSaveCode(code);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.date, 1_790_000_000_000);
  assert.equal(res.compressed, true);
  assert.deepEqual(res.prog, normalizeProgress(prog));
});

test('код сохранения: прокачанный сейв (этап, золото, герои, сезон) переживает круг', async () => {
  const base = createDefaultProgress();
  const prog = normalizeProgress({
    ...base,
    stage: 17,
    gold: 123_456,
    diamonds: 9_870,
    scrolls: 42,
    worldBossBest: 80_000,
    owned: {
      ...base.owned,
      bramor: { ...base.owned.bramor, level: 55, stars: 7 },
    },
    squad: [base.squad[0], base.squad[1]],
  });
  const code = await encodeSaveCode(prog, 1_790_111_222_333);
  const res = await decodeSaveCode(code);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.prog.stage, 17);
  assert.equal(res.prog.gold, 123_456);
  assert.equal(res.prog.diamonds, 9_870);
  assert.equal(res.prog.scrolls, 42);
  assert.equal(res.prog.worldBossBest, 80_000);
  assert.equal(res.prog.owned.bramor.level, 55);
  assert.equal(res.prog.owned.bramor.stars, 7);
  assert.deepEqual(res.prog.squad, [base.squad[0], base.squad[1]]);
});

test('код сохранения: переносы строк, пробелы и кавычки вокруг кода не мешают', async () => {
  const code = await encodeSaveCode(createDefaultProgress(), 1_790_000_000_000);
  const wrapped = `  "${code.slice(0, 40)}\n${code.slice(40, 120)}\r\n ${code.slice(120)}"  `;
  const res = await decodeSaveCode(wrapped);
  assert.equal(res.ok, true);
});

test('код сохранения: мусор отвергается понятными ошибками', async () => {
  const cases: Array<[string, RegExp]> = [
    ['', /Вставь код/],
    ['   \n ', /Вставь код/],
    ['привет мир', /не код сохранения/],
    ['ZEMLI1.abc', /повреждён/],
    ['ZEMLI1.Z.!!!!', /повреждён/],
    ['ZEMLI1.X.abcdefgh', /повреждён/],
  ];
  for (const [input, rx] of cases) {
    const res = await decodeSaveCode(input);
    assert.equal(res.ok, false, `должен отвергнуть: ${JSON.stringify(input)}`);
    if (!res.ok) assert.match(res.error, rx);
  }
  // обрезанный хвост настоящего кода
  const code = await encodeSaveCode(createDefaultProgress(), 1_790_000_000_000);
  const cut = await decodeSaveCode(code.slice(0, code.length - 40));
  assert.equal(cut.ok, false);
  // слишком длинная строка
  const huge = `ZEMLI1.Z.${'A'.repeat(60_000)}`;
  const big = await decodeSaveCode(huge);
  assert.equal(big.ok, false);
  if (!big.ok) assert.match(big.error, /слишком длинный/);
});

test('код сохранения: без CompressionStream кодирует запасным форматом ZEMLI1.R.', async () => {
  const origC = globalThis.CompressionStream;
  const origD = globalThis.DecompressionStream;
  try {
    // @ts-expect-error — намеренно убираем API сжатия
    delete globalThis.CompressionStream;
    // @ts-expect-error
    delete globalThis.DecompressionStream;
    const prog = createDefaultProgress();
    const code = await encodeSaveCode(prog, 1_790_000_000_000);
    assert.ok(code.startsWith(`${SAVE_CODE_PREFIX}R.`));
    const res = await decodeSaveCode(code);
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.compressed, false);
      assert.equal(res.prog.stage, prog.stage);
    }
  } finally {
    globalThis.CompressionStream = origC;
    globalThis.DecompressionStream = origD;
  }
  // сжатый код, полученный «в браузере с CompressionStream», без декомпрессора не примется
  const codeZ = await encodeSaveCode(createDefaultProgress(), 1_790_000_000_000);
  const origC2 = globalThis.DecompressionStream;
  try {
    // @ts-expect-error
    delete globalThis.DecompressionStream;
    const res = await decodeSaveCode(codeZ);
    assert.equal(res.ok, false);
    if (!res.ok) assert.match(res.error, /распаковывать/);
  } finally {
    globalThis.DecompressionStream = origC2;
  }
});

test('describeSaveCode: этап в человекочитаемом виде и дата', () => {
  const prog = normalizeProgress({ ...createDefaultProgress(), stage: 6 });
  const s = describeSaveCode(prog, 1_790_000_000_000);
  assert.equal(s, '2-2 · ' + new Date(1_790_000_000_000).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
});
