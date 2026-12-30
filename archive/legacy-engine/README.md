# Архив: legacy TS/Canvas-движок боя

Здесь лежит прежний боевой движок оболочки (`engine.ts` — `CombatEngine`,
`arena3d.ts` / `arena3dVfx.ts` — 3D-слой на three.js) и его тесты
(`engine-seed.test.ts`, `renderstate.test.ts`).

С 2026-12-30 бой идёт в Blood/WASM-арене (`/root/blood/apps/bloodify-arena`,
встроена в `public/blood-battle.html`), см. [`docs/ENGINE.md`](../../docs/ENGINE.md)
и [`docs/HANDOFF.md`](../../docs/HANDOFF.md). Файлы сюда перенесены, чтобы
мёртвый код не попадал в сборку и типизацию; `tsconfig.json` исключает
каталог `archive`, а `npm test` запускает только `tests/*.test.ts`.

Относительные импорты в архиве поправлены на `../../src/game/*`, поэтому код
остаётся читаемым историческим источником. Чтобы прогнать архивные тесты:

```bash
node --experimental-strip-types --test archive/legacy-engine/*.test.ts
```

Общие типы (`BattleStartConfig`) вынесены в `src/game/types.ts` и используются
мостом `src/game/bloodBridge.ts`.
