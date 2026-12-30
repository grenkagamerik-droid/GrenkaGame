import React, { useEffect, useRef, useState } from 'react';
import {
  buildBattleResult,
  buildBloodStartCfg,
  type BloodRawResult,
  type BloodStartCfg,
} from '../game/bloodBridge';
import type { BattleResultData, BattleStartConfig, GameProgress } from '../game/types';

interface CombatViewProps {
  config: BattleStartConfig;
  prog: GameProgress;
  /** V07: музыка оболочки; SFX-громкость и mute берутся из прогресса. */
  musicEnabled?: boolean;
  onToggleAuto: () => void;
  onToggleSpeed: () => void;
  /** Синхронизация Авто/скорости из HUD Blood обратно в прогресс оболочки. */
  onSettingsChange?: (settings: { auto: boolean; speed: number }) => void;
  onBattleEnd: (res: BattleResultData) => void;
  onRestartBattle: () => void;
  onRetreatToSquad: () => void;
  onEditFormation?: () => void;
  onToggleRenderMode?: () => void;
  /** 5.1: карточка обучения на шаге боя держит движок на паузе, пока игрок читает. */
  tutorialHold?: boolean;
}

type LoadPhase = 'loading' | 'waiting' | 'playing' | 'error';

/**
 * Боевой экран: бой идёт в Blood/WASM (blood-battle.html) внутри iframe.
 * Оболочка передаёт состав/режим/сложность, а обратно получает готовый
 * BattleResultData с уроном, лечением, убийствами и наградами.
 */
