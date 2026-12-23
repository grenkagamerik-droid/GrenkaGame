# Боевой движок (`src/game/engine.ts`)

Движок — это класс `CombatEngine`, рисующий бой на Canvas 2D. Логика и рендер идут в одном
`requestAnimationFrame`-цикле; наружу движок отдаёт только HUD-снапшоты и итог боя.

## Жизненный цикл

```ts
const engine = new CombatEngine(canvas, onHudUpdate, onBattleEnd);
engine.start(config);   // конфиг BattleStartConfig (прогресс — в config.prog)
engine.stop();          // отменяет rAF, гасит бой
```

- `start(config)` сначала вызывает `stop()` — повторный запуск безопасен.
- `BattleStartConfig` описывает режим: `training`, `trial`, `leagueMatch`, `towerFloor`,
  `factionTower`, `worldBoss`, `labyrinthRoom`, `trialHeroId`, `eliteStage`, `difficulty`
  (`'hard' | 'night'`), `labyrinthBranch`, `labyrinthRelics`, `labyrinthHpPct`,
  `labyrinthMercenary`. Обычная кампания — все флаги пустые. `towerFloor` не ограничен сверху
  (бесконечная башня после 40-го яруса).
- `stop()` отменяет `rafId` и сбрасывает `active`, поэтому `onBattleEnd` не выстрелит дважды.

## Цикл (`loop`)

1. `dt` ограничен сверху 0.05 с, чтобы на подвисаниях юниты не телепортировались.
2. `dt *= speed` (1/2/3), при активном прицеливании ульта — жёсткое замедление `x0.18`;
   после союзной ульты 0.38 с реального времени идёт slow-mo `x0.5` (`this.slowmo`,
   тикает по `rawDt`, складывается с hitstop, но не со speed).
3. `hitstop` (микро-пауза на сильных ударах) обнуляет `dt`, но не `rawDt` — анимации вспышек
   продолжают играть.
4. `updateCombat(dt, rawDt)` — только если не `paused` и вкладка не скрыта (`document.hidden`).
5. `render(elapsed)` и `pushHud(false)` — не чаще, чем раз в 55 мс.

Разделение `dt`/`rawDt` важно: визуальные затухания (вспышка удара, подлёт от удара, отскок
трупа) идут по `rawDt`, а игровое время (таймер, кулдауны, урон по времени) — по `dt`.

## Тик боя (`updateCombat`)

Порядок фаз фиксирован:

1. **Таймер** — `timer` уменьшается на `dt`; при нуле бой завершается.
2. **Залп** (`volley`) — разовый эффект на 87-й секунде.
3. **Горение** (`burns`) — тики боя Алисы, `atk * 0.58` раз в секунду.
4. **Кулдауны заклинания/вдохновения**.
5. **Обход всех юнитов** (по порядку в `units`):
   - мёртвые: только анимация падения;
   - воскрешение (Бессмертие): таймер, затем восстановление `40% + 6% * itemTier` HP и щит 20%;
   - таймеры баффов (`atkBuff`, `spdBuff`, `immortal`), предмет Афина (щит раз в 12 с);
   - подброс/прыжок по `z`/`vz` (гравитация 640);
   - оглушение и полимофроза — юнит пропускает ход;
   - **босс**: копит ярость `+11/с`, на 100 начинает каст на 3 с, затем `onBossCastImpact`;
   - авто-ульт: `energy >= 100` и разрешено политикой (свой — только при `autoUlt`);
   - асассин — один раз за бой прыгает в тыл;
   - скилл-кулдаун `5.4 + rand(1.5)`, затем `castAutoSkill`;
   - выбор цели (`getPriorityTarget` или ближайший), поворот `facing`;
   - вне радиуса — движение к цели (`spd * dt`), внутри — атака по `atkCd`.
6. Проверка исхода боя (`checkTrialOutcome` для испытаний, иначе по живым юнитам).

## Урон (`applyDamage`)

