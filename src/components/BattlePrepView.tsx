import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  Bookmark,
  Coins,
  Crown,
  Flame,
  Gem,
  Gift,
  Info,
  ScrollText,
  Shield,
  Sparkles,
  Swords,
  Target,
  Users,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { ArtStore } from '../game/art';
import { SFX } from '../game/audio';
import {
  BATTLE_SPELLS,
  FACTIONS,
  FACTION_TOWER_META,
  HERO_DB,
  TACTICAL_PLANS,
  computeEnemyThreatTargets,
  getActiveSquadIds,
  getActiveSynergies,
  getDailyBlessing,
  getEffectiveHeroLevel,
  getFactionTowerEligibleIds,
  getFactionTowerSquadIds,
  getHeroFactions,
  getHeroPower,
  getResonanceLevel,
  getSquadLayout,
  getSquadPower,
  getSquadSynergyMultiplier,
  getUnlockedHeroIds,
  hasEclipseResonance,
  isHeroBlessedToday,
  isHeroUnlocked,
} from '../game/data';
import {
  buildPrepBriefing,
  buildPrepCombos,
  buildPrepRewards,
  getPrepHeroBrief,
  type PrepCombo,
  type PrepReward,
} from '../game/prepIntel';
import type { BattleSpellId, FactionId, GameProgress, PlayableHeroId, PreBattleContext } from '../game/types';

interface BattlePrepViewProps {
  prog: GameProgress;
  context: PreBattleContext;
  onClose: () => void;
  onStartBattle: () => void;
  onMoveCell: (col: number, row: number, selectedSlot: number) => void;
  onToggleSquad: (id: PlayableHeroId) => void;
  onQuickUpgradeHero: (id: PlayableHeroId) => void;
  onSelectSpell: (id: BattleSpellId) => void;
  onSelectPlan: (planIdx: number) => void;
  onToggleFormat: () => void;
  onAutoBuild: () => void;
  onAutoEquip: () => void;
  onOpenPresets: () => void;
}

const ROW_BONUS_LABELS = ['Передовая · +18% Щит', 'Центр · +10 Энергия', 'Тыл · +12% АТК'];

const ROW_NAMES = ['передовая', 'центр', 'тыл'];

// Рекомендации по ролям: в каких рядах герой раскрывается, а где проваливается.
const ROLE_ROW_HINTS: Record<string, { rows: number[]; text: string; warn: string }> = {
  'Танк': {
    rows: [0, 1],
    text: 'Танк → передовая: держит удар под Щитом +18%',
    warn: 'щит почти не работает — переставь в передовую',
  },
  'Боец': {
    rows: [0, 1],
    text: 'Боец → передовая или центр: ровный урон и живучесть',
    warn: 'теряет темп — ставь в передовую или центр',
  },
  'Убийца': {
    rows: [1, 2],
    text: 'Убийца → центр или тыл: обходит и прыгает в строй врага',
    warn: 'успеют снять до прыжка — лучше центр или тыл',
  },
  'Маг': {
    rows: [2],
    text: 'Маг → тыл: Атака +12% и защита от рывков',
    warn: 'под ударом — переставь в тыл',
  },
  'Стрелок': {
    rows: [2],
    text: 'Стрелок → тыл: Атака +12%, бьёт из-за спины',
    warn: 'уязвим — переставь в тыл',
  },
  'Поддержка': {
    rows: [2],
    text: 'Поддержка → тыл: лечит и баффает из безопасной зоны',
    warn: 'рискует первой — убери в тыл',
  },
};

const getRoleRowHint = (heroId: PlayableHeroId) => {
  const role = HERO_DB[heroId].role;
  return {
    role,
    ...(ROLE_ROW_HINTS[role] || {
      rows: [0, 1, 2],
      text: 'Любой ряд — ориентируйся на синергии',
      warn: '',
    }),
  };
};

// Клон прогресса с подменённым составом и расстановкой — чтобы честно посчитать
// силу отряда для «а что если» без мутации живого прогресса.
const cloneProgWithSquad = (
  prog: GameProgress,
  ids: PlayableHeroId[],
  layout?: [number, number][]
): GameProgress => ({
  ...prog,
  squad: ids,
  layouts: layout
    ? { ...(prog.layouts || {}), [prog.format]: layout.map(([c, r]) => [c, r] as [number, number]) }
    : prog.layouts,
});

// Компактная дельта БМ: «+1,2к БМ» / «−340 БМ» — влезает в чип кандидата.
const formatDelta = (delta: number): string => {
  if (delta === 0) return '±0 БМ';
  const sign = delta > 0 ? '+' : '−';
  const abs = Math.abs(delta);
  const body = abs >= 1000 ? `${(abs / 1000).toFixed(1).replace('.', ',')}к` : abs.toLocaleString('ru-RU');
  return `${sign}${body} БМ`;
};

const deltaTextClass = (delta: number): string =>
  delta > 0 ? 'text-[#8ff2da]' : delta < 0 ? 'text-[#ff8f7c]' : 'text-[#e2d6c2]';

type PowerVerdict = 'strong' | 'edge' | 'even' | 'weak' | 'none';

const getPowerVerdict = (mine: number, enemy: number): PowerVerdict => {
  if (enemy <= 0) return 'none';
  if (mine >= enemy * 1.15) return 'strong';
  if (mine >= enemy) return 'edge';
  if (mine >= enemy * 0.9) return 'even';
  return 'weak';
};

const VERDICT_META: Record<PowerVerdict, { label: string; chip: string; number: string; enemy: string }> = {
  strong: {
    label: 'Уверенное преимущество',
    chip: 'bg-[#2fc7ab]/15 border-[#5fe3c8]/45 text-[#b8f7ea]',
    number: 'text-[#8ff2da]',
    enemy: 'text-[#ffb3a4]',
  },
  edge: {
    label: 'Небольшой перевес',
    chip: 'bg-[#2fc7ab]/10 border-[#5fe3c8]/35 text-[#b8f7ea]',
    number: 'text-[#8ff2da]',
    enemy: 'text-[#ffb3a4]',
  },
  even: {
    label: 'Почти на равных — решит расстановка',
    chip: 'bg-[#d98f3e]/15 border-[#e9b45f]/45 text-[#f6d6a0]',
    number: 'text-[#eec07a]',
    enemy: 'text-[#ffb3a4]',
  },
  weak: {
    label: 'Враг сильнее — усиль отряд',
    chip: 'bg-[#ff5a6e]/15 border-[#ff6a5e]/45 text-[#ffb3a4]',
    number: 'text-[#ff8f7c]',
    enemy: 'text-[#ffb3a4]',
  },
  none: {
    label: '',
    chip: 'bg-white/5 border-[#e8b45a]/22 text-[#e2d6c2]',
    number: 'text-[#8ff2da]',
    enemy: 'text-[#ffb3a4]',
  },
};

// Оценка шансов — простое соотношение БМ, без выдуманных формул.
const advantageText = (mine: number, enemy: number): string => {
  if (enemy <= 0) return '';
  const pct = Math.round((mine / enemy - 1) * 100);
  if (pct > 0) return `Твой БМ выше на ${pct}%`;
  if (pct < 0) return `Твой БМ ниже на ${Math.abs(pct)}%`;
  return 'БМ равны — исход решит расстановка';
};

const rewardIcon = (kind: PrepReward['kind']) => {
  if (kind === 'gold') return <Coins className="w-3.5 h-3.5 text-[#e9b45f]" />;
  if (kind === 'diamonds') return <Gem className="w-3.5 h-3.5 text-[#8fe9da]" />;
  if (kind === 'scrolls') return <ScrollText className="w-3.5 h-3.5 text-[#c5a8ff]" />;
  if (kind === 'shards') return <Sparkles className="w-3.5 h-3.5 text-[#ffb3a4]" />;
  if (kind === 'chest') return <Gift className="w-3.5 h-3.5 text-[#eec07a]" />;
  return <Info className="w-3.5 h-3.5 text-[#e2d6c2]" />;
};

const comboStateLabel = (c: PrepCombo): string => {
  if (c.state === 'ready') return 'В отряде';
  if (c.state === 'partial') return `Нужен ${HERO_DB[c.missing[0]].name}`;
  return 'Нужны оба героя';
};

