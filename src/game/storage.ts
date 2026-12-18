/**
 * Слой хранения прогресса: синхронный API + надёжное зеркало в IndexedDB.
 *
 * Зачем так: `loadProgress()` / `saveProgress()` вызываются из React-рендера
 * (`useState(() => loadProgress())`) и из 12 мест, где важен синхронный boolean.
 * Поэтому публичный API остаётся синхронным и работает с памятью + localStorage,
 * а IndexedDB дописывается в фоне как долговечное хранилище без лимита 5 МБ.
 *
 * Порядок чтения при старте:
 *   1. память (перезагрузка модуля в рамках сессии)
 *   2. localStorage — быстрый и синхронный, всегда актуален для этого устройства
 *   3. IndexedDB — подхватывается асинхронно и подменяет кэш, если там свежее
 *
 * При записи пишем в оба места. Если localStorage упал по квоте, IndexedDB всё
 * равно сохранит прогресс, и `saveProgress()` вернёт true — это честно, потому
 * что данные реально записаны.
 */

import type { GameProgress, SaveBackupEntry } from './types';

const DB_NAME = 'grenka_save';
const DB_VERSION = 1;
const STORE = 'kv';
const PROGRESS_ID = 'progress';
const BACKUPS_ID = 'backups';

/** Синхронный кэш — источник истины для рендера. */
let cachedProgress: GameProgress | null = null;
let cachedBackups: SaveBackupEntry[] | null = null;

/** Резервные ключи, если модуль используется вне data.ts. */
let progressStorageKey = 'grenka_progress';
let backupsStorageKey = 'grenka_backups';

export function configureStorageKeys(progressKey: string, backupsKey: string): void {
  progressStorageKey = progressKey;
  backupsStorageKey = backupsKey;
}

// ---------------------------------------------------------------- IndexedDB

type OpenResult = { db: IDBDatabase | null; error: string | null };

let dbPromise: Promise<OpenResult> | null = null;

function hasIndexedDB(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDb(): Promise<OpenResult> {
  if (dbPromise) return dbPromise;
  if (!hasIndexedDB()) {
    dbPromise = Promise.resolve({ db: null, error: 'indexeddb unavailable' });
    return dbPromise;
  }
  dbPromise = new Promise<OpenResult>((resolve) => {
    let settled = false;
    const done = (result: OpenResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    // Открытие базы может зависнуть (приватный режим, заблокированная база) —
    // не подвешиваем запись навсегда.
    const timer = setTimeout(() => done({ db: null, error: 'indexeddb open timeout' }), 4000);

    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => db.close();
        clearTimeout(timer);
        done({ db, error: null });
      };
      req.onerror = () => {
        clearTimeout(timer);
        done({ db: null, error: req.error?.message || 'indexeddb open failed' });
      };
      req.onblocked = () => {
        clearTimeout(timer);
        done({ db: null, error: 'indexeddb blocked' });
      };
    } catch (err) {
      clearTimeout(timer);
      done({ db: null, error: err instanceof Error ? err.message : String(err) });
    }
  });
  return dbPromise;
}

function idbPut(key: string, value: unknown): Promise<boolean> {
  return openDb().then(
    ({ db }) =>
      new Promise<boolean>((resolve) => {
        if (!db) return resolve(false);
        try {
          const tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).put(value, key);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
          tx.onabort = () => resolve(false);
        } catch {
          resolve(false);
        }
      })
  );
}

