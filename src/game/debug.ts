// 6.6 Debug-оверлей (?debug=1): чистые помощники, тестируются в Node.
import type { GameProgress, PlayableHeroId } from './types.ts';

/** Включён ли отладочный режим: `?debug=1` в адресе страницы. */
export function isDebugEnabled(search: string): boolean {
  try {
    return new URLSearchParams(search).get('debug') === '1';
  } catch {
    return false;
  }
}

/** FPS из числа кадров за окно (мс). Ноль/мусор → 0, без деления на ноль. */
export function fpsFromFrames(frames: number, ms: number): number {
  if (!Number.isFinite(frames) || !Number.isFinite(ms) || ms <= 0 || frames <= 0) return 0;
  return Math.round((frames * 1000) / ms);
}

/** Отладочный сейв: много золота/алмазов, все герои открыты и прокачаны. Детерминирован. */
export function debugSeedProgress(base: GameProgress): GameProgress {
  const owned = { ...base.owned };
  for (const id of Object.keys(owned) as PlayableHeroId[]) {
    const h = owned[id];
    owned[id] = {
      ...h,
      level: Math.max(h.level, 60),
      stars: Math.max(h.stars, 5),
      unlocked: true,
      shards: Math.max(h.shards ?? 0, 200),
      awakened: Math.max(h.awakened ?? 0, 1),
    };
  }
  return {
    ...base,
    gold: base.gold + 500_000,
    diamonds: base.diamonds + 20_000,
    scrolls: (base.scrolls ?? 0) + 30,
    stage: Math.max(base.stage, 21),
    towerFloor: Math.max(base.towerFloor ?? 1, 30),
    tutorialStep: 4,
    owned,
  };
}
