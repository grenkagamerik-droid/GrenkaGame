import { ArtStore } from '../game/art';
import type { UnitId } from '../game/types';

export interface UltCutInData {
  id: UnitId;
  name: string;
  ultName: string;
  accent: string;
  seq: number;
  perfect?: boolean;
}

/**
 * Полноэкранная ульт-катсцена (MLA-style cut-in): затемнение арены, косые
 * полосы в акцентном цвете героя, крупный портрет, название ульты и вспышка.
 * pointer-events-none — не перехватывает тапы по HUD. Живёт, пока движок
 * держит hud.ultCutIn (≈1.1 с игрового времени, с slow-mo дольше).
 */
export default function UltCutIn({ cutIn }: { cutIn: UltCutInData }) {
  const accent = cutIn.accent || '#f8d9a8';
  const portrait = ArtStore.getPortraitSrc(cutIn.id);

  return (
    <div
      key={cutIn.seq}
      aria-hidden
      className="ult-cutin pointer-events-none absolute inset-0 z-30 overflow-hidden"
      style={{ ['--ult-accent' as string]: accent }}
    >
      {/* Затемнение по краям + лёгкая акцентная подсветка в центре */}
      <div className="ult-dim absolute inset-0" />

      {/* Косые полосы: широкая мягкая сзади, яркая впереди, тонкая снизу */}
      <div className="ult-band-back absolute -left-[30%] top-[30%] h-[26%] w-[160%]" />
      <div className="ult-band-front absolute -left-[30%] top-[50%] h-[3.4%] w-[160%]" />

      {/* Портрет: крупный, в акцентной рамке, с вылетом из глубины */}
      <div className="absolute inset-x-0 top-[6%] flex justify-center">
        <div className="ult-portrait relative">
          <div
            className="absolute -inset-4 rounded-[36px] opacity-70 blur-2xl"
            style={{ background: `radial-gradient(circle at 50% 45%, ${accent}cc 0%, transparent 70%)` }}
          />
          <img
            src={portrait}
            alt={cutIn.name}
            referrerPolicy="no-referrer"
            className="relative h-[37vh] max-h-[320px] w-[50vw] max-w-[228px] object-cover object-top rounded-[26px] border-2 shadow-[0_18px_50px_rgba(0,0,0,0.65)]"
            style={{ borderColor: accent }}
          />
          <div
            className="absolute inset-0 rounded-[26px]"
            style={{ boxShadow: `inset 0 0 26px ${accent}99, inset 0 -34px 40px rgba(8,4,20,0.75)` }}
          />
        </div>
      </div>

      {/* Имя ульты */}
      <div className="ult-title absolute inset-x-0 top-[53%] flex flex-col items-center px-4 text-center">
        <div className="pointer-events-none absolute inset-x-0 -top-3 bottom-0 -z-10 bg-[radial-gradient(ellipse_70%_60%_at_50%_50%,rgba(6,4,16,0.82)_0%,rgba(6,4,16,0.5)_55%,transparent_78%)]" />
        <div
          className="text-[10px] font-black uppercase tracking-[0.42em]"
          style={{ color: accent, textShadow: '0 1px 6px rgba(0,0,0,0.9)' }}
        >
          Ультимейт
        </div>
        <div className="ult-name font-display mt-0.5 text-[30px] font-black leading-none text-white [text-shadow:0_3px_0_rgba(0,0,0,0.55),0_0_26px_var(--ult-accent)]">
          {cutIn.ultName}
        </div>
        <div className="mt-1 flex items-center gap-2">
          <span className="h-px w-8" style={{ background: accent }} />
          <span className="text-[13px] font-bold text-[var(--paper)] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
            {cutIn.name}
          </span>
          <span className="h-px w-8" style={{ background: accent }} />
        </div>
        {cutIn.perfect && (
          <div
            className="mt-2 rounded-lg px-2.5 py-1 text-[10px] font-black uppercase leading-none tracking-wider text-[var(--ink-maroon)] shadow-[0_0_18px_rgba(255,224,138,0.9)]"
            style={{ background: '#f8d9a8' }}
          >
            Идеально · +30%
          </div>
        )}
      </div>

      {/* Вспышка в момент появления */}
      <div className="ult-flash absolute inset-0 bg-white" />

      {/* Виньетка-рамка */}
      <div className="absolute inset-0 shadow-[inset_0_0_90px_rgba(0,0,0,0.65)]" />
    </div>
  );
}