Единая точка нанесения урона. Учитывает: защиту (`def`), щиты, порог бессмертия (`immortality`),
пассивку Аргуса, вампиризм, всплывающие цифры и статистику (`dmgDealt`, `dmgTaken`, `kills`).
Прямые изменения `hp` в обход `applyDamage` меняют баланс — не добавлять.

Крит и ульта оставляют визуальный след в обоих рендерах: в `addFloat` передаётся
`crit` (`FloatText.crit` → `RenderFloat.crit`), число вспрыгивает крупнее (×1.14 в 2D,
×1.16 в 3D) и поднимается выше; на попадании крита/ульты ставится короткое `ring` 46/66
нормированных единиц (0.26 с, янтарный/золотой) — вспышка читается без цифр. 3D-полоса ОЗ
получила голубую надстройку щита (`barShield`, ширина — доля щита от `maxHp`), как в 2D.

## Энергия и ультимейты

- `energy` растёт от нанесённого и полученного урона с коэффициентом `energyRate`.
- `triggerUlt(uid, target)` — ручной/прицельный запуск; `null` — авто-каст.
- Дальность ульта задаётся `cfg.ultR` и типом `cfg.ultType` (`aoe` | `line`).
- При касте движок ставит `ultCutIn` — кат-ин с портретом и названием ульта.
- «Идеальная ульта» (`isPerfectUltWindow` в `combatRules.ts`): цель ниже 30% ОЗ или босс в
  телеграфе (`bossCasting > 0`) → `ultBonus = 1.3`, `ultCutIn.perfect = true`, бейдж в кат-ине.
  Бонус применяется в `applyDamage` только к урону ультимейта союзника и сбрасывается в конце
  `triggerUlt`.
- При союзной ульте движок на 0.62 с отдаёт в снимок `cine: {nx, ny, team, p}` — 3D-камера
  делает наезд (punch-in) с лёгким сужением FOV; после `p = 1` возвращается в `CAM_POS`/`CAM_LOOK`.
- В `CombatView` на каждый `ultCutIn.seq` монтируется оверлей `.ult-cine-flash` + полосы
  `.ult-cine-bar`/`.ult-cine-bar-b` (0.62 с, в такт наезду), при `lite` не рендерится.

## Связки (комбо)

`COMBO_PAIRS` в `data.ts` — пары `from → to`. Логика:

1. Когда `from` применяет свой ультимейт, движок ставит метку на цели и включает окно связки.
2. Если за это окно `to` кастует ультимейт, срабатывает `extraLink` + `comboBanner`.
3. Эффект каждой связки в `handleComboSpecial` определяется не индексом пары, а `u.id`
   кастующего (`estes`, `eudora`, `balmond`, `alice`, `miya`, ...). Спецэффект работает для
   союзного `extraLink` (кампания) и для обеих сторон в матчах лиги; при добавлении новой
   пары нужно дописать ветку по `u.id` в `handleComboSpecial`.

События (`events.combo`) аккумулируются и уходят в `BattleResultData.events`.

## Режимы

| Режим | Флаг в конфиге | Награды |
|---|---|---|
| Кампания | — | `getStageRewards(stage)` (0.065 / 0.010 от силы этапа), сундук каждые 4 стадии |
| Кампания: героик / кошмар | `difficulty: 'hard' \| 'night'` | золото/алмазы ×1.5 / ×2, GP ×2 / ×3, сундук за первую победу |
| Элита | `eliteStage` | `getEliteRewards` (враги +5 уровней, первое прохождение — осколки/алмазы/×2 золота) |
| Тренировка | `training` | без наград |
| Испытания | `trial` / `trialHeroId` | без наград, особая логика победы |
| Башня | `towerFloor` | из `getTowerFloorDef`; после 40-го яруса — бесконечное восхождение |
| Башня фракции | `factionTower` | из `getFactionTowerFloorDef`, +осколки |
| Мировой босс | `worldBoss` | по нанесённому урону (кап 2500 золота); 3 фазы по 70k/150k/230k: наёмники, щит 26k, атака ×1.28 |
| Лабиринт | `labyrinthRoom` | из `getLabyrinthRoomDef`, сохраняет HP отряда |
| Лига | `leagueMatch` | без прямых наград, влияет на прогресс лиги |