interface CandidateInfo {
  inSquad: boolean;
  swapDelta: number;
  clickDelta: number;
  addedSyn: FactionId[];
  lostSyn: FactionId[];
  eclipseGained: boolean;
  clickAddedSyn: FactionId[];
  clickEclipse: boolean;
}

export const BattlePrepView: React.FC<BattlePrepViewProps> = ({
  prog,
  context,
  onClose,
  onStartBattle,
  onMoveCell,
  onToggleSquad,
  onQuickUpgradeHero,
  onSelectSpell,
  onSelectPlan,
  onToggleFormat,
  onAutoBuild,
  onAutoEquip,
  onOpenPresets,
}) => {
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [dragSlot, setDragSlot] = useState<number | null>(null);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [hoverCell, setHoverCell] = useState<string | null>(null);
  const [hoverHeroId, setHoverHeroId] = useState<PlayableHeroId | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; slot: number; c: number; r: number; moved: boolean } | null>(
    null
  );

  const cancelDrag = () => {
    dragStartRef.current = null;
    setDragSlot(null);
    setDragPos(null);
    setHoverCell(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === 'Escape') {
        // Esc во время перетаскивания отменяет drag, а не закрывает экран.
        if (dragSlot !== null) {
          cancelDrag();
          return;
        }
        onClose();
        return;
      }
      // 5.4: Enter на десктопе = «Начать бой». Не мешаем полям ввода и кнопкам
      // (у них Enter уже генерирует клик — иначе старт сработал бы дважды).
      if (e.key === 'Enter' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.tagName === 'BUTTON' || t.tagName === 'A' || t.isContentEditable)) return;
        e.preventDefault();
        SFX.play('ult');
        onStartBattle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, dragSlot]);

  const isLab = context.mode === 'labyrinth';
  const isFactionTower = context.mode === 'faction_tower' && Boolean(context.factionTowerFaction);
  const factionTowerId = context.factionTowerFaction;
  const labMerc = isLab ? prog.labyrinth?.mercenaryId ?? null : null;
  const baseSquadIds = useMemo(
    () =>
      isFactionTower && factionTowerId
        ? getFactionTowerSquadIds(prog, factionTowerId)
        : getActiveSquadIds(prog),
    [prog, isFactionTower, factionTowerId]
  );
  const squadIds = useMemo(() => {
    if (labMerc && !baseSquadIds.includes(labMerc)) {
      return [...baseSquadIds.slice(0, Math.max(0, baseSquadIds.length - 1)), labMerc];
    }
    return baseSquadIds;
  }, [baseSquadIds, labMerc]);
  const layout = useMemo(() => getSquadLayout(prog), [prog]);
  const unlockedIds = useMemo(() => getUnlockedHeroIds(prog), [prog]);
  const selectableIds = useMemo(
    () =>
      isFactionTower && factionTowerId
        ? getFactionTowerEligibleIds(prog, factionTowerId)
        : unlockedIds,
    [prog, isFactionTower, factionTowerId, unlockedIds]
  );
  const synergies = useMemo(() => getActiveSynergies(squadIds), [squadIds]);
  const eclipse = useMemo(() => hasEclipseResonance(squadIds), [squadIds]);
  const myPower = useMemo(() => {
    if (!isFactionTower) return getSquadPower(prog);
    const raw = squadIds.reduce((sum, id) => sum + getHeroPower(prog, id), 0);
    return Math.round(raw * getSquadSynergyMultiplier(squadIds));
  }, [isFactionTower, prog, squadIds]);
  const labHp = prog.labyrinth?.allyHpPct || {};
  const dailyBlessing = useMemo(() => getDailyBlessing(), []);
  const blessingApplies = context.mode !== 'campaign';
  const blessedCount = useMemo(
    () => (blessingApplies ? squadIds.filter((id) => isHeroBlessedToday(id)).length : 0),
    [blessingApplies, squadIds]
  );

  const threatTargets = useMemo(
    () => computeEnemyThreatTargets(context.enemies, squadIds, layout, context.stageNum),
    [context.enemies, squadIds, layout, context.stageNum]
  );
  const rewards = useMemo(() => buildPrepRewards(prog, context), [prog, context]);
  const combos = useMemo(() => buildPrepCombos(squadIds), [squadIds]);
  const briefing = useMemo(() => buildPrepBriefing(prog, context), [prog, context]);

  // Досье показывает героя под курсором/пальцем, выбранного на доске или первого в строю.
  const dossierHeroId: PlayableHeroId | null =
    hoverHeroId ??
    (selectedSlot !== null && squadIds[selectedSlot] ? squadIds[selectedSlot] : null) ??
    squadIds[0] ??
    null;
  const dossierHero = useMemo(
    () => (dossierHeroId ? getPrepHeroBrief(prog, dossierHeroId) : null),
    [prog, dossierHeroId]
  );

  const quickUpgradeTarget = useMemo(() => {
    const candidates = baseSquadIds
      .filter((id) => isHeroUnlocked(prog, id))
      .sort((a, b) => prog.owned[a].level - prog.owned[b].level);
    const id = candidates[0];
    if (!id) return null;
    const cost = prog.owned[id].level * 180;
    return { id, cost, canAfford: prog.gold >= cost };
  }, [baseSquadIds, prog]);

  const enemyCells = useMemo(() => {
    const map = new Map<string, { id: typeof context.enemies[number]; isBoss: boolean }>();
    context.enemies.forEach((id, idx) => {
      const [c, r] = context.enemyLayout[idx] || [idx % 3, Math.floor(idx / 3)];
      map.set(`${c}-${r}`, { id, isBoss: Boolean(HERO_DB[id]?.isBoss) });
    });
    return map;
  }, [context]);

  // Превью состава врага: роли и повторяющиеся фракции (синергия врага).
  const enemyPreview = useMemo(() => {
    const roles = new Map<string, number>();
    const factions = new Map<FactionId, number>();
    for (const id of context.enemies) {
      const cfg = HERO_DB[id];
      if (!cfg) continue;
      roles.set(cfg.role, (roles.get(cfg.role) || 0) + 1);
      for (const f of getHeroFactions(id)) {
        if (f !== 'order' && f !== 'chaos') {
          factions.set(f, (factions.get(f) || 0) + 1);
        }
      }
    }
    return {
      roles: [...roles.entries()].sort((a, b) => b[1] - a[1]),
      factions: [...factions.entries()].sort((a, b) => b[1] - a[1]).filter(([, c]) => c >= 2),
    };
  }, [context.enemies]);

  const verdict = getPowerVerdict(myPower, context.enemyPower);
  const verdictMeta = VERDICT_META[verdict];
  const advantageLine = advantageText(myPower, context.enemyPower);
  const myBarPct =
    context.enemyPower > 0
      ? Math.max(10, Math.min(90, Math.round((myPower / (myPower + context.enemyPower)) * 100)))
      : 100;

  const squadKey = squadIds.join(',');
  const layoutKey = layout.map(([c, r]) => `${c}:${r}`).join('|');

  // Слот по умолчанию для превью замены: выбранный на доске, иначе самый слабый.
  const weakestSlotIdx = useMemo(() => {
    if (squadIds.length === 0) return -1;
    let idx = 0;
    let min = Number.POSITIVE_INFINITY;
    squadIds.forEach((id, i) => {
      const p = getHeroPower(prog, id);
      if (p < min) {
        min = p;
        idx = i;
      }
    });
    return idx;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prog, squadKey]);

  const replaceIdx =
    selectedSlot !== null && selectedSlot >= 0 && selectedSlot < squadIds.length
      ? selectedSlot
      : squadIds.length < prog.format
        ? -1
        : weakestSlotIdx;
  const replaceHeroId = replaceIdx >= 0 ? squadIds[replaceIdx] : null;

  // «А что если» для каждого кандидата: подмена слота или добавление/снятие героя
  // в клоне прогресса, с пересчётом силы (через getSquadPower) и синергий.
  const candidateInfo = useMemo<Partial<Record<PlayableHeroId, CandidateInfo>>>(() => {
    const baseSyn = getActiveSynergies(squadIds);
    const baseEclipse = hasEclipseResonance(squadIds);
    const evaluate = (nextIds: PlayableHeroId[]) => {
      let power: number;
      let synergyIds: PlayableHeroId[];
      if (!isFactionTower && !isLab) {
        const nextProg = cloneProgWithSquad(prog, nextIds, layout);
        power = getSquadPower(nextProg);
        synergyIds = getActiveSquadIds(nextProg);
      } else {
        const counted = isLab ? nextIds.filter((id) => isHeroUnlocked(prog, id)) : nextIds;
        const raw = counted.reduce((sum, id) => sum + getHeroPower(prog, id), 0);
        power = Math.round(raw * getSquadSynergyMultiplier(counted));
        synergyIds = counted;
      }
      const syn = getActiveSynergies(synergyIds);
      const ecl = hasEclipseResonance(synergyIds);
      return {
        power,
        addedSyn: syn.filter((f) => !baseSyn.includes(f)),
        lostSyn: baseSyn.filter((f) => !syn.includes(f)),
        eclipseGained: ecl && !baseEclipse,
      };
    };
    const basePower = evaluate(squadIds).power;
    const map: Partial<Record<PlayableHeroId, CandidateInfo>> = {};
    for (const id of selectableIds) {
      if (squadIds.includes(id)) {
        const nextIds = squadIds.filter((x) => x !== id);
        if (nextIds.length === 0) {
          map[id] = {
            inSquad: true,
            swapDelta: 0,
            clickDelta: 0,
            addedSyn: [],
            lostSyn: [],
            eclipseGained: false,
            clickAddedSyn: [],
            clickEclipse: false,
          };
          continue;
        }
        const res = evaluate(nextIds);
        map[id] = {
          inSquad: true,
          swapDelta: res.power - basePower,
          clickDelta: res.power - basePower,
          addedSyn: res.addedSyn,
          lostSyn: res.lostSyn,
          eclipseGained: res.eclipseGained,
          clickAddedSyn: res.addedSyn,
          clickEclipse: res.eclipseGained,
        };
        continue;
      }
      const swapIds =
        squadIds.length === 0
          ? [id]
          : replaceIdx >= 0
            ? squadIds.map((x, i) => (i === replaceIdx ? id : x))
            : [...squadIds, id];
      const swapRes = evaluate(swapIds);
      const clickIds = [id, ...squadIds.filter((x) => x !== id)].slice(0, prog.format);
      const clickRes = evaluate(clickIds);
      map[id] = {
        inSquad: false,
        swapDelta: swapRes.power - basePower,
        clickDelta: clickRes.power - basePower,
        addedSyn: swapRes.addedSyn,
        lostSyn: swapRes.lostSyn,
        eclipseGained: swapRes.eclipseGained,
        clickAddedSyn: clickRes.addedSyn,
        clickEclipse: clickRes.eclipseGained,
      };
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prog, squadKey, layoutKey, replaceIdx, isFactionTower, isLab]);

  const hoveredInfo = hoverHeroId ? candidateInfo[hoverHeroId] : undefined;

  const dragActive = dragSlot !== null;
  const dragHoverRow =
    dragSlot !== null && hoverCell ? Number(hoverCell.split('-')[1]) : null;
  const selectedRowIdx =
    selectedSlot !== null && layout[selectedSlot] ? layout[selectedSlot][1] : null;
  const activeRowIdx =
    dragHoverRow !== null && !Number.isNaN(dragHoverRow) ? dragHoverRow : selectedRowIdx;
  const adviceHeroId =
    dragSlot !== null && dragHoverRow !== null && squadIds[dragSlot]
      ? squadIds[dragSlot]
      : selectedSlot !== null && squadIds[selectedSlot]
        ? squadIds[selectedSlot]
        : null;
  const advice = adviceHeroId ? getRoleRowHint(adviceHeroId) : null;
  const adviceRow =
    adviceHeroId != null ? (dragSlot !== null ? dragHoverRow : selectedRowIdx) : null;
  const adviceMatch =
    advice && adviceRow !== null ? advice.rows.includes(adviceRow) : true;

  const handleCellPointerDown = (e: React.PointerEvent, slotIdx: number, c: number, r: number) => {
    e.preventDefault();
    dragStartRef.current = { x: e.clientX, y: e.clientY, slot: slotIdx, c, r, moved: false };
  };

  const handleBoardPointerMove = (e: React.PointerEvent) => {
    const st = dragStartRef.current;
    if (!st) return;
    if (!st.moved && Math.hypot(e.clientX - st.x, e.clientY - st.y) > 8) {
      st.moved = true;
      setDragSlot(st.slot);
      setSelectedSlot(st.slot);
    }
    if (st.moved) {
      setDragPos({ x: e.clientX, y: e.clientY });
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-prep-cell]');
      const key = el?.getAttribute('data-prep-cell') || null;
      setHoverCell(key);
    }
  };

  const handleBoardPointerUp = () => {
    const st = dragStartRef.current;
    if (!st) return;
    if (st.moved && hoverCell) {
      const [cStr, rStr] = hoverCell.split('-');
      onMoveCell(Number(cStr), Number(rStr), st.slot);
      setSelectedSlot(null);
    } else if (!st.moved) {
      if (selectedSlot === null) {
        SFX.play('click');
        setSelectedSlot(st.slot);
      } else if (selectedSlot === st.slot) {
        setSelectedSlot(null);
      } else {
        onMoveCell(st.c, st.r, selectedSlot);
        setSelectedSlot(null);
      }
    }
    dragStartRef.current = null;
    setDragSlot(null);
    setDragPos(null);
    setHoverCell(null);
  };

  const handleEmptyCellClick = (c: number, r: number) => {
    if (selectedSlot !== null) {
      onMoveCell(c, r, selectedSlot);
      setSelectedSlot(null);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-[#0b0a11]/88 backdrop-blur-md overflow-y-auto p-2.5 sm:p-5 flex items-start sm:items-center justify-center"
        onPointerMove={handleBoardPointerMove}
        onPointerUp={handleBoardPointerUp}
        onPointerCancel={cancelDrag}
      >
      <div className="w-full max-w-[1120px] rounded-2xl bg-[#1b1725] border border-[#e8b45a]/35 shadow-2xl overflow-hidden text-[#f6efe1] my-auto animate-screen-in">
        {/* Top Dark Sapphire Header */}
        <div className="bg-[#15121d] px-4 sm:px-6 py-3.5 border-b border-[#e8b45a]/22 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-display text-xl sm:text-2xl font-bold text-[#f6efe1] leading-none">
                {context.title}
              </span>
              {context.modLabel && (
                <span className="px-2 py-0.5 rounded-md bg-[#ff6f52]/15 border border-[#e8b45a]/40 text-xs font-bold text-[#e9b45f]">
                  {context.modLabel}
                </span>
              )}

            </div>
            <div className="text-xs text-[#e2d6c2] mt-1">{context.subtitle}</div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                SFX.play('click');
                onClose();
              }}
              aria-label="Закрыть расстановку"
              className="w-11 h-11 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-[#e8b45a]/22 flex items-center justify-center text-[#f6efe1] hover:text-white transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Power Verdict Strip: Твой БМ vs Враг БМ + оценка шансов */}
        <div className="bg-[#100e17] px-4 sm:px-6 py-3 border-b border-[#e8b45a]/22">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4">
            <div className="flex items-end gap-3 sm:gap-4 tabular-nums shrink-0">
              <div>
                <div className="text-[11px] text-[#e2d6c2] font-semibold">Твой БМ</div>
                <div className={`text-2xl font-extrabold leading-none ${verdictMeta.number}`}>
                  {myPower.toLocaleString('ru-RU')}
                </div>
              </div>
              {context.enemyPower > 0 && (
                <>
                  <span className="text-xs font-extrabold text-[#e9b45f] pb-0.5">VS</span>
                  <div>
                    <div className="text-[11px] text-[#ffb3a4]/75 font-semibold">Враг БМ</div>
                    <div className={`text-2xl font-extrabold leading-none ${verdictMeta.enemy}`}>
                      {context.enemyPower.toLocaleString('ru-RU')}
                    </div>
                  </div>
                </>
              )}
            </div>
            <div className="flex-1 min-w-0 space-y-1.5">
              {context.enemyPower > 0 ? (
                <>
                  <div className="h-2 rounded-full bg-white/10 overflow-hidden flex">
                    <div className="h-full bg-[#5fe3c8]/85" style={{ width: `${myBarPct}%` }} />
                    <div className="h-full bg-[#ff6a5e]/80" style={{ width: `${100 - myBarPct}%` }} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                    <span className={`px-2 py-0.5 rounded-md border font-bold ${verdictMeta.chip}`}>
                      {verdictMeta.label}
                    </span>
                    <span className="text-[#e2d6c2] font-medium">{advantageLine} · оценка по соотношению БМ</span>
                  </div>
                </>
              ) : (
                <div className="text-[11px] text-[#e2d6c2]">
                  Сила отряда перед боем · враг появится на арене
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Threat Radar Strip */}
        {context.threats.length > 0 && (
          <div className="bg-[#2a170d]/45 text-[#f8d9a8] px-4 sm:px-6 py-2 border-b border-[#e9b45f]/20 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-[#e9b45f] flex items-center gap-1.5 shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" /> Радар угроз:
            </span>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {context.threats.map((t, idx) => (
                <span key={idx} className="text-[#f6efe1]">
                  • {t}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* V11: Reward Preview Strip — те же награды, что начислит Blood/оболочка */}
        {rewards.length > 0 && (
          <div
            data-prep-rewards
            className="bg-[#15121d]/80 px-4 sm:px-6 py-2.5 border-b border-[#e8b45a]/22"
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[11px] font-bold text-[#e9b45f] flex items-center gap-1.5 uppercase tracking-wide">
                <Gift className="w-3.5 h-3.5" /> Награда за победу
              </span>
              <span className="text-[10px] text-[#e2d6c2]/75">начисления после боя</span>
            </div>
            <div
              className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0 custom-scroll"
              role="list"
            >
              {rewards.map((r, idx) => (
                <div
                  key={`${r.kind}-${r.label}-${idx}`}
                  role="listitem"
                  data-reward-kind={r.kind}
                  className={`shrink-0 sm:shrink rounded-xl border px-2.5 py-1.5 min-w-[132px] max-w-[240px] ${
                    r.firstClear
                      ? 'bg-[#2fc7ab]/10 border-[#5fe3c8]/40'
                      : 'bg-white/[0.035] border-[#e8b45a]/22'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#e2d6c2]">
                    {rewardIcon(r.kind)}
                    <span className="truncate">{r.label}</span>
                    {r.firstClear && (
                      <span className="ml-auto px-1 py-px rounded bg-[#2fc7ab]/20 text-[#b8f7ea] text-[9px] font-extrabold shrink-0">
                        1-я
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-extrabold text-[#f6efe1] tabular-nums leading-tight mt-0.5 break-words">
                    {r.value}
                  </div>
                  {r.note && (
                    <div className="text-[10px] text-[#e2d6c2]/70 leading-snug mt-0.5 break-words">
                      {r.note}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Main Body */}
        <div className="px-4 pt-4 pb-28 sm:px-5 sm:pt-5 sm:pb-28 space-y-4">
          {/* 3x3 Player Board vs 3x3 Enemy Board */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Left: Player 3x3 Draggable Formation */}
            <div className="lg:col-span-6 rounded-2xl bg-[#15121d] border border-[#e8b45a]/22 p-3.5 flex flex-col justify-between gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-[#f6efe1] flex items-center gap-2 flex-wrap">
                    <span>
                      Твой строй ({squadIds.length}/{prog.format})
                    </span>
                    {isFactionTower && factionTowerId && (
                      <span
                        className="px-2 py-0.5 rounded-md text-[10px] font-extrabold border"
                        style={{
                          color: FACTION_TOWER_META[factionTowerId].accent,
                          borderColor: `${FACTION_TOWER_META[factionTowerId].accent}55`,
                          backgroundColor: `${FACTION_TOWER_META[factionTowerId].accent}18`,
                        }}
                      >
                        {FACTIONS[factionTowerId].name} + Порядок/гибриды
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#e2d6c2]">
                    Перетяни героя в клетку или коснись двух клеток
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
                  {quickUpgradeTarget && (
                    <button
                      type="button"
                      disabled={!quickUpgradeTarget.canAfford}
                      onClick={() => onQuickUpgradeHero(quickUpgradeTarget.id)}
                      className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl btn-gold disabled:opacity-40 text-xs font-extrabold flex items-center gap-1 tabular-nums whitespace-nowrap"
                      title={`Быстро поднять уровень ${HERO_DB[quickUpgradeTarget.id].name} прямо перед боем`}
                    >
                      <ArrowUpCircle className="w-3.5 h-3.5" />
                      <span>
                        +1 {HERO_DB[quickUpgradeTarget.id].name} ({quickUpgradeTarget.cost})
                      </span>
                    </button>
                  )}
                  {!isFactionTower && (
                    <button
                      type="button"
                      onClick={onAutoBuild}
                      className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl btn-teal text-xs font-bold whitespace-nowrap"
                      title="Собрать сильнейший отряд автоматически"
                    >
                      Авто-строй
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onAutoEquip}
                    className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl btn-teal text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                    title="Надеть лучшие артефакты"
                  >
                    <Wand2 className="w-3.5 h-3.5 text-[#7fe6d2]" /> Экип
                  </button>
                </div>
              </div>

              {/* 3x3 Grid */}
              <div className="space-y-2 select-none touch-none">
                {[0, 1, 2].map((r) => (
                  <div key={r} className="space-y-1">
                    <div
                      className={`text-[11px] font-semibold flex items-center gap-1 ${
                        activeRowIdx === r ? 'text-[#e9b45f]' : 'text-[#e2d6c2]'
                      }`}
                    >
                      {activeRowIdx === r && <span className="text-[#e9b45f]">▸</span>}
                      <span>{ROW_BONUS_LABELS[r]}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {[0, 1, 2].map((c) => {
                        const occIdx = layout.findIndex((p, i) => i < squadIds.length && p[0] === c && p[1] === r);
                        const heroId = occIdx >= 0 ? squadIds[occIdx] : null;
                        const cellKey = `${c}-${r}`;
                        const isSelected = selectedSlot !== null && occIdx === selectedSlot;
                        const isHovered = hoverCell === cellKey && dragSlot !== null;
                        const hpPct = heroId && isLab ? labHp[heroId] ?? 1 : 1;
                        const cellThreats = threatTargets[cellKey] || [];
                        const isMerc = Boolean(heroId && labMerc === heroId && !isHeroUnlocked(prog, heroId));
                        const displayLvl = heroId
                          ? isMerc
                            ? Math.max(4, getResonanceLevel(prog))
                            : getEffectiveHeroLevel(prog, heroId)
                          : 1;
                        const cellHint = heroId ? getRoleRowHint(heroId) : null;
                        const rowMismatch = cellHint ? !cellHint.rows.includes(r) : false;
                        const isDraggedCell = dragSlot !== null && occIdx === dragSlot;
                        const isSwapTarget = selectedSlot !== null && selectedSlot !== occIdx && dragSlot === null;

                        return (
                          <button
                            key={cellKey}
                            data-prep-cell={cellKey}
                            type="button"
                            onMouseEnter={() => {
                              if (heroId) setHoverHeroId(heroId);
                            }}
                            onMouseLeave={() => {
                              if (heroId) setHoverHeroId((prev) => (prev === heroId ? null : prev));
                            }}
                            onPointerDown={(e) => {
                              if (occIdx >= 0) {
                                setHoverHeroId(squadIds[occIdx]);
                                handleCellPointerDown(e, occIdx, c, r);
                              }
                            }}
                            onClick={() => {
                              if (occIdx < 0) handleEmptyCellClick(c, r);
                            }}
                            className={`min-w-[44px] min-h-[44px] relative h-[70px] rounded-2xl border p-1 sm:p-1.5 flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-0.5 sm:gap-2 text-center sm:text-left transition-all ${
                              isHovered
                                ? 'bg-[#2fc7ab]/20 border-[#5fe3c8] scale-[1.02] ring-2 ring-[#5fe3c8]/60'
                                : isDraggedCell
                                  ? 'bg-[#342c45]/60 border-[#e8b45a]/22 text-white opacity-40'
                                  : dragActive
                                    ? heroId
                                      ? 'bg-[#342c45] border-[#e8b45a]/45 text-white ring-1 ring-[#ff6f52]/35 hover:border-[#e8b45a]'
                                      : 'bg-[#082826]/30 border-dashed border-[#5fe3c8]/60 text-[#b8f7ea] ring-1 ring-[#5fe3c8]/30'
                                    : isSelected
                                      ? 'bg-[#342c45] border-[#e8b45a] text-white shadow-md'
                                      : isSwapTarget
                                        ? heroId
                                          ? 'bg-[#2a2438] border-[#e8b45a]/50 text-white hover:border-[#e8b45a]'
                                          : 'bg-[#082826]/30 border-dashed border-[#5fe3c8]/50 text-[#b8f7ea] hover:bg-[#0d3f3d]/35'
                                        : heroId
                                          ? cellThreats.length > 0
                                            ? 'bg-[#100e17] border-[#ff6a5e]/75 text-white hover:border-[#e8b45a]'
                                            : 'bg-[#342c45] border-[#e8b45a]/28 text-white hover:border-[#e8b45a]/70'
                                          : cellThreats.length > 0
                                            ? 'bg-[#2c0c15]/35 border-dashed border-[#ff6a5e]/50 text-[#ffb3a4] hover:bg-[#2c0c15]/55'
                                            : 'bg-white/[0.025] border-dashed border-[#e8b45a]/28 text-[#e2d6c2] hover:bg-white/[0.06]'
                            }`}
                          >
                            {cellThreats.length > 0 && (
                              <span
                                title={cellThreats.join(' · ')}
                                className="absolute -top-2 right-1 px-1.5 py-0.5 rounded bg-[#d83d57] text-white text-[9px] font-extrabold leading-none shadow truncate max-w-[92%]"
                              >
                                {cellThreats[0]}
                              </span>
                            )}
                            {heroId ? (
                              <>
                                <div className="relative shrink-0">
                                  <img
                                    src={ArtStore.getPortraitSrc(heroId)}
                                    alt={HERO_DB[heroId].name}
                                    referrerPolicy="no-referrer"
                                    className={`w-8 h-8 sm:w-11 sm:h-11 rounded-xl object-cover object-top border border-[#e8b45a]/60 shrink-0 ${
                                      hpPct <= 0 ? 'grayscale opacity-50' : ''
                                    }`}
                                  />
                                  {blessingApplies && isHeroBlessedToday(heroId) && (
                                    <span
                                      title={`Благословение дня (${dailyBlessing.name}): +15% АТК и Энергии`}
                                      className="absolute -top-1.5 -left-1.5 w-4 h-4 rounded-full bg-[#ff6f52] text-[#1a0f11] text-[10px] font-black flex items-center justify-center shadow"
                                    >
                                      ✦
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0 w-full sm:w-auto sm:flex-1">
                                  <div className="text-[10px] sm:text-[11px] font-bold truncate leading-tight flex items-center justify-center sm:justify-start gap-1">
                                    <span className="truncate">{HERO_DB[heroId].name}</span>
                                    {isMerc && (
                                      <span className="text-[9px] font-extrabold text-[#e9b45f] shrink-0">★Н</span>
                                    )}
                                  </div>
                                  <div
                                    title={rowMismatch && cellHint ? cellHint.warn : undefined}
                                    className={`text-[9px] sm:text-[11px] tabular-nums leading-tight truncate ${
                                      rowMismatch ? 'text-[#eec07a]' : 'text-[#e2d6c2]'
                                    }`}
                                  >
                                    Ур.{displayLvl} · {HERO_DB[heroId].role}
                                  </div>
                                  {isLab && (
                                    <div className="w-full h-1.5 bg-black/45 rounded-full mt-1 overflow-hidden">
                                      <div
                                        className={`h-full ${
                                          hpPct <= 0.3 ? 'bg-[#ff6a5e]' : 'bg-[#5fe3c8]'
                                        }`}
                                        style={{ width: `${Math.round(hpPct * 100)}%` }}
                                      />
                                    </div>
                                  )}
                                </div>
                              </>
                            ) : (
                              <span className="w-full text-center text-[11px] font-medium opacity-75">
                                {dragActive ? 'Сюда' : selectedSlot !== null ? 'Поставить' : 'Свободно'}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Role / Row Advice */}
              {adviceHeroId && advice && adviceRow !== null ? (
                <div
                  className={`rounded-xl border px-2.5 py-1.5 text-xs leading-snug flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 ${
                    adviceMatch
                      ? 'bg-[#2fc7ab]/[0.07] border-[#5fe3c8]/30 text-[#b8f7ea]'
                      : 'bg-[#d98f3e]/[0.08] border-[#e9b45f]/35 text-[#f6d6a0]'
                  }`}
                >
                  <span className="font-bold">{HERO_DB[adviceHeroId].name}</span>
                  <span>
                    {adviceMatch
                      ? advice.text
                      : `(${advice.role}) в ${ROW_NAMES[adviceRow]} — ${advice.warn}`}
                  </span>
                </div>
              ) : (
                <div className="rounded-xl border border-[#e8b45a]/22 bg-white/[0.025] px-2.5 py-1.5 text-xs text-[#e2d6c2] leading-snug">
                  Выбери героя на доске — покажу бонус ряда и рекомендацию по роли.
                </div>
              )}

              {/* Active Faction Synergies, Eclipse & Daily Blessing + превью новой синергии */}
              <div className="pt-2.5 border-t border-[#e8b45a]/22 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-[#e2d6c2]">Синергии:</span>
                {synergies.length === 0 && !eclipse && blessedCount === 0 && !hoveredInfo ? (
                  <span className="text-[#b9ac97]">Возьми 2+ героя одной фракции для бонуса</span>
                ) : (
                  <>
                    {synergies.map((f) => (
                      <span
                        key={f}
                        className="px-2 py-0.5 rounded-md border font-semibold"
                        style={{
                          color: FACTIONS[f].color,
                          borderColor: `${FACTIONS[f].color}55`,
                          backgroundColor: `${FACTIONS[f].color}14`,
                        }}
                      >
                        {FACTIONS[f].name} ({FACTIONS[f].bonus})
                      </span>
                    ))}
                    {eclipse && (
                      <span className="px-2 py-0.5 rounded-md bg-[#281b4d]/60 border border-[#a988f5]/40 text-[#f6d6a0] font-semibold">
                        ☯ Затмение (+15% ульт)
                      </span>
                    )}
                    {blessingApplies && blessedCount > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-[#ff6f52]/15 border border-[#e8b45a]/40 text-[#f8d9a8] font-semibold">
                        ✦ Дар дня: {dailyBlessing.name} ×{blessedCount} (+15% АТК/Энергия)
                      </span>
                    )}
                  </>
                )}
                {hoveredInfo && hoveredInfo.addedSyn.map((f) => (
                  <span
                    key={`add-${f}`}
                    className="px-2 py-0.5 rounded-md border border-dashed border-[#5fe3c8]/70 bg-[#2fc7ab]/10 text-[#b8f7ea] font-bold"
                  >
                    +{FACTIONS[f].name}
                  </span>
                ))}
                {hoveredInfo && hoveredInfo.lostSyn.map((f) => (
                  <span
                    key={`lost-${f}`}
                    className="px-2 py-0.5 rounded-md border border-dashed border-[#ff6a5e]/60 bg-[#ff5a6e]/10 text-[#ffb3a4] font-bold"
                  >
                    −{FACTIONS[f].name}
                  </span>
                ))}
                {hoveredInfo && hoveredInfo.eclipseGained && (
                  <span className="px-2 py-0.5 rounded-md border border-dashed border-[#a988f5]/70 bg-[#8b68e8]/15 text-[#d9c4ff] font-bold">
                    +Затмение
                  </span>
                )}
              </div>
            </div>

            {/* Right: Enemy 3x3 Formation Scout */}
            <div className="lg:col-span-6 rounded-2xl bg-[#0b0a11] border border-[#ff6a5e]/20 p-3.5 text-white flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#ffb3a4]">
                    Строй противника ({context.enemies.length})
                  </div>
                  <div className="text-xs text-[#ffd9d0]/65">
                    Разведка позиций · Уровень врагов ~{context.enemyLevel}
                  </div>
                  {(enemyPreview.roles.length > 0 || enemyPreview.factions.length > 0) && (
                    <div className="flex flex-wrap items-center gap-1 mt-1.5">
                      {enemyPreview.roles.map(([role, count]) => (
                        <span
                          key={role}
                          className="px-1.5 py-0.5 rounded-md bg-white/[0.06] border border-[#e8b45a]/22 text-[10px] font-semibold text-[#ffd9d0]/85"
                        >
                          {role} ×{count}
                        </span>
                      ))}
                      {enemyPreview.factions.map(([f, count]) => (
                        <span
                          key={f}
                          className="px-1.5 py-0.5 rounded-md border text-[10px] font-bold"
                          style={{
                            color: FACTIONS[f].color,
                            borderColor: `${FACTIONS[f].color}66`,
                            backgroundColor: `${FACTIONS[f].color}1a`,
                          }}
                        >
                          Синергия врага: {FACTIONS[f].name} ×{count}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-[#ff5a6e]/15 border border-[#ff6a5e]/30 text-xs font-bold text-[#ffb3a4] tabular-nums shrink-0">
                  Ур. {context.enemyLevel}
                </span>
              </div>

              {/* Mirrored 3x3 Enemy Grid */}
              <div className="space-y-2">
                {[0, 1, 2].map((r) => (
                  <div key={r} className="space-y-1">
                    <div className="text-[11px] font-semibold text-[#ffb3a4]/60">
                      {r === 0 ? 'Передовая врага' : r === 1 ? 'Центр врага' : 'Тыл врага'}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {[0, 1, 2].map((c) => {
                        const cell = enemyCells.get(`${c}-${r}`);
                        const eCfg = cell ? HERO_DB[cell.id] : null;
                        return (
                          <div
                            key={`${c}-${r}`}
                            className={`h-[70px] rounded-2xl border p-1 sm:p-1.5 flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-0.5 sm:gap-2 text-center sm:text-left ${
                              cell?.isBoss
                                ? 'bg-[#15121d] border-[#e8b45a]/80 shadow-[0_0_12px_rgba(255,106,77,0.2)]'
                                : cell
                                  ? 'bg-[#100e17] border-[#ff6a5e]/30'
                                  : 'bg-white/[0.025] border-dashed border-[#e8b45a]/22'
                            }`}
                          >
                            {cell && eCfg ? (
                              <>
                                <div className="relative shrink-0">
                                  <img
                                    src={ArtStore.getPortraitSrc(cell.id)}
                                    alt={eCfg.name}
                                    referrerPolicy="no-referrer"
                                    className="w-8 h-8 sm:w-11 sm:h-11 rounded-xl object-cover object-top border border-[#ff8f7c]/60"
                                  />
                                  {cell.isBoss && (
                                    <Crown className="w-3.5 h-3.5 text-[#e9b45f] absolute -top-1.5 -right-1.5 drop-shadow" />
                                  )}
                                </div>
                                <div className="min-w-0 w-full sm:w-auto sm:flex-1">
                                  <div className="text-[10px] sm:text-[11px] font-bold text-[#fff0ec] truncate leading-tight">
                                    {eCfg.name}
                                  </div>
                                  <div className="text-[9px] sm:text-[11px] text-[#ffb3a4]/75 truncate leading-tight">
                                    {cell.isBoss
                                      ? 'Босс'
                                      : eCfg.assassin
                                        ? 'Убийца · прыжок'
                                        : cell.id === 'garvin'
                                          ? 'Крюк в тыл'
                                          : eCfg.role}
                                  </div>
                                </div>
                              </>
                            ) : (
                              <span className="w-full text-center text-xs text-white/20">—</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2.5 border-t border-[#e8b45a]/22 text-xs text-[#f6efe1] leading-relaxed">
                <span className="font-bold text-[#e9b45f]">Совет разведки:</span> {context.tip}
              </div>
            </div>
          </div>

          {/* Tactics Controls Strip */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center bg-white/[0.035] border border-[#e8b45a]/22 rounded-2xl p-3">
            {/* Battle Spell Picker */}
            <div className="lg:col-span-5 flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-[#e2d6c2] mr-1">Заклинание:</span>
              {BATTLE_SPELLS.map((sp) => {
                const active = prog.activeSpell === sp.id;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => onSelectSpell(sp.id)}
                    title={sp.desc}
                    className={`min-w-[44px] min-h-[44px] px-2.5 rounded-xl text-xs font-bold flex items-center gap-1 transition-colors border ${
                      active
                        ? 'bg-[#ff6f52]/18 border-[#e8b45a]/60 text-[#f6efe1]'
                        : 'bg-white/[0.04] border-[#e8b45a]/22 text-[#f6efe1] hover:bg-white/[0.09]'
                    }`}
                  >
                    {sp.id === 'aegis' && <Shield className="w-3.5 h-3.5 text-[#7fe6d2]" />}
                    {sp.id === 'inspire' && <Zap className="w-3.5 h-3.5 text-[#eec07a]" />}
                    {sp.id === 'execute' && <Swords className="w-3.5 h-3.5 text-[#ff8f7c]" />}
                    {sp.id === 'purify' && <Sparkles className="w-3.5 h-3.5 text-[#8ff2da]" />}
                    <span>{sp.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Tactical Plan Picker */}
            <div className="lg:col-span-4 flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-[#e2d6c2] mr-1">План:</span>
              {TACTICAL_PLANS.map((p, idx) => {
                const active = (prog.plan ?? 0) === idx;
                return (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => onSelectPlan(idx)}
                    title={p.bonus}
                    className={`min-w-[44px] min-h-[44px] px-2.5 rounded-xl text-xs font-bold transition-colors border ${
                      active
                        ? 'bg-[#ff6f52] border-[#e8b45a] text-[#1a0f11]'
                        : 'bg-white/[0.04] border-[#e8b45a]/22 text-[#f6efe1] hover:bg-white/[0.09]'
                    }`}
                  >
                    {p.name}
                  </button>
                );
              })}
            </div>

            {/* Format & Presets */}
            <div className="lg:col-span-3 flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={onToggleFormat}
                className="min-w-[44px] min-h-[44px] px-3 rounded-xl btn-teal text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                title="Переключить формат отряда: 3 или 5 героев на доске 3×3"
              >
                <Users className="w-3.5 h-3.5" /> {prog.format} гер.
              </button>
              {!isFactionTower && (
                <button
                  type="button"
                  onClick={onOpenPresets}
                  className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-[#e8b45a]/24 text-[#f6efe1] text-xs font-bold flex items-center gap-1 whitespace-nowrap transition-colors"
                >
                  <Bookmark className="w-3.5 h-3.5 text-[#e9b45f]" /> Пресеты
                </button>
              )}
            </div>
          </div>

          {/* V11: Боевой план — альманах связок, приказы/фокус и досье бойца */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            {/* Альманах связок */}
            <section
              data-prep-combos
              className="lg:col-span-6 rounded-2xl bg-[#15121d] border border-[#e8b45a]/22 p-3 min-w-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <span className="text-sm font-bold text-[#f6efe1] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#e9b45f]" /> Альманах связок
                </span>
                <span
                  data-prep-combo-count
                  className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold tabular-nums ${
                    combos.count > 0
                      ? 'bg-[#2fc7ab]/15 border-[#5fe3c8]/45 text-[#b8f7ea]'
                      : 'bg-white/[0.04] border-[#e8b45a]/22 text-[#e2d6c2]'
                  }`}
                >
                  {combos.count} / {combos.total} готово
                </span>
              </div>
              <div className="text-[10px] text-[#e2d6c2]/75 mb-2 leading-snug">
                Связка срабатывает, если ульта инициатора → ульта напарника в окне 7 с. Каждая
                связка в цепочке усиливает «Созвучие».
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 custom-scroll" role="list">
                {combos.sorted.map((c) => {
                  const ready = c.state === 'ready';
                  const partial = c.state === 'partial';
                  return (
                    <div
                      key={`${c.from}-${c.to}`}
                      role="listitem"
                      data-prep-combo
                      data-pair={`${c.from}-${c.to}`}
                      data-ready={ready ? '1' : '0'}
                      title={c.desc}
                      className={`w-[196px] shrink-0 rounded-xl border p-2 flex flex-col gap-0.5 ${
                        ready
                          ? 'bg-[#2fc7ab]/[0.09] border-[#5fe3c8]/45'
                          : partial
                            ? 'bg-[#2a2438]/70 border-[#e8b45a]/35'
                            : 'bg-white/[0.025] border-[#e8b45a]/18 opacity-85'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-[10px] font-bold truncate ${
                            ready ? 'text-[#b8f7ea]' : 'text-[#e2d6c2]'
                          }`}
                        >
                          {HERO_DB[c.from].name} <span className="text-[#e9b45f]">→</span>{' '}
                          {HERO_DB[c.to].name}
                        </span>
                        <span
                          className={`px-1.5 py-px rounded text-[9px] font-extrabold shrink-0 ${
                            ready
                              ? 'bg-[#2fc7ab]/25 text-[#b8f7ea]'
                              : partial
                                ? 'bg-[#e9b45f]/15 text-[#f6d6a0]'
                                : 'bg-white/[0.06] text-[#e2d6c2]/70'
                          }`}
                        >
                          {ready ? '✓' : `${c.fromPos >= 0 ? '1' : '0'}/${c.toPos >= 0 ? '2' : '0'}`}
                        </span>
                      </div>
                      <div className={`text-xs font-bold leading-tight ${ready ? 'text-[#f6efe1]' : 'text-[#f6efe1]/85'}`}>
                        {c.name}
                      </div>
                      <div className="text-[10px] text-[#e2d6c2]/75 leading-snug line-clamp-2">
                        {c.desc}
                      </div>
                      <div
                        className={`text-[10px] font-semibold mt-auto pt-1 ${
                          ready
                            ? 'text-[#8ff2da]'
                            : partial
                              ? 'text-[#f6d6a0]'
                              : 'text-[#e2d6c2]/60'
                        }`}
                      >
                        {ready
                          ? `Ульта ${HERO_DB[c.from].name}, затем ${HERO_DB[c.to].name}`
                          : comboStateLabel(c)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Приказы, фокус и активные тактики */}
            <section
              data-prep-briefing
              className="lg:col-span-3 rounded-2xl bg-[#15121d] border border-[#e8b45a]/22 p-3 min-w-0 flex flex-col gap-2"
            >
              <div className="text-sm font-bold text-[#f6efe1] flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-[#e9b45f]" /> Приказы и фокус
              </div>
              <div className="space-y-1">
                {briefing.orders.map((o) => (
                  <div key={o.mode} className="flex items-start gap-1.5 text-[10px] leading-snug">
                    <kbd className="px-1 py-px rounded bg-white/10 border border-[#e8b45a]/30 text-[#f8d9a8] font-bold shrink-0">
                      {o.key}
                    </kbd>
                    <span className="text-[#f6efe1]">
                      <b>{o.name}</b>{' '}
                      <span className="text-[#e2d6c2]/75">— {o.desc}</span>
                    </span>
                  </div>
                ))}
              </div>
              {briefing.focus && (
                <div className="rounded-xl bg-[#2a170d]/50 border border-[#e9b45f]/30 px-2 py-1.5 text-[10px] leading-snug">
                  <div className="font-bold text-[#f8d9a8] flex items-center gap-1">
                    <Crown className="w-3 h-3" /> Совет фокуса: {briefing.focus.name}
                  </div>
                  <div className="text-[#e2d6c2]/80 mt-0.5">{briefing.focus.reason}</div>
                  <div className="text-[#e2d6c2]/60 mt-0.5">
                    Клик по врагу — фокус · <b className="text-[#f8d9a8]">X</b> — снять
                  </div>
                </div>
              )}
              <div className="pt-1.5 border-t border-[#e8b45a]/22 space-y-1 text-[10px] leading-snug text-[#e2d6c2]">
                <div>
                  <span className="font-bold text-[#f6efe1]">{briefing.spell.name}</span>{' '}
                  <span className="text-[#e2d6c2]/60">· КД {briefing.spell.cd} с</span>
                  <div className="text-[#e2d6c2]/75">{briefing.spell.desc}</div>
                </div>
                <div>
                  <span className="font-bold text-[#f6efe1]">План «{briefing.plan.name}»</span>
                  <div className="text-[#e2d6c2]/75">{briefing.plan.bonus}</div>
                </div>
                {briefing.notes.map((note, i) => (
                  <div key={i} className="text-[#f6d6a0]/85">
                    {note}
                  </div>
                ))}
              </div>
            </section>

            {/* Досье бойца */}
            <section
              data-prep-hero={dossierHero?.id ?? ''}
              className="lg:col-span-3 rounded-2xl bg-[#15121d] border border-[#e8b45a]/22 p-3 min-w-0 flex flex-col gap-1.5"
            >
              <div className="text-sm font-bold text-[#f6efe1] flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-[#e9b45f]" /> Досье бойца
              </div>
              {dossierHero ? (
                <>
                  <div className="flex items-center gap-2">
                    <img
                      src={ArtStore.getPortraitSrc(dossierHero.id)}
                      alt={dossierHero.name}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-xl object-cover object-top border border-[#e8b45a]/50 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#f6efe1] truncate flex items-center gap-1.5">
                        {dossierHero.name}
                        <span className="text-[9px] px-1 py-px rounded bg-[#e9b45f]/15 text-[#e9b45f] font-extrabold">
                          {dossierHero.tier}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#e2d6c2] truncate">
                        Ур.{dossierHero.level} · {dossierHero.role}
                        {dossierHero.itemName ? ` · ${dossierHero.itemName}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-[10px] leading-snug">
                    <span className="text-[#e9b45f] font-bold">Ульта:</span>{' '}
                    <span className="text-[#f6efe1] font-semibold">{dossierHero.ultName}</span>
                  </div>
                  <div className="text-[10px] leading-snug">
                    <span className="text-[#e9b45f] font-bold">{dossierHero.passiveName}:</span>{' '}
                    <span className="text-[#e2d6c2]/85">{dossierHero.passiveDesc}</span>
                  </div>
                  {dossierHero.tactic && (
                    <div className="text-[10px] leading-snug text-[#e2d6c2]/75 pt-1 border-t border-[#e8b45a]/22">
                      {dossierHero.tactic}
                      {dossierHero.advice && (
                        <span className="block text-[#ffb3a4]/80 mt-0.5">
                          Совет: {dossierHero.advice}
                        </span>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="text-[10px] text-[#e2d6c2]/70">
                  Наведи или выбери героя — здесь появятся ульта, пассивка и тактика.
                </div>
              )}
            </section>
          </div>

          {/* Candidate / Slot Hint: дельта БМ, синергии и подсказка по роли */}
          <div className="rounded-2xl bg-white/[0.035] border border-[#e8b45a]/22 px-3 py-2 text-[11px] leading-snug min-h-[46px]">
            {hoverHeroId && hoveredInfo ? (
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="font-bold text-[#f6efe1]">{HERO_DB[hoverHeroId].name}</span>
                  {hoveredInfo.inSquad ? (
                    <>
                      <span className="text-[#e2d6c2]">уже в строю · убрать:</span>
                      <span className={`font-bold tabular-nums ${deltaTextClass(hoveredInfo.swapDelta)}`}>
                        {formatDelta(hoveredInfo.swapDelta)}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-[#e2d6c2]">
                        {replaceHeroId ? `вместо ${HERO_DB[replaceHeroId].name}` : 'в свободный слот'}:
                      </span>
                      <span className={`font-bold tabular-nums ${deltaTextClass(hoveredInfo.swapDelta)}`}>
                        {formatDelta(hoveredInfo.swapDelta)}
                      </span>
                    </>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[#e2d6c2]">
                  {hoveredInfo.addedSyn.map((f) => (
                    <span
                      key={f}
                      className="px-1.5 py-px rounded border border-[#5fe3c8]/45 bg-[#2fc7ab]/10 text-[#b8f7ea] font-bold"
                    >
                      +{FACTIONS[f].name}
                    </span>
                  ))}
                  {hoveredInfo.lostSyn.map((f) => (
                    <span
                      key={f}
                      className="px-1.5 py-px rounded border border-[#ff6a5e]/45 bg-[#ff5a6e]/10 text-[#ffb3a4] font-bold"
                    >
                      −{FACTIONS[f].name}
                    </span>
                  ))}
                  {hoveredInfo.eclipseGained && (
                    <span className="px-1.5 py-px rounded border border-[#a988f5]/45 bg-[#8b68e8]/10 text-[#d9c4ff] font-bold">
                      +Затмение
                    </span>
                  )}
                  {!hoveredInfo.inSquad && (
                    <span>
                      Клик:{' '}
                      <span className={`font-bold tabular-nums ${deltaTextClass(hoveredInfo.clickDelta)}`}>
                        {formatDelta(hoveredInfo.clickDelta)}
                      </span>
                      {(hoveredInfo.clickAddedSyn.length > 0 || hoveredInfo.clickEclipse) && (
                        <span className="text-[#8ff2da] font-bold">
                          {' '}
                          ·{' '}
                          {[
                            ...hoveredInfo.clickAddedSyn.map((f) => `+${FACTIONS[f].name}`),
                            ...(hoveredInfo.clickEclipse ? ['+Затмение'] : []),
                          ].join(' ')}
                        </span>
                      )}
                    </span>
                  )}
                </div>
              </div>
            ) : selectedSlot !== null && squadIds[selectedSlot] ? (
              <div className="text-[#f6efe1]">
                <span className="font-bold text-[#e9b45f]">Слот выбран:</span>{' '}
                <span className="font-semibold">{HERO_DB[squadIds[selectedSlot]].name}</span> — клик по
                герою ниже заменит его, клик по пустой клетке переставит.
              </div>
            ) : (
              <div className="text-[#e2d6c2]">
                Под героем — <span className="text-[#8ff2da] font-bold">+N БМ</span> /{' '}
                <span className="text-[#ff8f7c] font-bold">−N БМ</span> при замене{' '}
                {replaceHeroId ? `слота ${HERO_DB[replaceHeroId].name}` : 'свободного слота'}. Удержи или наведи на бойца в строю, чтобы увидеть эффект снятия. Выбери клетку на доске, чтобы заменить именно её.
              </div>
            )}
          </div>

          {/* Bottom Quick-Swap Hero Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scroll">
            {selectableIds.map((id) => {
                const inMain = squadIds.includes(id);
                const hpPct = isLab ? labHp[id] ?? 1 : 1;
                const blessed = blessingApplies && isHeroBlessedToday(id);
                const info = candidateInfo[id];
                const hovered = hoverHeroId === id;
                const newSynergy = !inMain && Boolean(
                  info && (info.addedSyn.length > 0 || info.clickAddedSyn.length > 0 || info.eclipseGained || info.clickEclipse)
                );
                const synergyNames = info
                  ? [
                      ...info.addedSyn.map((f) => FACTIONS[f].name),
                      ...(info.eclipseGained ? ['Затмение'] : []),
                      ...info.clickAddedSyn
                        .filter((f) => !info.addedSyn.includes(f))
                        .map((f) => `${FACTIONS[f].name} (при клике)`),
                      ...(info.clickEclipse && !info.eclipseGained ? ['Затмение (при клике)'] : []),
                    ]
                  : [];
                return (
                  <button
                    key={id}
                    type="button"
                    onMouseEnter={() => setHoverHeroId(id)}
                    onMouseLeave={() => setHoverHeroId((prev) => (prev === id ? null : prev))}
                    onPointerDown={() => setHoverHeroId(id)}
                    onFocus={() => setHoverHeroId(id)}
                    onBlur={() => setHoverHeroId((prev) => (prev === id ? null : prev))}
                    onClick={() => {
                      onToggleSquad(id);
                    }}
                    className={`min-w-[44px] min-h-[44px] relative w-[70px] shrink-0 rounded-2xl p-1 border transition-all active:scale-95 ${
                      inMain
                        ? 'bg-[#2a2438] border-[#e8b45a] text-white'
                        : newSynergy
                          ? 'bg-[#2a2438] border-[#5fe3c8]/70 text-white opacity-95 hover:opacity-100 ring-1 ring-[#5fe3c8]/40'
                          : 'bg-white/[0.03] border-[#e8b45a]/22 text-[#e2d6c2] opacity-80 hover:opacity-100 hover:bg-white/[0.06]'
                    } ${hovered ? 'ring-2 ring-[#ff6f52]/70' : ''}`}
                    title={`${HERO_DB[id].name} (${inMain ? 'убрать из строя' : 'добавить в строй'})${
                      info ? ` · ${formatDelta(info.swapDelta)}` : ''
                    }${blessed ? ' · Дар дня +15%' : ''}${
                      newSynergy ? ` · новая синергия: ${synergyNames.join(', ')}` : ''
                    }`}
                  >
                    {blessed && (
                      <span className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-[#ff6f52] text-[#1a0f11] text-[9px] font-black flex items-center justify-center shadow z-10">
                        ✦
                      </span>
                    )}
                    {newSynergy && (
                      <span
                        title={`Активирует синергию: ${synergyNames.join(', ')}`}
                        className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-[#2fc7ab] text-[#1a0f11] text-[9px] font-black flex items-center justify-center shadow z-10"
                      >
                        ✦
                      </span>
                    )}
                    <img
                      src={ArtStore.getPortraitSrc(id)}
                      alt={HERO_DB[id].name}
                      referrerPolicy="no-referrer"
                      className={`w-full aspect-square rounded-xl object-cover object-top ${
                        hpPct <= 0 ? 'grayscale opacity-50' : ''
                      }`}
                    />
                    <div className="text-[10px] font-bold truncate text-center mt-0.5 leading-tight">
                      {HERO_DB[id].name}
                    </div>
                    <div
                      className={`text-[9px] font-bold tabular-nums text-center leading-none h-3 mt-0.5 whitespace-nowrap ${
                        info
                          ? inMain
                            ? hovered
                              ? deltaTextClass(info.swapDelta)
                              : 'text-[#e9b45f]/80'
                            : deltaTextClass(info.swapDelta)
                          : ''
                      }`}
                    >
                      {info
                        ? inMain
                          ? hovered
                            ? formatDelta(info.swapDelta)
                            : 'в строю'
                          : formatDelta(info.swapDelta)
                        : ''}
                    </div>
                    {isLab && (
                      <div className="w-full h-1 bg-black/40 rounded-full mt-0.5 overflow-hidden">
                        <div
                          className={`h-full ${hpPct <= 0.3 ? 'bg-[#ff6a5e]' : 'bg-[#5fe3c8]'}`}
                          style={{ width: `${Math.round(hpPct * 100)}%` }}
                        />
                      </div>
                    )}
                  </button>
                );
              })}
          </div>
        </div>
      </div>

      {/* Floating Drag Ghost — «взлетевшая» карточка с тенью и подсказкой ряда */}
      {dragSlot !== null && dragPos && squadIds[dragSlot] && (
        <div
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1.5"
          style={{ left: dragPos.x, top: dragPos.y }}
        >
          <div className="rounded-2xl bg-[#342c45] border-2 border-[#e8b45a] p-1.5 shadow-[0_18px_38px_rgba(0,0,0,0.65)] rotate-2 flex items-center gap-2 text-white">
            <img
              src={ArtStore.getPortraitSrc(squadIds[dragSlot])}
              alt={HERO_DB[squadIds[dragSlot]].name}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-xl object-cover object-top"
            />
            <span className="text-xs font-bold pr-1">{HERO_DB[squadIds[dragSlot]].name}</span>
          </div>
          {hoverCell && !Number.isNaN(Number(hoverCell.split('-')[1])) && (
            <span className="px-2 py-0.5 rounded-md bg-[#100e17]/95 border border-[#e8b45a]/45 text-[10px] font-bold text-[#f8d9a8] whitespace-nowrap shadow-lg">
              {ROW_BONUS_LABELS[Number(hoverCell.split('-')[1])]}
            </span>
          )}
        </div>
      )}
      </div>

      {/* Sticky CTA Footer — всегда видна кнопка старта боя */}
      <div className="fixed inset-x-0 bottom-0 z-50 pointer-events-none">
        <div className="bg-gradient-to-t from-[#0b0a11] via-[#0b0a11]/90 to-transparent pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto w-full max-w-[1120px] px-2.5 sm:px-5 flex items-center justify-end gap-3">
            <span className="hidden md:flex items-center gap-1.5 text-xs font-semibold text-[#f6efe1]/90 whitespace-nowrap drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
              <kbd className="px-1.5 py-0.5 rounded-md bg-white/15 border border-white/35 text-[11px] font-bold text-white">Enter</kbd> начать бой
              <span className="opacity-60">·</span>
              <kbd className="px-1.5 py-0.5 rounded-md bg-white/15 border border-white/35 text-[11px] font-bold text-white">Esc</kbd> назад
            </span>
            <button
              type="button"
              onClick={() => {
                SFX.play('ult');
                onStartBattle();
              }}
              className="min-w-[44px] w-full sm:w-[225px] min-h-[54px] px-6 rounded-2xl btn-gold font-display text-xl font-bold flex items-center justify-center gap-2 shrink-0 shadow-lg pointer-events-auto"
            >
              <Flame className="w-5 h-5" /> НАЧАТЬ БОЙ
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
