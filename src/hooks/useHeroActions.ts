// Герой-хендлеры (сутки №3, блок 1, шаг 1d).
// Механический перенос функций из App.tsx без изменения поведения:
// те же проверки, те же SFX, те же тосты и рекорды бэкапов.
import { SFX } from '../game/audio';
import {
  EMBLEM_MAP,
  GALLERY_REWARD_DIAMONDS,
  getAwakenCheck,
  getDailyQuests,
  getEmblemLevel,
  getEmblemUpgradeCost,
  getHeroResetRefund,
  getSoulVesselCost,
  getSquadLayout,
  getUnlockedHeroIds,
  HERO_DB,
  isHeroUnlocked,
  MAX_EMBLEM_LEVEL,
  MAX_SOUL_VESSEL,
  PLAYABLE_IDS,
} from '../game/data';
import { applySeasonMissionProgress } from '../game/season';
import type { ActiveModal } from '../components/GameModals';
import type { BattleResultData, GameProgress, HeroRoleId, PlayableHeroId } from '../game/types';

export interface HeroActionsDeps {
  prog: GameProgress;
  lastResult: BattleResultData | null;
  setLastResult: (res: BattleResultData) => void;
  setModal: (modal: ActiveModal | null) => void;
  showToast: (msg: string) => void;
  updateProg: (updater: (prev: GameProgress) => GameProgress) => void;
  recordBackup: (prog: GameProgress, label: string) => void;
}

