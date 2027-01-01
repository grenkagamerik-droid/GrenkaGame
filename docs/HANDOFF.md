# HANDOFF — состояние проекта для новой сессии

Дата: 2026-12-30. Проект: `GrenkaGame` (оболочка «Астрея») + бой Blood/WASM.

## Кратко

- Оболочка React сохранена целиком (хаб, кампания, герои, город/пригород, арена/лига,
  призыв, кодекс, подготовка, прогресс, сейвы, модалки), но перекрашена в тёмно-синюю
  navy/gold/cyan палитру под стиль боя.
- Бой теперь идёт не старым TS/Canvas-движком, а Blood/WASM-ареной
  (`/root/blood/apps/bloodify-arena`) внутри iframe `public/blood-battle.html`.
- Направление — **только телефон, портрет**. На широких окнах игра остаётся
  центрированной колонкой 430 px (`max-w-[430px]`), десктопные брейкпоинты Tailwind
  отключены через `@theme` в `src/index.css`.
- Интеграция задеплоена на GitHub Pages:
  https://grenkagamerik-droid.github.io/GrenkaGame/

## Архитектура интеграции

```
src/App.tsx                 состояние прогресса, экраны, запуск боя, награды/прогресс
  └─ CombatView.tsx         fixed-оверлей на телефонную колонку + <iframe blood-battle.html>
       ├─ postMessage       arena:ready → arena:start {cfg} → arena:started
       │                    → arena:settings {auto,speed}
       │                    → arena:pause / arena:resume (tutorialHold)
       │                    → arena:end {raw} | arena:quit
       └─ src/game/bloodBridge.ts
            buildBloodStartCfg(BattleStartConfig) → BloodStartCfg
            buildBattleResult(BattleStartConfig, raw) → BattleResultData + награды
src/game/types.ts           BattleStartConfig, BattleResultData, GameProgress и др.
public/blood-battle.html    СГЕНЕРИРОВАННЫЙ файл (не править руками)
public/blood-art/<hash>/    версионированный арт боя, ленивая загрузка
archive/legacy-engine/      прежний TS/Canvas-движок (исключён из сборки)
```

### Blood-сторона (`/root/blood/apps/bloodify-arena`)

- `sim.blood` — расширен снапшот: `UNIT_FLOATS = 52`, в конец юнита добавлены
  `dmg_dealt`, `heal_done`, `kills`, `dmg_taken`. Сила отдачи удара
  (`shake`/`hitstop`) масштабируется долей снятого HP: обычный удар
  0.10+0.85×heavy, ульта 0.24+0.8×heavy, крит 0.30+1.1×heavy; тяжёлые
  криты (>14% HP) и удары >10% HP добавляют короткий hitstop 0.018–0.046 с.
- `web/src/host_core.js` — `readSnapshot` читает 52 float на юнита и отдаёт
  `dmgDealt / healDone / kills / dmgTaken`; добавлены `S.paused`, `setPaused`,
  `setAuto`, `setSpeed`, `emitSettings` (CustomEvent `bloodify:settings`); при
  `S.paused` кадр пропускает шаг симуляции.
- `web/src/host_render.js` — рендер; `host.js` = точная конкатенация
  `cat host_core.js host_render.js > host.js`. Авто-камера боя (B+C):
  `worldBase` → нейтральная проекция, `CAM` (`zoom/fx/fy/anchorX/anchorY`)
  подгоняет живых бойцов в HUD-безопасный прямоугольник (`camSafeRect`),
  плавно зумит/панорамирует (быстрее отъезжает, медленнее наезжает), на
  ульте (`cutinHero`) наезжает на кастера и кадрирует его в правой полосе
  рядом с баннером, на комбо-баннере/фазе босса/первой крови — событийный
  акцент; `prefers-reduced-motion` отключает движение камеры. Фон/передний
  план следуют параллаксом, `drawCutIn` добавляет узкие кинополосы.
  Боевой feel (этапы 1–2): ролевые кривые атаки `atkTp` (ветер → удар →
  затухание) для танка/бойца/убийцы/мага/стрелка/поддержки и отдельная
  ветка босса; `drawAttackFx` — слэм танка/босса, двойной слэш бойца,
  блинк-слэш убийцы, круг каста и заряд мага, прицел/вспышка/трассер/гильза
  стрелка, пульс поддержки; хитстоп/направленный кик камеры от сильнейшего
  удара (`RFX.kickX/kickY`), impact-frame, искры (`drawHitBursts`), пепел
  (`drawAsh`), чип-полоса урона в HP-баре, отлёт/растворение при смерти;
  цифры урона — pop/squash, джиттер критов и деклаттер по спирали
  (`layoutFloats`), не перекрываются даже при 14+ одновременных цифрах;
  виньетка усиливается с зумом; reduced-motion гасит кик/impact/тряску.
- `web/src/bridge.js` — мост для iframe:
  - прячет `#menu` и `#result`;
  - `tryStart()` применяет cfg (squad, spell, mode, difficulty, stage, seed, auto,
    speed, muted), вызывает `startBattle()` и затем повторно `wasm.arena_start(...)`
    с точным `cfg.seed` (детерминизм реплея); после старта восстанавливает
    auto/speed из cfg;
  - обрабатывает `arena:pause` / `arena:resume` (с сохранением `holdPaused` между
    стартами) и шлёт `arena:settings` при смене Авто/скорости в HUD;
  - клик по `#quit-btn` и `Escape` (capture phase) → `arena:quit`;
  - при `phase 2/3` через 650 мс шлёт `arena:end` с упакованным сырым результатом.
- `web/src/style.css` — `.round-btn { pointer-events: auto; }` (без этого кнопка
  паузы/выхода в `#top-hud` не кликалась мышью/пальцем из-за
  `#top-hud { pointer-events: none }`).
- `web/build.mjs` собирает `web/index.html` (standalone, арт инлайн) и
  `web/battle.html` (= index.html + inline bridge, но арт вынесен в
  контент-хэшированный `blood-art/<hash>/` и грузится по требованию).
  `scripts/sync-blood.sh` копирует `battle.html` и `blood-art/<hash>/` в
  `public/` оболочки; `battle.html` ~390 КБ вместо ~3,3 МБ.
- Исходники и wasm закоммичены локально в `/root/blood` (ветка `dev`, коммиты
  `6e43ebf31`, `6389a47f8 feat(bloodify-arena): auto camera fit/zoom with
  cinematic ult and event framing`, `a59defc08 feat(bloodify-arena): role attack
  curves, impact feel, chip bars, ash and float declutter`); сгенерированные
  `web/index.html` и `web/battle.html` исключены через `web/.gitignore`, наверх
  `anomalyco/blood` не пушились.

### Маппинг режимов (`bloodBridge.ts`)

- Кампания: mode 0, stage = `config.stage ?? prog.stage` (1..24), difficulty 0/1/2;
  для элиты/героической/кошмарной сложности `confirmPreBattle` передаёт
  `stage: ctx.stageNum`, поэтому бой и награды считаются по выбранному этапу,
  а не по текущему этапу прогресса.
