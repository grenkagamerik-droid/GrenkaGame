// Единое пустое состояние (сутки №3, блок 3, U7/E1–E12).
// Иконка + заголовок + подсказка + опциональный CTA, в дизайн-языке проекта:
// та же поверхность, что и у карточек (ink-800/95, рамка brass/22, rounded-2xl).
import React from 'react';

export interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  hint?: string;
  cta?: {
    label: string;
    onClick: () => void;
  };
  /** Растянуть на всю ширину грида (для col-span-full внутри сеток). */
  wide?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, hint, cta, wide }) => (
  <div
    className={`${wide ? 'col-span-full' : ''} rounded-2xl bg-[var(--ink-800)]/95 border border-[var(--brass)]/22 p-5 flex flex-col items-center gap-3 text-center`}
  >
    <div className="w-10 h-10 rounded-2xl bg-[var(--ink-500)]/60 border border-[var(--brass)]/25 flex items-center justify-center text-[var(--brass-soft)]">
      {icon}
    </div>
    <div className="text-xs font-bold text-[var(--paper)]">{title}</div>
    {hint && <div className="text-[11px] text-[var(--paper-2)] leading-snug max-w-[36ch]">{hint}</div>}
    {cta && (
      <button
        type="button"
        onClick={cta.onClick}
        className="min-w-[44px] min-h-[44px] px-3 rounded-2xl bg-[var(--ink-500)] hover:bg-[var(--ink-400)] border border-[var(--jade-4)]/35 text-[var(--paper)] text-xs font-bold whitespace-nowrap"
      >
        {cta.label}
      </button>
    )}
  </div>
);