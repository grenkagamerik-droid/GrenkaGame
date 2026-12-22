#!/usr/bin/env node
// Генерация одного спрайта персонажа через RouterAI (OpenAI-совместимый /images/generations).
// Использование: ROUTERAI_API_KEY=... node scripts/sprites/gen-sprite.mjs <id> "<prompt>" [--model=google/gemini-2.5-flash-image]
// Результат: <SPRITES_RAW>/<id>.png (по умолчанию ./sprites_raw в корне репозитория; в git не коммитится).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const OUT_DIR = path.resolve(process.env.SPRITES_RAW || path.join(ROOT, 'sprites_raw'));
fs.mkdirSync(OUT_DIR, { recursive: true });

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const id = args[0];
  const prompt = args[1];
  const modelArg = args.find((a) => a.startsWith('--model='));
  const model = modelArg ? modelArg.split('=')[1] : 'google/gemini-2.5-flash-image';
  const key = process.env.ROUTERAI_API_KEY;
  if (!id || !prompt || !key) {
    console.error('usage: ROUTERAI_API_KEY=... node scripts/sprites/gen-sprite.mjs <id> "<prompt>" [--model=...]');
    process.exit(2);
  }

  const t0 = Date.now();
  const res = await fetch('https://routerai.ru/api/v1/images/generations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, prompt, n: 1, response_format: 'b64_json' }),
    signal: AbortSignal.timeout(280000),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error(`HTTP ${res.status} ${((Date.now() - t0) / 1000).toFixed(0)}s: ${text.slice(0, 600)}`);
    process.exit(1);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    console.error('bad json:', text.slice(0, 400));
    process.exit(1);
  }
  const item = data.data?.[0];
  if (!item) {
    console.error('no data:', text.slice(0, 400));
    process.exit(1);
  }
  let buf;
  if (item.b64_json) buf = Buffer.from(item.b64_json, 'base64');
  else if (item.url) {
    const r = await fetch(item.url);
    buf = Buffer.from(await r.arrayBuffer());
  } else {
    console.error('no image field:', Object.keys(item));
    process.exit(1);
  }

  const ext = buf[0] === 0x89 && buf[1] === 0x50 ? 'png' : 'jpg';
  const out = path.join(OUT_DIR, `${id}.${ext}`);
  fs.writeFileSync(out, buf);
  console.log(`OK ${out} ${(buf.length / 1024).toFixed(0)} KB in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
