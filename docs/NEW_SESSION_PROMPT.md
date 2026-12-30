# Промпт для новой сессии

Скопируй текст ниже целиком в новую сессию (Paseo/OpenCode) в workspace
`/root/projects/GrenkaGame`.

---

## Задача

Продолжить работу над игрой **GrenkaGame / «Астрея»** в `/root/projects/GrenkaGame`.
Сначала прочитай `docs/HANDOFF.md` и `README.md`, проверь `git status` и `git log -3`,
затем жди/уточни конкретную задачу у пользователя. Не переписывай работающее без
необходимости и не делай больших изменений без плана.

## Контекст проекта

- Оболочка игры — **React 19 + TypeScript + Tailwind CSS 4** (Vite 8), телефонный
  портретный интерфейс. На широких окнах — центрированная колонка 430 px; десктопные
  брейкпоинты отключены в `src/index.css` (`@theme` с `--breakpoint-*: 200rem`).
- Бой — **Blood/WASM** (`/root/blood/apps/bloodify-arena`), встроен через iframe
  `public/blood-battle.html`. Оболочка общается с ним через `postMessage`:
  `src/components/CombatView.tsx` + `src/game/bloodBridge.ts`.
- В Blood-симуляции 21 герой Астреи, скиллы, ульты, связки, пассивки, 4 заклинания,
  боссы и мировые боссы; WASM zero-import (~66 КБ). Снапшот расширен до 52 float
  на юнита (добавлены `dmg_dealt`, `heal_done`, `kills`, `dmg_taken`).
- `public/blood-battle.html` — **сгенерированный** файл (Blood `web/battle.html` +
  `bridge.js`). Руками не править; пересобирать через `/root/blood` и копировать.
- Старый TS-движок архивирован в `archive/legacy-engine/` (вне сборки,
  `tsconfig.json` исключает `archive`); `docs/ENGINE.md` описывает Blood/WASM.
- `public/sw.js` — кэш `grenka-v8`, `blood-battle.html` в PRECACHE и отдельная
  network-first ветка с fallback в кэш; `tests/sw-cache.test.ts` проверяет ветки.
- Сохранение — `localStorage`, ключ `astraea_save_v1`. Прогресс/награды/сложности
  применяются в `App.tsx` (`handleBattleEnd` → `applyBattleResult`).
- Интеграция задеплоена на GitHub Pages:
  https://grenkagamerik-droid.github.io/GrenkaGame/ (ветка `gh-pages`).

## Ключевые файлы

- `docs/HANDOFF.md` — полный статус, архитектура, команды, ограничения.
- `src/App.tsx` — состояние, экраны, запуск боя, прогресс/награды.
- `src/components/CombatView.tsx` — iframe боя Blood.
- `src/game/bloodBridge.ts` — маппинг `BattleStartConfig` ↔ Blood cfg и результата.
- `src/index.css` — палитра navy/gold/cyan, поверхности, кнопки, телефонная колонка.
- `src/components/*.tsx` — экраны/модалки оболочки.
- `public/blood-battle.html` + `public/blood-art/<hash>/` — боевая сборка Blood
  для iframe (арт вынесен в версионированные файлы и грузится лениво).
- `public/bloodify-arena.html`, `bloodify-arena.html` — standalone-сборка арены.
- `scripts/smoke-battle.mjs`, `scripts/e2e-modes.mjs`, `scripts/smoke-blood-browser.mjs`,
  `scripts/ui-audit.mjs`, `scripts/visual-audit.mjs` — QA.
- `.github/workflows/ci.yml` — CI: `unit` (lint/test/build) и `browser` (Chrome
  `smoke:battle` + `e2e-modes`, Blood Browser лёгкий смоук через CDP).
- `promo/bloodshot-pilot/` — пилот кат-ина ульта на Bob (`astrea-cutin.pipe`,
  GIF/MP4/постер) и разбор применимости Bloodshot.
- `/root/blood/apps/bloodify-arena/` — исходники Blood-боя (`sim.blood`,
  `skills.blood`, `update.blood`, `model.blood`, `audio.blood`, `main.blood`,
  `web/src/bridge.js`, `web/src/host_core.js`, `web/src/style.css`, `web/build.mjs`).

## Что уже сделано и проверено

- Бой полностью переведён на Blood/WASM; старый TS-движок перенесён в
  `archive/legacy-engine/` и в сборку не входит; `BattleStartConfig` — в
  `src/game/types.ts`.
- Оболочка перекрашена в navy/gold/cyan, телефонная вёрстка 430 px.
- Починен клик по кнопке паузы/выхода в Blood (`.round-btn { pointer-events: auto }`),
  `public/blood-battle.html` пересобран.
- `tutorialHold` ставит бой на паузу через `arena:pause`/`arena:resume`, а смена
  Авто/скорости в HUD Blood (`arena:settings`) синхронизируется в
  `prog.auto`/`speedMode`/`fast`. Исправлен баг сложности: бой/награды считаются
  по выбранному этапу (`config.stage`), а не по текущему `prog.stage`.
