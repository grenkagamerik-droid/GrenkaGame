// Чистая логика ростера героев (сутки №3, блок 1, шаг 1m).
// Механический перенос из HeroStudioView.tsx без изменения поведения:
// те же фильтры, тот же порядок сортировки, та же формула стоимости апгрейда.
import {
  getEffectiveHeroLevel,
  getHeroPower,
  HERO_DB,
  isHeroUnlocked,
  PLAYABLE_IDS,
} from './data';
import type { FactionId, GameProgress, PlayableHeroId } from './types';

export type FactionRailKey = 'all' | FactionId;
export type RosterSortKey = 'power' | 'level' | 'stars';
export type RosterQuickFilter = 'all' | 'squad' | 'upgradable';
export type RosterListMode = 'roster' | 'gallery';

export function computeUpgradeCost(startLevel: number, steps: number): number {
  let total = 0;
  for (let i = 0; i < steps; i++) {
    total += (startLevel + i) * 180;
  }
  return total;
}

export interface RosterFilterInput {
  prog: GameProgress;
  factionFilter: FactionRailKey;
  roleFilter: string;
  quickFilter: RosterQuickFilter;
  searchQuery: string;
  listMode: RosterListMode;
  sortBy: RosterSortKey;
  galleryClaimedSet: Set<PlayableHeroId>;
}

/** Отфильтрованный и отсортированный список героев (перенос useMemo из HeroStudioView). */
export function filterRosterIds(input: RosterFilterInput): PlayableHeroId[] {
  const {
    prog,
    factionFilter,
    roleFilter,
    quickFilter,
    searchQuery,
    listMode,
    sortBy,
    galleryClaimedSet,
  } = input;
  const query = searchQuery.trim().toLowerCase();
  const base = PLAYABLE_IDS.filter((id) => {
    const h = HERO_DB[id];
    if (factionFilter !== 'all' && h.faction !== factionFilter && h.faction2 !== factionFilter) {
      return false;
    }
    if (roleFilter !== 'all' && h.role !== roleFilter) return false;
    if (query && !h.name.toLowerCase().includes(query)) return false;
    if (quickFilter === 'squad' && !prog.squad.includes(id)) return false;
    if (quickFilter === 'upgradable') {
      const own = prog.owned[id];
      if (isHeroUnlocked(prog, id)) {
        if (prog.gold < computeUpgradeCost(own.level, 1)) return false;
      } else if ((own.shards ?? 0) < (h.unlockShards ?? 30)) {
        return false;
      }
    }
    return true;
  });
  return [...base].sort((a, b) => {
    const aUnlocked = isHeroUnlocked(prog, a);
    const bUnlocked = isHeroUnlocked(prog, b);
    const aCraft = !aUnlocked && (prog.owned[a].shards ?? 0) >= (HERO_DB[a].unlockShards ?? 30);
    const bCraft = !bUnlocked && (prog.owned[b].shards ?? 0) >= (HERO_DB[b].unlockShards ?? 30);
    if (aCraft !== bCraft) return aCraft ? -1 : 1;
    if (aUnlocked !== bUnlocked) return aUnlocked ? -1 : 1;
    if (aUnlocked && bUnlocked) {
      if (listMode === 'gallery') {
        const aUnclaimed = !galleryClaimedSet.has(a);
        const bUnclaimed = !galleryClaimedSet.has(b);
        if (aUnclaimed !== bUnclaimed) return aUnclaimed ? -1 : 1;
      }
      if (sortBy === 'level') {
        const lvlDiff = getEffectiveHeroLevel(prog, b) - getEffectiveHeroLevel(prog, a);
        if (lvlDiff !== 0) return lvlDiff;
      } else if (sortBy === 'stars') {
        const starDiff = prog.owned[b].stars - prog.owned[a].stars;
        if (starDiff !== 0) return starDiff;
      } else {
        const aMain = prog.squad.indexOf(a);
        const bMain = prog.squad.indexOf(b);
        const aScore = aMain >= 0 && aMain < prog.format ? 2 : aMain >= 0 ? 1 : 0;
        const bScore = bMain >= 0 && bMain < prog.format ? 2 : bMain >= 0 ? 1 : 0;
        if (aScore !== bScore) return bScore - aScore;
      }
      return getHeroPower(prog, b) - getHeroPower(prog, a);
    }
    const aShards = prog.owned[a].shards ?? 0;
    const bShards = prog.owned[b].shards ?? 0;
    return bShards - aShards;
  });
}