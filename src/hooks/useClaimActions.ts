// Награды и претензии (сутки №3, блок 1, шаг 1f).
// Механический перенос функций из App.tsx без изменения поведения:
// AFK-сундук, мгновенная добыча, сундуки глав и лиги, сезон-пасс, миссии,
// ежедневные квесты, достижения, сундуки Мирового Лорда.
import { SFX } from '../game/audio';
import { applyDailyBonus, getDailyBonus } from '../game/dailyBonus';
import {
  ACHIEVEMENT_DEFS,
  CHAPTER_CHEST_DIAMONDS,
  CHAPTER_CHEST_SCROLLS,
  DAILY_QUEST_DEFS,
  getAfkRewards,
  getDailyQuests,
  getInstantRewardState,
  getLeagueSeason,
  getWorldBossClaimSummary,
  HERO_DB,
  isChapterChestReady,
  isLeagueChestReady,
  LEAGUE_CHEST_DIAMONDS,
  LEAGUE_CHEST_SCROLLS,
  WORLD_BOSS_TIERS,
} from '../game/data';
import {
  buySeasonPremium,
  claimSeasonMission,
  claimSeasonRanks,
  claimSeasonRewards,
} from '../game/season';
import type { GameProgress } from '../game/types';

export interface ClaimActionsDeps {
  prog: GameProgress;
  showToast: (msg: string) => void;
  updateProg: (updater: (prev: GameProgress) => GameProgress) => void;
  recordBackup: (prog: GameProgress, label: string) => void;
}

