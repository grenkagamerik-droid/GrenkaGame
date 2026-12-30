// 5.6 «Что нового»: запасная копия списка изменений (на случай, если свежий SW
// не ответил по MessageChannel). Версия должна совпадать с CACHE_VERSION в public/sw.js —
// это проверяет tests/changelog.test.ts.

export interface Release {
  version: string;
  title: string;
  items: string[];
}

export const FALLBACK_RELEASE: Release = {
  version: 'grenka-v8',
  title: 'Обновление игры',
  items: [
    'Бои стали честнее: Прилив бьёт по зафиксированной колонке, а Кару Стража можно прервать кнопкой или тапом по боссу',
    'Ультимейты: единый ввод с буфером 240 мс, подсказки связки, луча и усиленного удара, без двойного списания энергии',
    'Мобильный HUD: зоны нажатия от 44 px, читаемые подписи, фактическая скорость ×1/×2/×4 и запас места под полосу босса',
    'Звук разделён на эффекты и музыку, на паузе аудио не планируется, а качество графики адаптируется без рывков',
    'Расстановка отряда теперь передаётся в бой, а советы после поражения точнее объясняют механику боссов',
  ],
};

/** Приводит ответ service worker к Release или возвращает null, если это не он. */
export function parseRelease(raw: unknown): Release | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.version !== 'string' || !r.version) return null;
  if (!Array.isArray(r.items)) return null;
  const items = r.items.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
  if (items.length === 0) return null;
  return {
    version: r.version,
    title: typeof r.title === 'string' && r.title.trim() ? r.title : 'Обновление игры',
    items: items.slice(0, 8),
  };
}
