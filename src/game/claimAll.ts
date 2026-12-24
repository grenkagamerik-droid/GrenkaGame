// 4.3 «Забрать всё»: собирает разом все готовые награды хаба — квесты, достижения,
// вехи Пути Пламени, галерею героев, сундуки глав, сундуки Мирового Лорда и Сезон-пасс.
// Единственный источник правды для кнопки: и счётчик бейджа, и сама выдача считаются здесь.
import {
  ACHIEVEMENT_DEFS,
  CHAPTER_CHEST_DIAMONDS,
  CHAPTER_CHEST_SCROLLS,
  DAILY_QUEST_DEFS,
  GALLERY_REWARD_DIAMONDS,
  LEAGUE_CHEST_DIAMONDS,
  LEAGUE_CHEST_SCROLLS,
  HERO_DB,
  MAX_CAMPAIGN_CHAPTERS,
  ROAD_OF_EMBERS_MILESTONES,
  WORLD_BOSS_TIERS,
  applyHeroShards,
  getClaimableAchievementCount,
  getClaimableQuestCount,
  getClaimableRoadCount,
  getDailyQuests,
  getRoadMilestoneProgress,
  getUnlockedHeroIds,
  getWorldBossClaimSummary,
  isChapterChestReady,
  isLeagueChestReady,
  getLeagueSeason,
} from './data.ts';
import { claimSeasonRewards } from './season.ts';
import type { GameProgress } from './types.ts';

export interface ClaimAllResult {
  prog: GameProgress;
  /** Сколько наград (штук) забрано — для тоста «Получено N наград». */
  count: number;
  gold: number;
  diamonds: number;
  scrolls: number;
  emblems: number;
  forge: number;
  /** Подписи категорий: «Квесты ×3», «Путь Пламени ×2» … */
  categories: string[];
  /** Имена героев, открытых осколками из вех Пути. */
  unlockedNames: string[];
}

function countChapterChests(prog: GameProgress): number {
  let n = 0;
  for (let i = 0; i < MAX_CAMPAIGN_CHAPTERS; i += 1) {
    if (isChapterChestReady(prog, i)) n += 1;
  }
  return n;
}

function countLeagueChest(prog: GameProgress): number {
  return isLeagueChestReady(prog) ? 1 : 0;
}

function countGalleryPending(prog: GameProgress): number {
  const claimed = prog.galleryClaimed || [];
  return getUnlockedHeroIds(prog).filter((id) => !claimed.includes(id)).length;
}

function countWorldBossPending(prog: GameProgress): number {
  for (let i = WORLD_BOSS_TIERS.length - 1; i >= 0; i -= 1) {
    const claim = getWorldBossClaimSummary(prog, WORLD_BOSS_TIERS[i].tier);
    if (claim) return claim.tiers.length;
  }
  return 0;
}

/** Сколько наград готово к получению прямо сейчас (для бейджа на хабе). */
export function getClaimAllCount(prog: GameProgress): number {
  const quests = getClaimableQuestCount(prog);
  const ach = getClaimableAchievementCount(prog);
  const road = getClaimableRoadCount(prog);
  const gallery = countGalleryPending(prog);
  const chapters = countChapterChests(prog);
  const leagueChest = countLeagueChest(prog);
  const wb = countWorldBossPending(prog);
  let pass = 0;
  const free = claimSeasonRewards(prog, 'free');
  if (free) pass += free.levels.length;
  const prem = claimSeasonRewards(free ? free.prog : prog, 'premium');
  if (prem) pass += prem.levels.length;
  return quests + ach + road + gallery + chapters + leagueChest + wb + pass;
}

/**
 * Забрать все готовые награды одним махом. Возвращает null, если забирать нечего.
 * Чистая функция: вызывающий сам применяет `res.prog` (updateProg(() => res.prog)).
 */