export function useClaimActions(deps: ClaimActionsDeps) {
  const { prog, showToast, updateProg, recordBackup } = deps;

  const handleQuickClaimAfk = (): { gold: number; dia: number } | null => {
    const d = getAfkRewards(prog);
    if (d.gold <= 0 && d.dia <= 0) {
      showToast('Сундук пока копится');
      return null;
    }
    SFX.play('coin');
    updateProg((prev) => ({
      ...prev,
      gold: prev.gold + d.gold,
      diamonds: prev.diamonds + d.dia,
      lastAfk: Date.now(),
    }));
    showToast(`Собрано: +${d.gold.toLocaleString('ru-RU')} зол. и +${d.dia} алм.`);
    return { gold: d.gold, dia: d.dia };
  };

  const handleClaimAfk = () => {
    handleQuickClaimAfk();
  };

  // Ежедневный бонус входа (день 4): цикл 7 дней, серия по подряд идущим дням.
  const handleClaimDailyBonus = () => {
    const now = Date.now();
    const view = getDailyBonus(prog, now);
    if (!view.canClaim) return;
    SFX.play('coin');
    updateProg(() => applyDailyBonus(prog, now));
    showToast(
      `Ежедневный бонус, день ${view.day}/7: +${view.gold.toLocaleString('ru-RU')} зол.${
        view.diamonds > 0 ? ` · +${view.diamonds} алм.` : ''
      }`
    );
  };

  const handleClaimInstantReward = (): { gold: number; dia: number } | null => {
    const state = getInstantRewardState(prog);
    if (state.remaining <= 0) {
      showToast('Дневной лимит мгновенных наград исчерпан');
      return null;
    }
    if (prog.diamonds < state.nextCost) {
      showToast(`Недостаточно алмазов (нужно ${state.nextCost})`);
      return null;
    }
    SFX.play('victory');
    updateProg((prev) => ({
      ...prev,
      gold: prev.gold + state.gold,
      diamonds: prev.diamonds - state.nextCost + state.dia,
      instantReward: { dayKey: state.dayKey, count: state.count + 1 },
    }));
    const netDia = state.dia - state.nextCost;
    const costNote =
      state.nextCost > 0
        ? ` (−${state.nextCost} 💎, итого ${netDia >= 0 ? '+' : '−'}${Math.abs(netDia)})`
        : '';
    showToast(
      `Мгновенная добыча: +${state.gold.toLocaleString('ru-RU')} зол. · +${state.dia} алм.${costNote}`
    );
    // Возвращаем чистую дельту: всплывашка на карте показывает именно её.
    return { gold: state.gold, dia: netDia };
  };

  const handleClaimChapterChest = (chapterIdx: number) => {
    if (!isChapterChestReady(prog, chapterIdx)) return;
    SFX.play('victory');
    const next: GameProgress = {
      ...prog,
      diamonds: prog.diamonds + CHAPTER_CHEST_DIAMONDS,
      scrolls: (prog.scrolls ?? 0) + CHAPTER_CHEST_SCROLLS,
      chapterChestsClaimed: Array.from(new Set([...(prog.chapterChestsClaimed || []), chapterIdx])),
    };
    updateProg(() => next);
    recordBackup(next, `Награда главы ${chapterIdx + 1}`);
    showToast(
      `Глава ${chapterIdx + 1} закрыта: +${CHAPTER_CHEST_DIAMONDS} алм. · +${CHAPTER_CHEST_SCROLLS} свиток!`
    );
  };

  // 4.4: Сундук лиги — после всех 10 туров сезона (один раз за seasonKey).
  const handleClaimLeagueChest = () => {
    if (!isLeagueChestReady(prog)) return;
    const seasonKey = getLeagueSeason(prog).seasonKey;
    SFX.play('victory');
    const next: GameProgress = {
      ...prog,
      diamonds: prog.diamonds + LEAGUE_CHEST_DIAMONDS,
      scrolls: (prog.scrolls ?? 0) + LEAGUE_CHEST_SCROLLS,
      leagueChestsClaimed: Array.from(new Set([...(prog.leagueChestsClaimed || []), seasonKey])),
    };
    updateProg(() => next);
    recordBackup(next, 'Сундук лиги');
    showToast(
      `Сундук лиги: +${LEAGUE_CHEST_DIAMONDS} алм. · +${LEAGUE_CHEST_SCROLLS} свитка!`
    );
  };

  // === СЕЗОН ПЛАМЕНИ: действия экрана сезона ===
  const handleBuySeasonPremium = () => {
    const next = buySeasonPremium(prog);
    if (!next) {
      showToast(prog.season?.premium ? 'Премиум сезона уже открыт' : 'Недостаточно алмазов (нужно 500)');
      return;
    }
    SFX.play('victory');
    updateProg(() => next);
    showToast('Премиум-ветка Сезона Пламени открыта!');
  };

  const applySeasonClaim = (res: ReturnType<typeof claimSeasonRewards>) => {
    if (!res) return false;
    SFX.play('victory');
    updateProg(() => res.prog);
    const parts = [`+${res.gold} зол.`];
    if (res.diamonds > 0) parts.push(`+${res.diamonds} алм.`);
    if (res.scrolls > 0) parts.push(`+${res.scrolls} свит.`);
    if (res.shardsAdded.length > 0) {
      parts.push(res.shardsAdded.map((sh) => `+${sh.count} оск. ${HERO_DB[sh.heroId].name}`).join(', '));
    }
    showToast(`Сезон-пасс (${res.levels.length} ур.): ${parts.join(' · ')}`);
    return true;
  };

  const handleClaimSeasonFree = (levels?: number[]) => {
    applySeasonClaim(claimSeasonRewards(prog, 'free', levels));
  };

  const handleClaimSeasonPremium = (levels?: number[]) => {
    applySeasonClaim(claimSeasonRewards(prog, 'premium', levels));
  };

  const handleClaimSeasonAll = () => {
    const a = claimSeasonRewards(prog, 'free');
    const afterFree = a ? a.prog : prog;
    const b = claimSeasonRewards(afterFree, 'premium');
    if (!a && !b) return;
    SFX.play('victory');
    const finalProg = b ? b.prog : afterFree;
    updateProg(() => finalProg);
    const gold = (a?.gold ?? 0) + (b?.gold ?? 0);
    const dia = (a?.diamonds ?? 0) + (b?.diamonds ?? 0);
    const n = (a?.levels.length ?? 0) + (b?.levels.length ?? 0);
    showToast(`Сезон-пасс: забрано ${n} наград · +${gold} зол. · +${dia} алм.`);
  };

  const handleClaimWeeklyMission = (id: string) => {
    const res = claimSeasonMission(prog, id, 'weekly');
    if (!res) return;
    SFX.play('victory');
    updateProg(() => res.prog);
    showToast(`Недельная миссия выполнена: +${res.gp} GP${res.gold ? ` · +${res.gold} зол.` : ''}`);
  };

  const handleClaimSeasonMission = (id: string) => {
    const res = claimSeasonMission(prog, id, 'season');
    if (!res) return;
    SFX.play('victory');
    updateProg(() => res.prog);
    showToast(`Сезонная миссия выполнена: +${res.gp} GP${res.diamonds ? ` · +${res.diamonds} алм.` : ''}`);
  };

  const handleClaimSeasonRanks = () => {
    const res = claimSeasonRanks(prog);
    if (!res) return;
    SFX.play('victory');
    updateProg(() => res.prog);
    showToast(`Ранг сезона: ${res.titles.map((t) => t.replace('Титул: ', '')).join(', ')} · +${res.diamonds} алм.`);
  };

  const handleClaimQuest = (idx: 0 | 1 | 2) => {
    const q = getDailyQuests(prog);
    const def = DAILY_QUEST_DEFS[idx];
    const progressValues = [q.battlesWon, q.summonsDone, q.upgradesOrCombos];
    if (q.claimed[idx] || progressValues[idx] < def.target) return;

    SFX.play('coin');
    updateProg((prev) => {
      const nextQ = {
        ...getDailyQuests(prev),
        claimed: [...getDailyQuests(prev).claimed] as [boolean, boolean, boolean],
      };
      nextQ.claimed[idx] = true;
      return {
        ...prev,
        gold: prev.gold + def.gold,
        diamonds: prev.diamonds + def.diamonds,
        scrolls: (prev.scrolls ?? 0) + def.scrolls,
        quests: nextQ,
      };
    });
    showToast(
      `Награда: +${def.gold} зол. · +${def.diamonds} алм.${def.scrolls > 0 ? ` · +${def.scrolls} свиток` : ''}`
    );
  };

  const handleClaimAllQuests = () => {
    const q = getDailyQuests(prog);
    const progressValues = [q.battlesWon, q.summonsDone, q.upgradesOrCombos];
    let addGold = 0;
    let addDia = 0;
    let addScrolls = 0;
    const nextClaimed = [...q.claimed] as [boolean, boolean, boolean];

    DAILY_QUEST_DEFS.forEach((def, idx) => {
      if (!nextClaimed[idx] && progressValues[idx] >= def.target) {
        nextClaimed[idx] = true;
        addGold += def.gold;
        addDia += def.diamonds;
        addScrolls += def.scrolls;
      }
    });

    if (addGold === 0 && addDia === 0) return;
    SFX.play('victory');
    updateProg((prev) => ({
      ...prev,
      gold: prev.gold + addGold,
      diamonds: prev.diamonds + addDia,
      scrolls: (prev.scrolls ?? 0) + addScrolls,
      quests: { ...getDailyQuests(prev), claimed: nextClaimed },
    }));
    const scrollTail = addScrolls % 10;
    const scrollWord =
      scrollTail === 1 && addScrolls % 100 !== 11
        ? 'свиток'
        : scrollTail >= 2 && scrollTail <= 4 && (addScrolls % 100 < 12 || addScrolls % 100 > 14)
          ? 'свитка'
          : 'свитков';
    showToast(
      `Все награды: +${addGold} зол. · +${addDia} алм.${addScrolls > 0 ? ` · +${addScrolls} ${scrollWord}` : ''}`
    );
  };

  const handleClaimAchievement = (id: string) => {
    const def = ACHIEVEMENT_DEFS.find((a) => a.id === id);
    if (!def) return;
    const already = (prog.achievementsClaimed || []).includes(id);
    if (already) return;
    const pr = def.getProgress(prog);
    if (pr.current < pr.target) return;

    SFX.play('victory');
    updateProg((prev) => ({
      ...prev,
      gold: prev.gold + def.gold,
      diamonds: prev.diamonds + def.diamonds,
      scrolls: (prev.scrolls ?? 0) + def.scrolls,
      achievementsClaimed: [...(prev.achievementsClaimed || []), id],
    }));
    showToast(
      `Достижение «${def.title}»: ${def.gold > 0 ? `+${def.gold} зол. · ` : ''}+${def.diamonds} алм. · +${def.scrolls} свит.`
    );
  };

  const handleClaimWorldBossChest = (tier: number) => {
    const claim = getWorldBossClaimSummary(prog, tier);
    if (!claim) return;

    SFX.play('victory');
    updateProg((prev) => {
      const next = getWorldBossClaimSummary(prev, tier);
      if (!next) return prev;
      return {
        ...prev,
        gold: prev.gold + next.gold,
        diamonds: prev.diamonds + next.diamonds,
        scrolls: (prev.scrolls ?? 0) + next.scrolls,
        worldBossClaimedTier: next.tier,
      };
    });
    const label =
      claim.tiers.length === 1
        ? WORLD_BOSS_TIERS.find((t) => t.tier === claim.tiers[0])?.name ?? 'Сундук'
        : `Сундуки Мирового Лорда (${claim.tiers.length})`;
    showToast(
      `${label}: +${claim.gold.toLocaleString('ru-RU')} зол. · +${claim.diamonds} алм. · +${claim.scrolls} свит.!`
    );
  };

  return {
    handleQuickClaimAfk,
    handleClaimAfk,
    handleClaimDailyBonus,
    handleClaimInstantReward,
    handleClaimChapterChest,
    handleClaimLeagueChest,
    handleBuySeasonPremium,
    handleClaimSeasonFree,
    handleClaimSeasonPremium,
    handleClaimSeasonAll,
    handleClaimWeeklyMission,
    handleClaimSeasonMission,
    handleClaimSeasonRanks,
    handleClaimQuest,
    handleClaimAllQuests,
    handleClaimAchievement,
    handleClaimWorldBossChest,
  };
}