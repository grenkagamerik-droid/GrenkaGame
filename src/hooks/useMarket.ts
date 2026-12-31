// Лавка, обмен и Путь Пламени (сутки №3, блок 1, шаг 1f).
// Механический перенос функций из App.tsx без изменения поведения.
import { SFX } from '../game/audio';
import {
  applyHeroShards,
  generateDailyMarketOffers,
  getDailyMarket,
  getRoadMilestoneProgress,
  HERO_DB,
  MARKET_MAX_REFRESHES,
  MARKET_REFRESH_COST,
  ROAD_OF_EMBERS_MILESTONES,
} from '../game/data';
import type { GameProgress } from '../game/types';

export interface MarketDeps {
  prog: GameProgress;
  showToast: (msg: string) => void;
  updateProg: (updater: (prev: GameProgress) => GameProgress) => void;
  recordBackup: (prog: GameProgress, label: string) => void;
}

export function useMarket(deps: MarketDeps) {
  const { prog, showToast, updateProg, recordBackup } = deps;

  const handleExchangeDiamonds = () => {
    if (prog.diamonds < 100) {
      showToast('Не хватает алмазов');
      return;
    }
    SFX.play('coin');
    updateProg((prev) => ({
      ...prev,
      diamonds: prev.diamonds - 100,
      gold: prev.gold + 1000,
    }));
    showToast('Получено 1 000 золота');
  };

  const handleBuyMarketOffer = (offerId: string) => {
    const market = getDailyMarket(prog);
    if (market.purchasedIds.includes(offerId)) return;
    const offer = market.offers.find((o) => o.id === offerId);
    if (!offer) return;
    if (offer.currency === 'gold' && prog.gold < offer.price) {
      showToast('Недостаточно золота');
      return;
    }
    if (offer.currency === 'diamonds' && prog.diamonds < offer.price) {
      showToast('Недостаточно алмазов');
      return;
    }

    let toastMsg = `Куплено: ${offer.title}`;
    let unlockedHeroName: string | null = null;

    const curMarket = getDailyMarket(prog);
    const next: GameProgress = {
      ...prog,
      gold: offer.currency === 'gold' ? prog.gold - offer.price : prog.gold,
      diamonds: offer.currency === 'diamonds' ? prog.diamonds - offer.price : prog.diamonds,
      market: {
        ...curMarket,
        purchasedIds: [...curMarket.purchasedIds, offer.id],
      },
    };

    if (offer.kind === 'scrolls') {
      next.scrolls = (prog.scrolls ?? 0) + offer.amount;
    } else if (offer.kind === 'gold') {
      next.gold += offer.amount;
    } else if (offer.kind === 'shards' && offer.heroId) {
      const applied = applyHeroShards(prog.owned, offer.heroId, offer.amount);
      next.owned = applied.nextOwned;
      next.gold += applied.bonusGold;
      if (applied.unlockedNow) {
        unlockedHeroName = HERO_DB[offer.heroId].name;
        toastMsg = `Легенда открыта: ${HERO_DB[offer.heroId].name}!`;
      } else if (applied.starsAdded > 0) {
        toastMsg = `${HERO_DB[offer.heroId].name}: +${applied.starsAdded}★ из осколков!`;
      }
    }

    updateProg(() => next);
    SFX.play(unlockedHeroName ? 'victory' : 'coin');
    if (unlockedHeroName) {
      recordBackup(next, `Открыт герой в Лавке: ${unlockedHeroName}`);
    }
    showToast(toastMsg);
  };

  const handleRefreshMarket = () => {
    const market = getDailyMarket(prog);
    if (market.refreshCount >= MARKET_MAX_REFRESHES) {
      showToast('Достигнут дневной лимит обновлений лавки');
      return;
    }
    const cost = market.refreshCount === 0 ? 0 : MARKET_REFRESH_COST;
    if (prog.diamonds < cost) {
      showToast('Недостаточно алмазов для обновления');
      return;
    }
    SFX.play('click');
    updateProg((prev) => {
      const cur = getDailyMarket(prev);
      const nextCount = cur.refreshCount + 1;
      const daySeed = Math.floor(Date.now() / 86_400_000) * 10 + nextCount * 31;
      return {
        ...prev,
        diamonds: prev.diamonds - cost,
        market: {
          dayKey: cur.dayKey,
          refreshCount: nextCount,
          offers: generateDailyMarketOffers(daySeed),
          purchasedIds: [],
        },
      };
    });
    showToast(cost === 0 ? 'Лавка обновлена бесплатно!' : 'Ассортимент лавки обновлён!');
  };

  const handleClaimRoadMilestone = (id: string) => {
    const m = ROAD_OF_EMBERS_MILESTONES.find((x) => x.id === id);
    if (!m) return;
    if ((prog.roadClaimed || []).includes(id)) return;
    if (getRoadMilestoneProgress(prog, m) < m.targetValue) return;

    let nextOwned = prog.owned;
    let unlockedHeroName: string | null = null;
    let totalGold = m.gold;
    if (m.shards) {
      const applied = applyHeroShards(prog.owned, m.shards.heroId, m.shards.count);
      nextOwned = applied.nextOwned;
      totalGold += applied.bonusGold;
      if (applied.unlockedNow) unlockedHeroName = HERO_DB[m.shards.heroId].name;
    }
    const next: GameProgress = {
      ...prog,
      gold: prog.gold + totalGold,
      diamonds: prog.diamonds + m.diamonds,
      scrolls: (prog.scrolls ?? 0) + m.scrolls,
      owned: nextOwned,
      roadClaimed: [...(prog.roadClaimed || []), id],
    };

    updateProg(() => next);
    SFX.play('victory');
    if (unlockedHeroName) {
      recordBackup(next, `Путь Пламени · Открыт ${unlockedHeroName}`);
    }
    showToast(
      unlockedHeroName
        ? `Путь Пламени: открыт герой ${unlockedHeroName} · +${totalGold} зол. · +${m.diamonds} алм. · +${m.scrolls} свит.!`
        : `Веха «${m.title}»: +${totalGold} зол. · +${m.diamonds} алм. · +${m.scrolls} свит.`
    );
  };

  const handleClaimAllRoadMilestones = () => {
    const claimedSet = new Set(prog.roadClaimed || []);
    const ready = ROAD_OF_EMBERS_MILESTONES.filter(
      (m) => !claimedSet.has(m.id) && getRoadMilestoneProgress(prog, m) >= m.targetValue
    );
    if (ready.length === 0) return;

    let totalGold = 0;
    let totalDia = 0;
    let totalScrolls = 0;
    const unlockedNames: string[] = [];
    let nextOwned = prog.owned;

    ready.forEach((m) => {
      totalGold += m.gold;
      totalDia += m.diamonds;
      totalScrolls += m.scrolls;
      if (m.shards) {
        const applied = applyHeroShards(nextOwned, m.shards.heroId, m.shards.count);
        nextOwned = applied.nextOwned;
        totalGold += applied.bonusGold;
        if (applied.unlockedNow) unlockedNames.push(HERO_DB[m.shards.heroId].name);
      }
    });
    const next: GameProgress = {
      ...prog,
      gold: prog.gold + totalGold,
      diamonds: prog.diamonds + totalDia,
      scrolls: (prog.scrolls ?? 0) + totalScrolls,
      owned: nextOwned,
      roadClaimed: Array.from(new Set([...(prog.roadClaimed || []), ...ready.map((m) => m.id)])),
    };

    updateProg(() => next);
    SFX.play('victory');
    if (unlockedNames.length > 0) {
      recordBackup(next, `Путь Пламени: открыты ${unlockedNames.join(', ')}`);
    }
    showToast(
      unlockedNames.length > 0
        ? `Путь Пламени (${ready.length}): открыт ${unlockedNames.join(', ')} · +${totalGold} зол. · +${totalDia} алм. · +${totalScrolls} свит.`
        : `Путь Пламени (${ready.length}): +${totalGold} зол. · +${totalDia} алм. · +${totalScrolls} свит.`
    );
  };

  return {
    handleExchangeDiamonds,
    handleBuyMarketOffer,
    handleRefreshMarket,
    handleClaimRoadMilestone,
    handleClaimAllRoadMilestones,
  };
}