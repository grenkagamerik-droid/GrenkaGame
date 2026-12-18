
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
