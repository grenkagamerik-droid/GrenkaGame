// Лабиринт Зари — хендлеры (сутки №3, блок 1, шаг 1d).
// Механический перенос функций из App.tsx без изменения поведения.
import { SFX } from '../game/audio';
import {
  createDefaultLabyrinthRun,
  getLabyrinthCurseReward,
  getLabyrinthMercenaryPool,
  getLabyrinthMerchantOffer,
  getLabyrinthRoomEvent,
  getUnlockedHeroIds,
  HERO_DB,
  LABYRINTH_CAMPFIRE_HEAL_PCT,
  LABYRINTH_CURSE_HP_PENALTY,
  LABYRINTH_MAX_ROOMS,
  LABYRINTH_RELIC_MAP,
} from '../game/data';
import type {
  GameProgress,
  LabyrinthRelicId,
  LabyrinthRunState,
  PlayableHeroId,
} from '../game/types';

export interface LabyrinthDeps {
  prog: GameProgress;
  showToast: (msg: string) => void;
  updateProg: (updater: (prev: GameProgress) => GameProgress) => void;
}

export function useLabyrinth(deps: LabyrinthDeps) {
  const { prog, showToast, updateProg } = deps;

  const handlePickLabyrinthRelic = (relicId: LabyrinthRelicId) => {
    SFX.play('equip');
    updateProg((prev) => {
      const lab = prev.labyrinth || createDefaultLabyrinthRun();
      if (!lab.pendingChoices.includes(relicId)) return prev;
      return {
        ...prev,
        labyrinth: {
          ...lab,
          relics: [...lab.relics, relicId],
          pendingChoices: [],
        },
      };
    });
    const rel = LABYRINTH_RELIC_MAP[relicId];
    if (rel) showToast(`Реликвия: ${rel.icon} ${rel.name} (${rel.desc})`);
  };

  const handleSelectLabyrinthBranch = (branch: 'standard' | 'elite') => {
    SFX.play('click');
    updateProg((prev) => {
      const lab = prev.labyrinth || createDefaultLabyrinthRun();
      return { ...prev, labyrinth: { ...lab, branch } };
    });
  };

  const handleHireLabyrinthMercenary = (heroId: PlayableHeroId) => {
    const lab = prog.labyrinth || createDefaultLabyrinthRun();
    if (lab.mercenaryId) return;
    SFX.play('equip');
    updateProg((prev) => {
      const cur = prev.labyrinth || createDefaultLabyrinthRun();
      return {
        ...prev,
        labyrinth: { ...cur, mercenaryId: heroId },
      };
    });
    showToast(`Наёмник Зари нанят: ${HERO_DB[heroId].name} (до конца забега)!`);
  };

  const handleLabyrinthCampHeal = () => {
    const lab = prog.labyrinth || createDefaultLabyrinthRun();
    if (lab.healsLeft <= 0) return;
    SFX.play('heal');
    updateProg((prev) => {
      const cur = prev.labyrinth || createDefaultLabyrinthRun();
      const healed: Partial<Record<PlayableHeroId, number>> = { ...cur.allyHpPct };
      getUnlockedHeroIds(prev).forEach((hid) => {
        const v = healed[hid] ?? 1;
        healed[hid] = Math.min(1, v + 0.5);
      });
      return {
        ...prev,
        labyrinth: {
          ...cur,
          healsLeft: Math.max(0, cur.healsLeft - 1),
          allyHpPct: healed,
        },
      };
    });
    showToast('Лагерь Зари восстановил +50% ОЗ всем героям!');
  };

  const handleLabyrinthEvent = (
    action: 'rest' | 'buy_relic' | 'buy_heal' | 'accept_curse' | 'skip'
  ) => {
    const lab = prog.labyrinth || createDefaultLabyrinthRun();
    const room = Math.min(LABYRINTH_MAX_ROOMS, Math.max(1, lab.room));
    const kind = getLabyrinthRoomEvent(room);
    if (!kind || (lab.eventsDone ?? []).includes(room)) return;
    const offer = getLabyrinthMerchantOffer(lab);
    const curseRelic = getLabyrinthCurseReward(lab);
    if (action === 'buy_relic' && (prog.gold < offer.relicPrice || !offer.relicId)) {
      showToast('Не хватает золота на реликвию торговца');
      return;
    }
    if (action === 'buy_heal' && prog.gold < offer.healPrice) {
      showToast('Не хватает золота на лечение');
      return;
    }
    if (action === 'accept_curse' && !curseRelic) {
      showToast('Все реликвии уже собраны — проклятие нечего дать');
      return;
    }
    const healSquad = (
      hp: Partial<Record<PlayableHeroId, number>>,
      ids: PlayableHeroId[],
      pct: number
    ) => {
      const out: Partial<Record<PlayableHeroId, number>> = { ...hp };
      ids.forEach((hid) => {
        out[hid] = Math.min(1, (out[hid] ?? 1) + pct);
      });
      return out;
    };
    SFX.play(action === 'accept_curse' ? 'click' : 'heal');
    let toast = '';
    updateProg((prev) => {
      const cur = prev.labyrinth || createDefaultLabyrinthRun();
      if ((cur.eventsDone ?? []).includes(room)) return prev;
      const ids = getUnlockedHeroIds(prev);
      let next: LabyrinthRunState = {
        ...cur,
        eventsDone: [...(cur.eventsDone ?? []), room],
      };
      if (action === 'rest') {
        next = {
          ...next,
          allyHpPct: healSquad(cur.allyHpPct, ids, LABYRINTH_CAMPFIRE_HEAL_PCT),
        };
        toast = 'Костёр: отряд восстановил +30% ОЗ!';
      } else if (action === 'buy_relic' && offer.relicId) {
        next = {
          ...next,
          relics: [...cur.relics, offer.relicId],
        };
        prev = { ...prev, gold: prev.gold - offer.relicPrice };
        toast = `Торговец: реликвия ${LABYRINTH_RELIC_MAP[offer.relicId]?.name ?? ''} за ${offer.relicPrice} золота`;
      } else if (action === 'buy_heal') {
        next = {
          ...next,
          allyHpPct: healSquad(cur.allyHpPct, ids, offer.healPct),
        };
        prev = { ...prev, gold: prev.gold - offer.healPrice };
        toast = `Торговец: отряд восстановил +30% ОЗ за ${offer.healPrice} золота`;
      } else if (action === 'accept_curse' && curseRelic) {
        const cursed: Partial<Record<PlayableHeroId, number>> = { ...cur.allyHpPct };
        ids.forEach((hid) => {
          cursed[hid] = Math.max(0.05, (cursed[hid] ?? 1) - LABYRINTH_CURSE_HP_PENALTY);
        });
        next = {
          ...next,
          relics: [...cur.relics, curseRelic],
          allyHpPct: cursed,
        };
        toast = `Проклятие принято: ${LABYRINTH_RELIC_MAP[curseRelic]?.name ?? ''} ценой −15% ОЗ отряда`;
      } else {
        toast = 'Событие пропущено';
      }
      return { ...prev, labyrinth: next };
    });
    if (toast) showToast(toast);
  };

  const handleResetLabyrinth = () => {
    SFX.play('reset');
    updateProg((prev) => {
      const clears = prev.labyrinth?.clears ?? 0;
      const fresh = createDefaultLabyrinthRun();
      fresh.clears = clears;
      fresh.mercenaryPool = getLabyrinthMercenaryPool(prev);
      return { ...prev, labyrinth: fresh };
    });
    showToast('Начат новый забег в Лабиринт Зари');
  };

  return {
    handlePickLabyrinthRelic,
    handleSelectLabyrinthBranch,
    handleHireLabyrinthMercenary,
    handleLabyrinthCampHeal,
    handleLabyrinthEvent,
    handleResetLabyrinth,
  };
}