## Сложность кампании и бесконечная башня

### Сложность кампании (`difficulty`)

`config.difficulty?: 'hard' | 'night'` включает героическую/кошмарную версию текущего этапа
кампании (`this.difficulty`, иначе `null`). В `start` для сложности:

- заголовок `Героическая/Кошмарная · <этап>` и уведомление о множителе силы;
- `runStage = min(MAX_CAMPAIGN_STAGE, this.prog.stage)`;
- залп (`volley`) этапа 2 и бонус «Развилки» этапа 4 **не** применяются — условия `this.difficulty`
  исключают их наравне с элитой и режимами.

Спавн врагов (`spawnTeams`) для кампании:

```
enLvl    = getStageEnemyLevel(stageNum) + (difficulty ? getDifficultyEnemyLevelBonus(difficulty) : 0)
diffMult = difficulty ? CAMPAIGN_DIFFICULTY_MULT[difficulty] : 1
applyDiffMult(u): maxHp *= diffMult; hp = min(maxHp, hp * diffMult); atk *= diffMult; def *= diffMult
```

`getDifficultyEnemyLevelBonus`: героик +2, кошмар +4. Уровень поднимает статы в `createUnit`
линейно (`1 + (уровень − 1) · 0.14`), затем `applyDiffMult` умножает `maxHp/hp/atk/def` на
`1.25` (героик) или `1.5` (кошмар). Множитель применяется к обычным врагам, боссу и крыльям
(крылья создаются уровнем `enLvl − 2`, затем тоже множатся). Превью подготовки считает
`enemyPower = round(getStageEnemyPower · CAMPAIGN_DIFFICULTY_MULT)` и уровень с прибавкой.

В `finishBattle` ветка `diff` идёт первой (раньше элиты и остальных режимов):

- золото/алмазы — `getStageDifficultyRewards(stage, diff)` (база ×1.5 / ×2);
- `scrollsEarned = win && stage % 4 === 0 ? 1 : 0`;
- при победе и отсутствии этапа в `hardCleared`/`nightCleared` — сундук первой победы
  `getDifficultyFirstClearReward`: алмазы `30 + 10·глава` (героик) / `60 + 10·глава` (кошмар),
  осколки 3 / 5 героя `SEASON_LEGEND_IDS[(stage − 1) % 11]` в `shardsEarned`;
- в `BattleResultData` уходит `difficulty`.

Пост-обработку делает `App.tsx`: при победе добавляет этап в `hardCleared`/`nightCleared`
(если первый раз), зачисляет золото/алмазы/осколки, начисляет GP через
`getBaseGpForEvent('campaign', { stage, difficulty })` (10 + 2·этап, ×2 героик / ×3 кошмар) и
двигает миссию `hard_clear`. Открытие: героик — этап обычной кампании пройден
(`stage < prog.stage`), кошмар — этап есть в `hardCleared`.

### Бесконечная башня (`towerFloor`)

`config.towerFloor` — номер яруса Башни Зари; верхнего капа нет (`TOWER_MAX_FLOOR = 40`
остаётся только границей «классических» 40 ярусов). `getTowerFloorDef(f)` работает для любого
`f ≥ 1`: сила `round(8900 · growth^(f − 1) · (f % 5 === 0 ? 1.03 : 1))`
(`growth = (79500 / 8900)^(1/39) ≈ 1.0577524228`), уровень врагов
`max(2, round(1 + 0.72·f))`, босс — каждый 5-й ярус. В `spawnTeams` ростер берётся из
`towerDef` (у босса — все юниты, иначе `slice(0, count)`), юниты создаются с уровнем
`towerDef.enemyLevel` и тиром `min(4, 1 + floor(floor / 10))`; боссу дополнительно
`hp × 1.55` (формат 5) / `× 1.15`, `atk × 0.88`, `bossRage = 55`.

