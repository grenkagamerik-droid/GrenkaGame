// Отряд и артефакты (сутки №3, блок 1, шаг 1e).
// Механический перенос функций из App.tsx без изменения поведения.
import { SFX } from '../game/audio';
import {
  applySeasonMissionProgress,
} from '../game/season';
import {
  getActiveSquadIds,
  getDailyQuests,
  getItemTier,
  getItemUpgradeCost,
  getSquadPower,
  HERO_DB,
  isHeroUnlocked,
  ITEM_MAP,
  MAX_ITEM_TIER,
  pickBestSquad,
  RECOMMENDED_ITEMS,
} from '../game/data';
import type { GameProgress, ItemId, PlayableHeroId } from '../game/types';

export interface SquadActionsDeps {
  prog: GameProgress;
  showToast: (msg: string) => void;
  updateProg: (updater: (prev: GameProgress) => GameProgress) => void;
}

export function useSquadActions(deps: SquadActionsDeps) {
  const { prog, showToast, updateProg } = deps;

  const handleUpgradeItemTier = (itemId: ItemId) => {
    const cur = getItemTier(prog, itemId);
    if (cur >= MAX_ITEM_TIER) return;
    const cost = getItemUpgradeCost(cur);
    if (prog.gold < cost) {
      showToast('Недостаточно золота для заточки');
      return;
    }
    SFX.play('levelup');
    updateProg((prev) => {
      const q = { ...getDailyQuests(prev) };
      q.upgradesOrCombos += 1;
      const itSeason = applySeasonMissionProgress(prev.season, 'hero_upgrades', 1);
      return {
        ...prev,
        gold: prev.gold - cost,
        quests: q,
        season: itSeason,
        itemTiers: { ...(prev.itemTiers || {}), [itemId]: cur + 1 },
      };
    });
    showToast(`${ITEM_MAP[itemId].name} заточен до +${cur + 1}!`);
  };

  const handleAutoEquipSquad = () => {
    SFX.play('equip');
    // Счётчик считаем ДО обновления состояния: updater setProg выполняется
    // асинхронно (в рендере), поэтому раньше тост читал ещё 0 и врал.
    const changed = getActiveSquadIds(prog).filter((id) => {
      const bestItem = RECOMMENDED_ITEMS[id]?.[0] || 'twilight_edge';
      return prog.owned[id]?.item !== bestItem;
    }).length;
    updateProg((prev) => {
      const nextOwned = { ...prev.owned };
      let applied = 0;
      for (const id of getActiveSquadIds(prev)) {
        const bestItem = RECOMMENDED_ITEMS[id]?.[0] || 'twilight_edge';
        if (nextOwned[id].item !== bestItem) {
          nextOwned[id] = { ...nextOwned[id], item: bestItem };
          applied++;
        }
      }
      return applied > 0 ? { ...prev, owned: nextOwned } : prev;
    });
    showToast(
      changed > 0
        ? `Оптимальные артефакты надеты (${changed})`
        : 'У всего отряда уже лучшие артефакты'
    );
  };

  const handleAutoPickBestSquad = () => {
    SFX.play('equip');
    const before = getSquadPower(prog);
    const picked = pickBestSquad(prog);
    const after = getSquadPower({ ...prog, squad: picked });
    updateProg((prev) =>
      prev === prog ? { ...prev, squad: picked } : { ...prev, squad: pickBestSquad(prev) }
    );
    const delta = after - before;
    showToast(
      delta > 0
        ? `Отряд собран: БМ +${delta.toLocaleString('ru-RU')}`
        : 'Отряд уже сильнейший по БМ'
    );
  };

  const handleToggleSquad = (id: PlayableHeroId) => {
    if (!isHeroUnlocked(prog, id)) {
      showToast(`Сначала открой ${HERO_DB[id].name} в Храме Призыва`);
      return;
    }
    SFX.play('click');
    updateProg((prev) => {
      const sq = prev.squad.filter((x) => isHeroUnlocked(prev, x));
      const idx = sq.indexOf(id);
      if (idx !== -1) {
        if (sq.length <= 1) return prev;
        sq.splice(idx, 1);
      } else {
        if (sq.length >= 5) sq.pop();
        sq.unshift(id);
      }
      return { ...prev, squad: sq };
    });
  };

  const handlePromoteHero = (id: PlayableHeroId) => {
    if (!isHeroUnlocked(prog, id)) return;
    SFX.play('click');
    updateProg((prev) => {
      const sq = prev.squad.filter((x) => x !== id && isHeroUnlocked(prev, x));
      sq.unshift(id);
      return { ...prev, squad: sq };
    });
  };

  const handleEquipItem = (id: PlayableHeroId, item: ItemId | null) => {
    SFX.play('equip');
    updateProg((prev) => ({
      ...prev,
      owned: { ...prev.owned, [id]: { ...prev.owned[id], item } },
    }));
    if (item) showToast(`${ITEM_MAP[item].name}: ${ITEM_MAP[item].desc}`);
  };

  return {
    handleUpgradeItemTier,
    handleAutoEquipSquad,
    handleAutoPickBestSquad,
    handleToggleSquad,
    handlePromoteHero,
    handleEquipItem,
  };
}