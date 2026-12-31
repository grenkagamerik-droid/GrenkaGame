// 5.6 «Что нового»: запасная копия списка изменений (на случай, если свежий SW
// не ответил по MessageChannel). Версия должна совпадать с CACHE_VERSION в public/sw.js —
// это проверяет tests/changelog.test.ts.

export interface Release {
  version: string;
  title: string;
  items: string[];
}

export const FALLBACK_RELEASE: Release = {
  version: 'grenka-v12',
  title: 'Обновление игры',
  items: [
    'Бой: скелетные чиби-герои — покадровые позы вместо плоских картинок: бег, атаки, касты, смерти',
    'Костюмы и лица: плащи, капюшоны, маски, убор фракций и уникальные причёски у всех 21 героя',
    'Движение: выразительные глаза и эмоции по состояниям, шлейфы оружия, развевающиеся плащи и шарфы',
    'Надёжность: анимация детерминирована и отключается в reduced-motion; фолбэк для старых браузеров',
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
