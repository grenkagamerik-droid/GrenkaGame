# REFACTOR_PLAN — разбиение App.tsx и HeroStudioView.tsx (сутки №3, блок 1)

Дата: 2026-12-31. Правило: чистый рефакторинг — без изменения поведения и пикселей.
После каждого шага: `npm run lint && npm test` (244), `npm run build`,
`ui-audit` 420/1280, `visual-audit` = 0 px. Баги по ходу — записывать в HANDOFF,
не чинить в этом блоке.

Точка отсчёта (main `0fc6de1`):

| Файл | Строк | Целевой размер |
|---|---|---|
| `src/App.tsx` | 3607 | ≤ ~1500 |
| `src/components/HeroStudioView.tsx` | 2115 | главный файл ≤ ~600 |

## Карта App.tsx (что извлекаем)

Сейчас в `App()` (строки 238–2558 ≈ 2320 строк логики + ~1050 строк рендера):

1. **Состояние прогресса/сейва** (`prog`, `backups`, `updateProg`, `recordBackup`,
   `showToast`, `powerDelta`) → `src/hooks/useGameProgress.ts`:
   хук владеет `prog/setProg/progRef`, бэкапами, тостом и дельтой силы.
   App получает `{prog, updateProg, backups, toast, ...}`.
2. **Запуск боя** — `launchCampaignBattle`, `confirmPreBattle`, `open*Prep`
   (campaign/tower/elite/difficulty/worldBoss/labyrinth/factionTower),
   `start*Battle` (training/tower/factionTower/legendBoss/worldBoss/league),
   `handleOpenPrepFromResult`, `openDraft`, `startLeagueMatch`,
   `handleRestartBattle`, `handleReplayBattle`, `handleToggleSpeed`,
   `handleBloodSettings`, `handleToggleAutoPush`, `handleStartHeroTrial`
   → `src/hooks/useBattleLaunch.ts` (нужен progRef + setBattleConfig/setPreBattle/
   setModal — передаём как аргументы или возвращаем из хука).
3. **Применение результата боя** — `handleBattleEnd` (764–1247, внутри
   `applyBattleResult`) → `src/game/battleApply.ts` как чистая функция
   `applyBattleResultPure(prog, res, ctx)` + тонкий хук-обёртка в App.
   Самая ценная часть: логика наград/звёзд/progress легко тестируется в Node.
4. **Герой-хендлеры** (`handleMoveHero`…`handleUpgradeEmblem`, ~1248–1512)
   → `src/hooks/useHeroActions.ts` или чистые функции в `src/game/heroActions.ts`
   (большинство — чистые трансформации prog).
5. **Лабиринт-хендлеры** (`handlePickLabyrinthRelic`…`handleResetLabyrinth`,
   1513–1668) → `src/hooks/useLabyrinthActions.ts` (или в тот же heroActions-модуль).
6. **Призыв/маркет/обмен** (`handleSummon`, `handleExchangeDiamonds`,
   `handleBuyMarketOffer`, `handleRefreshMarket`) → `src/hooks/useEconomyActions.ts`.
7. **Награды/клим** (`handleQuickClaimAfk`…`handleClaimEverything`, 1798–2460)
   → `src/hooks/useClaimActions.ts` (квесты, достижения, путь, сундуки, сезон,
   галерея, AFK, «Забрать всё»).
8. **Рендер** (~2559–3607): остаётся в App, но стек модалок/док/навбар можно
   вынести в `src/components/HubChrome.tsx` (таб-бар + правый док + тост),
   если после пунктов 1–7 файл всё ещё > 1500.

Порядок шагов (каждый — отдельный коммит, гейты зелёные):
- 1a. `useGameProgress` (prog/бэкапы/тост) — механический.
- 1b. Чистая `applyBattleResultPure` + `handleBattleEnd` как тонкая обёртка.
- 1c. `useBattleLaunch` (open*/start*/confirm).
- 1d. `useHeroActions` + `useLabyrinthActions`.
- 1e. `useEconomyActions` + `useClaimActions`.
- 1f. (если нужно) `HubChrome` из рендера.

Риски и контрмеры:
- Замыкания/`useCallback`-deps: хуки возвращают те же сигнатуры, что и сейчас;
  менять только способ определения.
- `progRef.current = prog` мутация в теле рендера — переносим как есть в хук.
- Визуал не меняется вообще: это перенос кода, JSX остаётся эквивалентным.

## Карта HeroStudioView.tsx

Целевая структура `src/components/HeroStudio/`:

1. `HeroStudioView.tsx` (~450 строк) — оркестрация: состояние фильтров,
   список или досье, keyboard-nav.
2. `heroStudioUtils.ts` — `computeUpgradeCost`, `getTierCardFrame`,
   `heroFactionLabel`, `heroCounterHint`, `DMG_BADGE_CLASS`, `ROLE_FILTERS`,
   `FACTION_RAIL`, `FACTION_SHORT`, `NEW_HERO_SET` (чистые константы/функции).
3. `HeroCard.tsx` — memo-карточка (234–433) + `DmgTypeBadge` + `NewHeroBadge`.
4. `HeroFilters.tsx` — строка фильтров (роль-рейл, faction-рейл, поиск,
   quick-фильтры, сортировка, переключатель roster/gallery).
5. `HeroDetail.tsx` — досье/прокачка (табы hero/items/resonance и т.п.,
   hold-to-upgrade, звёзды, осколки, сосуд души, пробуждение).
6. `EmptyRoster.tsx` (опционально) — пустое состояние «Герои не найдены».

Порядок шагов:
- 2a. `heroStudioUtils.ts` + бейджи (механический перенос).
- 2b. `HeroCard.tsx` (props уже примитивные — memo-контракт не ломается).
- 2c. `HeroFilters.tsx`.
- 2d. `HeroDetail.tsx` — самый большой кусок; переносим целиком, не переписывая.

## Критерии приёмки

- `App.tsx` ≤ ~1500 строк; `HeroStudioView.tsx` главный файл ≤ ~600 строк.
- 244/244 теста, lint чисто, build OK, ui-audit 105/105 на 420/1280,
  visual-audit 12/12 = 0 px (рефакторинг не меняет пиксели).
- Поведение идентично: все браузерные гейты блока 5 зелёные без правок тестов.