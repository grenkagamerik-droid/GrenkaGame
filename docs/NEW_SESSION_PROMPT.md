# Промпт для новой сессии

Скопируй текст ниже целиком в новую сессию (Paseo/OpenCode) в workspace
`/root/projects/GrenkaGame`.

---

## Задача

Продолжить работу над игрой **GrenkaGame / «Астрея»** в `/root/projects/GrenkaGame`.
Сначала прочитай `docs/HANDOFF.md` (итог суток №2 — в самом конце), `README.md`,
проверь `git status` и `git log -5`, затем жди/уточни конкретную задачу у
пользователя. Не переписывай работающее без необходимости и не делай больших
изменений без плана.

## Текущее состояние (конец суток №2, 31.12.2026)

- Релиз **grenka-v10** (V14) на живом GitHub Pages:
  https://grenkagamerik-droid.github.io/GrenkaGame/ (ветка `gh-pages`). CI на
  `main` зелёный, включая шаг `day-fresh-scenario` (полный день на свежем сейве).
- Бой (Blood-хост): анимационное ядро v2 — цикл шага с постановкой опорной ноги,
  hitstop 70 мс, триада атаки с лунжем, хит-реакция и смерть v2, живой idle
  (blood `57bbaa604`); бюджет шума HUD — лимит обычных damage-цифр (6), малые FX
  в 2 слоя, тоньше кольцо команды, док-панель правого рельса (blood `d32f82204`).
- Интерфейс переработан (каталог — `docs/UI_REWORK.md`): навигация v2, U1 кампания
  (карточка следующего боя, единая полоса наград), U2 герои (строка фильтров:
  поиск + Список/Галерея), U3 подготовка (сводка радар+награда, raised-доска
  состава, призрачные пики пустых слот), U4 бой (см. выше), переходы экранов
  (`animate-screen-in`, уважает reduced-motion), ResultModal выделен из GameModals.
- Юнит-тесты: **244** (`npm test` — node:test, НЕ vitest; прямой вызов vitest
  даёт ложные провалы).
- Долги дня 3 (конец `docs/HANDOFF.md`): U7 пустые состояния и лимиты; разбиение
  App.tsx (3607 строк) и HeroStudioView.tsx (2115 строк); exit-анимация и focus
  trap модалок; покадровые спрайты — маршрута генерации пока нет (gemini 429
  limit 0, antigravity-cli location unsupported, SD вне бюджета; подробности —
  блок 2 в `docs/ANIM_AUDIT.md`).

## Контекст проекта

- Оболочка игры — **React 19 + TypeScript + Tailwind CSS 4** (Vite 8), телефонный
  портретный интерфейс. На широких окнах — центрированная колонка 430 px;
  десктопные брейкпоинты отключены в `src/index.css` (`@theme` с
  `--breakpoint-*: 200rem`).
- Бой — **Blood/WASM** (`/root/blood/apps/bloodify-arena`), встроен через iframe
  `public/blood-battle.html`. Оболочка общается с ним через `postMessage`:
  `src/components/CombatView.tsx` + `src/game/bloodBridge.ts`.
- `public/blood-battle.html` — **сгенерированный** файл, руками не править.
  Изменения боя — в `/root/blood/apps/bloodify-arena/web/src/`
  (`cat host_core.js host_render.js > host.js`, затем `node build.mjs`), потом
  `bash scripts/sync-blood.sh` в GrenkaGame и ОБЯЗАТЕЛЬНО `npm run build` после
  sync (иначе `--dist=dist`-скрипты тестируют старый бандл).
- В Blood-симуляции 21 герой Астреи, скиллы, ульты, связки, пассивки, 4 заклинания,
  боссы и мировые боссы; WASM zero-import (~66 КБ). Снапшот — 52 float на юнита.
- Старый TS-движок архивирован в `archive/legacy-engine/` (вне сборки,
  `tsconfig.json` исключает `archive`); `docs/ENGINE.md` описывает Blood/WASM.
- `public/sw.js` — кэш `grenka-v10`, `blood-battle.html` в PRECACHE и отдельная
  network-first ветка с fallback в кэш; версия должна совпадать с
  `src/game/changelog.ts` (FALLBACK_RELEASE) — проверяют `tests/sw-cache.test.ts`
  и `tests/changelog.test.ts`.
