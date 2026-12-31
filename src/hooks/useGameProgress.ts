import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createSaveBackup,
  getSquadPower,
  loadProgress,
  loadSaveBackups,
  saveProgress,
} from '../game/data';
import type { GameProgress, SaveBackupEntry } from '../game/types';

/**
 * Состояние прогресса и сейв-обвязка (сутки №3, блок 1, шаг 1a).
 * Вынесено из App.tsx без изменения поведения: тот же loadProgress при
 * монтировании, тот же авто-сейв в updateProg, тот же тост и дельта БМ.
 */
export function useGameProgress() {
  const [prog, setProg] = useState<GameProgress>(() => loadProgress());
  const [backups, setBackups] = useState<SaveBackupEntry[]>(() => loadSaveBackups());
  const [toast, setToast] = useState<string | null>(null);
  const [powerDelta, setPowerDelta] = useState<{ delta: number; seq: number } | null>(null);
  const prevPowerRef = useRef<number>(getSquadPower(prog));
  const progRef = useRef<GameProgress>(prog);

  progRef.current = prog;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);

  const recordBackup = useCallback((snapshotProg: GameProgress, reason: string) => {
    const updated = createSaveBackup(snapshotProg, reason);
    setBackups(updated);
  }, []);

  const updateProg = useCallback(
    (updater: (prev: GameProgress) => GameProgress) => {
      setProg((prev) => {
        const next = updater(prev);
        if (!saveProgress(next)) {
          showToast('Запись недоступна. Экспортируй JSON в настройках.');
        }
        return next;
      });
    },
    [showToast]
  );

  const squadPower = getSquadPower(prog);

  // Tactile floating +ΔБМ / -ΔБМ feedback whenever squadPower changes
  useEffect(() => {
    const diff = squadPower - prevPowerRef.current;
    prevPowerRef.current = squadPower;
    if (diff !== 0) {
      setPowerDelta({ delta: diff, seq: Date.now() });
    }
  }, [squadPower]);

  useEffect(() => {
    if (!powerDelta) return;
    const id = window.setTimeout(() => setPowerDelta(null), 1700);
    return () => window.clearTimeout(id);
  }, [powerDelta]);

  return {
    prog,
    setProg,
    progRef,
    backups,
    setBackups,
    toast,
    setToast,
    showToast,
    powerDelta,
    setPowerDelta,
    updateProg,
    recordBackup,
    squadPower,
  };
}