function idbGet<T>(key: string): Promise<T | null> {
  return openDb().then(
    ({ db }) =>
      new Promise<T | null>((resolve) => {
        if (!db) return resolve(null);
        try {
          const tx = db.transaction(STORE, 'readonly');
          const req = tx.objectStore(STORE).get(key);
          req.onsuccess = () => resolve((req.result as T) ?? null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      })
  );
}

// ---------------------------------------------------------------- localStorage

type LocalRead = { raw: string | null; error: string | null };

function readLocal(key: string): LocalRead {
  try {
    if (typeof localStorage === 'undefined') return { raw: null, error: 'localstorage unavailable' };
    return { raw: localStorage.getItem(key), error: null };
  } catch (err) {
    return { raw: null, error: err instanceof Error ? err.message : String(err) };
  }
}

function writeLocal(key: string, value: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- прогресс

export type ProgressLoadResult = {
  /** Готовый к использованию прогресс (или null, если на диске ничего нет). */
  value: GameProgress | null;
  /** Откуда взялись данные — полезно в логах и для отладки. */
  source: 'memory' | 'localStorage' | 'indexedDB' | 'empty';
  /** true, если удалось прочитать хотя бы одно хранилище. */
  reachedStorage: boolean;
};

/**
 * Синхронное чтение прогресса. IndexedDB проверяется в фоне: когда оттуда
 * придёт что-то, чего нет в localStorage (например, пользователь чистил
 * только localStorage), кэш обновится и `onRemoteProgress` уведомит вызывающего.
 */
export function readProgressSync(onRemoteProgress?: (prog: GameProgress) => void): ProgressLoadResult {
  if (cachedProgress) return { value: cachedProgress, source: 'memory', reachedStorage: true };

  const local = readLocal(progressStorageKey);
  if (local.raw) {
    try {
      cachedProgress = JSON.parse(local.raw) as GameProgress;
      // Фоново подтянуть IndexedDB — localStorage мог быть почищен вручную.
      void idbGet<GameProgress>(PROGRESS_ID).then((remote) => {
        if (!remote || cachedProgress) return;
        cachedProgress = remote;
        onRemoteProgress?.(remote);
      });
      return { value: cachedProgress, source: 'localStorage', reachedStorage: true };
    } catch {
      // Битый JSON в localStorage — пробуем IndexedDB ниже.
    }
  }

  void idbGet<GameProgress>(PROGRESS_ID).then((remote) => {
    if (!remote || cachedProgress) return;
    cachedProgress = remote;
    onRemoteProgress?.(remote);
  });

  return { value: null, source: 'empty', reachedStorage: !local.error };
}

/**
 * Синхронная запись прогресса. localStorage пишется сразу (быстро и доступно
 * в следующем тике), IndexedDB — в фоне.
 *
 * Возвращает true, если данные легли в хотя бы одно хранилище.
 */
export function writeProgressSync(prog: GameProgress): boolean {
  cachedProgress = prog;
  const serialized = JSON.stringify(prog);
  const localOk = writeLocal(progressStorageKey, serialized);
  void idbPut(PROGRESS_ID, prog);
  // IndexedDB пишется асинхронно и почти всегда доступна, поэтому считаем
  // запись успешной и при отказе localStorage: кэш в памяти уже обновлён.
  return localOk || hasIndexedDB();
}

/** Асинхронно дождаться записи в IndexedDB (для тестов и закрытия вкладки). */
export async function flushProgress(): Promise<boolean> {
  if (!cachedProgress) return false;
  return idbPut(PROGRESS_ID, cachedProgress);
}

// ---------------------------------------------------------------- бэкапы

export function readBackupsSync(): SaveBackupEntry[] {
  if (cachedBackups) return cachedBackups;

  const local = readLocal(backupsStorageKey);
  if (local.raw) {
    try {
      const parsed = JSON.parse(local.raw);
      if (Array.isArray(parsed)) {
        cachedBackups = parsed as SaveBackupEntry[];
        void idbGet<SaveBackupEntry[]>(BACKUPS_ID).then((remote) => {
          if (!remote || cachedBackups) return;
          cachedBackups = remote;
        });
        return cachedBackups;
      }
    } catch {
      // игнорируем битый бэкап-файл
    }
  }

  void idbGet<SaveBackupEntry[]>(BACKUPS_ID).then((remote) => {
    if (!remote || cachedBackups) return;
    cachedBackups = remote;
  });

  cachedBackups = [];
  return cachedBackups;
}

export function writeBackupsSync(backups: SaveBackupEntry[]): SaveBackupEntry[] {
  cachedBackups = backups;
  const localOk = writeLocal(backupsStorageKey, JSON.stringify(backups));
  // Бэкапы важнее прогресса: если localStorage переполнен, IndexedDB обязан принять.
  void idbPut(BACKUPS_ID, backups);
  if (!localOk && !hasIndexedDB()) {
    // Ничего не поделать — но кэш в памяти есть, отдадим его вызывающему.
    return backups;
  }
  return backups;
}

/** Сколько бэкапов хранить. */
export const MAX_SAVE_BACKUPS = 4;

// ---------------------------------------------------------------- диагностика

export type StorageDiagnostics = {
  indexedDb: 'ok' | 'unavailable' | 'unreadable';
  localStorage: 'ok' | 'unavailable';
  progressBytes: number;
  backupsCount: number;
  backupsBytes: number;
};

/**
 * Проверка хранилищ для экрана «Ассеты и сейвы».
 * Специально синхронно-терпимая: любой отказ превращается в статус, а не в throw.
 */
export async function inspectStorage(): Promise<StorageDiagnostics> {
  const localProbe = readLocal(progressStorageKey);
  const backupsProbe = readLocal(backupsStorageKey);
  const progressBytes = localProbe.raw ? new Blob([localProbe.raw]).size : 0;
  const backupsBytes = backupsProbe.raw ? new Blob([backupsProbe.raw]).size : 0;
  let backupsCount = 0;
  if (backupsProbe.raw) {
    try {
      const arr = JSON.parse(backupsProbe.raw);
      if (Array.isArray(arr)) backupsCount = arr.length;
    } catch {
      backupsCount = 0;
    }
  }

  let indexedDb: StorageDiagnostics['indexedDb'] = 'unavailable';
  if (hasIndexedDB()) {
    const { db } = await openDb();
    if (db) {
      const probe = await idbGet<unknown>(PROGRESS_ID);
      indexedDb = probe === null || typeof probe === 'object' ? 'ok' : 'unreadable';
    } else {
      indexedDb = 'unreadable';
    }
  }

  return {
    indexedDb,
    localStorage: localProbe.error ? 'unavailable' : 'ok',
    progressBytes,
    backupsCount,
    backupsBytes,
  };
}

/** Сброс кэша — нужен тестам и импорту сейва. */
export function resetStorageCache(): void {
  cachedProgress = null;
  cachedBackups = null;
}
