import React from 'react';
import { Map, Swords, UserRound, Sparkles, X, Flame } from 'lucide-react';
import { TUTORIAL_TIPS, TUTORIAL_TOTAL, type TutorialIcon } from '../game/tutorial';

// 5.1 Онбординг: 4 короткие подсказки на первых экранах — карта → бой → герои → призыв.
// Карточка не затемняет экран (кнопки под ней остаются кликабельными) и не закрывает
// главные CTA: на хабе она под строкой глав (кнопки «Старт»/навбар остаются видны),
// в бою — сразу под верхним HUD, чтобы не закрывать полосы HP.

const ICONS: Record<TutorialIcon, React.ComponentType<{ className?: string }>> = {
  map: Map,
  swords: Swords,
  hero: UserRound,
  sparkles: Sparkles,
};

interface TutorialOverlayProps {
  step: number;
  /** 'hub' — карточка над нижней навигацией, 'battle' — под верхним HUD. */
  mode: 'hub' | 'battle';
  onNext: () => void;
  onSkip: () => void;
}

export const TutorialOverlay: React.FC<TutorialOverlayProps> = ({ step, mode, onNext, onSkip }) => {
  if (step < 0 || step >= TUTORIAL_TOTAL) return null;
  const tip = TUTORIAL_TIPS[step];
  const Icon = ICONS[tip.icon];
  const last = step === TUTORIAL_TOTAL - 1;
  return (
    <div
      role="dialog"
      aria-label={`Обучение, шаг ${step + 1} из ${TUTORIAL_TOTAL}: ${tip.title}`}
      className={`fixed left-1/2 -translate-x-1/2 z-[60] w-[min(92vw,400px)] ${
        mode === 'battle' ? 'top-[96px]' : 'top-[118px] sm:top-[124px]'
      }`}
    >
      <div className="rounded-2xl bg-[var(--ink-800)]/96 border-2 border-[var(--brass)]/55 shadow-[0_16px_40px_rgba(0,0,0,0.6)] backdrop-blur-md p-3.5 text-white">
        <div className="flex items-start gap-2.5">
          <span className="shrink-0 w-10 h-10 rounded-xl bg-[var(--cinnabar-2)]/18 border border-[var(--brass)]/50 flex items-center justify-center">
            <Icon className="w-5 h-5 text-[var(--brass-soft)]" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--brass-soft)]/90">
                Шаг {step + 1} из {TUTORIAL_TOTAL}
              </p>
              <button
                type="button"
                onClick={onSkip}
                aria-label="Пропустить обучение"
                className="min-w-[44px] min-h-[44px] -my-2 -mr-1.5 px-2 flex items-center justify-center gap-1 text-[11px] font-semibold text-white/60 hover:text-white/90"
              >
                <X className="w-3.5 h-3.5" />
                <span>Пропустить</span>
              </button>
            </div>
            <h3 className="font-display text-base font-bold leading-tight -mt-1">{tip.title}</h3>
            <p className="text-[13px] leading-snug text-white/85 mt-1">{tip.text}</p>
          </div>
        </div>
        <div className="mt-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {Array.from({ length: TUTORIAL_TOTAL }).map((_, i) => (
              <span
                key={i}
                className={`h-1.5 rounded-full transition-all ${
                  i === step ? 'w-5 bg-[var(--cinnabar-2)]' : i < step ? 'w-1.5 bg-[var(--cinnabar-2)]/60' : 'w-1.5 bg-white/20'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={onNext}
            className="min-h-[44px] px-4 rounded-xl bg-gradient-to-b from-[var(--cinnabar-2)] to-[var(--cinnabar-6)] text-[var(--ink-maroon)] font-bold text-sm flex items-center gap-1.5 active:scale-[0.98] transition-transform"
          >
            {last ? <Sparkles className="w-4 h-4" /> : <Flame className="w-4 h-4" />}
            {tip.cta}
          </button>
        </div>
      </div>
    </div>
  );
};
