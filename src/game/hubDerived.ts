// Производные данные хаба (сутки №3, блок 1, шаг 1g).
// Чистый перенос вычислений из App.tsx без изменения поведения: те же
// счётчики наград, алерты районов и флагманский герой.
import {
  getClaimableAchievementCount,
  getClaimableQuestCount,
  getClaimableRoadCount,
  getFreeSummonRemainingMs,
  getInstantRewardState,
  getUnlockedHeroIds,
  hasAnyClaimableChapterChest,
  HERO_DB,
  isHeroUnlocked,
  PLAYABLE_IDS,
  WORLD_BOSS_TIERS,
} from './data';
import { getClaimAllCount } from './claimAll';
import { getClaimableSeasonCounts, getSeasonInfo, getSeasonRank } from './season';
import type { GameProgress, PlayableHeroId } from './types';

export interface HubDerived {
  claimableQuests: number;
  seasonInfo: ReturnType<typeof getSeasonInfo>;
  seasonRank: ReturnType<typeof getSeasonRank>;
  seasonClaimable: number;
  claimableAch: number;
  claimableRoad: number;
  claimAllCount: number;
  scrollsCount: number;
  freeSummonReady: boolean;
  unlockedCount: number;
  unclaimedGalleryCount: number;
  craftableHeroCount: number;
  hasPendingLabRelics: boolean;
  hasBossChest: boolean;
  cityHasAlert: boolean;
  suburbHasAlert: boolean;
  campaignHasAlert: boolean;
  heroesHasAlert: boolean;
  codexHasAlert: boolean;
  flagshipId: PlayableHeroId;
}

export function getHubDerived(prog: GameProgress): HubDerived {
  const claimableQuests = getClaimableQuestCount(prog);
  const seasonInfo = getSeasonInfo();
  const seasonRank = getSeasonRank(prog.season?.gp ?? 0);
  const seasonClaimable = getClaimableSeasonCounts(prog).total;
  const claimableAch = getClaimableAchievementCount(prog);
  const claimableRoad = getClaimableRoadCount(prog);
  const claimAllCount = getClaimAllCount(prog);
  const scrollsCount = prog.scrolls ?? 0;
  const freeSummonReady = getFreeSummonRemainingMs(prog) === 0;
  const unlockedCount = getUnlockedHeroIds(prog).length;
  const unclaimedGalleryCount = getUnlockedHeroIds(prog).filter(
    (id) => !(prog.galleryClaimed || []).includes(id)
  ).length;
  const craftableHeroCount = PLAYABLE_IDS.filter(
    (id) => !isHeroUnlocked(prog, id) && (prog.owned[id].shards ?? 0) >= (HERO_DB[id].unlockShards ?? 30)
  ).length;
  const hasPendingLabRelics = (prog.labyrinth?.pendingChoices.length ?? 0) > 0;
  const hasBossChest = WORLD_BOSS_TIERS.some(
    (t) => (prog.worldBossBest ?? 0) >= t.threshold && (prog.worldBossClaimedTier ?? 0) < t.tier
  );

  const instantState = getInstantRewardState(prog);
  const cityHasAlert = freeSummonReady || claimableAch > 0;
  const suburbHasAlert = hasPendingLabRelics || hasBossChest;
  const campaignHasAlert =
    (instantState.remaining > 0 && instantState.nextCost === 0) || hasAnyClaimableChapterChest(prog);
  const heroesHasAlert = unclaimedGalleryCount > 0 || craftableHeroCount > 0;
  const codexHasAlert = claimableAch > 0;

  const flagshipId: PlayableHeroId =
    prog.flagshipHero && PLAYABLE_IDS.includes(prog.flagshipHero) && isHeroUnlocked(prog, prog.flagshipHero)
      ? prog.flagshipHero
      : prog.squad[0] || 'bramor';

  return {
    claimableQuests,
    seasonInfo,
    seasonRank,
    seasonClaimable,
    claimableAch,
    claimableRoad,
    claimAllCount,
    scrollsCount,
    freeSummonReady,
    unlockedCount,
    unclaimedGalleryCount,
    craftableHeroCount,
    hasPendingLabRelics,
    hasBossChest,
    cityHasAlert,
    suburbHasAlert,
    campaignHasAlert,
    heroesHasAlert,
    codexHasAlert,
    flagshipId,
  };
}