export function claimAllReadyRewards(prog: GameProgress, now: number = Date.now()): ClaimAllResult | null {
  let next: GameProgress = prog;
  let count = 0;
  let gold = 0;
  let diamonds = 0;
  let scrolls = 0;
  let emblems = 0;
  let forge = 0;
  const categories: string[] = [];
  const unlockedNames: string[] = [];

  // 1. Ежедневные поручения.
  {
    const q = getDailyQuests(next);
    const progressValues = [q.battlesWon, q.summonsDone, q.upgradesOrCombos];
    const claimed = [...q.claimed] as [boolean, boolean, boolean];
    let n = 0;
    let addGold = 0;
    let addDia = 0;
    let addScr = 0;
    DAILY_QUEST_DEFS.forEach((def, idx) => {
      if (!claimed[idx] && progressValues[idx] >= def.target) {
        claimed[idx] = true;
        addGold += def.gold;
        addDia += def.diamonds;
        addScr += def.scrolls;
        n += 1;
      }
    });
    if (n > 0) {
      gold += addGold;
      diamonds += addDia;
      scrolls += addScr;
      next = {
        ...next,
        gold: next.gold + addGold,
        diamonds: next.diamonds + addDia,
        scrolls: (next.scrolls ?? 0) + addScr,
        quests: { ...getDailyQuests(next), claimed },
      };
      count += n;
      categories.push(`Квесты ×${n}`);
    }
  }

  // 2. Достижения.
  {
    const claimed = new Set(next.achievementsClaimed || []);
    const ready = ACHIEVEMENT_DEFS.filter((a) => {
      if (claimed.has(a.id)) return false;
      const pr = a.getProgress(next);
      return pr.current >= pr.target;
    });
    if (ready.length > 0) {
      let addGold = 0;
      let addDia = 0;
      let addScr = 0;
      for (const a of ready) {
        addGold += a.gold;
        addDia += a.diamonds;
        addScr += a.scrolls;
      }
      gold += addGold;
      diamonds += addDia;
      scrolls += addScr;
      next = {
        ...next,
        gold: next.gold + addGold,
        diamonds: next.diamonds + addDia,
        scrolls: (next.scrolls ?? 0) + addScr,
        achievementsClaimed: [...(next.achievementsClaimed || []), ...ready.map((a) => a.id)],
      };
      count += ready.length;
      categories.push(`Достижения ×${ready.length}`);
    }
  }

  // 3. Вехи Пути Пламени (осколки могут открыть героя — тогда галерея ниже увидит его).
  {
    const claimedSet = new Set(next.roadClaimed || []);
    const ready = ROAD_OF_EMBERS_MILESTONES.filter(
      (m) => !claimedSet.has(m.id) && getRoadMilestoneProgress(next, m) >= m.targetValue
    );
    if (ready.length > 0) {
      let owned = next.owned;
      let addGold = 0;
      let addDia = 0;
      let addScr = 0;
      for (const m of ready) {
        addGold += m.gold;
        addDia += m.diamonds;
        addScr += m.scrolls;
        if (m.shards) {
          const applied = applyHeroShards(owned, m.shards.heroId, m.shards.count);
          owned = applied.nextOwned;
          addGold += applied.bonusGold;
          if (applied.unlockedNow) unlockedNames.push(HERO_DB[m.shards.heroId].name);
        }
      }
      gold += addGold;
      diamonds += addDia;
      scrolls += addScr;
      next = {
        ...next,
        gold: next.gold + addGold,
        diamonds: next.diamonds + addDia,
        scrolls: (next.scrolls ?? 0) + addScr,
        owned,
        roadClaimed: Array.from(new Set([...(next.roadClaimed || []), ...ready.map((m) => m.id)])),
      };
      count += ready.length;
      categories.push(`Путь Пламени ×${ready.length}`);
    }
  }

  // 4. Галерея героев.
  {
    const pending = countGalleryPending(next);
    if (pending > 0) {
      const dia = pending * GALLERY_REWARD_DIAMONDS;
      diamonds += dia;
      next = {
        ...next,
        diamonds: next.diamonds + dia,
        galleryClaimed: Array.from(new Set([...(next.galleryClaimed || []), ...getUnlockedHeroIds(next)])),
      };
      count += pending;
      categories.push(`Галерея ×${pending}`);
    }
  }

  // 5. Сундуки глав.
  {
    const readyIdx: number[] = [];
    for (let i = 0; i < MAX_CAMPAIGN_CHAPTERS; i += 1) {
      if (isChapterChestReady(next, i)) readyIdx.push(i);
    }
    if (readyIdx.length > 0) {
      const addDia = CHAPTER_CHEST_DIAMONDS * readyIdx.length;
      const addScr = CHAPTER_CHEST_SCROLLS * readyIdx.length;
      diamonds += addDia;
      scrolls += addScr;
      next = {
        ...next,
        diamonds: next.diamonds + addDia,
        scrolls: (next.scrolls ?? 0) + addScr,
        chapterChestsClaimed: Array.from(new Set([...(next.chapterChestsClaimed || []), ...readyIdx])),
      };
      count += readyIdx.length;
      categories.push(`Сундуки глав ×${readyIdx.length}`);
    }
  }

  // 5b. 4.4: Сундук лиги — после всех 10 туров сезона, один раз за seasonKey.
  {
    const season = getLeagueSeason(next, now);
    if (isLeagueChestReady(next, now)) {
      diamonds += LEAGUE_CHEST_DIAMONDS;
      scrolls += LEAGUE_CHEST_SCROLLS;
      next = {
        ...next,
        diamonds: next.diamonds + LEAGUE_CHEST_DIAMONDS,
        scrolls: (next.scrolls ?? 0) + LEAGUE_CHEST_SCROLLS,
        leagueChestsClaimed: Array.from(new Set([...(next.leagueChestsClaimed || []), season.seasonKey])),
      };
      count += 1;
      categories.push('Сундук лиги ×1');
    }
  }

  // 6. Сундуки Мирового Лорда (все накопившиеся тиры разом).
  {
    let claim = null as ReturnType<typeof getWorldBossClaimSummary> | null;
    for (let i = WORLD_BOSS_TIERS.length - 1; i >= 0; i -= 1) {
      claim = getWorldBossClaimSummary(next, WORLD_BOSS_TIERS[i].tier);
      if (claim) break;
    }
    if (claim) {
      gold += claim.gold;
      diamonds += claim.diamonds;
      scrolls += claim.scrolls;
      next = {
        ...next,
        gold: next.gold + claim.gold,
        diamonds: next.diamonds + claim.diamonds,
        scrolls: (next.scrolls ?? 0) + claim.scrolls,
        worldBossClaimedTier: claim.tier,
      };
      count += claim.tiers.length;
      categories.push(`Мировой Лорд ×${claim.tiers.length}`);
    }
  }

  // 7. Сезон-пасс: бесплатная и премиум-ветки.
  {
    const free = claimSeasonRewards(next, 'free', undefined, now);
    if (free) {
      next = free.prog;
      gold += free.gold;
      diamonds += free.diamonds;
      scrolls += free.scrolls;
      emblems += free.emblems;
      forge += free.forge;
      count += free.levels.length;
      categories.push(`Сезон-пасс ×${free.levels.length}`);
    }
    const prem = claimSeasonRewards(next, 'premium', undefined, now);
    if (prem) {
      next = prem.prog;
      gold += prem.gold;
      diamonds += prem.diamonds;
      scrolls += prem.scrolls;
      emblems += prem.emblems;
      forge += prem.forge;
      count += prem.levels.length;
      categories.push(`Премиум-пасс ×${prem.levels.length}`);
    }
  }

  if (count === 0) return null;
  return { prog: next, count, gold, diamonds, scrolls, emblems, forge, categories, unlockedNames };
}
