# Спрайты героев

Все 24 юнита `HERO_DB` (21 играбельный герой + `guardian`, `tide`, `owl`) в бою рисуются
полноростовыми 2D-спрайтами в духе Mobile Legends: Adventure. Никаких 3D-ригов и
«медальонов» на поле боя нет — они остаются только как аварийный фолбэк.

## Что где лежит

| Файл | Что делает |
| --- | --- |
| `public/assets/sprites/<id>.webp` | готовые спрайты: RGBA, высота 512 px, ширина 385–745 px (обрезка по контенту), все смотрят вправо |
| `scripts/sprites/prompts.json` | 19 промптов для героев, добавленных 2026-12-23 (у первых 5 — bramor, mirel, kairo, dorgal, vespera — арт остался от прежней нарезки) |
| `scripts/sprites/gen-sprite.mjs` | генерация одного арта: `ROUTERAI_API_KEY=... node scripts/sprites/gen-sprite.mjs <id> "<prompt>"` |
| `scripts/sprites/gen-batch.mjs` | пакетная генерация по `prompts.json` (`--only=id,id`, `--force`, 3 параллельно, ~9 с/шт.) |
| `scripts/process-sprites.mjs` | вырезка хромакея → `public/assets/sprites/<id>.webp` (`--force --only=...`) |

`sprites_raw/` в git не попадает (`.gitignore`): это промежуточный PNG 1024×1024 на хромакее. Путь переопределяется `SPRITES_RAW=/path`.

## Конвейер

```bash
set -a; . /root/.hermes/.env; set +a # ROUTERAI_API_KEY
node scripts/sprites/gen-batch.mjs --only=mirlo,lumen   # → sprites_raw/<id>.png
node scripts/process-sprites.mjs --force --only=mirlo,lumen
```

Модель: `google/gemini-2.5-flash-image` через RouterAI `/api/v1/images/generations`
(`response_format: b64_json`, `n: 1`, без `size` — с ним запрос отваливается по таймауту).
`mode` в `prompts.json` задаёт хромакей: `green` для белых/синих/золотых/тёмных персонажей,
`magenta` для зелёных (природа, орки, древесные) — иначе модель рисует хромакей того же тона,
что и персонаж, и вырезка съедает части тела.

## Как режется фон (`process-sprites.mjs`)

1. Цвет фона = средний цвет четырёх угловых квадратов (`max(2, 2% от min(w,h))`);
   `chromaGap < 22` → `throw`, значит арт не на хромакее и его надо перегенерировать.
2. Flood-fill фона от краёв + снос внутренних «островков» чистого хромакея.
3. **Тень под ногами (шаг 2b).** Генератор иногда рисует подложку/эллипс даже при
   `no shadow` в промпте. Вырезается только связное с фоном в нижних 25% кадра и только при
   строгих условиях: тон ±8° от тона фона, насыщенность ≥ 0.35, яркость 0.40..Vфона.
   Такая тень — это `фон * k` с сохранённым тоном; тёмные корни (`torn`), плащи (`morveyn`) и
   сапоги под это не попадают. Широкий hue-критерий (±32°) и проекционный тест `color ≈ k*bg`
   пробовались и **отвергнуты**: они выедали подол/корни у `morveyn` и `torn`.
4. Подавление цветного ореола (3 px) + мягкая альфа на кромке.
5. Обрезка по альфе → масштаб до высоты 512 px → RGBA webp (q ~ 88).

## Как спрайты попадают в бой

- `src/game/arena3d.ts`: `BUILTIN_SPRITE_IDS` — все 24 id; `preloadBuiltinSprites()`
  грузит `<BASE_URL>assets/sprites/<id>.webp`, для вражеской стороны сразу готовится
  горизонтально отражённый canvas (`builtinFlipped`).
- Пока идут загрузка GLB-китов и спрайтов (`fightersStatus() === 'loading' || !builtinSpritesReady`),
  `render()` пропускает кадр для `kind === 'token'` — иначе юнит успевает застыть 3D-ригом
  до прихода спрайта.
- Приоритет арта: пользовательский спрайт (`getSprite`) → встроенный спрайт → 3D-риг
  (фолбэк, если webp не загрузился).
- Боевой вид всегда `Arena3D` (`CombatView.tsx`: `const use3d = true`), камера — боковая 2.5D;
  выпад, отдача, дыхание, squash&stretch и VFX живут в `arena3d.ts` / `arena3dVfx.ts`.

## Проверка

- `node scripts/process-sprites.mjs --force --only=<ids>` — переварка.
- Быстрый контроль: `python3` + PIL — доля «shadow-like» пикселей в нижних 14% (`max(r,g,b) ≤ 170`
  и `g − max(r,b) > 18` либо `min(r,b) − g > 18`) не должна превышать единицы процентов (сейчас максимум `aurel` 3.2%, `torn` 2.0%,
  `tide` 1.5% — это уже детали костюма, а не подложка; у `lumen` 0%).
- Визуал: `scripts/ui-audit.mjs --dist=dist` (104 OK / 0 FAIL), `scripts/smoke-battle.mjs --dist=dist`
  (11/11 PASS) и скриншот боя 390×844.
