// Навигация по хабу (сутки №3, блок 1, шаг 1j).
// Механический перенос из App.tsx без изменения поведения: те же клики SFX,
// сброс боя/модалок и режимов экрана.
import { useCallback } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { SFX } from '../game/audio';
import type { ChallengesTab } from '../components/ArenaLeagueView';
import type { ActiveModal } from '../components/GameModals';
import type { BattleStartConfig, HubScreen, PlayableHeroId } from '../game/types';

export interface HubNavigationDeps {
  setScreen: Dispatch<SetStateAction<HubScreen>>;
  setChallengesTab: Dispatch<SetStateAction<ChallengesTab>>;
  setSuburbMode: Dispatch<SetStateAction<ChallengesTab | null>>;
  setHeroStudioMode: Dispatch<SetStateAction<'list' | 'detail'>>;
  setSelectedStudioHero: Dispatch<SetStateAction<PlayableHeroId>>;
  setViewChapter: Dispatch<SetStateAction<number>>;
  setBattleConfig: Dispatch<SetStateAction<BattleStartConfig | null>>;
  setModal: Dispatch<SetStateAction<ActiveModal>>;
}

export function useHubNavigation(deps: HubNavigationDeps) {
  const {
    setScreen,
    setChallengesTab,
    setSuburbMode,
    setHeroStudioMode,
    setSelectedStudioHero,
    setViewChapter,
    setBattleConfig,
    setModal,
  } = deps;

  const goScreen = useCallback((next: HubScreen, mapChapterOverride?: number) => {
    SFX.play('click');
    document.querySelector('main')?.scrollTo({ top: 0 });
    setBattleConfig(null);
    setModal(null);
    if (next === 'map' && mapChapterOverride !== undefined) {
      setViewChapter(mapChapterOverride);
    }
    if (next === 'arena') {
      setSuburbMode(null);
    }
    if (next === 'heroes') {
      setHeroStudioMode('list');
    }
    setScreen(next);
  }, [setBattleConfig, setModal, setViewChapter, setSuburbMode, setHeroStudioMode, setScreen]);

  const openChallenges = useCallback((tab: ChallengesTab) => {
    SFX.play('click');
    document.querySelector('main')?.scrollTo({ top: 0 });
    setChallengesTab(tab);
    setSuburbMode(tab);
    setBattleConfig(null);
    setModal(null);
    setScreen('arena');
  }, [setChallengesTab, setSuburbMode, setBattleConfig, setModal, setScreen]);

  const openHeroStudio = useCallback((heroId?: PlayableHeroId) => {
    SFX.play('click');
    document.querySelector('main')?.scrollTo({ top: 0 });
    setBattleConfig(null);
    setModal(null);
    if (heroId) {
      setSelectedStudioHero(heroId);
      setHeroStudioMode('detail');
    } else {
      setHeroStudioMode('list');
    }
    setScreen('heroes');
  }, [setBattleConfig, setModal, setSelectedStudioHero, setHeroStudioMode, setScreen]);

  return { goScreen, openChallenges, openHeroStudio };
}