# Земли Рассвета — тактический автобаттлер 2.5D

Браузерный тактический автобаттлер в духе MLBB: 21 герой, связки ультимейтов, кампания,
башня, башни фракций, лабиринт, Лига соперников, кубок 3×3, маркет и ежедневные квесты.
Чистый клиент — без бэкенда, прогресс хранится в `localStorage`.

## Стек

- **React 19** + **TypeScript 7** (`tsc --noEmit` как линтер типов)
- **Vite 8** (rolldown) + **Tailwind CSS 4** через `@tailwindcss/vite`
- **lucide-react** для иконок, **motion** для анимаций
- Рендер боя — нативный **Canvas 2D** (`src/game/engine.ts`), без игровых движков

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
    engine.ts           боевой движок: тики, ИИ, скиллы, ульты, комбо, VFX, HUD-снапшоты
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
    CombatView          канвас боя + HUD
    ArenaLeagueView     Лига, кубок, башни, испытания, босс
    RelicForgeView      кузница реликвий
    ProfileQuestsModals профиль, квесты, достижения, галерея
    GameModals          модалки: маркет, настройки, импорт/экспорт сейва, бэкапы
```

## Сохранение

- Ключ сейва: `mlbb_mla_25d_save_v2`, бэкапы: `mlbb_mla_25d_backups_v1`.
- `loadProgress()` обязательно прогоняет данные через `normalizeProgress()` — новые поля
  прогресса должны иметь дефолт там, иначе старые сейвы их потеряют.
- `createSaveBackup()` хранит до 4 авто-бэкапов; `validateImportedProgress()` — строгая
  валидация импортируемого JSON.

## Документация движка

См. [`docs/ENGINE.md`](docs/ENGINE.md).

## Деплой

Живая версия: **https://grenkagamerik-droid.github.io/GrenkaGame/**

GitHub Pages, ветка `gh-pages` (собирается из `dist/`).

```bash
npm run deploy   # GH_PAGES=true vite build + публикация dist/ в gh-pages
```

`vite.config.ts` выставляет `base: '/GrenkaGame/'` только при `GH_PAGES=true`, поэтому локальный
dev остаётся на `/`. Все рантайм-ассеты берутся через `import.meta.env.BASE_URL` — не хардкодить
абсолютные пути вида `/assets/...`, иначе они сломаются в подпапке Pages.
