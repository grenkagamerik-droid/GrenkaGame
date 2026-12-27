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
  выпад (lunge) и VFX живут в `arena3d.ts` / `arena3dVfx.ts`, поза и деформация спрайта — в `spriteAnim.ts`.

## Анимация в бою (`spriteAnim.ts`)

Спрайт — не плоская картинка-билборд, а деформируемый меш: `THREE.Mesh(PlaneGeometry(1, 1, 1, 10))`
с началом координат в ступнях (`geo.translate(0, 0.5, 0)`), 11 рядов вершин. Позу считает чистый
модуль `src/game/spriteAnim.ts` (`spritePose` + `deformSprite`), а `arena3d.ts` применяет её к
вершинам каждый кадр: `bend`/`lean` гнут корпус от ступней, `stride` переставляет ноги в
противофазе, `rot` вращает фигуру вокруг ступней (смерть), `alpha`/`sink` — растворение и осадка.

- Покой: дыхание ±2%, лёгкий перенос веса; ступни неподвижны.
- Бег: цикл шага 13.5 рад/с (`stride` ±0.085 ширины), наклон 0.11 рад, подъём всего 3% роста
  (раньше вся фигура «летела» вверх на 16%), пыль из-под ног на каждом касании (`spawnPuff`).
- Атака (`atkPhase` 0.34 → 0): замах назад 0..30%, удар-выпад 30..44% (наклон +0.24, растяжение
  по X +8%), возврат. Амплитуды ограничены (clamp 0.4 / 0.3), чтобы голова не «отрывалась».
- Попадание: прогиб назад + сжатие по Y; оглушение — шатание; подброс (`polyTimer`) — кувырок.
- Смерть: спрайт остаётся видимым, пока `deathTimer` (0.65 с) > 0: падает на спину вокруг
  ступней (`rot` → 1.42 рад), оседает и растворяется. `deathTimer` пробрасывается в
  `Arena3DUnit` из `getRenderState()`.
- Левитация (`u.levitate`) — единственный режим с настоящим парением.

Тесты: `tests/spriteanim.test.ts` (8 шт., `node --experimental-strip-types --test`).

## Проверка

- `node scripts/process-sprites.mjs --force --only=<ids>` — переварка.
- Быстрый контроль: `python3` + PIL — доля «shadow-like» пикселей в нижних 14% (`max(r,g,b) ≤ 170`
  и `g − max(r,b) > 18` либо `min(r,b) − g > 18`) не должна превышать единицы процентов (сейчас максимум `aurel` 3.2%, `torn` 2.0%,
  `tide` 1.5% — это уже детали костюма, а не подложка; у `lumen` 0%).
- Визуал: `scripts/ui-audit.mjs --dist=dist` (104 OK / 0 FAIL), `scripts/smoke-battle.mjs --dist=dist`
  (11/11 PASS) и скриншот боя 390×844.

## Спрайты v2 — аниме-стиль, локальная генерация (с 2026-12-27)

Пользователь выбрал «Путь А»: яркий аниме-стиль cel-shading с чётким контуром (эталон —
каэдэ `kaede_B1`). Генерация локальная и бесплатная (RouterAI 402 — баланс выжжен):
`sd-cli` + `anythingv5_q8_0.gguf`, 384×512, 12 шагов, euler_a, cfg 6.5, ~13 мин/кадр на 4 vCPU.
Батчи: `/root/gen_heroes3.sh` (15 героев) и `/root/gen_heroes3b.sh` (перезапуск с aurel);
сырьё — `sprites_v2/heroes2|heroes3/<id>.png`, стиль-теги и негатив — в шапке скрипта.

Вырезка (по возрастанию сложности фона):

1. **Белый фон** — `scripts/sd-cut4.py <id>.png …` (в репо копия `/root/sd_cut4.py`):
   border flood-fill (`BG_LUM=215`, `MAX_CHROMA=42`) + keep-comp + эрозия 1px + удаление
   закрытых белых просветов ≥40 px **по форме** (thin ≤16 px или fill-ratio <0.4 — щадит
   компактную белую одежду; между рукой и телом и т.п.) → `<id>_cut4.webp`. Если просвет-
   «остров» пережил вырезку (самая крупная inner-компонента), добивать пост-проходом:
   замкнутые whitish-компоненты (lum≥235, chroma≤20, ≥20 px, не касающиеся края) + удаление
   отсоединённых мелких фрагментов (рецепт: Доргал — белое пятно под мышкой + кусок у рога).
2. **Серый/градиентный фон или белый персонаж** — flood-fill не работает; там
   `rembg isnet-general-use` (`/root/sd_cut_try.py`, выход `sprites_v2/try_isnet-general-use/`),
   затем чистка ореола: порог альфы ≥140 → filtro по компонентам ≥6 %.max → эрозия 1px → blur 0.7.
   `birefnet-general` не использовать (даёт ноль файлов).
3. Проверка каждой вырезки — vision на тёмном фоне (38,30,68); «дырки в белой одежде» =
   white-flood съел персонажа, перегенерировать или rembg.

Портреты без отдельного арта — `scripts/build-portraits.py <id> …` (копия `/root/build_portraits.py`):
кроп головы по alpha-маске (bbox строк alpha>40, центр по полосе 2–22 % высоты bbox,
side = bh·0.40) → 256×256 webp q90 в `public/assets/portraits/`. Подключение — `src/game/art.ts`:
id в `SPRITE_PORTRAIT_IDS`; `spritePortraitUrls()` строит URL через `import.meta.env?.BASE_URL ?? '/'`
(без `?.` ломается `engine-seed.test.ts` в Node). Сгенерированные портреты из
`GENERATED_HERO_PORTRAITS` перекрывают кроп при merge — для героя с новым спрайтом старый
сгенерированный портрет убирать.

Эмблемы ролей над полосой ОЗ — пиктограммы, не буквы: `src/game/roleIcon.ts`
(`roleIcon(role)` + `drawRoleIcon`), используются и в `arena3d.ts` (`roleTex`), и в 2D-фолбэке
`engine.ts`. Контракт `roleBadge()` в `combatRules.ts` не менять (тесты проверяют letter/color).

Готово в новом стиле (11/23): kaede, kairo, maltheon, torn, garvin, erida, ferren, talia,
aevira, bramor, dorgal. Портреты-кропы поверх атласа гарантирует `loadSpritePortraits()`
в `art.ts` (вызывается после атласов и генерированных портретов).
Остальные 11 — в батче `gen_heroes3b.sh` (isolda, kaine, karsten, lumen, mirel, mirlo,
morveyn, owl, tide, vespera, zaria) + регенерация aurel (`gen_regen_aurel.sh`, первый кадр
вышел с лаймовым диском-фоном).
