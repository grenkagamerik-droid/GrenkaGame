// 5.6 «Что нового»: запасная копия списка изменений (на случай, если свежий SW
// не ответил по MessageChannel). Версия должна совпадать с CACHE_VERSION в public/sw.js —
// это проверяет tests/changelog.test.ts.

export interface Release {
  version: string;
  title: string;
  items: string[];
}

export const FALLBACK_RELEASE: Release = {
  version: 'grenka-v9',
  title: 'Обновление игры',
  items: [
    'Разбор боя: после сражения — рейтинг S/A/B/C, награды, причина поражения и точный совет по механике',
    'Детерминированный повтор боя: ввод записывается, бой можно воспроизвести кадр в кадр — баланс проверяется числами',
    'Боссы-легенды и испытания получили собственные режимы боя с особыми условиями победы',
    'Башня Зари и Лабиринт сражаются своим ростером этажа, а не волнами кампании',
    'Лига ИИ: драфт противника и бой на уровне соперника, как в классике',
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
