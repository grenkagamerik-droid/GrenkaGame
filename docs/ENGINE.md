# Боевой движок Астреи (Blood/WASM)

Актуально на 2026-12-30. Бой оболочки полностью идёт в Blood/WASM-арене
`/root/blood/apps/bloodify-arena`, встроенной в `public/blood-battle.html`.
Прежний TS/Canvas-движок `CombatEngine` (и его 3D-слой) архивирован в
[`archive/legacy-engine/`](../archive/legacy-engine/README.md) и в сборку не входит.

## Схема

```
src/App.tsx                 состояние прогресса, запуск боя, награды/прогресс
  └─ CombatView.tsx         fixed-оверлей на телефонную колонку + <iframe blood-battle.html>
       ├─ postMessage       arena:ready → arena:start {cfg} → arena:started
       │                    → arena:settings {auto,speed}
       │                    → arena:pause / arena:resume (обучение держит бой)
       │                    → arena:end {raw} | arena:quit
       └─ src/game/bloodBridge.ts
            buildBloodStartCfg(BattleStartConfig) → BloodStartCfg
            buildBattleResult(BattleStartConfig, raw) → BattleResultData + награды
public/blood-battle.html    СГЕНЕРИРОВАННЫЙ файл (не править руками)
public/blood-art/<hash>/    версионированный арт боя (heroes/portraits/heroes_hd), грузится лениво
src/game/types.ts           BattleStartConfig, BattleResultData, GameProgress и др.
```

Исходники Blood-боя (`/root/blood/apps/bloodify-arena`):

- `model.blood` — 21 герой, боссы, структуры состояния, `new_game`.
- `sim.blood` — старт боя, урон, статусы, заклинания, фазы мирового босса, снапшот
  (52 float на юнита: в конце добавлены `dmg_dealt`, `heal_done`, `kills`, `dmg_taken`).
- `skills.blood` — авто-скиллы, ульты, связки, луч Брамор→Мирель.
- `update.blood` — шаг 60 Гц: движение, атаки, снаряды, статусы, телеграфы боссов, исход.
- `audio.blood` — процедурная музыка/SFX (стримятся в WebAudio).
- `main.blood` — wasm-ABI `arena_*`, zero-import модуль (~67 КБ).
- `bloodify_arena_tests.blood` — тесты детерминизма, урона, ультов, связок, заклинаний,
  боссов, фаз мирового босса и снапшота.
- `web/src/host_core.js` + `host_render.js` → `host.js` — тонкий браузерный хост:
  читает снапшот, рисует Canvas2D, проигрывает звук, передаёт ввод.
- `web/src/bridge.js` — мост iframe для оболочки (прячет меню/результат, стартует
  бой с точным сидом, шлёт `arena:end`, обрабатывает паузу и настройки HUD).
- `web/build.mjs` — собирает self-contained `web/index.html` (арт инлайнится)
  и лёгкий `web/battle.html` для iframe: в нём арт вынесен в контент-хэшированный
  каталог `blood-art/<hash>/{heroes,portraits,heroes_hd}/` и подгружается
  рендером по требованию. `scripts/sync-blood.sh` копирует `battle.html` и
  `blood-art/<hash>/` в `public/` оболочки.

## wasm-ABI

`arena_init/free/menu/start(squad_bits, spell, mode, difficulty, stage, seed)`,
`arena_input_ult(idx)`, `arena_cast_spell()`, `arena_tap_unit(idx)`,
`arena_set_auto(v)`, `arena_set_master(v)`, `arena_step(dt)`, `arena_snapshot(h, ptr, len)`,
`arena_audio(h, ptr, len, frames, sr)`, `root(flag)`. Модуль не имеет импортов.

## Маппинг режимов (`bloodBridge.ts`)

- Кампания: mode 0, stage = `prog.stage` (1..24), difficulty 0/1/2.
- Элита: mode 1; легенды/мировые боссы: mode 2..4; башня/фракции/лабиринт:
  stage по ярусу/этажу/залу + difficulty по глубине; лига: mode 0/1, stage
  `6 + floor(prog.stage/2)`, difficulty 1; испытания: mode 2 / 0 / 4; тренировка:
  stage = `prog.stage`.
- Состав: squad ids → индексы `PLAYABLE_IDS` (до 5), заклинание:
  `aegis=0, inspire=1, execute=2, purify=3`.
- Сид: `replay.seed ?? config.seed ?? случайный`; `auto` из `prog.auto`,
  скорость 1/2/4 из `prog.speedMode`/`prog.fast`, звук из `prog.muted`.
- Результат: `raw.win`, статистика союзников/врагов, `elapsed`, `stars` (только
  кампания, через `battleStars`), награды по режимам (золото/алмазы/свитки/осколки,
  first-clear сложностей/элиты/легенд). Применение прогресса — в `App.tsx`
  (`handleBattleEnd` → `applyBattleResult`).

## Оболочка и связь

- `CombatView` монтирует iframe `blood-battle.html`; после `arena:ready` шлёт
  `arena:start` с `BloodStartCfg`. `tutorialHold` шлёт `arena:pause`/`arena:resume`.
- Переключатели HUD Blood (Авто, ×1/×2/×4) шлют `arena:settings`, оболочка
  обновляет `prog.auto` / `prog.speedMode` / `prog.fast`.
- `arena:quit` (кнопка паузы/выхода или Escape) возвращает к расстановке.
- `arena:end` приходит через 650 мс после фазы 2/3 и несёт упакованный сырой
  результат; `buildBattleResult` считает звёзды и награды.

## Сборка и проверки Blood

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

После обновления `public/blood-battle.html` пересобрать `dist` (`npm run build`)
и передеплоить (`npm run deploy`).

## Проверки оболочки

```bash
npm run lint                 # tsc --noEmit (архив исключён)
npm test                     # node --test tests/*.test.ts
npm run build
node scripts/smoke-battle.mjs --dist=dist
node scripts/e2e-modes.mjs --dist=dist
node scripts/ui-audit.mjs --dist=dist
node scripts/visual-audit.mjs --dist=dist
```

## Архив старого движка

`archive/legacy-engine/` содержит прежний `CombatEngine` на Canvas 2D и
`arena3d.ts`/`arena3dVfx.ts` на three.js, а также их тесты. Он больше не
импортируется оболочкой; общие типы (`BattleStartConfig`) перенесены в
`src/game/types.ts`. Историческая документация прежнего движка доступна в
истории git (`git log -- docs/ENGINE.md`).
