// 5.2 Код сохранения: прогресс → одна строка (deflate + base64url) и обратно.
// Формат: "ZEMLI1.Z.<base64url>" — сжатый (deflate-raw), "ZEMLI1.R.<base64url>" — без сжатия
// (запасной путь, если в браузере нет CompressionStream). Чистый модуль без React и DOM:
// используется и в модалке настроек, и в Node-тестах.
import { getStageLabel, validateImportedProgress } from './data.ts';
import type { GameProgress } from './types.ts';

export const SAVE_CODE_PREFIX = 'ZEMLI1.';
export const SAVE_CODE_MAX_LEN = 50_000;

export type SaveCodeDecode =
  | { ok: true; prog: GameProgress; date: number; compressed: boolean }
  | { ok: false; error: string };

const hasCompression = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

function bytesToB64Url(bytes: Uint8Array): string {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64UrlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipeThrough(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  // Читателя запускаем до записи, иначе на больших сейвах можно словить взаимную блокировку.
  const done = new Response(stream.readable as ReadableStream).arrayBuffer();
  // Глушим возможный reject до await: иначе битый вход даёт unhandledRejection.
  done.catch(() => {});
  const writer = stream.writable.getWriter();
  await writer.write(bytes as unknown as BufferSource);
  await writer.close();
  return new Uint8Array(await done);
}

const utf8Encode = (s: string) => new TextEncoder().encode(s);
const utf8Decode = (b: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(b);

/** Прогресс → строка-код для переноса на другое устройство. */
export async function encodeSaveCode(prog: GameProgress, now: number = Date.now()): Promise<string> {
  const json = JSON.stringify({ atlas: 1, date: now, progress: prog });
  const raw = utf8Encode(json);
  if (hasCompression()) {
    try {
      const packed = await pipeThrough(raw, new CompressionStream('deflate-raw'));
      return `${SAVE_CODE_PREFIX}Z.${bytesToB64Url(packed)}`;
    } catch {
      // сжатие не удалось — падаем в несжатый вариант, код всё равно валиден
    }
  }
  return `${SAVE_CODE_PREFIX}R.${bytesToB64Url(raw)}`;
}

/** Строка-код → прогресс. Никогда не бросает: любые проблемы возвращают { ok:false, error }. */
export async function decodeSaveCode(input: string): Promise<SaveCodeDecode> {
  const cleaned = String(input || '')
    .replace(/[\s\u00a0]+/g, '')
    .replace(/^["'`]+|["'`]+$/g, '');
  if (!cleaned) return { ok: false, error: 'Вставь код сохранения' };
  if (cleaned.length > SAVE_CODE_MAX_LEN) return { ok: false, error: 'Код слишком длинный — это не код сохранения' };
  if (!cleaned.startsWith(SAVE_CODE_PREFIX)) {
    return { ok: false, error: 'Это не код сохранения: должно начинаться с ZEMLI1.' };
  }
  const rest = cleaned.slice(SAVE_CODE_PREFIX.length);
  const mode = rest[0];
  const body = rest.slice(2);
  if ((mode !== 'Z' && mode !== 'R') || rest[1] !== '.' || body.length < 8) {
    return { ok: false, error: 'Код повреждён: неверный заголовок' };
  }
  let text: string;
  try {
    let bytes = b64UrlToBytes(body);
    if (mode === 'Z') {
      if (!hasCompression()) return { ok: false, error: 'Браузер не умеет распаковывать сжатый код — открой игру в Chrome/Safari/Firefox посвежее' };
      bytes = await pipeThrough(bytes, new DecompressionStream('deflate-raw'));
    }
    text = utf8Decode(bytes);
  } catch {
    return { ok: false, error: 'Код повреждён: не удалось распаковать' };
  }
  let envelope: unknown;
  try {
    envelope = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Код повреждён: внутри не JSON' };
  }
  const env = envelope as { atlas?: unknown; date?: unknown; progress?: unknown } | null;
  if (!env || env.atlas !== 1 || !Number.isSafeInteger(env.date) || (env.date as number) <= 0) {
    return { ok: false, error: 'Код повреждён: неверный формат конверта' };
  }
  try {
    const prog = validateImportedProgress(env.progress);
    return { ok: true, prog, date: env.date as number, compressed: mode === 'Z' };
  } catch {
    return { ok: false, error: 'Код повреждён: прогресс не прошёл проверку' };
  }
}

/** Короткая человеческая сводка для подтверждения импорта (этап, БМ, дата). */
export function describeSaveCode(prog: GameProgress, date: number): string {
  const d = new Date(date);
  const when = Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return `${getStageLabel(prog.stage)} · ${when}`;
}
