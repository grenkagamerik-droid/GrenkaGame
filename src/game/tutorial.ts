// 5.1 Онбординг: тексты шагов живут отдельно от разметки, чтобы их можно было
// проверять юнит-тестом без React/JSX.
export const TUTORIAL_TOTAL = 4;

export type TutorialIcon = 'map' | 'swords' | 'hero' | 'sparkles';

export interface TutorialTip {
  icon: TutorialIcon;
  title: string;
  text: string;
  cta: string;
}

export const TUTORIAL_TIPS: TutorialTip[] = [
  {
    icon: 'map',
    title: 'Карта кампании',
    text: 'Нажми «Старт», чтобы пройти этап. За победу дают золото, алмазы и опыт героям, а за 4 чистых боя — сундук главы.',
    cta: 'Дальше',
  },
  {
    icon: 'swords',
    title: 'Бой',
    text: 'Ульта копится от ударов. Когда портрет героя внизу загорится золотой рамкой, тапни по нему — ульта ударит по цели. Во время заряда босса тапни по нему или по кнопке «ПРЕРВАТЬ».',
    cta: 'Дальше',
  },
  {
    icon: 'hero',
    title: 'Герои',
    text: 'Трать золото на уровень и звёзды — боевая мощь отряда растёт. Заглядывай сюда после каждого боя.',
    cta: 'Дальше',
  },
  {
    icon: 'sparkles',
    title: 'Храм призыва',
    text: 'Свитки призыва открывают новых героев. Копи 10 свитков на большой призыв — так чаще выпадают эпические.',
    cta: 'Готово',
  },
];

/** Какой шаг обучения показывать в текущем контексте (null — не показывать). */
export function getTutorialStepForView(
  step: number,
  view: 'battle' | 'prep' | 'hub',
  modalOpen: boolean
): number | null {
  if (step < 0 || step >= TUTORIAL_TOTAL) return null;
  if (view === 'battle') return step === 1 ? 1 : null;
  if (view === 'prep' || modalOpen) return null;
  return step;
}

/** После «Дальше»: следующий шаг; на последнем — 4 (обучение окончено). */
export function nextTutorialStep(step: number): number {
  return Math.min(TUTORIAL_TOTAL, Math.max(0, step) + 1);
}