В `finishBattle` ветка `towerFloor` переопределяет награды из `getTowerFloorDef`:
`goldReward = round(power·0.065)`, `diamondReward = round(power·0.01)`,
`scrollReward` (босс < 20 — 1, босс ≥ 20 — 2, обычный ярус, кратный 3 — 1, иначе 0).
`BattleResultData` содержит `towerFloor`. Рекорд высоты и награда за него
(`prog.towerBest`, `getTowerRecordReward`) живут вне движка — в `App.tsx`: при победе, если
`towerFloor > prev.towerBest`, рекорд обновляется, начисляются золото
`round(power·0.03)` и осколки `min(10, 1 + floor(floor / 10))` героя
`SEASON_LEGEND_IDS[floor(floor / 5) % 11]`; GP за ярус начисляется отдельно через
`addSeasonGp('tower')` (8 + 0.6·floor, с учётом бонуса дня и дневного капа).
`normalizeProgress` не клампит `towerFloor` сверху.

## HUD

`pushHud(force)` собирает `CombatHudSnapshot`: таймер, кристаллы, босс, карточки юнитов,
связки, кат-ины, кулдаун заклинания. React-компонент `CombatView` — чистый рендерер снапшота,
он не должен читать состояние движка напрямую.

Рекомендация по производительности: `prog.lite = true` отключает пыль и часть VFX.

## Арт и звук

- `ArtStore` (`art.ts`) — кэш спрайтов/портретов/фонов; `tokenCache` в движке хранит пререндер
  юнита (лицо + плитка) для дешёвой отрисовки.
- `SFX` (`audio.ts`) — синтез на WebAudio, без файлов; глобальный `muted` берётся из прогресса.
  Слоёные звуки боя: `impact` (шум-«тело» + падающий синус + щелчок, с детюном 0.92–1.08),
  `clang` (то же + металлические призвуки 1180/1790/2630 Гц — крит), `shoot` (выстрел).
  Попадание зовёт `impact|clang` из `applyDamage` (не DoT, не по себе), троттлинг 38 мс —
  чтобы группа из 4 бойцов в один такт не сливалась в треск. Помощники: `noise()`, `burst()`, `tone()`.

## Как отлаживать

- Логика завязана на состояние `units`; удобнее всего временно включить `speed = 3` и `autoUlt`.
- Тайминг боя — `timer` (90 с по умолчанию), `duration` — для UI-прогресса.

### Тап-прерывание замаха босса

Замах Стражa (`bossCasting > 0`, id `guardian`) сбивается не только станом, но и **тапом по боссу**:
`handleCanvasPointerDown` проверяет `canTapInterrupt(u)` (`combatRules.ts`: босс, жив, в замахе,
id === 'guardian'); радиус тапа по такому боссу `BOSS_TAP_RADIUS = 68 px` вместо обычных 48 px.
Успешный тап (`tapInterrupt` в `engine.ts`): `bossCasting = 0`, `bossRage = 0`,
`stunTimer = max(stunTimer, BOSS_TAP_STUN = 2.4)`, `interrupts++`, флоат «ПРЕРВАНО!», ring-VFX,
`notice('Замах прерван тапом')`. Тап по боссу в замахе не меняет `focus`.

Волна (`tide`) и затмение (`owl`) тапом **не** сбиваются — их снимают щитом; 2D-подсказка
«ПРЕРВИ!» рисуется над Стражем в `engine.ts` (прогресс-дуга), 3D-телеграф — в `arena3d.ts`.
Полоска-подсказка HUD: «Замах X с · Тапни босса или оглуши». Проверка: `tests/combat.test.ts`
(«тап-прерывание замаха босса…»).
