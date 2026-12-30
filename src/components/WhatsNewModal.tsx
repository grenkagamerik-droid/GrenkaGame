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
        className="w-full max-w-[420px] rounded-3xl bg-gradient-to-b from-[#1d2d50] via-[#172645] to-[#121b32] text-[#f4f6f9] border border-[#f6c667]/35 ring-1 ring-[#c1cce3]/20 shadow-[0_24px_70px_rgba(0,0,0,0.65)] p-5 flex flex-col gap-4 animate-screen-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#f6c667]/15 border border-[#f6c667]/40 flex items-center justify-center text-[#f6c667] shrink-0">
            <Sparkles size={22} />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-widest text-[#f6c667]/80 font-semibold">Что нового</div>
            <h2 className="text-[19px] font-extrabold leading-tight truncate">{release.title}</h2>
          </div>
        </div>
        <ul className="flex flex-col gap-2">
          {release.items.map((line) => (
            <li key={line} className="flex items-start gap-2 text-[13px] leading-snug text-[#edf0f5]/90">
              <span className="mt-[6px] w-1.5 h-1.5 rounded-full bg-[#f6c667] shrink-0" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
        <div className="flex gap-2.5 pt-0.5">
          <button
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-xl border border-[#c1cce3]/30 bg-[#11192d]/70 text-[#d1d7e5] text-[13px] font-semibold hover:bg-[#162139] active:scale-[0.98] transition"
          >
            Позже
          </button>
          <button
            onClick={onReload}
            className="flex-1 min-h-[44px] rounded-xl bg-gradient-to-b from-[#ffd77a] to-[#e8a93b] text-[#141b2a] text-[13px] font-extrabold shadow-[0_4px_14px_rgba(246,198,103,0.35)] hover:brightness-105 active:scale-[0.98] transition"
          >
            Обновить страницу
          </button>
        </div>
      </div>
    </div>
  );
}
