#!/usr/bin/env node
// Пакетная генерация спрайтов по scripts/sprites/prompts.json:
//   ROUTERAI_API_KEY=... node scripts/sprites/gen-batch.mjs [--only=id1,id2] [--force]
// Уже существующие файлы <SPRITES_RAW>/<id>.png пропускаются (если не --force).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');
const OUT = path.resolve(process.env.SPRITES_RAW || path.join(ROOT, 'sprites_raw'));
const items = JSON.parse(fs.readFileSync(path.join(DIR, 'prompts.json'), 'utf8'));
const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const only = onlyArg ? onlyArg.split('=')[1].split(',') : null;
const force = process.argv.includes('--force');

// Хвост промпта, общий для всех спрайтов: задаёт хромакей, стиль и запрещает тени/сцену/текст.
const SUFFIX = (mode) =>
  `, isolated single character, full figure from head to toe, centered; flat solid pure chroma ` +
  (mode === 'green' ? 'green background (#00FF00)' : 'magenta background (#FF00FF)') +
  ` with no gradient, no scenery, no texture; 2D digital painting, anime RPG mobile game style, ` +
  `semi-realistic proportions, clean cel-shading, thin dark outline, soft light from top-left; ` +
  `no text, no cast shadow, no shadow under the feet, no ground ellipse, no scenery, no frame, no glow halo, no floor.`;

const has = (id) => fs.existsSync(`${OUT}/${id}.png`) || fs.existsSync(`${OUT}/${id}.jpg`);
const queue = items.filter((it) => (!only || only.includes(it.id)) && (force || !has(it.id)));
const total = queue.length;
console.log(`queue: ${total} (${queue.map((q) => q.id).join(', ')})`);

let active = 0,
  done = 0;
const failed = [];
const CONC = 3;

if (total > 0) {
  await new Promise((resolve) => {
    const next = () => {
      if (done + failed.length === total) return resolve();
      while (active < CONC && queue.length) {
        const it = queue.shift();
        active++;
        const child = spawn('node', [path.join(DIR, 'gen-sprite.mjs'), it.id, it.prompt + SUFFIX(it.mode)], {
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        let out = '',
          err = '';
        child.stdout.on('data', (d) => (out += d));
        child.stderr.on('data', (d) => (err += d));
        child.on('close', (code) => {
          active--;
          if (code === 0) {
            done++;
            console.log(`[${done + failed.length}/${total}] ${out.trim()}`);
          } else {
            failed.push(it.id);
            console.log(`FAIL ${it.id}: ${(err || out).trim().slice(0, 300)}`);
          }
          next();
        });
      }
    };
    next();
  });
}
console.log(`DONE ok=${done} failed=${failed.length}${failed.length ? ' [' + failed.join(',') + ']' : ''}`);
process.exit(failed.length ? 1 : 0);