- Элита: mode 1; легенды/мировые боссы: mode 2..4; башня/фракции/лабиринт:
  stage по ярусу/этажу/залу + difficulty по глубине; лига: mode 0/1, stage
  6 + floor(prog.stage/2), difficulty 1; испытания: mode 2 / 0 / 4; тренировка:
  stage = `prog.stage`.
- Состав: squad ids → индексы `PLAYABLE_IDS` (до 5), заклинание:
  `aegis=0, inspire=1, execute=2, purify=3`.
- Результат: `raw.win`, статистика союзников/врагов, `elapsed`, `stars`
  (только кампания, через `battleStars`), награды по режимам (золото/алмазы/
  свитки/осколки, first-clear сложностей/элиты/легенд). Применение прогресса
  осталось в `App.tsx` (`handleBattleEnd` → `applyBattleResult`).

### Оболочка

- `src/index.css`: ремап фиолетовых hue в navy/slate, акценты `#f6c453` (gold) и
  `#58e6ff` (cyan); оверрайды для `.u-aurora`, `.u-glass`, `.u-chip`, `.u-card`,
  `.surface-panel`, `.surface-elevated`, `.btn-gold`, `.btn-teal`; `@theme` с
  `--breakpoint-*: 200rem` (десктопные классы не срабатывают).
- `App.tsx`: корень `relative h-dvh w-full max-w-[430px] mx-auto ... [transform:translateZ(0)]`
  — transform создаёт containing block, поэтому `fixed`-оверлеи (подготовка,
  модалки, тосты, обучение, бой) остаются внутри телефонной колонки.
- `scripts/ui-audit.mjs` обновлён под Blood-iframe (проверка `BLOODIFY.state.booted`,
  HUD-кнопок и выхода из боя).
- `scripts/smoke-battle.mjs` переписан под Blood-iframe: открытие боя, iframe в
  колонке, 6 HUD-кнопок topmost, canvas #stage (CSS×DPR), переключатели Авто/скорости,
  реальный клик по `#quit-btn` → возврат к расстановке, нет ошибок консоли.
- `scripts/e2e-modes.mjs` — e2e всех 12 режимов через реальный UI (`?debug=1` →
  «Сид сейва» → этапы/режимы → `BLOODIFY.advance()` → проверка `arena_start` и
  модалки результата → возврат в хаб).
- `scripts/smoke-blood-browser.mjs` — лёгкий смоук в Blood Browser через
  `serve --cdp` + `puppeteer.connect` (хаб → расстановка → бой Blood → canvas).
- `scripts/battle-visual.mjs` (`npm run audit:battle -- --dist=dist`) — боевая
  визуальная регрессия 420×820: детерминированный бой с фиксированным сидом
  через `BLOODIFY.wasm.arena_start` + `advance()`, проверки активной камеры,
  всех живых бойцов в HUD-safe rect, отсутствия наложений цифр урона,
  тряски/хитстопа, ульт-кат-ина и консоли; `--shots=dir` сохраняет скриншоты.
- `.github/workflows/ci.yml` — джобы `unit` (lint/test/build) и `browser`
  (Chrome `smoke:battle` + `audit:battle` + `e2e-modes`, Blood Browser смоук).
- `public/sw.js` — `CACHE_VERSION`/`FALLBACK_RELEASE` = `grenka-v9`;
  `blood-battle.html` в PRECACHE и отдельная network-first ветка с fallback в кэш;
  shell-навигация кэширует только `index.html`. `tests/sw-cache.test.ts` проверяет
  обе ветки; `src/game/changelog.ts` синхронизирован (тест changelog).
- `promo/bloodshot-pilot/` — безопасный пилот промо/кат-ина ульта на Bob
  (`astrea-cutin.pipe`, `astrea-cutin.gif`, `astrea-cutin.mp4`, постер, README с
  разбором применимости Bloodshot). Bloodshot на VPS не запускается: нет
  `cargo`/`rustc`, нет FFmpeg 8 (стоит 6.1.1), нет аппаратного GPU/Vulkan.
- Визуальные эталоны `tests/visual-baseline/**` обновлены под новый дизайн.

## Команды

### Оболочка (`/root/projects/GrenkaGame`)

```bash
npm run dev                      # http://localhost:3000
npm run lint                         # tsc --noEmit
npm test                             # node --test, 244 теста
npm run build                        # dist/
npm run smoke:battle -- --dist=dist  # Chrome: бой Blood/WASM в iframe (9/9)
npm run audit:battle -- --dist=dist  # Chrome: визуальная регрессия боя 420×820
node scripts/battle-replay.mjs dist  # Chrome: детерминированный повтор боя (V13)
npm run test:e2e -- --dist=dist      # Chrome: все 12 режимов через UI (13/13)
npm run smoke:blood-browser -- --dist=dist  # Blood Browser (CDP), лёгкий смоук
node scripts/ui-audit.mjs --dist=dist --width=360 --height=640   # также 390/420/430/1280
node scripts/visual-audit.mjs --dist=dist          # эталоны: --update
node scripts/result-audit.mjs --dist=dist [--vps=360x640,430x932]  # экран результата
node scripts/day-audit-shots.mjs --dist=dist --out=DIR  # 13 экранов «до/после»
node scripts/day-replay-cycle.mjs --dist=dist     # живой цикл реплея (9 проверок)
node scripts/day-fresh-scenario.mjs --dist=dist   # живой сценарий СВЕЖЕГО сейва (26)
node scripts/battle-tactics.mjs --dist=dist       # тактика/фокус/приказы (8)
node scripts/battle-combos.mjs --dist=dist        # связки ультимейтов (7)
node scripts/battle-bosses.mjs --dist=dist        # боссы и фазы (29)
npm run deploy                       # сборка GH_PAGES=true + push в gh-pages
```

Локальный сервер для ручных проверок: `npx vite preview --port 4173` или
`python3 -m http.server` из `dist` (постоянный сервер не обязателен).

### Blood (`/root/blood`)

```bash
export PATH="/root/.blood/toolchains/v0.0.25:$PATH"
cd /root/blood

# проверки приложения
blood test apps/bloodify-arena/
blood check apps/bloodify-arena/
blood lint apps/bloodify-arena/

# пересборка wasm (если менялись .blood файлы)
blood build bloodify_arena.root -o apps/bloodify-arena/web/game.wasm \
  --emit cdylib --target wasm32-unknown-unknown --opt z

# пересборка self-contained html (index.html + battle.html)
node apps/bloodify-arena/web/build.mjs

# копирование боевой сборки в оболочку
bash /root/projects/GrenkaGame/scripts/sync-blood.sh
# standalone-страница (если нужно синхронизировать):
cp apps/bloodify-arena/web/index.html /root/projects/GrenkaGame/public/bloodify-arena.html
cp apps/bloodify-arena/web/index.html /root/projects/GrenkaGame/bloodify-arena.html
```

После обновления `public/blood-battle.html` обязательно пересобрать `dist` и
передеплоить оболочку.

## Проверено

