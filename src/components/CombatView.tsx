import React, { useEffect, useRef, useState } from 'react';
import {
  buildBattleResult,
  buildBloodStartCfg,
  type BloodRawResult,
} from '../game/bloodBridge';
import type { BattleResultData, BattleStartConfig, GameProgress } from '../game/types';

interface CombatViewProps {
  config: BattleStartConfig;
  prog: GameProgress;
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

/**
 * Боевой экран: бой идёт в Blood/WASM (blood-battle.html) внутри iframe.
 * Оболочка передаёт состав/режим/сложность, а обратно получает готовый
 * BattleResultData с уроном, лечением, убийствами и наградами.
 */
export const CombatView: React.FC<CombatViewProps> = ({
  config,
  prog,
  tutorialHold,
  onSettingsChange,
  onBattleEnd,
  onRetreatToSquad,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [ready, setReady] = useState(false);
  const startedRef = useRef(false);
  const endedRef = useRef(false);
  const cfgRef = useRef(config);
  const progRef = useRef(prog);
  const holdRef = useRef(Boolean(tutorialHold));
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
    iframeRef.current?.contentWindow?.postMessage(msg, '*');
  };

  useEffect(() => {
    startedRef.current = false;
    endedRef.current = false;

    const sendStart = () => {
      const win = iframeRef.current?.contentWindow;
      if (!win || startedRef.current) return;
      startedRef.current = true;
      const cfg = buildBloodStartCfg({ ...cfgRef.current, prog: progRef.current });
      win.postMessage({ type: 'arena:start', cfg }, '*');
      if (holdRef.current) win.postMessage({ type: 'arena:pause' }, '*');
      setReady(true);
    };

    const onMessage = (ev: MessageEvent) => {
      const d = ev.data as {
        type?: string;
        raw?: BloodRawResult;
        auto?: boolean;
        speed?: number;
      } | null;
      if (!d || typeof d !== 'object' || typeof d.type !== 'string') return;
      if (ev.source !== iframeRef.current?.contentWindow) return;
      if (d.type === 'arena:ready') {
        sendStart();
      } else if (d.type === 'arena:settings') {
        if (typeof d.auto === 'boolean' && typeof d.speed === 'number') {
          onSettingsRef.current?.({ auto: d.auto, speed: d.speed });
        }
      } else if (d.type === 'arena:end' && !endedRef.current && d.raw) {
        endedRef.current = true;
        const result = buildBattleResult(
          { ...cfgRef.current, prog: progRef.current },
          d.raw
        );
        onEndRef.current(result);
      } else if (d.type === 'arena:quit') {
        onQuitRef.current();
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // 5.1: карточка обучения держит бой на паузе, пока игрок её читает.
  useEffect(() => {
    if (!ready) return;
    postToFrame({ type: tutorialHold ? 'arena:pause' : 'arena:resume' });
  }, [tutorialHold, ready]);

  const src = `${import.meta.env.BASE_URL}blood-battle.html`;

  return (
    <div className="fixed inset-0 z-40 flex justify-center bg-[#03050c] select-none overflow-hidden">
      <div className="relative w-full max-w-[480px] h-full bg-[#070b1a] overflow-hidden">
        <iframe
          ref={iframeRef}
          src={src}
          title="Астрея — бой"
          allow="autoplay; fullscreen"
          onLoad={() => {
            // Страховка на случай, если bridge уже успел отправить ready до подписки.
            window.setTimeout(() => {
              const win = iframeRef.current?.contentWindow;
              if (!win || startedRef.current) return;
              startedRef.current = true;
              const cfg = buildBloodStartCfg({ ...cfgRef.current, prog: progRef.current });
              win.postMessage({ type: 'arena:start', cfg }, '*');
              if (holdRef.current) win.postMessage({ type: 'arena:pause' }, '*');
              setReady(true);
            }, 120);
          }}
          className="w-full h-full border-0 block bg-[#03050c]"
        />
        {!ready && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#070b1a] text-[#f6c453]">
            <div className="w-10 h-10 rounded-full border-2 border-[#f6c453]/25 border-t-[#f6c453] animate-spin" />
            <div className="font-display text-sm tracking-[0.2em] uppercase">Загрузка боя…</div>
          </div>
        )}
      </div>
    </div>
  );
};