- Сохранение — `localStorage`, ключ `astraea_save_v1`. Прогресс/награды/сложности
  применяются в `App.tsx` (`handleBattleEnd` → `applyBattleResult`); новые поля
  сейва — только через `normalizeProgress()` + тест. Баланс — только через
  `docs/BALANCE.md` + тест.

## Ключевые файлы

- `docs/HANDOFF.md` — полный статус, архитектура, команды, ограничения; итог
  суток №2 в конце.
- `docs/ANIM_AUDIT.md` — аудит анимаций боя (D1–D8) и гейт маршрутов генерации.
- `docs/UI_REWORK.md` — каталог переработки интерфейса (U1–U7) со статусами.
- `src/App.tsx` — состояние, экраны, запуск боя, прогресс/награды (разбиение —
  долг дня 3).
- `src/components/ResultModal.tsx` — итоги боя (рейтинг, награды, совет).
- `src/components/CombatView.tsx` — iframe боя Blood; `src/game/bloodBridge.ts` —
  маппинг `BattleStartConfig` ↔ Blood cfg и результата.
- `src/index.css` — палитра navy/gold/cyan, поверхности, кнопки, телефонная
  колонка, `animate-screen-in`.
- `public/blood-battle.html` + `public/blood-art/<hash>/` — боевая сборка Blood
  для iframe (арт версионирован и грузится лениво).
- `/root/blood/apps/bloodify-arena/web/src/` — исходники боя: `host_core.js`,
  `host_render.js` (рендер, FX, цифры урона), `style.css` (док `.right-rail`),
  `bridge.js`, `build.mjs`; ветка `dev`, закоммичено локально (`d32f82204`).
- `scripts/` — QA: smoke/e2e, battle-пробы (replay/tactics/combos/bosses/frames/
  anim), prep-audit, result-audit, day-fresh-scenario, day-replay-cycle,
  ui/visual-audit, sync-blood.sh, deploy.sh.
- `.github/workflows/ci.yml` — CI: `unit` (lint/test/build) и `browser` (Chrome
  smoke/e2e + day-fresh; Blood Browser лёгкий смоук через CDP).

## Команды

Оболочка (`/root/projects/GrenkaGame`; запускать из корня репо — ROOT скриптов
это cwd):

```bash
npm run lint                                            # tsc --noEmit
npm test                                                # 244 unit-теста
npm run build                                           # dist/ (локальный base /)
node scripts/smoke-battle.mjs --dist=dist               # 9 — бой и HUD
npm run test:e2e -- --dist=dist                         # 13 — все режимы через UI
node scripts/prep-audit.mjs --dist=dist                 # 25 — экран подготовки
node scripts/result-audit.mjs --dist=dist --vps=360x640,430x932  # 33 — модалка итогов
node scripts/battle-replay.mjs dist                     # 8 — повтор (путь — аргументом!)
node scripts/battle-tactics.mjs --dist=dist             # 8
node scripts/battle-combos.mjs --dist=dist              # 7
node scripts/battle-bosses.mjs --dist=dist              # 29
node scripts/battle-frames.mjs dist                     # 44 (путь — аргументом!)
node scripts/battle-anim.mjs --dist=dist                # 30 — пробы анимаций
node scripts/day-fresh-scenario.mjs --dist=dist         # 26 — полный день на свежем сейве
node scripts/day-replay-cycle.mjs --dist=dist           # 9 — цикл реплеев (есть --url=)
npm run audit:ui -- --dist=dist                         # 105 — экраны и HUD (360/390/420/430/1280)
npm run audit:visual -- --dist=dist                     # 12 — эталоны (обновить: audit:visual:update)
npm run smoke:blood-browser -- --dist=dist              # Blood Browser (CDP)
npm run smoke:battle -- --url=<живой URL>               # смоук живого сайта
npm run deploy                                          # GH_PAGES-сборка + push gh-pages
```

После `sync-blood.sh` — ОБЯЗАТЕЛЬНО `npm run build`. После `npm run deploy` —
тоже `npm run build` локально (deploy перезаписывает `dist` сборкой с base
`/GrenkaGame/`, и `--dist`-скрипты без этого падают на путях ассетов).

