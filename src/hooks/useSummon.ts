// 21-HERO GACHA SUMMON ENGINE (с сутки №3, блок 1, шаг 1f).
// Механический перенос из App.tsx без изменения поведения: тот же pity,
// те же шансы, те же разблокировки/осколки/звёзды и рекорды бэкапов.
import {
  getDailyQuests,
  getFreeSummonRemainingMs,
  getHeroFactions,
  HERO_DB,
  LEGEND_HERO_IDS,
  PLAYABLE_IDS,
  SACRED_PITY_MAX,
  SSR_LEGEND_IDS,
  SUMMON_PITY_MAX,
} from '../game/data';
import type {
  FactionId,
  GameProgress,
  PlayableHeroId,
  SummonBannerMode,
  SummonPullResult,
  SummonRarity,
} from '../game/types';

export interface SummonDeps {
  prog: GameProgress;
  showToast: (msg: string) => void;
  updateProg: (updater: (prev: GameProgress) => GameProgress) => void;
  recordBackup: (prog: GameProgress, label: string) => void;
}

export function useSummon(deps: SummonDeps) {
  const { prog, showToast, updateProg, recordBackup } = deps;

  const handleSummon = (
    count: 1 | 5,
    mode: SummonBannerMode,
    useFree: boolean
  ): SummonPullResult[] | null => {
    const isSacred = mode === 'sacred';
    const scrollsAvail = prog.scrolls ?? 0;
    const diaCost = isSacred ? (count === 5 ? 1800 : 400) : count === 5 ? 1350 : 300;
    let useScrolls = 0;
    let useDiamonds = 0;

    if (useFree) {
      if (getFreeSummonRemainingMs(prog) > 0) {
        showToast('Бесплатный свиток ещё восстанавливается');
        return null;
      }
    } else if (scrollsAvail >= count) {
      useScrolls = count;
    } else if (prog.diamonds >= diaCost) {
      useDiamonds = diaCost;
    } else {
      showToast('Недостаточно свитков и алмазов');
      return null;
    }

    const wishHero: PlayableHeroId = prog.summonWish || 'aevira';
    const targetFaction: FactionId = prog.summonFaction || 'light';
    const factionPool = PLAYABLE_IDS.filter((id) => getHeroFactions(id).includes(targetFaction));
    const urPool: PlayableHeroId[] = ['aevira', 'maltheon'];
    const ssrLegends: PlayableHeroId[] = SSR_LEGEND_IDS;

    let normalPity = prog.summonPity ?? 0;
    let sacredPity = prog.sacredPity ?? 0;
    let totalGoldBonus = 0;
    let anyNewUnlock = false;
    let unlockedHeroName = '';

    const nextOwned: Record<PlayableHeroId, GameProgress['owned'][PlayableHeroId]> = { ...prog.owned };
    const results: SummonPullResult[] = [];

    for (let i = 0; i < count; i++) {
      let isPity = false;
      let rarity: SummonRarity = 'standard';

      if (isSacred) {
        sacredPity += 1;
        if (sacredPity >= SACRED_PITY_MAX) {
          isPity = true;
          rarity = 'mythic';
          sacredPity = 0;
        } else if (Math.random() < 0.24) {
          rarity = 'radiant';
        }
      } else {
        normalPity += 1;
        if (normalPity >= SUMMON_PITY_MAX) {
          isPity = true;
          rarity = 'mythic';
          normalPity = 0;
        } else if (Math.random() < 0.18) {
          rarity = 'radiant';
        }
      }

      // Pick hero id based on altar mechanics
      let id: PlayableHeroId;
      if (isSacred) {
        if (isPity) {
          // Guaranteed Order/Chaos UR legend (prefer still-locked UR first!)
          const lockedUr = urPool.filter((u) => !nextOwned[u].unlocked);
          const pickFrom = lockedUr.length > 0 ? lockedUr : urPool;
          id = pickFrom[Math.floor(Math.random() * pickFrom.length)];
        } else {
          const r = Math.random();
          if (r < 0.22) {
            id = urPool[Math.floor(Math.random() * urPool.length)];
          } else if (r < 0.56) {
            id = ssrLegends[Math.floor(Math.random() * ssrLegends.length)];
          } else {
            id = PLAYABLE_IDS[Math.floor(Math.random() * PLAYABLE_IDS.length)];
          }
        }
      } else if (isPity && mode === 'wish') {
        id = wishHero;
      } else if (mode === 'faction' && factionPool.length > 0 && Math.random() < 0.72) {
        id = factionPool[Math.floor(Math.random() * factionPool.length)];
      } else if (mode === 'wish') {
        const weightedPool: PlayableHeroId[] = [...PLAYABLE_IDS, wishHero, wishHero, wishHero];
        id = weightedPool[Math.floor(Math.random() * weightedPool.length)];
      } else {
        // Ember altar: exciting chance at SSR legends too
        const r = Math.random();
        if (r < 0.28) {
          id = LEGEND_HERO_IDS[Math.floor(Math.random() * LEGEND_HERO_IDS.length)];
        } else {
          id = PLAYABLE_IDS[Math.floor(Math.random() * PLAYABLE_IDS.length)];
        }
      }

      const heroDef = HERO_DB[id];
      const curState = { ...nextOwned[id] };
      const wasUnlocked = curState.unlocked !== false;

      let isNewUnlock = false;
      let starsBefore = curState.stars;
      let starsAfter = curState.stars;
      let starsGained = 0;
      let shardsGained = 0;
      let bonusGold = rarity === 'mythic' ? 400 : 0;

      if (!wasUnlocked) {
        const reqShards = heroDef.unlockShards ?? 30;
        // Full unlock on pity, radiant/mythic, or lucky direct roll (45% SSR / 30% UR)
        const directUnlockChance = heroDef.tier === 'UR' ? 0.32 : 0.5;
        const instantUnlock = isPity || rarity !== 'standard' || Math.random() < directUnlockChance;

        if (instantUnlock) {
          curState.unlocked = true;
          isNewUnlock = true;
          anyNewUnlock = true;
          unlockedHeroName = heroDef.name;
          if (rarity === 'standard') rarity = heroDef.tier === 'UR' ? 'mythic' : 'radiant';
        } else {
          shardsGained = heroDef.tier === 'UR' ? 10 : 12;
          curState.shards = (curState.shards ?? 0) + shardsGained;
          if (curState.shards >= reqShards) {
            curState.unlocked = true;
            curState.shards = Math.max(0, curState.shards - reqShards);
            isNewUnlock = true;
            anyNewUnlock = true;
            unlockedHeroName = heroDef.name;
            rarity = heroDef.tier === 'UR' ? 'mythic' : 'radiant';
          }
        }
      } else {
        const addStars = rarity === 'standard' ? 1 : 2;
        starsAfter = Math.min(10, starsBefore + addStars);
        starsGained = starsAfter - starsBefore;
        const overflowStars = addStars - starsGained;
        if (overflowStars > 0) bonusGold += overflowStars * 550;
        curState.stars = starsAfter;
      }

      totalGoldBonus += bonusGold;
      nextOwned[id] = curState;

      results.push({
        id,
        rarity,
        tier: heroDef.tier,
        isNewUnlock,
        starsBefore,
        starsAfter,
        starsGained,
        shardsGained,
        bonusGold,
        isPity,
      });
    }

    const q = { ...getDailyQuests(prog) };
    q.summonsDone += count;
    const next: GameProgress = {
      ...prog,
      scrolls: (prog.scrolls ?? 0) - useScrolls,
      diamonds: prog.diamonds - useDiamonds,
      gold: prog.gold + totalGoldBonus,
      owned: nextOwned,
      summonPity: normalPity,
      sacredPity,
      freeSummonAt: useFree ? Date.now() : prog.freeSummonAt,
      totalSummons: (prog.totalSummons ?? 0) + count,
      quests: q,
    };
    updateProg(() => next);

    if (anyNewUnlock || count === 5) {
      recordBackup(
        next,
        anyNewUnlock ? `Призыв легенды: ${unlockedHeroName}` : `Серия 5× в Храме Призыва`
      );
    }

    return results;
  };

  return { handleSummon };
}