- `apps/bloodify-arena` закоммичен локально в `/root/blood` (`6e43ebf31`, ветка
  `dev`, без push); сгенерированные `web/index.html`/`web/battle.html` — в
  `web/.gitignore`.
- Проверки: `npm run lint` — чисто, `npm test` — 210/210, `npm run build` — ок,
  `node scripts/smoke-battle.mjs --dist=dist` — 8/8,
  `node scripts/e2e-modes.mjs --dist=dist` — 13/13 (все 12 режимов),
  `node scripts/smoke-blood-browser.mjs --dist=dist` — 6/6 (Blood Browser CDP),
  `scripts/ui-audit.mjs --dist=dist` — PASS, `scripts/visual-audit.mjs --dist=dist`
  — PASS (0 px).
- Живой смоук на GitHub Pages — PASS 8/8.
- Через UI проверены все режимы: кампания, элита/сложности, башня (следующий ярус),
  башни фракций, лабиринт, Мировой Лорд, лига, тренировка, испытания, легенда-босс;
  реплей с тем же сидом, выход из боя, сохранение прогресса.

## Команды

Оболочка (`/root/projects/GrenkaGame`):

```bash
npm run dev
npm run lint
npm test
npm run build
node scripts/smoke-battle.mjs --dist=dist
node scripts/e2e-modes.mjs --dist=dist
node scripts/smoke-blood-browser.mjs --dist=dist
node scripts/ui-audit.mjs --dist=dist
node scripts/visual-audit.mjs --dist=dist          # обновить эталоны: --update
npm run deploy                                     # сборка + push gh-pages
```

Blood (`/root/blood`):

```bash
export PATH="/root/.blood/toolchains/v0.0.25:$PATH"
cd /root/blood
blood test apps/bloodify-arena/
blood check apps/bloodify-arena/
blood lint apps/bloodify-arena/
blood build bloodify_arena.root -o apps/bloodify-arena/web/game.wasm \
  --emit cdylib --target wasm32-unknown-unknown --opt z
node apps/bloodify-arena/web/build.mjs
bash /root/projects/GrenkaGame/scripts/sync-blood.sh
```

После обновления `public/blood-battle.html` пересобрать `dist` и передеплоить.

## Окружение и нюансы

- Chrome: `/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome`.
- Puppeteer-скрипты: `puppeteer-core` из `node_modules` проекта.
- Свежий сейв показывает обучение — в тестах жать «Пропустить».
- `?debug=1` — оверлей с кнопкой «Сид сейва» (все герои 60 ур., много ресурсов).
- В `/root/blood` каталог `apps/bloodify-arena/` закоммичен локально в ветке
  `dev` (`6e43ebf31`) — не удалять; сгенерированные `web/index.html` и
  `web/battle.html` в `.gitignore`.
- В `GrenkaGame` есть старые untracked-файлы `sprites_v2/heroes3/*` и
  `sprites_v2/try_isnet-general-use/*` — не относятся к интеграции, не трогать.
- `docs/ENGINE.md` описывает Blood/WASM-архитектуру; legacy-движок — в
  `archive/legacy-engine/`.
- `CombatView` синхронизирован с Blood: `tutorialHold` → `arena:pause`/`arena:resume`,
  `arena:settings` → `prog.auto`/`speedMode`/`fast`; Авто/скорость/рестарт — в HUD
  Blood.

## Решения и ограничения

- **Только телефон, портрет.** Не адаптировать под ПК/ландшафт; на широком окне —
  центрированная колонка 430 px. Fixed-оверлеи должны оставаться внутри неё
  (корень App имеет `transform: translateZ(0)`).
- **Гибридная архитектура:** оболочка — React/TS, бой/тяжёлая логика — Blood/WASM.
  Не переписывать оболочку на Blood без явного решения пользователя; если он
  предложит «всё на Blood» — напомнить про риски (молодой язык 0.0.25, `pkg/ui/web`
  — canvas-рендер, не DOM/CSS; ~35,6 тыс. строк и 210 тестов оболочки) и предложить
  эволюционный пилот одного экрана.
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
  `serve --cdp` для Puppeteer/Playwright. Проверено: `npx -y
  @context-dot-dev/blood-browser html <url>` рендерит нашу React-страницу.
  Вспомогательный инструмент для быстрых проверок/CI/докой, но **не замена Chrome**
  в QA игры: рендер отличается (WPT ~71%), WebGL программный с лимитами, аудио/видео
  нет, проект ранний. `ui-audit`/`visual-audit` и пиксельные эталоны оставляем на
  Chrome; лёгкий смоук в Blood Browser уже есть: `scripts/smoke-blood-browser.mjs`
  (`serve --cdp` + `puppeteer.connect`, PASS 6/6, шаг в CI). **Используй Blood Browser** там, где он уместен:
  быстрые проверки HTML/страниц/докой/релизов, скрейпинг, MCP-браузинг, пилот лёгкого
  смоука в CI; Chrome оставляй основным для `ui-audit`/`visual-audit` и проверок
  рендера боя. Если пользователь заговорит про браузерную автоматизацию/скрейпинг/вес
  QA — напомни про Blood Browser и предложи его к использованию.