export const CombatView: React.FC<CombatViewProps> = ({
  config,
  prog,
  musicEnabled = true,
  tutorialHold,
  onSettingsChange,
  onBattleEnd,
  onRetreatToSquad,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [phase, setPhase] = useState<LoadPhase>('loading');
  const [iframeNonce, setIframeNonce] = useState(0);
  const retryRef = useRef(0);
  const runIdRef = useRef(`run-${Date.now()}-${Math.floor(Math.random() * 1e9)}`);
  const startCfgRef = useRef<BloodStartCfg | null>(null);
  if (!startCfgRef.current) {
    startCfgRef.current = buildBloodStartCfg(config);
  }
  const cfgRef = useRef(config);
  const progRef = useRef(prog);
  const holdRef = useRef(Boolean(tutorialHold));
  const audioRef = useRef({ sfxVolume: prog.sfxVolume ?? 1, musicEnabled, muted: Boolean(prog.muted) });
  audioRef.current = { sfxVolume: prog.sfxVolume ?? 1, musicEnabled, muted: Boolean(prog.muted) };
  const onEndRef = useRef(onBattleEnd);
  const onQuitRef = useRef(onRetreatToSquad);
  const onSettingsRef = useRef(onSettingsChange);
  cfgRef.current = config;
  progRef.current = prog;
  holdRef.current = Boolean(tutorialHold);
  onEndRef.current = onBattleEnd;
  onQuitRef.current = onRetreatToSquad;
  onSettingsRef.current = onSettingsChange;

  const postToFrame = (msg: unknown) => {
    iframeRef.current?.contentWindow?.postMessage(msg, window.location.origin);
  };

  useEffect(() => {
    let cancelled = false;
    let startSent = false;
    let startedConfirmed = false;
    let ended = false;
    let quitRequested = false;
    let timeoutId: number | null = null;
    let fallbackId: number | null = null;

    setPhase('loading');

    const clearTimers = () => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
      if (fallbackId !== null) {
        window.clearTimeout(fallbackId);
        fallbackId = null;
      }
    };

    const fail = () => {
      if (cancelled || ended) return;
      clearTimers();
      if (retryRef.current < 1) {
        retryRef.current += 1;
        setPhase('loading');
        setIframeNonce((n) => n + 1);
      } else {
        setPhase('error');
      }
    };

    const armTimeout = () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(fail, 8000);
    };

    const sendStart = (force = false) => {
      if (cancelled || ended) return;
      if (startSent && !force) return;
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      startSent = true;
      const base = startCfgRef.current as BloodStartCfg;
      const a = audioRef.current;
      win.postMessage(
        {
          type: 'arena:start',
          cfg: {
            ...base,
            sfxVolume: Math.max(0, Math.min(1, a.sfxVolume)),
            musicEnabled: a.musicEnabled,
            muted: a.muted,
            paused: holdRef.current,
          },
          runId: runIdRef.current,
        },
        window.location.origin
      );
      setPhase('waiting');
      armTimeout();
    };

    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      if (ev.source !== iframeRef.current?.contentWindow) return;
      const d = ev.data as {
        type?: string;
        runId?: string;
        raw?: BloodRawResult;
        auto?: boolean;
        speed?: number;
      } | null;
      if (!d || typeof d !== 'object' || typeof d.type !== 'string') return;
      if (d.runId && d.runId !== runIdRef.current) return;

      if (d.type === 'arena:ready') {
        if (!startedConfirmed) sendStart(true);
      } else if (d.type === 'arena:started') {
        if (ended || cancelled) return;
        startedConfirmed = true;
        clearTimers();
        setPhase('playing');
      } else if (d.type === 'arena:error') {
        fail();
      } else if (d.type === 'arena:settings') {
        if (!cfgRef.current.replay && typeof d.auto === 'boolean' && typeof d.speed === 'number') {
          onSettingsRef.current?.({ auto: d.auto, speed: d.speed });
        }
      } else if (d.type === 'arena:end' && !ended && d.raw) {
        if (!startedConfirmed) return;
        ended = true;
        clearTimers();
        const result = buildBattleResult(
          { ...cfgRef.current, prog: progRef.current },
          d.raw,
          startCfgRef.current ?? undefined
        );
        onEndRef.current(result);
      } else if (d.type === 'arena:quit') {
        if (quitRequested || ended) return;
        quitRequested = true;
        ended = true;
        clearTimers();
        onQuitRef.current();
      }
    };

    window.addEventListener('message', onMessage);
    armTimeout();
    // If bridge ready arrived before this listener attached, ask it once after load.
    fallbackId = window.setTimeout(() => {
      if (!startSent && !cancelled && !ended) sendStart(false);
    }, 120);

    return () => {
      cancelled = true;
      clearTimers();
      window.removeEventListener('message', onMessage);
    };
  }, [iframeNonce]);

  // V07: живое обновление микса, если настройки звука меняются на ходу.
  useEffect(() => {
    postToFrame({ type: 'arena:audio', cfg: { sfxVolume: prog.sfxVolume ?? 1, musicEnabled, muted: Boolean(prog.muted) } });
  }, [prog.sfxVolume, prog.muted, musicEnabled, phase]);

  // 5.1: карточка обучения держит бой на паузе, пока игрок её читает.
  useEffect(() => {
    if (phase !== 'playing' && phase !== 'waiting') return;
    postToFrame({ type: tutorialHold ? 'arena:pause' : 'arena:resume' });
  }, [tutorialHold, phase]);

  const retry = () => {
    retryRef.current = 0;
    setPhase('loading');
    setIframeNonce((n) => n + 1);
  };

  const src = `${import.meta.env.BASE_URL}blood-battle.html`;

  return (
    <div className="fixed inset-0 z-40 flex justify-center bg-[var(--ink-950)] select-none overflow-hidden">
      <div className="relative w-full max-w-[480px] h-full bg-[var(--ink-900)] overflow-hidden">
        <iframe
          key={iframeNonce}
          ref={iframeRef}
          src={src}
          title="Астрея — бой"
          allow="autoplay; fullscreen"
          className="w-full h-full border-0 block bg-[var(--ink-950)]"
        />
        {(phase === 'loading' || phase === 'waiting') && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[var(--ink-900)] text-[var(--brass-soft)]">
            <div className="w-10 h-10 rounded-full border-2 border-[var(--brass)]/25 border-t-[var(--brass)] animate-spin" />
            <div className="font-display text-sm tracking-[0.2em] uppercase">Загрузка боя…</div>
          </div>
        )}
        {phase === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[var(--ink-900)] px-6 text-center text-[var(--paper)]">
            <div className="font-display text-base tracking-[0.12em] text-[var(--brass-soft)]">
              Не удалось загрузить бой
            </div>
            <div className="text-xs text-[var(--jade-5)]">
              Движок не подтвердил запуск. Награды не начислены.
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={retry}
                className="min-h-[44px] min-w-[120px] rounded-xl bg-[var(--cinnabar-2)] px-4 text-sm font-bold text-[var(--ink-maroon)]"
              >
                Повторить
              </button>
              <button
                type="button"
                onClick={() => onQuitRef.current()}
                className="min-h-[44px] min-w-[120px] rounded-xl border border-[var(--brass)]/40 px-4 text-sm font-bold text-[var(--paper)]"
              >
                Вернуться
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