export function useHeroActions(deps: HeroActionsDeps) {
  const {
    prog,
    lastResult,
    setLastResult,
    setModal,
    showToast,
    updateProg,
    recordBackup,
  } = deps;

  const handleMoveHero = (selectedIdx: number, targetCell: number) => {
    SFX.play('click');
    const col = targetCell % 3;
    const row = Math.floor(targetCell / 3);
    updateProg((prev) => {
      const current = getSquadLayout(prev);
      const occupantIdx = current.findIndex(([c, r]) => c === col && r === row);
      const nextLayout = current.map((p) => [...p] as [number, number]);
      if (occupantIdx >= 0 && occupantIdx !== selectedIdx) {
        nextLayout[occupantIdx] = nextLayout[selectedIdx];
      }
      nextLayout[selectedIdx] = [col, row];
      return {
        ...prev,
        layouts: { ...(prev.layouts || {}), [prev.format]: nextLayout },
      };
    });
  };

  const handleUpgradeHero = (id: PlayableHeroId, returnToResult?: boolean) => {
    if (!isHeroUnlocked(prog, id)) return;
    const own = prog.owned[id];
    const cost = own.level * 180;
    if (prog.gold < cost) {
      showToast('Недостаточно золота');
      return;
    }
    SFX.play('levelup');
    updateProg((prev) => {
      const q = { ...getDailyQuests(prev) };
      q.upgradesOrCombos += 1;
      const upSeason = applySeasonMissionProgress(prev.season, 'hero_upgrades', 1);
      return {
        ...prev,
        gold: prev.gold - prev.owned[id].level * 180,
        quests: q,
        season: upSeason,
        owned: {
          ...prev.owned,
          [id]: { ...prev.owned[id], level: prev.owned[id].level + 1 },
        },
      };
    });
    showToast(`${HERO_DB[id].name} · Ур. ${own.level + 1}`);
    if (returnToResult && lastResult) {
      const updated = { ...lastResult, improvedHero: id };
      setLastResult(updated);
      setModal({ type: 'result', result: updated });
    } else {
      setModal(null);
    }
  };

  const handleQuickLevelUp = (id: PlayableHeroId, steps: 1 | 5): boolean => {
    if (!isHeroUnlocked(prog, id)) return false;
    const startLvl = prog.owned[id].level;
    let totalCost = 0;
    for (let i = 0; i < steps; i++) totalCost += (startLvl + i) * 180;
    if (prog.gold < totalCost) {
      showToast('Недостаточно золота');
      return false;
    }
    SFX.play('levelup');
    updateProg((prev) => {
      const q = { ...getDailyQuests(prev) };
      q.upgradesOrCombos += 1;
      const upSeason = applySeasonMissionProgress(prev.season, 'hero_upgrades', 1);
      return {
        ...prev,
        gold: prev.gold - totalCost,
        quests: q,
        season: upSeason,
        owned: {
          ...prev.owned,
          [id]: { ...prev.owned[id], level: prev.owned[id].level + steps },
        },
      };
    });
    return true;
  };

  const handleResetHeroLevel = (id: PlayableHeroId) => {
    const own = prog.owned[id];
    if (!own || own.level <= 1) return;
    const refund = getHeroResetRefund(own.level);
    SFX.play('reset');
    updateProg((prev) => ({
      ...prev,
      gold: prev.gold + refund,
      owned: {
        ...prev.owned,
        [id]: { ...prev.owned[id], level: 1 },
      },
    }));
    showToast(`${HERO_DB[id].name} сброшен · +${refund.toLocaleString('ru-RU')} золота`);
  };

  const handleUnlockHeroFromShards = (id: PlayableHeroId) => {
    const own = prog.owned[id];
    const req = HERO_DB[id].unlockShards ?? 30;
    if (!own || isHeroUnlocked(prog, id) || (own.shards ?? 0) < req) return;
    SFX.play('victory');
    const next: GameProgress = {
      ...prog,
      owned: {
        ...prog.owned,
        [id]: {
          ...own,
          unlocked: true,
          shards: Math.max(0, (own.shards ?? 0) - req),
        },
      },
    };
    updateProg(() => next);
    recordBackup(next, `Открыт герой: ${HERO_DB[id].name}`);
    showToast(`Легенда открыта: ${HERO_DB[id].name}!`);
  };

  const handleUnlockAllCraftable = () => {
    const ready = PLAYABLE_IDS.filter(
      (id) => !isHeroUnlocked(prog, id) && (prog.owned[id].shards ?? 0) >= (HERO_DB[id].unlockShards ?? 30)
    );
    if (ready.length === 0) return;
    SFX.play('victory');
    const nextOwned = { ...prog.owned };
    for (const id of ready) {
      const req = HERO_DB[id].unlockShards ?? 30;
      nextOwned[id] = {
        ...nextOwned[id],
        unlocked: true,
        shards: Math.max(0, (nextOwned[id].shards ?? 0) - req),
      };
    }
    const next: GameProgress = { ...prog, owned: nextOwned };
    updateProg(() => next);
    const names = ready.map((id) => HERO_DB[id].name).join(', ');
    recordBackup(next, `Открыты из осколков: ${names}`);
    showToast(
      ready.length === 1
        ? `Легенда открыта: ${names}!`
        : `Открыто героев (${ready.length}): ${names}!`
    );
  };

  const handleUpgradeSoulVessel = (id: PlayableHeroId) => {
    const own = prog.owned[id];
    if (!own || !isHeroUnlocked(prog, id)) return;
    if (own.stars < 3) {
      showToast('Сосуд Души открывается на 3★ героя');
      return;
    }
    const cur = own.soulVessel ?? 0;
    if (cur >= MAX_SOUL_VESSEL) return;
    const cost = getSoulVesselCost(cur);
    if (prog.gold < cost) {
      showToast('Недостаточно золота');
      return;
    }
    SFX.play('levelup');
    updateProg((prev) => {
      const q = { ...getDailyQuests(prev) };
      q.upgradesOrCombos += 1;
      const upSeason = applySeasonMissionProgress(prev.season, 'hero_upgrades', 1);
      return {
        ...prev,
        gold: prev.gold - cost,
        quests: q,
        season: upSeason,
        owned: {
          ...prev.owned,
          [id]: { ...prev.owned[id], soulVessel: cur + 1 },
        },
      };
    });
    showToast(`Сосуд Души ${HERO_DB[id].name} · Ур. ${cur + 1}`);
  };

  const handleAwakenHero = (id: PlayableHeroId) => {
    const check = getAwakenCheck(prog, id);
    if (!check.ok) {
      if (!check.maxed && check.reason) showToast(check.reason);
      return;
    }
    SFX.play('levelup');
    updateProg((prev) => {
      const q = { ...getDailyQuests(prev) };
      q.upgradesOrCombos += 1;
      const awSeason = applySeasonMissionProgress(prev.season, 'awaken_hero', 1);
      return {
        ...prev,
        gold: prev.gold - check.gold,
        quests: q,
        season: awSeason,
        owned: {
          ...prev.owned,
          [id]: {
            ...prev.owned[id],
            awakened: check.tier,
            shards: Math.max(0, (prev.owned[id].shards ?? 0) - check.shards),
          },
        },
      };
    });
    showToast(`Пробуждение: ${HERO_DB[id].name} · ступень ${check.tier}`);
  };

  const handleToggleResonance = () => {
    SFX.play('click');
    updateProg((prev) => ({
      ...prev,
      resonanceEnabled: prev.resonanceEnabled === false,
    }));
  };

  const handleClaimGalleryReward = (id: PlayableHeroId) => {
    if (!isHeroUnlocked(prog, id)) return;
    if ((prog.galleryClaimed || []).includes(id)) return;
    SFX.play('victory');
    updateProg((prev) => ({
      ...prev,
      diamonds: prev.diamonds + GALLERY_REWARD_DIAMONDS,
      galleryClaimed: [...(prev.galleryClaimed || []), id],
    }));
    showToast(`Галерея: ${HERO_DB[id].name} · +${GALLERY_REWARD_DIAMONDS} алмазов!`);
  };

  const handleClaimAllGalleryRewards = () => {
    const claimed = prog.galleryClaimed || [];
    const pending = getUnlockedHeroIds(prog).filter((id) => !claimed.includes(id));
    if (pending.length === 0) return;
    const totalDiamonds = pending.length * GALLERY_REWARD_DIAMONDS;
    SFX.play('victory');
    updateProg((prev) => ({
      ...prev,
      diamonds: prev.diamonds + totalDiamonds,
      galleryClaimed: Array.from(new Set([...(prev.galleryClaimed || []), ...pending])),
    }));
    showToast(`Галерея (${pending.length} гер.): +${totalDiamonds.toLocaleString('ru-RU')} алмазов!`);
  };

  const handleUpgradeEmblem = (roleId: HeroRoleId) => {
    const cur = getEmblemLevel(prog, roleId);
    if (cur >= MAX_EMBLEM_LEVEL) return;
    const cost = getEmblemUpgradeCost(cur);
    if (prog.gold < cost) {
      showToast('Недостаточно золота для Эмблемы');
      return;
    }
    SFX.play('levelup');
    updateProg((prev) => {
      const q = { ...getDailyQuests(prev) };
      q.upgradesOrCombos += 1;
      const emSeason = applySeasonMissionProgress(prev.season, 'hero_upgrades', 1);
      return {
        ...prev,
        gold: prev.gold - cost,
        quests: q,
        season: emSeason,
        emblems: { ...(prev.emblems || {}), [roleId]: cur + 1 },
      };
    });
    const def = EMBLEM_MAP[roleId];
    showToast(`${def.icon} ${def.title} · Ур. ${cur + 1}!`);
  };

  return {
    handleMoveHero,
    handleUpgradeHero,
    handleQuickLevelUp,
    handleResetHeroLevel,
    handleUnlockHeroFromShards,
    handleUnlockAllCraftable,
    handleUpgradeSoulVessel,
    handleAwakenHero,
    handleToggleResonance,
    handleClaimGalleryReward,
    handleClaimAllGalleryRewards,
    handleUpgradeEmblem,
  };
}