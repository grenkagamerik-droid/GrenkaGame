# Астрея — тактический автобаттлер 2.5D

Браузерный тактический автобаттлер в духе жанра: 21 герой, связки ультимейтов, кампания,
башня, башни фракций, лабиринт, Лига соперников, кубок 3×3, маркет и ежедневные квесты.
Чистый клиент — без бэкенда, прогресс хранится в `localStorage` (сейвы прошлых версий
мигрируют при загрузке).

## Стек

- **React 19** + **TypeScript 7** (`tsc --noEmit` как линтер типов)
- **Vite 8** (rolldown) + **Tailwind CSS 4** через `@tailwindcss/vite`
- **lucide-react** для иконок, **motion** для анимаций
- Бой — **Blood/WASM** (`/root/blood/apps/bloodify-arena`) в iframe
  `public/blood-battle.html`, оболочка общается с ним через `postMessage`
  (`src/game/bloodBridge.ts`, `src/components/CombatView.tsx`)
- Интерфейс — **только телефон, портрет**: на широких окнах игра остаётся
  центрированной колонкой 430 px, десктопные брейкпоинты отключены в `src/index.css`

Подробный статус интеграции, команды сборки Blood и заметки для продолжения —
в [`docs/HANDOFF.md`](docs/HANDOFF.md).

## Запуск

```bash
npm install
npm run dev      # http://localhost:3000
npm run lint     # проверка типов
npm run build    # dist/
npm run preview  # предпросмотр собранной версии
```

## Структура

```
src/
  main.tsx              bootstrap
  App.tsx               роутинг по HubScreen + всё состояние прогресса (сейв, экраны, модалки)
  game/
    types.ts            все типы: юниты, прогресс, снапшоты HUD, результаты боя
    data.ts             контент и правила: герои, предметы, комбо, башни, боссы, лига,
                        маркет, квесты, сейв/бэкапы, нормализация прогресса
    bloodBridge.ts      мост оболочки и Blood/WASM: конфиг боя и разбор результата/наград
    engine.ts           legacy TS-движок (типы/константы; бой теперь в Blood/WASM)
    art.ts              ArtStore — спрайты/портреты/фоны, кэш и предзагрузка
    audio.ts            SFX на WebAudio (без файлов, синтез)
  components/
    CampaignHomeView    карта кампании (сценический хаб)
    CityHubView         панорама города
    SuburbHubView       пригород → выбор режимов
    HeroStudioView      список героев + карточка героя (прокачка, звёзды, шарды)
    SummonTempleView    призыв (баннеры, pity, клятва UR)
    SquadBoardView      расстановка строя 3×3 (3/5 героев)
    BattlePrepView      подготовка к бою (угрозы, план, порядок)
    CombatView          iframe боя Blood/WASM + мост postMessage
    ArenaLeagueView     Лига, кубок, башни, испытания, босс
    RelicForgeView      кузница реликвий
    ProfileQuestsModals профиль, квесты, достижения, галерея
    GameModals          модалки: маркет, настройки, импорт/экспорт сейва, бэкапы
```

## Ассеты и 3D: Bob (движок для агентов)