Blood (`/root/blood`):

```bash
export PATH="/root/.blood/toolchains/v0.0.25:$PATH"
cd /root/blood
blood test apps/bloodify-arena/
blood check apps/bloodify-arena/
blood lint apps/bloodify-arena/
blood build bloodify_arena.root -o apps/bloodify-arena/web/game.wasm \
  --emit cdylib --target wasm32-unknown-unknown --opt z
cd apps/bloodify-arena/web/src && cat host_core.js host_render.js > host.js && cd .. && node build.mjs
bash /root/projects/GrenkaGame/scripts/sync-blood.sh
```

## Окружение и нюансы

- Chrome: `/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome`
  (env `CHROME_PATH`); headless new, `--no-sandbox --use-gl=swiftshader
  --enable-unsafe-swiftshader --disable-dev-shm-usage`. **Один Chrome за раз** —
  браузерные скрипты не параллелить.
- Puppeteer-скрипты используют `puppeteer-core` из `node_modules` проекта; тесты —
  `node:test` (`npm test`), не vitest.
- Свежий сейв показывает обучение — в тестах жать «Пропустить».
- `?debug=1` — оверлей с кнопкой «Сид сейва» (все герои 60 ур., много ресурсов).
- В `/root/blood` каталог `apps/bloodify-arena/` закоммичен локально в ветке
  `dev` (`d32f82204`) — не удалять; сгенерированные `web/index.html` и
  `web/battle.html` в `web/.gitignore`.
- Кадры аудитов (`anim-frames/`, `frames/`) — в `.gitignore`, пересоздаются
  скриптами; не коммитить.
- `docs/ENGINE.md` описывает Blood/WASM-архитектуру; legacy-движок — в
  `archive/legacy-engine/`.
- `CombatView` синхронизирован с Blood: `tutorialHold` → `arena:pause`/
  `arena:resume`, `arena:settings` → `prog.auto`/`speedMode`/`fast`;
  Авто/скорость/рестарт — в HUD Blood.

## Решения и ограничения

- **Только телефон, портрет.** Не адаптировать под ПК/ландшафт; на широком окне —
  центрированная колонка 430 px. Fixed-оверлеи должны оставаться внутри неё
  (корень App имеет `transform: translateZ(0)`).
- **Гибридная архитектура:** оболочка — React/TS, бой/тяжёлая логика — Blood/WASM.
  Не переписывать оболочку на Blood без явного решения пользователя; если он
  предложит «всё на Blood» — напомнить про риски (молодой язык 0.0.25,
  `pkg/ui/web` — canvas-рендер, не DOM/CSS; 244 теста оболочки) и предложить
  эволюционный пилот одного экрана.
- `public/blood-battle.html` — сгенерированный, руками не править; баланс —
  только через `docs/BALANCE.md` + тест; новые поля сейва — через
  `normalizeProgress()` + тест; без новых зависимостей; `archive/legacy-engine/`
  и `promo/` не трогать без задачи.
- **Bloodshot** (`anomalyco/bloodshot`, 0.1.0, Blood 0.0.23) — кодовая киностудия
  для 3D/2D-анимации, рендера и звука, не UI/игровой движок. Полезен точечно:
  кат-ины ультов/боссов, спрайты/GLB, промо-ролик. Риски: ранняя версия, Mac-first,
  Linux — из исходников (нужны Rust/cargo) + FFmpeg 8 + Vulkan/wgpu; на VPS нет
  Rust и аппаратного GPU, FFmpeg 6.1.1. Безопасный пилот уже сделан на Bob:
  `promo/bloodshot-pilot/` (2-секундный кат-ин ульта, GIF/MP4/постер + README с
  разбором). Если пользователь заговорит про анимации/кат-ины/промо/вес
  приложения — напомнить про Bloodshot и готовый пилот.
