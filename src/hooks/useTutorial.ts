// Онбординг/туториал (сутки №3, блок 1, шаг 1h).
// Механический перенос из App.tsx без изменения поведения: тот же эффект
// авто-шага при старте боя, те же обработчики «Дальше»/«Пропустить».
import { useEffect } from 'react';
import { SFX } from '../game/audio';
import { getTutorialStepForView, nextTutorialStep } from '../game/tutorial';
import type { GameProgress } from '../game/types';

export interface TutorialDeps {
  prog: GameProgress;
  hasBattle: boolean;
  hasPreBattle: boolean;
  hasModal: boolean;
  updateProg: (updater: (prev: GameProgress) => GameProgress) => void;
}

export function useTutorial(deps: TutorialDeps) {
  const { prog, hasBattle, hasPreBattle, hasModal, updateProg } = deps;

  // 5.1: если игрок сразу нажал «Старт» с шага 0 — в бою показываем шаг 1 (про ульту).
  useEffect(() => {
    if (hasBattle && prog.tutorialStep === 0) {
      updateProg((p) => (p.tutorialStep === 0 ? { ...p, tutorialStep: 1 } : p));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasBattle]);

  // 5.1 Онбординг: «Дальше» ведёт по шагам, крестик закрывает обучение навсегда (step 4).
  const handleTutorialNext = () => {
    SFX.play('click');
    updateProg((p) => ({ ...p, tutorialStep: nextTutorialStep(p.tutorialStep ?? 0) }));
  };
  const handleTutorialSkip = () => {
    SFX.play('click');
    updateProg((p) => ({ ...p, tutorialStep: 4 }));
  };
  const tutorialStep = prog.tutorialStep ?? 4;
  const tutorialView = hasBattle ? 'battle' : hasPreBattle ? 'prep' : 'hub';
  const tutorialVisibleStep = getTutorialStepForView(tutorialStep, tutorialView, hasModal);

  return {
    tutorialStep,
    tutorialVisibleStep,
    handleTutorialNext,
    handleTutorialSkip,
  };
}