- **Agent Sprite Forge** (`0x0funky/agent-sprite-forge`, MIT) — **принято и
  установлено, использовать в дальнейшем для 2D-арта** (спрайты, анимации
  idle/attack/hurt, эффекты, карты, фоны, промо). Репо `/root/tools/agent-sprite-forge`;
  skills `codeart2d`, `generate2dmap`, `generate2dmedia`, `generate2dsprite`,
  `video2dsprite` установлены в `~/.claude/skills` (манифест
  `.agent-sprite-forge.install.json`); numpy/Pillow/scipy/resvg-py и
  ffmpeg/ffprobe 6.1.1 установлены. Маршруты: image/image_edit — `api:gemini`
  через `GOOGLE_API_KEY` из `/root/.hermes/.env` (платно за вызов, ledger) и
  локальный `antigravity-cli` (`agy` 1.6.5); video-маршрута нет (нужен
  xAI/Grok/`FAL_KEY`/`ARK_API_KEY`), Blender нет. Перед запуском инструментов:
  `set -a; . /root/.hermes/.env; set +a`. Используй `generate2dsprite` для
  спрайтов/листов/FX, `video2dsprite` для анимаций (если появится video-route),
  `generate2dmap` для карт/фонов; `codeart2d` — только по явному запросу или без
  image-route. Наш Blood-бой рисует по одной статичной картинке на героя в
  `host_render.js` (в `public/blood-battle.html` ~0,4 МБ арт вынесен в
  `public/blood-art/<hash>/` и грузится лениво; standalone `web/index.html`
  с инлайн-артом):
  для покадровых анимаций дорабатывать рендер/формат и следить за весом;
  качество рук/лиц проверять вручную; чужих персонажей не повторять, сгенерированное
  — по условиям провайдера. Пилот: один герой (idle/attack 6–8 кадров) или один
  эффект ульта, сравнить с текущим спрайтом.
- **ui-ux-pro-max** (`nextlevelbuilder/ui-ux-pro-max-skill`, MIT) — установлен
  глобально для OpenCode (`~/.config/opencode/skills`): оставлены только
  `ui-ux-pro-max` и `ui-styling` (остальные скиллы пакета удалены как
  нерелевантные). Использовать для UI/UX-ревью, новых экранов, доступности,
  типографики; не отменяет наш phone-only navy/gold/cyan дизайн и
  `ui-audit`/`visual-audit`.
- **Agent-Reach** (`Panniantong/Agent-Reach`, MIT, ~130k★) — **не берём:**
  это чтение китайских соцсетей/видео и login-gated страниц через фоновый
  браузер с cookies из Chrome; у нас уже есть webfetch/websearch, Blood Browser,
  Chrome и GitHub API, а китайские платформы и лишние логины/зависимости не
  нужны. Может понадобиться только для контента китайских сообществ/видео или
  закрытых логином обсуждений — ставить отдельно и на отдельный аккаунт.
- **Итоговый стек (после сравнения):** 2D-арт — Agent Sprite Forge + текущие
  `scripts/sprites/*`; UI/UX — ui-ux-pro-max + ui-styling (советники, не вместо
  нашего дизайна/аудитов); браузер — Chrome для аудитов и Blood Browser для
  быстрых проверок; промо — существующие `render-reel`/`frame-capture`.
  Не ставим: `cinetic` (пересекается с render-reel/frame-capture),
  `ai-pose-gallery-zh` (только при реальной проблеме консистентности),
  `rune` (наблюдать), `MinerU`, `sandbox-runtime`. Остальное из trending
  (Agent-Reach, pixijs, GNM, NOCA, Deep-Live-Cam, Decepticon и т.п.) отклонено.
  Подробности — в `docs/HANDOFF.md`.
- **Контент только Астреи:** 21 герой, оригинальные имена/ids; никаких названий и
  ассетов MLBB/MLA/Moonton.
- Blood-конвенции: тесты `*_tests.blood`, явная видимость, без `let mut`, без
  завершающей `;`; гейты `blood test`, `blood check`, `blood lint`, wasm build.
- Игра должна открываться напрямую в браузере и деплоиться на GitHub Pages.

## Что делать в начале новой сессии

1. Прочитай `docs/HANDOFF.md`, `README.md`, проверь `git status`, `git log -3`.
2. Убедись, что базовые проверки зелёные (или сообщи, если что-то сломалось).
3. Спроси пользователя, какую задачу делаем дальше (или выполняй его следующее сообщение).
4. При подходящих задачах используй Blood Browser, Agent Sprite Forge (для 2D-арта/анимаций/эффектов/карт) и ui-ux-pro-max (для UI/UX), напоминай про Blood, Bloodshot, Blood Browser, Agent Sprite Forge и ui-ux-pro-max.
