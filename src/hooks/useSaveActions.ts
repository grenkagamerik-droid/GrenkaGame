// Сохранения и «Забрать всё» (сутки №3, блок 1, шаг 1f).
// Механический перенос функций из App.tsx без изменения поведения.
import { SFX } from '../game/audio';
import { claimAllReadyRewards } from '../game/claimAll';
import {
  getChapterIndex,
  getStageLabel,
  normalizeProgress,
  saveProgress,
} from '../game/data';
import type { Dispatch, SetStateAction } from 'react';
import type { ActiveModal } from '../components/GameModals';
import type { GameProgress, SaveBackupEntry } from '../game/types';

export interface SaveActionsDeps {
  prog: GameProgress;
  backups: SaveBackupEntry[];
  setProg: Dispatch<SetStateAction<GameProgress>>;
  setViewChapter: Dispatch<SetStateAction<number>>;
  setModal: Dispatch<SetStateAction<ActiveModal>>;
  showToast: (msg: string) => void;
  updateProg: (updater: (prev: GameProgress) => GameProgress) => void;
  recordBackup: (prog: GameProgress, label: string) => void;
}

export function useSaveActions(deps: SaveActionsDeps) {
  const {
    prog,
    backups,
    setProg,
    setViewChapter,
    setModal,
    showToast,
    updateProg,
    recordBackup,
  } = deps;

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify({ atlas: 1, date: Date.now(), progress: prog }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `astraea-${getStageLabel(prog.stage)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('Сохранение экспортировано в JSON');
  };

  const handleRestoreBackup = (backupId: string) => {
    const found = backups.find((b) => b.id === backupId);
    if (!found) return;
    SFX.play('reset');
    const restored = normalizeProgress(found.progress);
    saveProgress(restored);
    setProg(restored);
    setViewChapter(getChapterIndex(restored.stage));
    setModal(null);
    showToast(`Откат выполнен: ${found.reason}`);
  };

  // 4.3 «Забрать всё»: одним нажатием собрать все готовые награды хаба.
  const handleClaimEverything = () => {
    const res = claimAllReadyRewards(prog);
    if (!res) return;
    SFX.play('victory');
    updateProg(() => res.prog);
    if (res.unlockedNames.length > 0) {
      recordBackup(res.prog, `Забрать всё: открыт ${res.unlockedNames.join(', ')}`);
    }
    const parts: string[] = [];
    if (res.gold > 0) parts.push(`+${res.gold.toLocaleString('ru-RU')} зол.`);
    if (res.diamonds > 0) parts.push(`+${res.diamonds} алм.`);
    if (res.scrolls > 0) parts.push(`+${res.scrolls} свит.`);
    if (res.emblems > 0) parts.push(`+${res.emblems} эмбл.`);
    if (res.forge > 0) parts.push(`+${res.forge} горн`);
    if (res.unlockedNames.length > 0) parts.push(`герой: ${res.unlockedNames.join(', ')}`);
    showToast(`Собрано наград: ${res.count} (${res.categories.join(', ')}) · ${parts.join(' · ')}`);
  };

  return {
    handleExportJson,
    handleRestoreBackup,
    handleClaimEverything,
  };
}