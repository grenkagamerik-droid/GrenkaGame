import { Sparkles } from 'lucide-react';
import type { Release } from '../game/changelog';

// 5.6 «Что нового»: показывается, когда service worker обновился (controllerchange).
// Обновление уже скачано и активно — кнопка просто перезагружает вкладку на новую версию.

interface WhatsNewModalProps {
  release: Release;
  onReload: () => void;
  onClose: () => void;
}

export function WhatsNewModal({ release, onReload, onClose }: WhatsNewModalProps) {
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Что нового"
    >
      <div
        className="w-full max-w-[420px] rounded-3xl bg-gradient-to-b from-[var(--ink-500)] via-[var(--ink-500)] to-[var(--ink-700)] text-[var(--paper)] border border-[var(--brass)]/35 ring-1 ring-[var(--paper-3)]/20 shadow-[0_24px_70px_rgba(0,0,0,0.65)] p-5 flex flex-col gap-4 animate-screen-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[var(--cinnabar-2)]/15 border border-[var(--brass)]/40 flex items-center justify-center text-[var(--brass-soft)] shrink-0">
            <Sparkles size={22} />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-widest text-[var(--brass-soft)]/80 font-semibold">Что нового</div>
            <h2 className="text-[19px] font-extrabold leading-tight truncate">{release.title}</h2>
          </div>
        </div>
        <ul className="flex flex-col gap-2">
          {release.items.map((line) => (
            <li key={line} className="flex items-start gap-2 text-[13px] leading-snug text-[var(--paper)]/90">
              <span className="mt-[6px] w-1.5 h-1.5 rounded-full bg-[var(--cinnabar-2)] shrink-0" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
        <div className="flex gap-2.5 pt-0.5">
          <button
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-xl border border-[var(--paper-2)]/30 bg-[var(--ink-700)]/70 text-[var(--paper-2)] text-[13px] font-semibold hover:bg-[var(--ink-600)] active:scale-[0.98] transition"
          >
            Позже
          </button>
          <button
            onClick={onReload}
            className="flex-1 min-h-[44px] rounded-xl bg-gradient-to-b from-[var(--cinnabar-4)] to-[var(--cinnabar-2)] text-[var(--ink-maroon)] text-[13px] font-extrabold shadow-[0_4px_14px_rgba(246,198,103,0.35)] hover:brightness-105 active:scale-[0.98] transition"
          >
            Обновить страницу
          </button>
        </div>
      </div>
    </div>
  );
}
