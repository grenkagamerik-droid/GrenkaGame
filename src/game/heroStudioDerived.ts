// Производные данные экрана героя (сутки №3, блок 1, шаг 1n).
// Чистый перенос вычислений из HeroStudioView.tsx без изменения поведения:
// тот же активный герой, те же статы/стоимости/эмблемы/артефакты/комбо-пара.
import {
  COMBO_PAIRS,
  EMBLEM_MAP,
  getAwakenCheck,
  getAwakenedTier,
  getEffectiveHeroLevel,
  getEmblemLevel,
  getHeroEffectiveStatsAtLevel,
  getHeroEmblemBonuses,
  getHeroPower,
  getHeroResetRefund,
  getHeroRoleId,
  getItemTier,
  getSoulVesselCost,
  HERO_DB,
  isHeroUnlocked,
  ITEM_GLYPHS,
  ITEM_MAP,
  MAX_SOUL_VESSEL,
  PLAYABLE_IDS,
  RECOMMENDED_ITEMS,
} from './data';
import { computeUpgradeCost } from './rosterFilters';
import type { GameProgress, ItemId, PlayableHeroId } from './types';

export interface HeroStudioDerivedInput {
  prog: GameProgress;
  selectedHeroId: PlayableHeroId;
  filteredIds: PlayableHeroId[];
  resonanceOn: boolean;
  resonanceLevel: number;
  galleryClaimedSet: Set<PlayableHeroId>;
}

export function getHeroStudioDerived(input: HeroStudioDerivedInput) {
  const { prog, selectedHeroId, filteredIds, resonanceOn, resonanceLevel, galleryClaimedSet } = input;

  const activeId: PlayableHeroId = PLAYABLE_IDS.includes(selectedHeroId)
    ? selectedHeroId
    : filteredIds[0] || 'bramor';
  const hero = HERO_DB[activeId];
  const own = prog.owned[activeId];
  const unlocked = isHeroUnlocked(prog, activeId);
  const effLevel = getEffectiveHeroLevel(prog, activeId);
  const isResonated = unlocked && resonanceOn && effLevel > own.level;
  const soulVessel = own.soulVessel ?? 0;
  const svUnlocked = own.stars >= 3;
  const svCost = getSoulVesselCost(soulVessel);
  const canUpgradeSv = svUnlocked && soulVessel < MAX_SOUL_VESSEL && prog.gold >= svCost;
  const awCheck = getAwakenCheck(prog, activeId);
  const awakenedTier = getAwakenedTier(own);
  const canClaimGallery = unlocked && !galleryClaimedSet.has(activeId);

  const needShards = hero.unlockShards ?? 30;
  const currentShards = own.shards ?? 0;
  const canCraftShards = !unlocked && currentShards >= needShards;

  const sqIdx = prog.squad.indexOf(activeId);
  const inSquad = unlocked && sqIdx !== -1;
  const inMain = inSquad && sqIdx < prog.format;
  const isFlagship = (prog.flagshipHero || prog.squad[0]) === activeId;

  const cost1 = computeUpgradeCost(own.level, 1);
  const cost5 = computeUpgradeCost(own.level, 5);
  const canAfford1 = unlocked && prog.gold >= cost1;
  const canAfford5 = unlocked && prog.gold >= cost5;
  const refundGold = getHeroResetRefund(own.level);

  const curStats = getHeroEffectiveStatsAtLevel(prog, activeId, effLevel);
  const nextEffLevel = resonanceOn ? Math.max(own.level + 1, resonanceLevel) : own.level + 1;
  const nextStats = getHeroEffectiveStatsAtLevel(prog, activeId, nextEffLevel);
  const growsOnNext = nextEffLevel > effLevel;
  const power = getHeroPower(prog, activeId);

  const activeRoleId = getHeroRoleId(activeId);
  const activeEmblemDef = EMBLEM_MAP[activeRoleId];
  const activeEmblemLvl = getEmblemLevel(prog, activeRoleId);
  const activeEmbBonus = getHeroEmblemBonuses(prog, activeId);

  const equippedItem = unlocked && own.item ? ITEM_MAP[own.item] : null;
  const equippedItemGlyph = unlocked && own.item ? ITEM_GLYPHS[own.item] : null;
  const equippedItemTier = unlocked && own.item ? getItemTier(prog, own.item) : 0;
  const recommendedItemId: ItemId = RECOMMENDED_ITEMS[activeId]?.[0] || 'twilight_edge';

  const comboPair = COMBO_PAIRS.find((p) => p.from === activeId || p.to === activeId);
  const partnerId = comboPair
    ? ((comboPair.from === activeId ? comboPair.to : comboPair.from) as PlayableHeroId)
    : null;
  const partnerUnlocked = partnerId ? isHeroUnlocked(prog, partnerId) : false;
  const partnerInMain = partnerId ? prog.squad.slice(0, prog.format).includes(partnerId) : false;

  return {
    activeId,
    hero,
    own,
    unlocked,
    effLevel,
    isResonated,
    soulVessel,
    svUnlocked,
    svCost,
    canUpgradeSv,
    awCheck,
    awakenedTier,
    canClaimGallery,
    needShards,
    currentShards,
    canCraftShards,
    sqIdx,
    inSquad,
    inMain,
    isFlagship,
    cost1,
    cost5,
    canAfford1,
    canAfford5,
    refundGold,
    curStats,
    nextEffLevel,
    nextStats,
    growsOnNext,
    power,
    activeRoleId,
    activeEmblemDef,
    activeEmblemLvl,
    activeEmbBonus,
    equippedItem,
    equippedItemGlyph,
    equippedItemTier,
    recommendedItemId,
    comboPair,
    partnerId,
    partnerUnlocked,
    partnerInMain,
  };
}