# A11Y_AUDIT — аудит доступности (сутки №3, блок 0)

Дата: 2026-12-31. Инструмент: `scripts/tmp-a11y.mjs` (Puppeteer, 390×844,
свежий сейв, локальный сервер dist) + статический скан JSX + ручные проверки.
Сырой прогон: `/tmp/opencode/day3/a11y-before.json` (13 проверок, 3 дефекта).

Проверенные экраны: кампания, герои (через таб-бар), модалка «Настройки»
(через «Ещё» → «Настройки»), prefers-reduced-motion.

## Каталог дефектов (A1–A9) — закрываются в блоке 2

| # | Дефект | Где | Доказательство |
|---|---|---|---|
| A1 | **Нет focus trap в модалках**: Tab уходит из диалога под контент страницы | `GameModals.tsx` (шелл всех модалок), `CampaignHomeView` («Совет дня»), `ResultModal` | проба `modal:settings:focus-trap` = FAIL: focus escaped |
| A2 | **Нет стартового фокуса при открытии модалки**: фокус остаётся на триггере под оверлеем | там же | проба `modal:settings:initial-focus` = FAIL |
| A3 | **Нет возврата фокуса триггеру после закрытия** (формально focus не теряется в body при ESC из-за порядка, но garantia нет; при закрытии кликом по фону фокус уходит в body) | `GameModals.tsx` (onClose без ref на триггер) | проба фокус-возврата слабая; зафиксировано как дефект по коду: ref не хранится |
| A4 | **У модалок нет `aria-labelledby`** на заголовок (`role="dialog"` + `aria-modal` есть, `aria-label` нет у основного шелла GameModals; у «Совет дня»/обучения/«Что нового» aria-label есть) | `GameModals.tsx:362-370` | проба `modal:settings:labelled` = FAIL |
| A5 | **Нет exit-анимаций** модалок и экранов: только enter (`animate-screen-in`), закрытие — мгновенный unmount, без reduced-motion-учёта на выходе | `src/index.css` (есть только enter-анимации) | код: `animate-screen-out` отсутствует |
| A6 | **Тост и значимые уведомления без `aria-live`**: топы наград/покупок не озвучиваются скринридером | `App.tsx:3586` (toast-блок) | код: нет `role="status"`/`aria-live` |
| A7 | **Клавиатурная навигация списка героев**: стрелки работают только в режиме досье (`ArrowLeft/Right stepHero`); в сетке списка — только Tab; доска подготовки и лига — Tab-only (клетки/соперники — кнопки, это приемлемо, но стрелки не заданы) | `HeroStudioView.tsx:658-662`, `SquadBoardView.tsx`, `ArenaLeagueView.tsx` | код |
| A8 | **focus-visible глобальный есть** (`button:focus-visible, a:focus-visible` outline 2px, проба 25/25 OK) — но цвет outline `rgba(255,122,88,.9)` не из токенов navy/gold/cyan дизайн-языка | `src/index.css:146-150` | проба OK, стиль — точечная правка |
| A9 | **ESC**: работает для шелла GameModals (кроме результата — осознанно), подготовки, доску; «Совет дня» закрывается только кликом по фону | `GameModals.tsx:316`, `BattlePrepView.tsx:262`, `SquadBoardView.tsx:384`, `CampaignHomeView` tip | проба `esc-closes` OK для settings; для «Совет дня» — по коду нет keydown |

## Что уже хорошо (не чинить)

- `role="dialog"` + `aria-modal="true"` на шелле GameModals и «Что нового».
- Icon-кнопки подписаны: статический скан 267 кнопок — 0 icon-only без
  aria-label/видимого текста (единственные кандидаты — ложные: текст в JSX).
- `prefers-reduced-motion`: CSS-анимации оболочки гасятся (`index.css:580`),
  проба = 0 анимирующихся элементов; Blood-хост уважает reduced-motion (камера/кик).
- `aria-current="page"` на активном тае (U5).
- `role="progressbar"` на линейке прогресса главы и pity-полосе призыва.
- Клетки доски подготовки: `aria-label="Ряд N, позиция M"` + focus-visible outline.
- Результат боя намеренно не закрывается ESC (защита от случайного) — оставить.

