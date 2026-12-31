// Завершение боя: реплей и применение результата (сутки №3, блок 1, шаг 1i).
// Механический перенос из App.tsx без изменения поведения: тот же реплей без
// наград, тот же путь через чистый applyBattleResultPure (src/game/battleApply.ts).
import { useCallback, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { applyBattleResultPure, buildBattleHistoryEntry } from '../game/battleApply';
import type { ActiveModal } from '../components/GameModals';
import type { ChallengesTab } from '../components/ArenaLeagueView';
import type { BattleResultData, BattleStartConfig, GameProgress } from '../game/types';

export interface BattleEndDeps {
  progRef: React.MutableRefObject<GameProgress>;
  lastResult: BattleResultData | null;
  setLastResult: (res: BattleResultData | null) => void;
  setModal: Dispatch<SetStateAction<ActiveModal>>;
  setBattleRunId: Dispatch<SetStateAction<number>>;
  setBattleConfig: Dispatch<SetStateAction<BattleStartConfig | null>>;
  setChallengesTab: Dispatch<SetStateAction<ChallengesTab>>;
  setViewChapter: Dispatch<SetStateAction<number>>;
  showToast: (msg: string) => void;
  updateProg: (updater: (prev: GameProgress) => GameProgress) => void;
  recordBackup: (prog: GameProgress, label: string) => void;
}

export function useBattleEnd(deps: BattleEndDeps) {
  const {
    progRef,
    lastResult,
    setLastResult,
    setModal,
    setBattleRunId,
    setBattleConfig,
    setChallengesTab,
    setViewChapter,
    showToast,
    updateProg,
    recordBackup,
  } = deps;

  const lastBattleConfigRef = useRef<BattleStartConfig | null>(null);

  /** N01: «Повторить без наград» — тот же исходный бой (состав, режим, сид), без наград. */
  const handleReplayBattle = useCallback(() => {
    const base = lastBattleConfigRef.current;
    const rep = lastResult?.replay;
    if (!base || !rep) return;
    setModal((m) => (m && m.type === 'result' ? null : m));
    setBattleRunId((r) => r + 1);
    setBattleConfig({ ...base, replay: rep });
  }, [lastResult, setModal, setBattleRunId, setBattleConfig]);

  const handleBattleEnd = useCallback(
    (res: BattleResultData) => {
      setBattleConfig((prev) => {
        lastBattleConfigRef.current = prev;
        return null;
      });

      // 6.3: просмотр реплея — только результат, без наград и прогресса
      if (res.isReplay) {
        const clean: BattleResultData = {
          ...res,
          goldEarned: 0,
          diamondsEarned: 0,
          scrollsEarned: 0,
          shardsEarned: undefined,
          starBonus: 0,
        };
        setLastResult(clean);
        setModal({ type: 'result', result: clean });
        return;
      }

      // 2.5D Hero Trial Showcase: skip account progression/stats and open result directly
      if (res.trialHeroId) {
        setLastResult(res);
        setModal({ type: 'result', result: res });
        return;
      }

      // 1b: чистое применение результата — src/game/battleApply.ts
      const historyEntry = buildBattleHistoryEntry(res);
      const { prog: nextProg, autoBackupLabel, effects } = applyBattleResultPure(
        progRef.current,
        res,
        historyEntry
      );
      updateProg(() => nextProg);

      if (effects.challengesTab) setChallengesTab(effects.challengesTab);
      if (effects.viewChapter !== undefined) setViewChapter(effects.viewChapter);
      effects.toasts.forEach((t) => showToast(t));

      if (autoBackupLabel) {
        recordBackup(nextProg, autoBackupLabel);
      }

      setLastResult(res);
      setModal({ type: 'result', result: res });
    },
    [updateProg, recordBackup, showToast, progRef, setBattleConfig, setLastResult, setModal, setChallengesTab, setViewChapter]
  );

  return { handleReplayBattle, handleBattleEnd };
}