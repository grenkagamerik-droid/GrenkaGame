// Механика «удержание для апгрейда» в HeroStudioView (сутки №3, блок 1, шаг 1m).
// Механический перенос из HeroStudioView.tsx без изменения поведения: те же
// таймауты (340 мс до старта, 150 мс на тик), тот же levelBurst, тот же выход
// при нехватке золота.
import { useRef, useState } from 'react';
import { getHeroEffectiveStatsAtLevel } from '../game/data';
import type { GameProgress, PlayableHeroId } from '../game/types';

export interface LevelBurst {
  hp: number;
  atk: number;
  seq: number;
}

export interface HoldUpgradeDeps {
  prog: GameProgress;
  activeId: PlayableHeroId;
  unlocked: boolean;
  resonanceOn: boolean;
  resonanceLevel: number;
  ownLevel: number;
  effLevel: number;
  canAfford1: boolean;
  onQuickLevelUp: (id: PlayableHeroId, steps: 1 | 5) => boolean;
}

export function useHoldUpgrade(deps: HoldUpgradeDeps) {
  const {
    prog,
    activeId,
    unlocked,
    resonanceOn,
    resonanceLevel,
    ownLevel,
    effLevel,
    canAfford1,
    onQuickLevelUp,
  } = deps;

  const [levelBurst, setLevelBurst] = useState<LevelBurst | null>(null);
  const holdTimeoutRef = useRef<number | null>(null);
  const holdIntervalRef = useRef<number | null>(null);
  const latestUpgradeRef = useRef<() => void>(() => {});

  const curStats = getHeroEffectiveStatsAtLevel(prog, activeId, effLevel);

  const stopHoldUpgrade = () => {
    if (holdTimeoutRef.current !== null) {
      window.clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (holdIntervalRef.current !== null) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
  };

  const triggerUpgrade = (steps: 1 | 5) => {
    if (!unlocked) return;
    const afterLevel = resonanceOn ? Math.max(ownLevel + steps, resonanceLevel) : ownLevel + steps;
    const afterStats = getHeroEffectiveStatsAtLevel(prog, activeId, afterLevel);
    const ok = onQuickLevelUp(activeId, steps);
    if (ok) {
      setLevelBurst({
        hp: Math.max(0, afterStats.hp - curStats.hp),
        atk: Math.max(0, afterStats.atk - curStats.atk),
        seq: Date.now() + Math.random(),
      });
    } else {
      stopHoldUpgrade();
    }
  };

  latestUpgradeRef.current = () => triggerUpgrade(1);

  const startHoldUpgrade = () => {
    if (!canAfford1) return;
    triggerUpgrade(1);
    stopHoldUpgrade();
    holdTimeoutRef.current = window.setTimeout(() => {
      holdIntervalRef.current = window.setInterval(() => {
        latestUpgradeRef.current();
      }, 150);
    }, 340);
  };

  return { startHoldUpgrade, stopHoldUpgrade, triggerUpgrade, levelBurst };
}