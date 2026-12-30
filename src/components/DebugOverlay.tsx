import { useEffect, useRef, useState } from 'react';
import { fpsFromFrames } from '../game/debug';

interface DebugStats {
  fps: number;
  frameMs: number;
  inBattle: boolean;
  units: number;
  aliveAllies: number;
  aliveEnemies: number;
}

interface EngineLike {
  active?: boolean;
  skipBattle?: (win?: boolean) => void;
  getRenderState?: () => { units?: Array<{ team?: string; alive?: boolean }> };
}

function readEngine(): EngineLike | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { __combatEngine?: EngineLike }).__combatEngine ?? null;
}

/** 6.6 Debug-оверлей (?debug=1): FPS, время кадра, счётчики юнитов, сид сейва, пропуск боя. */
export function DebugOverlay({ onSeedSave }: { onSeedSave: () => void }) {
  const [stats, setStats] = useState<DebugStats>({
    fps: 0,
    frameMs: 0,
    inBattle: false,
    units: 0,
    aliveAllies: 0,
    aliveEnemies: 0,
  });
  const [collapsed, setCollapsed] = useState(false);
  const rafRef = useRef<number | null>(null);
  const prevBattleRef = useRef(false);

  useEffect(() => {
    let frames = 0;
    let windowStart = performance.now();
    const tick = (now: number) => {
      frames += 1;
      const elapsed = now - windowStart;
      if (elapsed >= 500) {
        // Окно длиннее 1.5 с — это фриз/переключение экрана, а не кадры: сбрасываем замер.
        if (elapsed <= 1500) {
          const fps = fpsFromFrames(frames, elapsed);
          const frameMs = Math.round((elapsed / frames) * 10) / 10;
          const eng = readEngine();
          const state = eng && eng.active && eng.getRenderState ? eng.getRenderState() : null;
          const units = state?.units ?? [];
          let aliveAllies = 0;
          let aliveEnemies = 0;
          for (const u of units) {
            if (!u.alive) continue;
            if (u.team === 'ally') aliveAllies += 1;
            else aliveEnemies += 1;
          }
          const inBattle = Boolean(eng && eng.active);
          if (inBattle && !prevBattleRef.current) setCollapsed(true);
          prevBattleRef.current = inBattle;
          setStats({ fps, frameMs, inBattle, units: units.length, aliveAllies, aliveEnemies });
        }
        frames = 0;
        windowStart = now;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  if (collapsed) {
    return (
      <button
        type="button"
        data-debug-overlay="on"
        onClick={() => setCollapsed(false)}
        title="Отладка: развернуть"
        className="fixed left-1.5 top-1/2 z-[75] -translate-y-1/2 rounded-lg border border-[var(--jade-2)]/40 bg-black/70 px-1.5 py-1 font-mono text-[9px] leading-none text-[var(--jade-3)] shadow-[0_6px_18px_rgba(0,0,0,0.45)] backdrop-blur-sm"
      >
        <span data-debug-fps>FPS {stats.fps || '—'}</span>{' '}
        <span data-debug-units>
          {stats.aliveAllies}/{stats.aliveEnemies}
        </span>
      </button>
    );
  }

  return (
    <div
      data-debug-overlay="on"
      className="fixed left-2 bottom-2 z-[75] rounded-xl border border-[var(--jade-2)]/40 bg-black/75 px-2.5 py-2 font-mono text-[10px] leading-tight text-[var(--jade-3)] shadow-[0_8px_24px_rgba(0,0,0,0.5)] backdrop-blur-sm"
    >
      <div className="flex flex-wrap gap-x-3">
        <span data-debug-fps>FPS {stats.fps || '—'}</span>
        <span data-debug-frame>{stats.frameMs || '—'} мс</span>
      </div>
      <div className="mt-0.5 flex flex-wrap gap-x-3 text-[var(--jade-mist)]/90">
        <span>бой {stats.inBattle ? 'да' : 'нет'}</span>
        <span data-debug-units>
          юниты {stats.units} (союзн. {stats.aliveAllies} / враги {stats.aliveEnemies})
        </span>
      </div>
      <div className="mt-1.5 flex gap-1.5">
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          className="min-h-8 rounded-lg border border-[var(--jade-2)]/25 bg-black/40 px-2 text-[10px] font-bold text-[var(--jade-3)]/80 active:scale-95"
        >
          Свернуть
        </button>
        <button
          type="button"
          onClick={onSeedSave}
          className="min-h-8 rounded-lg border border-[var(--jade-2)]/40 bg-[var(--jade-mid)]/15 px-2 text-[10px] font-bold text-[var(--jade-mist)] active:scale-95"
        >
          Сид сейва
        </button>
        <button
          type="button"
          data-debug-skip
          onClick={() => {
            const eng = readEngine();
            if (eng && eng.active && eng.skipBattle) eng.skipBattle(true);
          }}
          disabled={!stats.inBattle}
          className="min-h-8 rounded-lg border border-[var(--brass-soft)]/40 bg-[var(--brass-4)]/15 px-2 text-[10px] font-bold text-[var(--brass-2)] active:scale-95 disabled:opacity-40"
        >
          Пропустить бой
        </button>
      </div>
    </div>
  );
}