- `tsc --noEmit` — чисто; `npm test` — 244/244; `npm run build` — успешно.
- `smoke:battle --dist=dist` — PASS 9/9 (420×820; также 390×844 и 430×932).
- `audit:battle --dist=dist` — PASS 7/7 (420×820; стабильно 6 прогонов подряд):
  камера 1.4–1.7×, все бойцы в HUD-safe rect, 0 наложений цифр, maxShake ≥ 0.12,
  ульт-кат-ин с наездом, 0 ошибок консоли.
- Авто-камера и боевой feel проверены по скриншотам боя 420×820 (обычный бой,
  босс, ульт-кат-ин, смерть/пепел, крит-цифры): герои крупнее, не перекрывают
  HUD, кастер виден справа от кат-ина, ролевые атаки и искры читаются.
- `e2e-modes.mjs --dist=dist` — PASS 13/13 (12 режимов + консоль без ошибок).
- `smoke-blood-browser.mjs --dist=dist` — PASS 6/6 (Blood Browser CDP:
  хаб → расстановка → Blood/WASM в iframe → canvas #stage, 0 ошибок).
- `ui-audit.mjs --dist=dist` — PASS (включая battle-iframe и battle-quit).
- `visual-audit.mjs --dist=dist` — PASS (0 px отличий от новых эталонов).
- Через UI запускались и завершались: кампания (включая «Следующий бой» и
  развилку на этапе 3), элита/сложности, башня (следующий ярус), башни фракций,
  лабиринт, Мировой Лорд, лига, тренировка, 3 испытания, легенда-босс.
- Реплей перезапускает бой с тем же сидом; выход из боя возвращает к расстановке;
  прогресс сохраняется в `localStorage` под ключом `astraea_save_v1`.
- `scripts/battle-replay.mjs dist` — PASS 8/8: запись ввода → повтор даёт те же
  522 шага, ту же фазу и точное состояние юнитов (позиции/HP/энергия), запись
  ввода идентична, 0 ошибок консоли (V13).
- Живой смоук на GitHub Pages после деплоя: бой стартует, 8 юнитов, победа,
  0 ошибок консоли.
- Проверены вьюпорты 360×800, 390×844, 430×932 и 1440×900 (центрированная
  колонка 430 px, без горизонтального оверфлоу).

## Важные детали и ограничения

- `CombatView` синхронизирован с Blood: `tutorialHold` шлёт `arena:pause` /
  `arena:resume` в iframe (бой стоит, пока открыта карточка обучения), а
  `arena:settings` из HUD Blood обновляет `prog.auto`/`speedMode`/`fast` в
  `App.tsx`. Авто/скорость (×1/×2/×4)/рестарт живут в HUD Blood.
- Старый TS-движок перенесён в `archive/legacy-engine/` (`git mv`), импорты
  поправлены, `archive` исключён в `tsconfig.json`; `docs/ENGINE.md` переписан
  под Blood/WASM. `BattleStartConfig` живёт в `src/game/types.ts`.
- В `/root/blood` каталог `apps/bloodify-arena/` закоммичен локально (`6389a47f8`,
  ветка `dev`, без push); сгенерированные `web/index.html` и `web/battle.html`
  исключены через `web/.gitignore`. Не удалять.
- В `GrenkaGame` есть старые untracked-файлы `sprites_v2/heroes3/*` и
  `sprites_v2/try_isnet-general-use/*` (не относятся к интеграции, не трогались).
- `public/sw.js`: `CACHE_VERSION`/`FALLBACK_RELEASE` = `grenka-v9`;
  `blood-battle.html` в PRECACHE, для него отдельная network-first ветка с
  fallback в кэш; shell-навигация кэширует только `index.html`.
- Puppeteer-скрипты импортируют `puppeteer-core` из
  `/root/projects/GrenkaGame/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js`;
  Chrome: `/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome`.
- Отладка: `?debug=1` в URL даёт оверлей с кнопкой «Сид сейва» (все герои 60 ур.,
  золото/алмазы). Свежий сейв показывает обучение — в тестах жать «Пропустить».

## Позиция по Blood, Bloodshot и Blood Browser (на будущее)

- **Стратегия — гибрид, не переписывать оболочку на Blood.** Боевая логика уже
  на Blood/WASM (компактно, детерминированно, 10 тестов). Оболочка — React/TS +
  Tailwind (~35,6 тыс. строк, 45 файлов, 210 тестов, PWA/сейвы/модалки): переезд
  на Blood сейчас дорогой и рискованный (язык 0.0.25, ломающиеся API, `pkg/ui/web`
  — canvas-рендер, а не DOM/CSS-экосистема).
- **Новую тяжёлую логику** (симуляции, процедурная генерация, ИИ, аудио,
  офлайн-инструменты) можно писать модулями на Blood/WASM с тонкими TS-обёртками.
  Если захочется «всё на Blood» — только эволюционно: пилот одного экрана на
  `pkg/ui/web`, замер скорости/багов/веса, затем перенос по одному за фича-флагом.
- **Bloodshot** (`anomalyco/bloodshot`, 0.1.0, Blood 0.0.23) — кодовая
  киностудия для 3D/2D-анимации, path tracing, симуляций, монтажа и звука.
  Не игровой/UI-движок и не способ уменьшить вес веб-игры. Полезен точечно:
  кат-ины ультов/боссов, портреты/спрайты/GLB, промо-ролик для лендинга.
  Риски: ранняя версия без обратной совместимости, Mac-first (MetalRT), Linux —
  сборка из исходников (нужны `cargo`/`rustc`) + FFmpeg 8 + Vulkan/wgpu; на нашем
  VPS нет Rust и аппаратного GPU (только software Vulkan), а FFmpeg стоит 6.1.1.
  Пилот уже сделан безопасно на **Bob** (`promo/bloodshot-pilot/`): 2-секундный
  кат-ин ульта (480×480, 24 кадра, GIF + H.264 MP4 + постер, `astrea-cutin.pipe`,
  все 9 деталей watertight); сцена и раскадровка готовы к переносу на Bloodshot,
  когда появится инфраструктура.
- **Blood Browser** (`context-dot-dev/blood-browser`, 26 МБ, написан с нуля на
  Blood, без Chromium) — headless-браузер для автоматизации, скрейпинга,
  скриншотов/PDF, HTML/Markdown/extract, MCP и HTTP; работает с Puppeteer/
  Playwright/Selenium через `serve --cdp`/`--webdriver`. Проверено: `npx -y
  @context-dot-dev/blood-browser html https://grenkagamerik-droid.github.io/GrenkaGame/`
  отдаёт уже отрендеренный React-DOM игры. Полезен как **вспомогательный**
  инструмент: быстрые проверки страниц/докой/релизов, MCP-браузинг, скрейпинг,
  лёгкий смоук в CI. **Не замена Chrome для QA игры:** рендер отличается от
  Chrome (WPT ~71%, reftest ~67%), WebGL программный с лимитами на draw
  (1.2 с/350 мс), аудио/видео не декодируются, тяжёлые приложения могут тормозить,
  проект ранний и без аудита TLS. Наши `ui-audit`/`visual-audit` и пиксельные
  эталоны завязаны на Chrome — их оставляем на Chrome. Пилот лёгкого смоука уже
  сделан: `scripts/smoke-blood-browser.mjs` (`npm run smoke:blood-browser`) через
  `serve --cdp` + `puppeteer.connect` проверяет хаб → расстановку → Blood/WASM в
  iframe → canvas `#stage` (PASS 6/6), добавлен отдельным шагом в CI.
  **Использовать Blood Browser** там, где он уместен: быстрые проверки
  HTML/страниц/докой/релизов, скрейпинг, MCP-браузинг, лёгкий смоук в CI;
  Chrome оставлять основным для `ui-audit`/`visual-audit` и проверок рендера боя.
- **Agent Sprite Forge** (`0x0funky/agent-sprite-forge`, MIT, agent skills для
  2D-арта) — **принято в работу: использовать в дальнейшем** для 2D-арта
  (спрайты, анимации idle/attack/hurt, эффекты, карты, фоны, промо). Установлено
  2026-12-30: репозиторий `/root/tools/agent-sprite-forge`; skills
  `codeart2d`, `generate2dmap`, `generate2dmedia`, `generate2dsprite`,
  `video2dsprite` — в `~/.claude/skills` (манифест
  `~/.claude/skills/.agent-sprite-forge.install.json`, проверка
  `python3 tools/install_skills.py --check --host claude`); Python-зависимости
  numpy/Pillow/scipy/resvg-py установлены, `ffmpeg`/`ffprobe` 6.1.1 — на PATH.
  **Маршруты (`forge_doctor.py`):** image/image_edit — `api:gemini`
  (`GOOGLE_API_KEY` из `/root/.hermes/.env`, `gemini-3.1-flash-image`, платно за
  вызов, пишет ledger) и локальный `antigravity-cli` (`agy` 1.6.5, квота
  подписки, первый успешный запуск фиксирует proof); video-маршрута нет (нет
  `XAI_API_KEY`/Grok CLI/`FAL_KEY`/`ARK_API_KEY`) — для анимаций нужен
  xAI/Grok или другой video-route; Blender для HD-2D нет. Перед запуском
  инструментов подгружай env: `set -a; . /root/.hermes/.env; set +a`.
  **Как использовать:** новые/улучшенные спрайты и анимации героев, эффекты
  ультов, фоны/карты — через скиллы Forge (`generate2dsprite`,
  `video2dsprite`, `generate2dmap`); `codeart2d` — только явный запрос или
  отсутствие image-route. Наши `scripts/sprites/*` + `process-sprites.mjs`
  (RouterAI + хромакей) дают статичный спрайт, Blood-бой рисует по одной
  картинке на героя в `host_render.js`; для покадровых анимаций дорабатывать
  `host_render.js`/формат арта и следить за весом (`public/blood-battle.html`
  ~0,4 МБ; арт в `public/blood-art/<hash>/` грузится лениво, standalone
  `web/index.html` по-прежнему с инлайн-артом). Качество рук/лиц проверять вручную; сгенерированное
  — по условиям провайдера; чужих персонажей не повторять. **Пилот:** один
  герой (idle/attack 6–8 кадров) или один эффект ульта, сравнить с текущим
  спрайтом по качеству, весу и скорости, без переписывания всего пайплайна.
- **ui-ux-pro-max** (`nextlevelbuilder/ui-ux-pro-max-skill`, MIT, ~176k★) —
  **установлен** глобально для OpenCode (`~/.config/opencode/skills`, пакет
  `ui-ux-pro-max-cli` + `uipro init --ai opencode --global`): оставлены только
  `ui-ux-pro-max` и `ui-styling`; нерелевантные скиллы пакета (`banner-design`,
  `brand`, `design`, `design-system`, `slides`) удалены. Использовать для
  UI/UX-ревью, новых экранов, доступности, типографики; **не отменяет** наш
  phone-only navy/gold/cyan дизайн и проверки `ui-audit`/`visual-audit`.
- **Как подхватить в активных сессиях:** OpenCode подхватывает новые скиллы
  автоматически (config/skills перечитываются на лету); если в активной сессии
  их ещё нет — выполнить `/reload` (полный reload конфига, агентов, команд,
  скиллов, MCP и плагинов) или открыть новую сессию; перезапускать OpenCode не
  нужно. Другие агенты (Claude Code/Codex и т.п.) обычно читают скиллы на старте
  — им нужна новая сессия. Для Agent Sprite Forge env (`GOOGLE_API_KEY` и др.)
  в shell активной сессии не появляется сам: перед запуском инструментов
  выполнять `set -a; . /root/.hermes/.env; set +a` (или запускать OpenCode с
  уже загруженным env).
- **Agent-Reach** (`Panniantong/Agent-Reach`, MIT, ~130k★) — **не берём.**
  Это CLI/skill для чтения китайских соцсетей и видео (Xiaohongshu, Bilibili,
  V2EX, Xueqiu, Boss) и login-gated страниц (Reddit/X/YouTube/LinkedIn) через
  отдельный фоновый браузер с копированием cookies из Chrome; ставит `uv` и
  инструменты по каналам. Для GrenkaGame избыточен: у нас уже есть
  webfetch/websearch, Blood Browser, Chrome и GitHub API; не нужны китайские
  платформы, логины/куки и лишние зависимости. Может пригодиться только если
  когда-то понадобится контент китайских сообществ/видео или закрытые логином
  обсуждения — тогда ставить отдельно и на отдельный аккаунт.
- **Итоговый выбранный стек инструментов (после сравнения всего):**
  - **2D-арт/анимации/эффекты/карты:** Agent Sprite Forge (установлен) +
    существующие `scripts/sprites/*` / `process-sprites.mjs` для статичных
    спрайтов; наш Blood-бой и `host_render.js` — движок, не заменяется.
  - **UI/UX:** ui-ux-pro-max + ui-styling (установлены) как советники; источник
    истины — наш дизайн и `ui-audit`/`visual-audit`.
  - **Браузер/проверки:** Chrome для `ui-audit`/`visual-audit`, Blood Browser
    для быстрых HTML/страничных проверок и смоуков; webfetch/websearch — для
    документации и поиска.
  - **Промо/видео:** существующие `render-reel`/`frame-capture`; `cinetic`
    не ставим (пересекается, требует skia/opencv — вернуться, если понадобится
    именно launch-ролик).
  - **Не ставим/наблюдаем:** `anhao/ai-pose-gallery-zh` (только если реально
    понадобится консистентность референсов; чужие картинки не перепаковывать),
    `anomalyco/rune` (нативный UI от org Blood — наблюдать),
    `opendatalab/MinerU`, `anthropics/sandbox-runtime` (не нужны сейчас).
  - **Отклонено как нерелевантное:** Agent-Reach, `pixijs/pixijs` (бой рисует
    Blood), `google/GNM` (3D-головы), `NVIDIA/NOCA`,
    `kalil0321/reverse-api-engineer`, `Deep-Live-Cam`, `Decepticon`,
    `Vibe-Trading`, `linkedin-skills`, `echo-dot-assist`, `anarlog`, `Horizon`,
    `ant-design`/`ionic`/`solid`/`hono`/`nestjs`/`chakra` (стек фиксирован).
- **Напоминать пользователю** при подходящих задачах: если речь зайдёт о
  переписывании оболочки/UI на Blood, о весе приложения, о 3D/анимации/кат-инах,
  промо-видео, 2D-спрайтах/эффектах/картах, браузерной автоматизации/скрейпинге/
  CI-смоуках — предложить Blood/Bloodshot/Blood Browser/Agent Sprite Forge/
  ui-ux-pro-max и напомнить эту позицию.

## Суточный план «Астрея» (2026-12-30, блоки 0–5) — состояние на конец дня

Полный прогон `docs/AUTONOMY_DAY_PROMPT.md` (блоки 0–5). Коммиты: `fa0a343` (блок 0),
`2cdb4eb` (блок 1), `664588e` (блок 2), `b223e47` + `f53ce65` (блок 3), `e981c16` (блок 4),
деплой — блок 5. В `/root/blood`: `ffd36dbbb` (исходники V13).

- **Блок 0.** `scripts/day-audit-shots.mjs` — 13 экранов «до» @390×844 (FREEZE,
  SEED_SAVE через «Сид сейва», боевые кадры без FREEZE + клик «НАЧАТЬ БОЙ»).
  Починены устаревшие ожидания `tests`/`e2e-modes` после V06: режимы теперь
  tower {mode:0,diff:0,stage:24}, league {mode:0,diff:0,stage:1}, training
  {mode:0,diff:0,stage:4}, trial {mode:10,...}, legend-boss {mode:5,...} —
  e2e 13/13.
- **Блок 1.** Исходники V13 закоммичены в `/root/blood`; воспроизводимость сборки
  подтверждена (`cmp battle.html public/blood-battle.html`); `sw.js` +
  `changelog.ts` → `grenka-v9`; CI-шаг «Chrome battle replay determinism (V13)».
- **Блок 2.** Бой отполирован и проверен: 44 кадра @360/390/420/430, tactics 8/8,
  combos 7/7, bosses 29/29, `day-replay-cycle.mjs` 9/9 (живой цикл
  бой→результат→«↻ Повторить без наград»→бейдж→«На карту»), `result-audit`
  @360×640 и 430×932 — отчёт S/100, 0 оверфлоу, таргеты ≥44 px.
- **Блок 3.** Токенизация палитры: 2200+ сырых hex в Tailwind-классах →
  `var(--token)` (+58 токенов лестниц в `src/index.css`, значения идентичны —
  visual-audit 0 px до обновления эталона); обрезанные подписи при 360 px
  исправлены в 5 компонентах (truncate → перенос). ui-audit 360/390/420/430/1280 —
  105/105 + `ERRORS []` везде. **Отложено:** разбиение `GameModals.tsx`/`App.tsx`/
  `HeroStudioView.tsx` на компоненты (риск регрессии в конце сессии перед
  деплоем; в приёмке блока не требовалось) — первая задача следующей сессии.
- **Блок 4.** Полная регрессия: lint/244 теста/build зелёные; все браузерные
  скрипты подряд зелёные; новый `scripts/day-fresh-scenario.mjs` — 26/26 на
  СВЕЖЕМ сейве (обучение 4 шага включая «Бой» в бою, этап 1, награды, призыв ×1,
  авто-экип + быстрый +1 уровень, лига через свёрнутый драфт, башня, мировой Лорд,
  «Забрать всё»); сейв валиден, `pageerror []`. Регрессий игры не найдено.
- **Блок 5.** Деплой на GitHub Pages + живая проверка на `grenka-v9`.

Факты для скриптов (не регрессии): лига идёт через модалку драфта — кнопка
«Вызвать на бой» открывает СВЁРНУТЫЙ драфт, «Начать бой» появляется только после
«Раскрыть состав соперника»; быстрый +1 уровня доступен лишь в режиме списка
героев (клик по карточке открывает досье); сейв появляется в localStorage только
после первого изменения прогресса.

## Выполненные шаги (2026-12-30)

1. Legacy TS-движок архивирован в `archive/legacy-engine/`, `docs/ENGINE.md`
   переписан под Blood/WASM.
2. `tutorialHold` → `arena:pause`/`arena:resume`; HUD Blood (`arena:settings`) →
   `prog.auto`/`speedMode`/`fast`.
3. `public/sw.js` v5: `blood-battle.html` в PRECACHE + отдельная network-first
   ветка; тесты `tests/sw-cache.test.ts` и changelog синхронизированы.
4. `apps/bloodify-arena` закоммичен локально в `/root/blood` (`6e43ebf31`).
5. E2E всех 12 режимов (`scripts/e2e-modes.mjs`, PASS 13/13) + CI
   (`.github/workflows/ci.yml`: unit + Chrome smoke/e2e + Blood Browser смоук).
6. Пилот кат-ина/промо: Bob-артефакты и разбор Bloodshot в
   `promo/bloodshot-pilot/`.
7. Боевой feel (этапы 1–2 плана): ролевые кривые атак и `drawAttackFx`,
   хитстоп/тряска по силе удара (sim + renderer), направленный кик камеры,
   impact-frame, искры, пепел, чип-полоса HP, отлёт/растворение при смерти,
   pop/squash и деклаттер цифр, виньетка от зума; `prefers-reduced-motion`
   уважается. Добавлены `scripts/battle-visual.mjs` (`audit:battle`), CI-шаг,
   changelog/sw `grenka-v6`.
8. **V13 — детерминированный повтор боя Blood.** `blood-battle.html`: ввод
   игрока записывается по шагам симуляции (1 шаг = 1/60 с; `simSteps`,
   `recordInput` на ult/spell/tap/focus/order/auto), повтор применяет запись
   через `applyReplayBeforeStep` перед каждым `arena_step`; `packResult` отдаёт
   запись в `raw.replay`; бейдж «↻ Повтор боя» в iframe. `bloodBridge.ts`:
   `BloodStartCfg.replay`/`BloodRawResult.replay`, сид и авто-ульты из записи
   перекрывают конфиг/прогресс, результат несёт нормализованную запись.
   `rng.ts`: `normalizeReplayEvents` (фильтр мусора, сортировка по шагу,
   `frame` из `t`), новые kind `focus/order/auto`. Оболочка: кнопка
   «↻ Повторить без наград» в результате (`isReplay` — награды не начисляются),
   `arena:settings` из replay-боя не пишутся в прогресс. Тесты
   `tests/replay.test.ts` (4) + `scripts/battle-replay.mjs` (браузерная
   проверка 1-в-1: 8/8 PASS).

## Возможные следующие шаги

1. **Разбиение крупных файлов** (долг блока 3.4, см. ROADMAP «Приоритет»):
   `GameModals.tsx` → `ResultModal.tsx` (модалка результата, ~840 строк), затем
   `App.tsx` и `HeroStudioView.tsx`; после каждого шага тесты + ui-audit зелёные.
2. Подключить кат-ин `promo/bloodshot-pilot/astrea-cutin.mp4` как оверлей ульта
   (по желанию, с настройкой отключения) или перерендерить в MP4/WebM на машине
   с FFmpeg 8/Rust/Vulkan, если нужен именно Bloodshot.
3. Пилот покадровой анимации героя через Agent Sprite Forge (`generate2dsprite`).
4. При желании — экран оболочки на `pkg/ui/web` как эволюционный пилот.

## Готовый промпт для новой сессии

Лежит в [`docs/NEW_SESSION_PROMPT.md`](NEW_SESSION_PROMPT.md) — его можно
скопировать целиком и скормить новому агенту.

## Сутки №2 — промежуточный итог (2026-12-31)

- Блок 0: аудит анимаций (`docs/ANIM_AUDIT.md`, каталог D1–D8, инструмент —
  `scripts/battle-anim.mjs`, attack-проба теперь снимает фазы 0.42→0.06)
  и переработка интерфейса (`docs/UI_REWORK.md`, U1–U7).
- Блок 1: анимационное ядро хоста v2 (blood `57bbaa604`, grenka `3c52866`):
  цикл шага с постановкой опорной ноги по экранной скорости, hitstop 70 мс
  на контакте удара, усиленная триада атаки, хит-реакция и смерть v2,
  живой idle. Все боевые гейты зелёные (smoke 9/9, replay 8/8, frames 44,
  tactics 8/8, combos 7/7, bosses 29/29, battle-anim 30/30).
- Блок 2: **маршрута генерации нет** (gemini 429 limit 0; antigravity-cli
  location unsupported; SD вне бюджета/контроля) — зафиксировано в
  ANIM_AUDIT.md; время перенесено в блоки 3–4.
- Дальше: блок 3 (дизайн-решение, Modal-слой, таб-бар, разбиение
  GameModals/App/HeroStudioView) и блок 4 (экраны), блок 5 — регрессия/CI/
  деплой по промпту `docs/AUTONOMY_DAY2_PROMPT.md`.

## Сутки №3 — Блок 0: бейзлайны и аудиты (2026-12-31)

- **Перф-бейзлайн (before):** `/tmp/opencode/day3/perf-before.json`.
  - `battle-perf` (iframe blood-battle.html, headless Chrome 159 SwiftShader,
    390×844 dpr2, seed 424242, 3 прогона на скорость):
    ×1 median p50 66.7 мс / p95 138.9 / over50 69.0%;
    ×4 median p50 55.6 мс / p95 94.5 / over50 53.9%; domChanges ~2.3k за 10 с.
  - Загрузка хаба на свежем сейве (локальный сервер dist): median **3137 мс**
    (3137/2709/3338); старт боя от «Старт» до `BLOODIFY.booted` в iframe:
    median **1885 мс** (2032/1885/1828). Скрипт: `scripts/tmp-perf-load.mjs`.
  - Вес dist: всего 15.97 МБ (js 847 КБ + css 171 КБ + картинки 200 КБ;
    `blood-battle.html` 481 КБ; `blood-art/` 2.21 МБ — лениво).
- **Проба маршрутов генерации (≤15 мин):** gemini — 429 RESOURCE_EXHAUSTED
  (free tier limit 0, как и на сутки №2); antigravity-cli (`agy` 1.6.7) —
  «This feature is not available in your location». **Вердикт: маршрут мёртв.**
  Пилот покадрового спрайта (ROADMAP п.3) в блок 4 не идёт; время — в оптимизацию
  и подготовку блока 5. `forge_doctor`: `/tmp/opencode/day3/doctor.json`.
- **Аудит доступности:** `docs/A11Y_AUDIT.md` (каталог A1–A9; инструмент
  `scripts/tmp-a11y.mjs`, сырой прогон `/tmp/opencode/day3/a11y-before.json`:
  13 проверок, 3 FAIL — focus trap, стартовый фокус, aria-labelledby).
- **U7 инвентаризация:** дописана в `docs/UI_REWORK.md` (E1–E12 пустые состояния,
  L1–L7 лимиты; pity/лавка уже видимы, AFK-кап и мгновенные награды — нет).
- **План разбиения:** `docs/REFACTOR_PLAN.md` (App.tsx 3607 → ≤1500 через
  useGameProgress/battleApply/useBattleLaunch/useHeroActions/useEconomyActions/
  useClaimActions; HeroStudioView 2115 → ≤600 через src/components/HeroStudio/).

## Сутки №2 — итог (2026-12-31, основной исполнитель)

- Блок 0: аудиты анимаций и интерфейса (docs/ANIM_AUDIT.md D1–D8,
  docs/UI_REWORK.md U1–U7); инструмент съёмки — scripts/battle-anim.mjs
  (attack-проба с фазами 0.42→0.06).
- Блок 1: анимационное ядро Blood-хоста v2 (blood 57bbaa604 / grenka 3c52866):
  цикл шага с постановкой опорной ноги, hitstop 70 мс, триада атаки с лунжем,
  хит-реакция и смерть v2, живой idle.
- Блок 2: маршрута генерации покадровых спрайтов нет (gemini 429 limit 0,
  antigravity-cli location unsupported, SD вне бюджета/контроля идентичности)
  — зафиксировано в ANIM_AUDIT.md; время перенесено в блоки 3–4.
- Блок 3: навигация v2 (f52f8f8), ResultModal выделен из GameModals (3823647,
  3261→2401 строк), U2-фильтры героев (8046e9c).
- Блок 4: U1 кампания (25ff56b), U3 подготовка — компактная сводка радар+награда,
  raised-доска состава, призрачные пики пустых слот (f00799d), U4 бой — бюджет
  цифр/колец + док-рельс (blood d32f82204 / grenka 279092b), переходы экранов
  и day-fresh-scenario в CI (4168ac2).
- Блок 5: регрессия, деплой grenka-v10, отчёт; реле day2-relay (af64c7f8)
  выключено, исполнитель — основной агент.
- Долги на день 3: U7 пустые состояния/лимиты (единый empty-state шаблон),
  разбиение App.tsx и HeroStudioView.tsx на модули, exit-анимация и focus
  trap модалок, визуальные бейзлайны обновлены осознанно (см. коммит блока 5).

## Сутки №3 — Блок 4: производительность и спрайты (2026-12-31)

- **Спрайт-пилот: не идёт.** Маршрут генерации мёртв (вердикт блока 0:
  gemini 429 limit 0, antigravity-cli location unsupported). Время — в
  оптимизацию и подготовку блока 5.
- **Бейзлайн и «после» (те же условия:** headless Chrome 159 SwiftShader,
  390×844 dpr2, seed 424242, 3 прогона/скорость; median 3 прогонов).
  Сырые JSON: `/tmp/opencode/day3/perf-before.json`, `perf-after.json`,
  `perf-after2.json`, `load-before.json`, `load-after.json`.

| Метрика | Before | After (run1 / run2) | Дельта |
|---|---|---|---|
| battle ×1 p50 (мс) | 50.1 | 50.0 / 50.0 | = |
| battle ×1 p95 (мс) | 116.7 | 83.3 / 100.0 | **−14…−29%** |
| battle ×1 p99 (мс) | 150.0 | 100.1 / 116.7 | **−22…−33%** |
| battle ×1 over50% | 57.6 | 34.3 / 45.2 | **−12…−23 п.п.** |
| battle ×4 p95 (мс) | 83.4 | 83.4 / 83.3 | = |
| battle ×4 over50% | 49.4 | 43.8 / 33.9 | −6…−16 п.п. |
| загрузка хаба, median (мс) | 2400 | 2661 (шум: 423/2661/3268) | ~ |
| старт боя, median (мс) | 1913 | 1750 | **−9%** |
| js в dist (КБ) | 847 | 866 | +19 (хуки/U7; экраны уже в отдельных чанках) |
| css (КБ) | 171 | 172 | +0.4 |
| dist всего (МБ) | 15.97 | 15.99 | ~ |

- Вывод: ни один гейт не регрессит; frame-time боя замеримо улучшился
  (p95/p99/over50 на ×1), старт боя −9%. Разброс ×1 between runs — до ~10 п.п.
  over50 (SwiftShader шум); направление стабильно на обоих after-прогонах.
- Heavy-экраны (GameModals 142 КБ, HeroStudioView 59 КБ, BattlePrepView 53 КБ)
  уже вынесены vite в отдельные чанки (ленивые) — дополнительных выигрышей
  от ручного code-splitting не видно; `index-*.js` 503 КБ — это ядро
  (game/data + движок), дробить безопасно нечего без риск-рефакторинга.
- Гейты на HEAD блока 4: 244/244, visual 0 px PASS, ui-audit 105/105 ×420/1280,
  smoke 9/9, e2e 13/13.

## Сутки №3 — Блок 5: регрессия, CI, деплой (2026-12-31)

- **Полный регресс на HEAD `8c92a5f`** (логи: `/tmp/opencode/day3/regress/`):
  - lint ✓, unit **244/244**, build ✓;
  - smoke-battle **9/9**, e2e-modes **13/13**, prep-audit **25/25**,
    result-audit **33/33** (360×640+430×932), battle-replay **OK**,
    tactics **8/8**, combos **7/7**, bosses **29/29**, frames **OK** (5 ширин),
    battle-anim **31**, day-fresh **26/26**, day-replay-cycle **9/9**,
    battle-camera **7/7**, visual-audit **PASS (0 px)**,
    ui-audit **105/105 ×5 ширин** (360/390/420/430/1280), ERRORS [] везде.
  - Примечание: battle-replay и battle-frames принимают путь позиционно
    (`node scripts/battle-replay.mjs dist`), не `--dist=` — в первом прогоне
    цепочки упали из-за аргумента, перезапустены корректно.
- **CI**: run 52934109164 на `main` — **success** (unit + browser, включая
  day-fresh-scenario; шаги не тронуты).
- **Релиз grenka-v11**: `public/sw.js` CACHE_VERSION и
  `src/game/changelog.ts` FALLBACK_RELEASE синхронны, «Что нового» V15
  (доступность/пустые состояния/лимиты/модули); тесты sw-cache+changelog 7/7.
- **Деплой**: `npm run deploy` → gh-pages; живые проверки по URL:
  smoke-battle **9/9**, day-replay-cycle **9/9**, `sw.js` = **grenka-v11**,
  RELEASE с пунктом «Доступность: фокус-ловушка…» отвечается из sw.js.
  После деплоя локальный `npm run build` ✓ (правило 7).
- **Итог суток** (подробнее — ROADMAP «Сутки №3»): App.tsx 3607→1531,
  HeroStudioView 2115→2074; 16 хуков + 5 чистых модулей; a11y A1–A9 закрыты
  (проба 16/16); U7 EmptyState E1/E4/E5/E6/E8 + E3-баннер + L2/L3; перф:
  frame-time ×1 p95 −14…−29%, старт боя −9%; спрайт-пилот отложен (маршрут
  мёртв). Бонус-фикс: пропущенный при коммите 1f `useSquadActions.ts`
  возвращён в репозиторий (53e5107) — без него чистый checkout не собирался.

## Скелетная 2D-анимация чиби в бою (2026-12-31, после суток №3)

- **Что**: тело бойца — не плоская рисованная картинка (которая делилась пополам
  ради псевдо-конечностей), а скелетный риг чиби, нарисованный кодом
  (`public/chibi-rig.js`, art_source: «code»). Кости: таз→торс→голова,
  плечо→предплечье→кисть, бедро→голень. Позы — авторские кейфреймы 8 состояний
  (idle/run/attack windup-strike/hit/cast/ult/stun/poly/death) и 6 стоек
  (guard/aim/crouch/hover/cast/ready). Стиль «наклейки»: тонированный контур,
  cel-тени, блики; пер-герой причёска/оружие/глаза/палитра из меты; тёмные
  палитры (Ferren #0f172a) получают lift, иначе силуэт тонет в фоне арены.
  Детерминировано: без Math.random, сид — индекс юнита.
- **Интеграция**: `blood-battle.html` грузит `chibi-rig.js` классическим скриптом;
  в `drawUnit` ветка `rigOK`: позы из `sampleHeroAnim` (state/tp/stepPhase/swing),
  постановка (hitstop, lunges, squash, падение смерти) и все оверлеи (кольца,
  свечения, имена/HP-бары, `drawHeroAnimFront/Ground`, attack FX) не тронуты;
  хит-флэш и полиформия — полями flash/wash рига; blink убийцы — ghost-послесвение.
  Фолбэк: скрипт не подключён → старый путь с `img` и диском-эмблемой.
- **Что осталось рисованным**: портреты и HD для кат-инов ультов (painterly-арт) —
  риг только для тела в бою; HUD-портреты party-карточек прежние.
- **QA**: `scripts/chibi-qa.mjs` — лист поз (9 состояний × 6 ролей) и галерея
  21 героя + 3 боссов в headless Chrome; отсмотрены и исправлены: штат вверх
  (сфера над рукой), пропорции, размах бега, глаза крупнее, lift палитр.
- **Гейты**: lint ✓; unit **252/252** (+8 тестов рига: детерминизм поз,
  противофазный бег, reduced motion, стили боссов); visual-audit **PASS**;
  ui-audit **105 OK**; battle-replay детерминизм ✓; battle-visual **7/7**;
  smoke-battle **9/9**; e2e-modes **13/13**.
- **Релиз grenka-v12**: задеплоен 2026-12-31 (Q2=A) — sw CACHE_VERSION и
  changelog FALLBACK_RELEASE синхронны (252/252), PRECACHE пополнен
  `chibi-rig.js`; живые проверки: smoke-battle **9/9**, day-replay-cycle
  **9/9** по URL, `sw.js` = **grenka-v12**, пункт «скелетные чиби-герои»
  отвечается из sw.js, `chibi-rig.js` = 200; main запушен (d1bf511).

## Полноценные герои: костюмы, лица, причёски (2026-12-31, продолжение)

- **Костюм** (`styleFor`): флаги cape/skirt/pauldrons/hood/scarf/mask/headgear/scar
  по роли, фракции и имени: плащ (тёмные/маги/поддержка/боссы) с качанием низа от
  `capeSway` (hair.sway + состояния run/attack), мантия у магов/поддержки,
  наплечники танкам/бойцам/боссам, капюшон убийцам и vespera/aevira, шарф бойцам,
  маска убийцам, убор по фракции (рога chaos, очки tech, нимб order, лист nature),
  шрамы kaede/morveyn.
- **Лица**: глаза теперь слоёные (склера → iris по accent → зрак → блик), рот по
  состоянию (улыбка / крик на strike / скрежет на hit и stun / открыт на cast и
  death). Баг: скрежет рисовался с `r * 0.1 * H` (r уже абсолютный) — парящая
  «палка» на +1.5 головы вправо в состоянии hit; исправлено на H-единицы.
- **Причёски**: +4 варианта (long панель за спиной, ponytail с sway, curly венец
  кругов, braids с резинками), пулы по ролям расширены до 4, плюс `HAIR_BY_ID` —
  фиксированный вариант на имя героя; 21 герой различим на галерее.
- **Гейты**: lint ✓, unit **252/252**, build ✓, battle-visual **7/7**,
  smoke-battle **9/9**, e2e-modes **13/13**; коммиты 0d7e315, f4fb674.
- **Релиз**: чиби-риг и MLA-проход задеплоены в grenka-v12 (см. блок релиза
  выше); превью отряда на ульт-картах (47575d5) — в проде ещё нет (ждёт v13).
- **Синк-дрейф исправлен (день 4)**: интеграция рида жила только в
  `public/blood-battle.html`, и `sync-blood.sh` её стирал. Перенесена в
  исходники `/root/blood` (host_core.js, host_render.js, style.css, build.mjs —
  коммит 7298db28b): `node build.mjs` + `sync-blood.sh` теперь воспроизводят
  файл байт-в-байт; `<script src="chibi-rig.js">` добавляется только в
  battle-вариант. Проверка: diff с прежней ручной версией пуст, battle-visual
  7/7, replay OK, rиг-тесты 8/8.

## Автономный день №4 (2026-12-31): редизайн меню, баги, фича

- **Синк-дрейф закрыт**: чиби-риг и превью отряда перенесены в исходники
  `/root/blood` (7298db28b); `node build.mjs` + `scripts/sync-blood.sh`
  воспроизводят `public/blood-battle.html` байт-в-байт (проверено diff'ом).
  Правило на будущее: правки battle-шелла — только в исходниках blood-репо.
- **Редизайн меню v13** (коммиты 3adeb49, 81dc8f4, ca34346, 3233a2c, 0129a60,
  0f91120): стеклянный dock + пилюля активного таба; chiprow с краевыми
  затуханиями; тропа кампании в панели с blur + пульс узла; хаб-карты со
  статусами в табличках + виньетка; лига с аватарами соперников; модалки с
  акцент-кромкой. Эталоны visual-audit обновлены осознанно (448010d), повтор
  0 px.
- **Фича**: ежедневный бонус входа (`src/game/dailyBonus.ts`, 84cce86) — цикл
  7 дней, серия со сбросом, золото 600–1800, алмазы 70/110 на 3-й/7-й день;
  поле сейва `dailyBonus` нормализуется; карточка на карте кампании.
- **Гейты дня**: unit 258/258, lint 0, build ✓, ui-audit 105 × 360/420/430
  ERRORS [], visual 12/12 0 px, smoke 9/9, e2e 13/13, replay OK,
  battle-visual 7/7, day-fresh 26/26; CI на GitHub Actions зелёный.
- **Рефакторинг T11**: `GameModals.tsx` 2450 → 373 строки; секции вынесены в
  `src/components/modals/` (`types`, `QuestSeasonModals`, `HeroModals`,
  `BattlePrepModals`, `InfoModals`, `SaveModals`), локальные состояния и рефы
  прокинуты пропсами, поведение идентично; повторный прогон гейтов зелёный.
- **Релиз grenka-v13 задеплоен** (Q3=A): `npm run deploy` → gh-pages
  `b300ba1`; живые проверки по URL: `sw.js`=grenka-v13, `chibi-rig.js`=200,
  PRECACHE содержит `chibi-rig.js`, smoke 9/9, day-replay-cycle 9/9.
  Синхронность sw.js + changelog (258/258) сохранена; main запушен.

## День №5 (2026-12-31): полный редизайн меню «Кинематограф» / «Премьера боя»

- **Кампания переписана** под концепт «Премьера боя» (одобрен пользователем):
  полноэкранная сцена, киноплёнка глав под HUD, постер следующего боя с
  гигантским заголовком, герои в полный рост, киноплёнка этапов, пульт наград
  и круглая кнопка «Старт». Кнопки «Совет дня» и «История главы» — в
  шапке-постере, прогресс главы — в строке «Следующий бой» (без перекрытий с
  доком). CSS: `.prem-*` + общий слой `.cine-*` в `src/index.css`.
- **Новый компонент** `src/components/CineScene.tsx`: полноэкранная арт-сцена с
  верхним/нижним scrim, виньеткой, цветовым грейдом и зерном; пропсы `src`,
  `position`, `imgClassName`, `blur`, `vignette`.
- **Раскатано на все экраны меню**: Город (`CityHubView`), Пригород
  (`SuburbHubView`, `HubObjectMap`), Лига/Испытания (`ArenaLeagueView`),
  Герои (`HeroStudioView` — сцена + крупные портреты), Подготовка боя
  (`BattlePrepView`), Храм Призыва (`SummonTempleView`), Кузница
  (`RelicForgeView`), Строй 3×3 (`SquadBoardView`), Кодекс (секция
  `screen === 'more'` в `App.tsx`), пасс сезона (`SeasonPassView`). Фон
  внутренних экранов — `CineScene` в `App.tsx` (screen-specific сцены).
- **Модалки**: `.u-modal-frame`, `.surface-panel`, `.u-panel` переведены на
  тёмное стекло с blur/saturate; `u-modal-frame` уже имел акцент-кромку.
- **Гейты дня**: lint 0, unit **258/258**, build ✓, ui-audit **105 OK ×
  360×640 / 390×844 / 420×820 / 430×844 / 1280×900, ERRORS []**, visual-audit
  12/12 (эталоны обновлены осознанно, повтор 0 px), smoke **9/9**, e2e
  **13/13**, replay OK, battle-visual **7/7**, day-fresh **26/26**.
- **Релиз grenka-v14 задеплоен** (одобрение получено): `npm run deploy` →
  gh-pages `f474d3f`, main запушен (`4737886`). Живые проверки по URL:
  `sw.js` = `grenka-v14` (после публикации CDN), `chibi-rig.js` = 200,
  smoke-battle 9/9, day-replay-cycle 9/9; локальный `dist` пересобран.