- **Blood Browser** (`context-dot-dev/blood-browser`, 26 МБ, Blood, без Chromium) —
  headless-браузер для автоматизации/скрейпинга/MCP/скриншотов; умеет
  `serve --cdp` для Puppeteer/Playwright. Вспомогательный инструмент для быстрых
  проверок/CI/докой, но **не замена Chrome** в QA игры: рендер отличается (WPT
  ~71%), WebGL программный с лимитами, аудио/видео нет. `ui-audit`/`visual-audit`
  и пиксельные эталоны оставляем на Chrome; лёгкий смоук:
  `scripts/smoke-blood-browser.mjs` (шаг в CI).
- **Agent Sprite Forge** (`0x0funky/agent-sprite-forge`, MIT) — принято для 2D-арта
  (спрайты, анимации, эффекты, карты, фоны, промо). Репо `/root/tools/agent-sprite-
  forge`; скиллы `codeart2d`, `generate2dmap`, `generate2dmedia`, `generate2dsprite`,
  `video2dsprite` установлены. Маршруты: image/image_edit — `api:gemini` через
  `GOOGLE_API_KEY` из `/root/.hermes/.env` (платно, ledger) и локальный
  `antigravity-cli` (`agy`); video-маршрута нет. **Статус суток №2: ни один
  маршрут не работает** (gemini 429 limit 0, agy location unsupported, SD вне
  бюджета/контроля идентичности) — покадровая генерация заблокирована, подробности
  в `docs/ANIM_AUDIT.md` блок 2. Перед запуском: `set -a; . /root/.hermes/.env;
  set +a`. Наш Blood-бой рисует по одной статичной картинке на героя в
  `host_render.js` (арт ~0,4 МБ в `public/blood-art/<hash>/`, ленивая загрузка);
  для покадровых анимаций дорабатывать рендер/формат и следить за весом; качество
  рук/лиц проверять вручную; чужих персонажей не повторять.
- **ui-ux-pro-max** (`nextlevelbuilder/ui-ux-pro-max-skill`, MIT) — установлен
  глобально для OpenCode (`~/.config/opencode/skills`): оставлены только
  `ui-ux-pro-max` и `ui-styling`. Использовать для UI/UX-ревью, новых экранов,
  доступности, типографики; не отменяет наш phone-only navy/gold/cyan дизайн и
  `ui-audit`/`visual-audit`.
- **Agent-Reach** (`Panniantong/Agent-Reach`, MIT) — **не берём:** чтение китайских
  соцсетей/видео и login-gated страниц через фоновый браузер с cookies из Chrome;
  у нас уже есть webfetch/websearch, Blood Browser, Chrome и GitHub API.
- **Итоговый стек:** 2D-арт — Agent Sprite Forge + `scripts/sprites/*`; UI/UX —
  ui-ux-pro-max + ui-styling (советники, не вместо наших аудитов); браузер —
  Chrome для аудитов, Blood Browser для быстрых проверок; промо —
  `render-reel`/`frame-capture`. Не ставим: `cinetic`, `ai-pose-gallery-zh`,
  `rune`, `MinerU`, `sandbox-runtime`; остальное из trending отклонено.
- **Контент только Астреи:** 21 герой, оригинальные имена/ids; никаких названий и
  ассетов MLBB/MLA/Moonton.
- Blood-конвенции: тесты `*_tests.blood`, явная видимость, без `let mut`, без
  завершающей `;`; гейты `blood test`, `blood check`, `blood lint`, wasm build.
- Игра должна открываться напрямую в браузере и деплоиться на GitHub Pages.

## Что делать в начале новой сессии

1. Прочитай `docs/HANDOFF.md` (итог суток №2 — в конце), `README.md`; проверь
   `git status`, `git log -5`.
2. Убедись, что базовое зелёное: `npm test` (244), `npm run build`; браузерные
   гейты — по задаче (один Chrome за раз, после sync-blood — `npm run build`).
3. Спроси пользователя, какую задачу делаем дальше (или выполняй его следующее
   сообщение). Долги дня 3 — в конце `docs/HANDOFF.md`.
4. При подходящих задачах используй Blood Browser, Agent Sprite Forge (для 2D-арта
   — но сначала проверь маршрут генерации: на сутки №2 ни один не работал) и
   ui-ux-pro-max (для UI/UX-ревью); напоминай про Blood, Bloodshot, Blood Browser,
   Agent Sprite Forge и ui-ux-pro-max.