[**Bndrwe/bob**](https://github.com/Bndrwe/bob) — 3D-моделирование, свет и фотореалистичный
рендер одним статическим бинарником (≈1,1 МБ, без зависимостей, MIT, Linux x86-64).
Сделан под AI-агентов: агент пишет короткий скрипт на языке Bob-Pipe (`.pipe`), а Bob
возвращает по каждой детали компактные проверки (`watertight`, `genus`, объём, bbox,
«детали почти соприкасаются») — можно чинить модель без Blender и без картинки.
Версия на момент проверки — **0.1.9**, установлен в `/root/tools/bob/bob` (хэш сверен с
`SHA256SUMS`); работает на нашем VPS нативно.

Зачем нам: генерировать собственные GLB-модели (герои/предметы/декор арены), рендеры-иконки
и анимации (PNG/GIF/Y4M) без художника и без платных ассетов; экспорт GLB открывается в
Blender и грузится в three.js (наш стек) или конвертируется в PNG-спрайты для 2D-боя.

```bash
# установка (Linux/macOS; на VPS уже стоит в /root/tools/bob/bob)
curl -fsSL https://raw.githubusercontent.com/bndrwe/bob/main/tools/install.sh | sh
# или вручную: бинарник + SHA256SUMS из https://github.com/bndrwe/bob/releases/latest

bob spec                 # язык целиком (~1300 токенов); bob spec materials|scene|anim|cli|all
bob eval --json f.pipe   # собрать и получить проверки деталей в JSON
bob eval --preview --render f.png f.pipe     # быстрый предпросмотр (400px, 8 spp)
bob eval --out f.glb --render f.png f.pipe   # финальный рендер + GLB (STL/OBJ — так же)
bob eval --scene --out scene.glb f.pipe      # все детали, а не только последнюю
bob eval --render clip.gif --frames 48 --fps 24 f.pipe   # анимация: t и frame в скрипте
```

Скрипт — это пайплайн: `plate = box(4, 2, 0.4) | bevel("top_rim", 0.3, segs=6) | cut(cyl(0.5, 0.6))
| mat("steel")`, дальше `light(...)`, `camera(...)`, `render(size=(1280, 720), spp=64)`.
Фигуры (box/cyl/cone/sphere/torus/pipe/revolve/extrude2d/tube/sweep/gear/thread/terrain/text3d)
принимают `at=`, `z0=`, `rot=`; операции (`move/rot/scale/bevel/fillet/cut/add/shell/subsurf/
smooth/deform/inst/mat/...`) — через `|`. Экспорт: GLB (PBR, свет, камера), STL, OBJ; рендер —
CPU path tracer с HDRI/небом, DOF, bloom, AgX/ACES, `render(transparent=true)` для RGBA.

Грабли, проверенные на 0.1.9:
- режимы `bevel` пишутся строкой: `bevel("top_rim", 0.02, segs=3)` — без кавычек синтаксическая ошибка;
- `at=` работает у фигур, но не у операций пайплайна — после `|` используй `move(x, y, z)`;
- рендер на CPU медленный: 640×640 при 48 spp ≈ 20 с на 4 vCPU (сборка модели — миллисекунды);
  для превью — `--preview`, финал — по необходимости;
- цвета линейные (как в glTF); предупреждение `parts "a" and "b" almost touch` — детали не
  соединены, добавь `add()` или сдвинь, иначе это не одна твёрдая деталь;
- скрипты Sculta-Pipe совместимы (652/719), но нет `nurbs/unwrap/remesh/decimate/bisect/group/pivot`;
- денойзер простой; тяжёлые кадры лучше добивать в Blender, если он есть.

## Сохранение

- Ключ сейва: `astraea_save_v1`, бэкапы: `astraea_backups_v1` (ключи прошлых версий читаются
  один раз через `configureStorageKeys` и переносятся в актуальные).
- `loadProgress()` обязательно прогоняет данные через `normalizeProgress()` — новые поля
  прогресса должны иметь дефолт там, иначе старые сейвы их потеряют.
- `createSaveBackup()` хранит до 4 авто-бэкапов; `validateImportedProgress()` — строгая
  валидация импортируемого JSON.

## Документация движка

См. [`docs/ENGINE.md`](docs/ENGINE.md).

Спрайты героев (конвейер генерации, вырезка хромакея, подключение в бою) —
[`docs/SPRITES.md`](docs/SPRITES.md).

## Деплой

Живая версия: **https://grenkagamerik-droid.github.io/GrenkaGame/**

GitHub Pages, ветка `gh-pages` (собирается из `dist/`).

```bash
npm run deploy   # GH_PAGES=true vite build + публикация dist/ в gh-pages
```

`vite.config.ts` выставляет `base: '/GrenkaGame/'` только при `GH_PAGES=true`, поэтому локальный
dev остаётся на `/`. Все рантайм-ассеты берутся через `import.meta.env.BASE_URL` — не хардкодить
абсолютные пути вида `/assets/...`, иначе они сломаются в подпапке Pages.
