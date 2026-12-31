// Звук и арт-atlases (сутки №3, блок 1, шаг 1j).
// Механический перенос эффектов из App.tsx без изменения поведения:
// инициализация ArtStore + IndexedDB, разблокировка SFX по первому тапу,
// синхронизация mute/громкости/«тихий хаб»/музыки главы.
import { useEffect } from 'react';
import { ArtStore } from '../game/art';
import { SFX } from '../game/audio';
import type { GameProgress } from '../game/types';

export interface AudioSyncDeps {
  prog: GameProgress;
  inBattle: boolean;
  musicEnabled: boolean;
  currentChapter: number;
  setArtVersion: (updater: (v: number) => number) => void;
  showToast: (msg: string) => void;
}

export function useAudioSync(deps: AudioSyncDeps) {
  const { prog, inBattle, musicEnabled, currentChapter, setArtVersion, showToast } = deps;

  // Initialize Art Atlases + IndexedDB custom overrides once
  useEffect(() => {
    const unsub = ArtStore.subscribe(() => setArtVersion((v) => v + 1));
    ArtStore.init().catch(() => showToast('Не удалось загрузить иллюстрации'));
    const unlock = () => SFX.unlock();
    window.addEventListener('pointerup', unlock, { once: true });
    return () => {
      unsub();
      window.removeEventListener('pointerup', unlock);
    };
  }, [showToast, setArtVersion]);

  // Sync SFX mute setting & ambient music chapter
  useEffect(() => {
    SFX.enabled = !prog.muted;
  }, [prog.muted]);

  // 5.3: громкость эффектов и «тихий хаб» (в бою звук боя остаётся полным)
  useEffect(() => {
    SFX.setVolume(prog.sfxVolume ?? 1);
  }, [prog.sfxVolume]);

  useEffect(() => {
    SFX.quietHub = !!(prog.quietHub && !inBattle);
  }, [prog.quietHub, inBattle]);

  useEffect(() => {
    SFX.setMusic(musicEnabled, currentChapter);
  }, [musicEnabled, currentChapter]);
}