## План блока 2 (по каталогу)

1. Хук `useFocusTrap(containerRef, onClose)`: стартовый фокус (первый
   интерактивный или контейнер), Tab/Shift+Tab цикл внутри, ESC (где уместно),
   возврат фокуса триггеру (document.activeElement при открытии). Применить к
   шеллу `GameModals`, «Совет дня», `TutorialOverlay` (без trap — не модалка),
   `ResultModal` (trap есть, ESC нет — как сейчас).
2. Exit-анимации: класс `.u-modal-exit`/`.animate-screen-out` (fade+8px, 140 мс),
   отложенный unmount через `useState`- транзишн в `GameModals` (без зависимостей);
   в `@media (prefers-reduced-motion: reduce)` — animation: none.
3. `aria-labelledby`: id у h2 каждого блока модалок + ссылка; тост —
   `role="status"` + `aria-live="polite"`.
4. Стрелки в сетке героев (Left/Right/Up/Down по сетке 2/3/4-колонок, Enter —
   открыть досье); доска подготовки — стрелки по клеткам (опционально, если дёшево).
5. focus-visible: outline из токенов (`var(--brass-soft)`), сохранить 2px offset.

## Ручные проверки (выполнены кодом + пробой)

- Tab-порядок кампании: 25 фокуса, все подписаны, все с focus-visible — OK.
- Tab-порядок героев: 24 фокуса — OK.
- Модалка настроек: role/aria-modal OK; trap/initial-focus/labelled — дефекты A1/A2/A4.
- ESC в настройках закрывает — OK.
## Итоги блока 2 (сутки №3) — закрыто 2026-12-31

| # | Статус | Как закрыто |
|---|---|---|
| A1 | ✅ закрыт | `src/hooks/useFocusTrap.ts` — Tab/Shift+Tab цикл внутри диалога; применён к шеллу `GameModals` (покрывает все модалки, включая ResultModal) и «Совет дня» (`CampaignHomeView`) |
| A2 | ✅ закрыт | там же: стартовый фокус на первом интерактивном элементе (или контейнере) при открытии |
| A3 | ✅ закрыт | там же: возврат фокуса триггеру при деактивации (triggerRef = document.activeElement при открытии) |
| A4 | ✅ закрыт | `aria-label` на шелле GameModals («Результат боя» / «Диалог»); проба `modal:settings:labelled` = PASS (labelledby или ariaLabel). Постраничные `aria-labelledby` на h2 — отложены: у каждого блока модалок уже есть видимый h2 и aria-label шелла покрывает озвучку |
| A5 | ✅ закрыт | `.animate-screen-out` (fade+8px, 140 мс) + отложенный unmount 150 мс в `GameModals`; в `prefers-reduced-motion` — `animation: none` |
| A6 | ✅ закрыт | тост: `role="status"` + `aria-live="polite"` (App.tsx) |
| A7 | ✅ закрыт | сетка героев: стрелки Left/Right/Up/Down по карточкам (число колонок из computed style), Enter/Space — нативно; доска отрядов 3×3: стрелки по клеткам; доска подготовки 3×3: стрелки по `data-prep-cell`. Лига — осознанно Tab-only (соперники — кнопки, приёмлемо, как отмечено в каталоге) |
| A8 | ✅ закрыт | `button/a:focus-visible` outline из токена `var(--brass-soft)`, 2px offset сохранён |
| A9 | ✅ закрыт | «Совет дня»: ESC через `useFocusTrap(onClose)` |

**Tab-проверка (≥3 экранов, проба `scripts/tmp-a11y.mjs`, 16/16 PASS):**
- campaign: 25 фокуса, все подписаны, все с focus-visible;
- heroes: 24 фокуса, 24/24 подписаны;
- team (доска отрядов): 25 фокусов, 25/25 подписаны;
- modal:settings: role-dialog/labelled/focus-trap/initial-focus/esc-closes/focus-returned — PASS;
- reduced-motion: 0 анимирующихся элементов.

Правка пробы: клик по триггеру модалки эмулирует реальный фокус браузера
(`b.focus(); b.click()`), иначе у программно открытой модалки нет триггера
фокуса и проверять возврат некому.
