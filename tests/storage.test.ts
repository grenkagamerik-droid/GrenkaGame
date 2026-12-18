
import { test } from 'node:test';
import assert from 'node:assert/strict';

const storage = await import('../src/game/storage.ts');

test('storage: вне браузера деградирует без throw', () => {
  const r = storage.readProgressSync();
  assert.equal(r.value, null);
  assert.equal(r.source, 'empty');
  assert.deepEqual(storage.readBackupsSync(), []);
});

test('storage: writeProgressSync возвращает boolean и кэширует', () => {
  storage.resetStorageCache();
  const prog = { stage: 3, gold: 100 };
  const ok = storage.writeProgressSync(prog as any);
  assert.equal(typeof ok, 'boolean');
  // после записи значение читается из памяти
  const back = storage.readProgressSync();
  assert.equal(back.source, 'memory');
  assert.equal((back.value as any).stage, 3);
});

test('storage: resetStorageCache сбрасывает память', () => {
  storage.writeProgressSync({ stage: 1 } as any);
  assert.equal(storage.readProgressSync().source, 'memory');
  storage.resetStorageCache();
  // данных на диске нет (нет браузера) -> empty
  assert.equal(storage.readProgressSync().source, 'empty');
});

test('storage: бэкапы пишутся и читаются, лимит MAX_SAVE_BACKUPS', () => {
  storage.resetStorageCache();
  const entries = Array.from({ length: 6 }, (_, i) => ({
    id: `b${i}`, ts: i, reason: 'test', stageLabel: '1-1', towerFloor: 1, power: 100, progress: {},
  }));
  const saved = storage.writeBackupsSync(entries.slice(0, storage.MAX_SAVE_BACKUPS) as any);
  assert.equal(saved.length, storage.MAX_SAVE_BACKUPS);
  assert.deepEqual(storage.readBackupsSync().length, storage.MAX_SAVE_BACKUPS);
});

test('storage: пишет в реальный ключ SAVE_KEY и читает обратно', async () => {
  const data = await import('../src/game/data.ts');
  const mem: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => (k in mem ? mem[k] : null),
    setItem: (k: string, v: string) => { mem[k] = v; },
    removeItem: (k: string) => { delete mem[k]; },
    clear: () => { for (const k of Object.keys(mem)) delete mem[k]; },
    key: (i: number) => Object.keys(mem)[i] ?? null,
    get length() { return Object.keys(mem).length; },
  };

  storage.resetStorageCache();
  const prog = data.createDefaultProgress();
  prog.gold = 7777;
  assert.equal(data.saveProgress(prog), true);
  assert.ok(mem[data.SAVE_KEY], 'progress must land in SAVE_KEY');
  const parsed = JSON.parse(mem[data.SAVE_KEY]);
  assert.equal(parsed.gold, 7777);

  storage.resetStorageCache();
  const loaded = data.loadProgress();
  assert.equal(loaded.gold, 7777, 'round-trip through SAVE_KEY');

  delete (globalThis as any).localStorage;
  storage.resetStorageCache();
});
