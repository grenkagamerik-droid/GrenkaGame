import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  Bookmark,
  Crown,
  Flame,
  Shield,
  Sparkles,
  Swords,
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
  delta > 0 ? 'text-emerald-300' : delta < 0 ? 'text-rose-300' : 'text-[#ceb9f4]';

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
    chip: 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200',
    number: 'text-emerald-300',
    enemy: 'text-rose-200',
  },
  edge: {
    label: 'Небольшой перевес',
    chip: 'bg-emerald-500/10 border-emerald-400/35 text-emerald-200',
    number: 'text-emerald-300',
    enemy: 'text-rose-200',
  },
  even: {
    label: 'Почти на равных — решит расстановка',
    chip: 'bg-amber-500/15 border-amber-400/45 text-amber-200',
    number: 'text-amber-300',
    enemy: 'text-rose-200',
  },
  weak: {
    label: 'Враг сильнее — усиль отряд',
    chip: 'bg-rose-500/15 border-rose-400/45 text-rose-200',
    number: 'text-rose-300',
    enemy: 'text-rose-200',
  },
  none: {
    label: '',
    chip: 'bg-white/5 border-[#b08aff]/22 text-[#ceb9f4]',
    number: 'text-emerald-300',
    enemy: 'text-rose-200',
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
        className="fixed inset-0 z-40 bg-[#1b0526]/88 backdrop-blur-md overflow-y-auto p-2.5 sm:p-5 flex items-start sm:items-center justify-center"
        onPointerMove={handleBoardPointerMove}
        onPointerUp={handleBoardPointerUp}
        onPointerCancel={cancelDrag}
      >
      <div className="w-full max-w-[1120px] rounded-2xl bg-[#2c1352] border border-[#f3ca72]/35 shadow-2xl overflow-hidden text-[#f0eeff] my-auto animate-screen-in">
        {/* Top Dark Sapphire Header */}
        <div className="bg-[#220b3a] px-4 sm:px-6 py-3.5 border-b border-[#b08aff]/22 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-display text-xl sm:text-2xl font-bold text-[#fbfaff] leading-none">
                {context.title}
              </span>
              {context.modLabel && (
                <span className="px-2 py-0.5 rounded-md bg-[#f3ca72]/15 border border-[#f3ca72]/40 text-xs font-bold text-[#f5d58b]">
                  {context.modLabel}
                </span>
              )}

            </div>
            <div className="text-xs text-[#c4b2ea] mt-1">{context.subtitle}</div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                SFX.play('click');
                onClose();
              }}
              aria-label="Закрыть расстановку"
              className="w-11 h-11 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-[#b08aff]/22 flex items-center justify-center text-[#e1ccfa] hover:text-white transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Power Verdict Strip: Твой БМ vs Враг БМ + оценка шансов */}
        <div className="bg-[#1c1632] px-4 sm:px-6 py-3 border-b border-[#b08aff]/22">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4">
            <div className="flex items-end gap-3 sm:gap-4 tabular-nums shrink-0">
              <div>
                <div className="text-[11px] text-[#a0b4ce] font-semibold">Твой БМ</div>
                <div className={`text-2xl font-extrabold leading-none ${verdictMeta.number}`}>
                  {myPower.toLocaleString('ru-RU')}
                </div>
              </div>
              {context.enemyPower > 0 && (
                <>
                  <span className="text-xs font-extrabold text-[#f3ca72] pb-0.5">VS</span>
                  <div>
                    <div className="text-[11px] text-rose-200/75 font-semibold">Враг БМ</div>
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
                    <div className="h-full bg-emerald-400/85" style={{ width: `${myBarPct}%` }} />
                    <div className="h-full bg-rose-400/80" style={{ width: `${100 - myBarPct}%` }} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                    <span className={`px-2 py-0.5 rounded-md border font-bold ${verdictMeta.chip}`}>
                      {verdictMeta.label}
                    </span>
                    <span className="text-[#ceb9f4] font-medium">{advantageLine} · оценка по соотношению БМ</span>
                  </div>
                </>
              ) : (
                <div className="text-[11px] text-[#ceb9f4]">
                  Сила отряда перед боем · враг появится на арене
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Threat Radar Strip */}
        {context.threats.length > 0 && (
          <div className="bg-amber-950/45 text-[#fde7b7] px-4 sm:px-6 py-2 border-b border-amber-400/20 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-[#f5ca70] flex items-center gap-1.5 shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" /> Радар угроз:
            </span>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {context.threats.map((t, idx) => (
                <span key={idx} className="text-[#f7e7c5]">
                  • {t}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Main Body */}
        <div className="px-4 pt-4 pb-28 sm:px-5 sm:pt-5 sm:pb-28 space-y-4">
          {/* 3x3 Player Board vs 3x3 Enemy Board */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Left: Player 3x3 Draggable Formation */}
            <div className="lg:col-span-6 rounded-2xl bg-[#211f3f] border border-[#b08aff]/22 p-3.5 flex flex-col justify-between gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-[#f3f1ff] flex items-center gap-2 flex-wrap">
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
                  <div className="text-xs text-[#bfade8]">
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
                    <Wand2 className="w-3.5 h-3.5 text-sky-300" /> Экип
                  </button>
                </div>
              </div>

              {/* 3x3 Grid */}
              <div className="space-y-2 select-none touch-none">
                {[0, 1, 2].map((r) => (
                  <div key={r} className="space-y-1">
                    <div
                      className={`text-[11px] font-semibold flex items-center gap-1 ${
                        activeRowIdx === r ? 'text-[#f3ca72]' : 'text-[#bfade8]'
                      }`}
                    >
                      {activeRowIdx === r && <span className="text-[#f3ca72]">▸</span>}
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
                            onPointerDown={(e) => {
                              if (occIdx >= 0) handleCellPointerDown(e, occIdx, c, r);
                            }}
                            onClick={() => {
                              if (occIdx < 0) handleEmptyCellClick(c, r);
                            }}
                            className={`min-w-[44px] min-h-[44px] relative h-[70px] rounded-2xl border p-1 sm:p-1.5 flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-0.5 sm:gap-2 text-center sm:text-left transition-all ${
                              isHovered
                                ? 'bg-emerald-500/20 border-emerald-400 scale-[1.02] ring-2 ring-emerald-400/60'
                                : isDraggedCell
                                  ? 'bg-[#3d207a]/60 border-[#b08aff]/22 text-white opacity-40'
                                  : dragActive
                                    ? heroId
                                      ? 'bg-[#3d207a] border-[#f3ca72]/45 text-white ring-1 ring-[#f3ca72]/35 hover:border-[#f3ca72]'
                                      : 'bg-emerald-950/30 border-dashed border-emerald-400/60 text-emerald-200 ring-1 ring-emerald-400/30'
                                    : isSelected
                                      ? 'bg-[#2c3860] border-[#f3ca72] text-white shadow-md'
                                      : isSwapTarget
                                        ? heroId
                                          ? 'bg-[#381e70] border-[#f3ca72]/50 text-white hover:border-[#f3ca72]'
                                          : 'bg-emerald-950/30 border-dashed border-emerald-400/50 text-emerald-200 hover:bg-emerald-900/35'
                                        : heroId
                                          ? cellThreats.length > 0
                                            ? 'bg-[#2a1724] border-rose-400/75 text-white hover:border-[#f3ca72]'
                                            : 'bg-[#3d207a] border-[#b08aff]/28 text-white hover:border-[#f3ca72]/70'
                                          : cellThreats.length > 0
                                            ? 'bg-rose-950/35 border-dashed border-rose-400/50 text-rose-200 hover:bg-rose-950/55'
                                            : 'bg-white/[0.025] border-dashed border-[#b08aff]/28 text-[#b09eda] hover:bg-white/[0.06]'
                            }`}
                          >
                            {cellThreats.length > 0 && (
                              <span
                                title={cellThreats.join(' · ')}
                                className="absolute -top-2 right-1 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-extrabold leading-none shadow truncate max-w-[92%]"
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
                                    className={`w-8 h-8 sm:w-11 sm:h-11 rounded-xl object-cover object-top border border-[#f3ca72]/60 shrink-0 ${
                                      hpPct <= 0 ? 'grayscale opacity-50' : ''
                                    }`}
                                  />
                                  {blessingApplies && isHeroBlessedToday(heroId) && (
                                    <span
                                      title={`Благословение дня (${dailyBlessing.name}): +15% АТК и Энергии`}
                                      className="absolute -top-1.5 -left-1.5 w-4 h-4 rounded-full bg-[#f3ca72] text-[#281604] text-[10px] font-black flex items-center justify-center shadow"
                                    >
                                      ✦
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0 w-full sm:w-auto sm:flex-1">
                                  <div className="text-[10px] sm:text-[11px] font-bold truncate leading-tight flex items-center justify-center sm:justify-start gap-1">
                                    <span className="truncate">{HERO_DB[heroId].name}</span>
                                    {isMerc && (
                                      <span className="text-[9px] font-extrabold text-[#f3ca72] shrink-0">★Н</span>
                                    )}
                                  </div>
                                  <div
                                    title={rowMismatch && cellHint ? cellHint.warn : undefined}
                                    className={`text-[9px] sm:text-[11px] tabular-nums leading-tight truncate ${
                                      rowMismatch ? 'text-amber-300' : 'text-[#b0c4de]'
                                    }`}
                                  >
                                    Ур.{displayLvl} · {HERO_DB[heroId].role}
                                  </div>
                                  {isLab && (
                                    <div className="w-full h-1.5 bg-black/45 rounded-full mt-1 overflow-hidden">
                                      <div
                                        className={`h-full ${
                                          hpPct <= 0.3 ? 'bg-rose-400' : 'bg-emerald-400'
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
                      ? 'bg-emerald-500/[0.07] border-emerald-400/30 text-emerald-200'
                      : 'bg-amber-500/[0.08] border-amber-400/35 text-amber-200'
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
                <div className="rounded-xl border border-[#b08aff]/22 bg-white/[0.025] px-2.5 py-1.5 text-xs text-[#bfade8] leading-snug">
                  Выбери героя на доске — покажу бонус ряда и рекомендацию по роли.
                </div>
              )}

              {/* Active Faction Synergies, Eclipse & Daily Blessing + превью новой синергии */}
              <div className="pt-2.5 border-t border-[#b08aff]/22 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-[#c4b2ea]">Синергии:</span>
                {synergies.length === 0 && !eclipse && blessedCount === 0 && !hoveredInfo ? (
                  <span className="text-[#8897b0]">Возьми 2+ героя одной фракции для бонуса</span>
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
                      <span className="px-2 py-0.5 rounded-md bg-purple-900/60 border border-purple-400/40 text-amber-200 font-semibold">
                        ☯ Затмение (+15% ульт)
                      </span>
                    )}
                    {blessingApplies && blessedCount > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-[#f3ca72]/15 border border-[#f3ca72]/40 text-[#ffe6a6] font-semibold">
                        ✦ Дар дня: {dailyBlessing.name} ×{blessedCount} (+15% АТК/Энергия)
                      </span>
                    )}
                  </>
                )}
                {hoveredInfo && hoveredInfo.addedSyn.map((f) => (
                  <span
                    key={`add-${f}`}
                    className="px-2 py-0.5 rounded-md border border-dashed border-emerald-400/70 bg-emerald-500/10 text-emerald-200 font-bold"
                  >
                    +{FACTIONS[f].name}
                  </span>
                ))}
                {hoveredInfo && hoveredInfo.lostSyn.map((f) => (
                  <span
                    key={`lost-${f}`}
                    className="px-2 py-0.5 rounded-md border border-dashed border-rose-400/60 bg-rose-500/10 text-rose-200 font-bold"
                  >
                    −{FACTIONS[f].name}
                  </span>
                ))}
                {hoveredInfo && hoveredInfo.eclipseGained && (
                  <span className="px-2 py-0.5 rounded-md border border-dashed border-purple-400/70 bg-purple-500/15 text-purple-200 font-bold">
                    +Затмение
                  </span>
                )}
              </div>
            </div>

            {/* Right: Enemy 3x3 Formation Scout */}
            <div className="lg:col-span-6 rounded-2xl bg-[#181220] border border-rose-400/20 p-3.5 text-white flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-rose-200">
                    Строй противника ({context.enemies.length})
                  </div>
                  <div className="text-xs text-rose-100/65">
                    Разведка позиций · Уровень врагов ~{context.enemyLevel}
                  </div>
                  {(enemyPreview.roles.length > 0 || enemyPreview.factions.length > 0) && (
                    <div className="flex flex-wrap items-center gap-1 mt-1.5">
                      {enemyPreview.roles.map(([role, count]) => (
                        <span
                          key={role}
                          className="px-1.5 py-0.5 rounded-md bg-white/[0.06] border border-[#b08aff]/22 text-[10px] font-semibold text-rose-100/85"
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
                <span className="px-2.5 py-1 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs font-bold text-rose-200 tabular-nums shrink-0">
                  Ур. {context.enemyLevel}
                </span>
              </div>

              {/* Mirrored 3x3 Enemy Grid */}
              <div className="space-y-2">
                {[0, 1, 2].map((r) => (
                  <div key={r} className="space-y-1">
                    <div className="text-[11px] font-semibold text-rose-200/60">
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
                                ? 'bg-[#361624] border-[#f3ca72]/80 shadow-[0_0_12px_rgba(243,202,114,0.2)]'
                                : cell
                                  ? 'bg-[#261a2c] border-rose-400/30'
                                  : 'bg-white/[0.025] border-dashed border-[#b08aff]/22'
                            }`}
                          >
                            {cell && eCfg ? (
                              <>
                                <div className="relative shrink-0">
                                  <img
                                    src={ArtStore.getPortraitSrc(cell.id)}
                                    alt={eCfg.name}
                                    referrerPolicy="no-referrer"
                                    className="w-8 h-8 sm:w-11 sm:h-11 rounded-xl object-cover object-top border border-rose-300/60"
                                  />
                                  {cell.isBoss && (
                                    <Crown className="w-3.5 h-3.5 text-[#f3ca72] absolute -top-1.5 -right-1.5 drop-shadow" />
                                  )}
                                </div>
                                <div className="min-w-0 w-full sm:w-auto sm:flex-1">
                                  <div className="text-[10px] sm:text-[11px] font-bold text-rose-50 truncate leading-tight">
                                    {eCfg.name}
                                  </div>
                                  <div className="text-[9px] sm:text-[11px] text-rose-200/75 truncate leading-tight">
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

              <div className="pt-2.5 border-t border-[#b08aff]/22 text-xs text-[#e8d5b2] leading-relaxed">
                <span className="font-bold text-[#f3ca72]">Совет разведки:</span> {context.tip}
              </div>
            </div>
          </div>

          {/* Tactics Controls Strip */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center bg-white/[0.035] border border-[#b08aff]/22 rounded-2xl p-3">
            {/* Battle Spell Picker */}
            <div className="lg:col-span-5 flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-[#ccb7f2] mr-1">Заклинание:</span>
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
                        ? 'bg-[#f3ca72]/18 border-[#f3ca72]/60 text-[#fff0c7]'
                        : 'bg-white/[0.04] border-[#b08aff]/22 text-[#cad5ea] hover:bg-white/[0.09]'
                    }`}
                  >
                    {sp.id === 'aegis' && <Shield className="w-3.5 h-3.5 text-sky-300" />}
                    {sp.id === 'inspire' && <Zap className="w-3.5 h-3.5 text-amber-300" />}
                    {sp.id === 'execute' && <Swords className="w-3.5 h-3.5 text-rose-300" />}
                    {sp.id === 'purify' && <Sparkles className="w-3.5 h-3.5 text-emerald-300" />}
                    <span>{sp.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Tactical Plan Picker */}
            <div className="lg:col-span-4 flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-[#ccb7f2] mr-1">План:</span>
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
                        ? 'bg-[#f3ca72] border-[#f3ca72] text-[#281604]'
                        : 'bg-white/[0.04] border-[#b08aff]/22 text-[#cad5ea] hover:bg-white/[0.09]'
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
                  className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-[#b08aff]/24 text-[#f6e2ff] text-xs font-bold flex items-center gap-1 whitespace-nowrap transition-colors"
                >
                  <Bookmark className="w-3.5 h-3.5 text-[#f3ca72]" /> Пресеты
                </button>
              )}
            </div>
          </div>

          {/* Candidate / Slot Hint: дельта БМ, синергии и подсказка по роли */}
          <div className="rounded-2xl bg-white/[0.035] border border-[#b08aff]/22 px-3 py-2 text-[11px] leading-snug min-h-[46px]">
            {hoverHeroId && hoveredInfo ? (
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="font-bold text-[#f5f9fc]">{HERO_DB[hoverHeroId].name}</span>
                  {hoveredInfo.inSquad ? (
                    <>
                      <span className="text-[#ceb9f4]">уже в строю · убрать:</span>
                      <span className={`font-bold tabular-nums ${deltaTextClass(hoveredInfo.swapDelta)}`}>
                        {formatDelta(hoveredInfo.swapDelta)}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-[#ceb9f4]">
                        {replaceHeroId ? `вместо ${HERO_DB[replaceHeroId].name}` : 'в свободный слот'}:
                      </span>
                      <span className={`font-bold tabular-nums ${deltaTextClass(hoveredInfo.swapDelta)}`}>
                        {formatDelta(hoveredInfo.swapDelta)}
                      </span>
                    </>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[#c4b2ea]">
                  {hoveredInfo.addedSyn.map((f) => (
                    <span
                      key={f}
                      className="px-1.5 py-px rounded border border-emerald-400/45 bg-emerald-500/10 text-emerald-200 font-bold"
                    >
                      +{FACTIONS[f].name}
                    </span>
                  ))}
                  {hoveredInfo.lostSyn.map((f) => (
                    <span
                      key={f}
                      className="px-1.5 py-px rounded border border-rose-400/45 bg-rose-500/10 text-rose-200 font-bold"
                    >
                      −{FACTIONS[f].name}
                    </span>
                  ))}
                  {hoveredInfo.eclipseGained && (
                    <span className="px-1.5 py-px rounded border border-purple-400/45 bg-purple-500/10 text-purple-200 font-bold">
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
                        <span className="text-emerald-300 font-bold">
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
              <div className="text-[#dfcaf9]">
                <span className="font-bold text-[#f3ca72]">Слот выбран:</span>{' '}
                <span className="font-semibold">{HERO_DB[squadIds[selectedSlot]].name}</span> — клик по
                герою ниже заменит его, клик по пустой клетке переставит.
              </div>
            ) : (
              <div className="text-[#bfade8]">
                Под героем — <span className="text-emerald-300 font-bold">+N БМ</span> /{' '}
                <span className="text-rose-300 font-bold">−N БМ</span> при замене{' '}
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
                        ? 'bg-[#381e70] border-[#f3ca72] text-white'
                        : newSynergy
                          ? 'bg-[#242f50] border-emerald-400/70 text-white opacity-95 hover:opacity-100 ring-1 ring-emerald-400/40'
                          : 'bg-white/[0.03] border-[#b08aff]/22 text-[#bfade8] opacity-80 hover:opacity-100 hover:bg-white/[0.06]'
                    } ${hovered ? 'ring-2 ring-[#f3ca72]/70' : ''}`}
                    title={`${HERO_DB[id].name} (${inMain ? 'убрать из строя' : 'добавить в строй'})${
                      info ? ` · ${formatDelta(info.swapDelta)}` : ''
                    }${blessed ? ' · Дар дня +15%' : ''}${
                      newSynergy ? ` · новая синергия: ${synergyNames.join(', ')}` : ''
                    }`}
                  >
                    {blessed && (
                      <span className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-[#f3ca72] text-[#281604] text-[9px] font-black flex items-center justify-center shadow z-10">
                        ✦
                      </span>
                    )}
                    {newSynergy && (
                      <span
                        title={`Активирует синергию: ${synergyNames.join(', ')}`}
                        className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-emerald-500 text-[#05231a] text-[9px] font-black flex items-center justify-center shadow z-10"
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
                              : 'text-[#f3ca72]/80'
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
                          className={`h-full ${hpPct <= 0.3 ? 'bg-rose-400' : 'bg-emerald-400'}`}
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
          <div className="rounded-2xl bg-[#272f53] border-2 border-[#f3ca72] p-1.5 shadow-[0_18px_38px_rgba(0,0,0,0.65)] rotate-2 flex items-center gap-2 text-white">
            <img
              src={ArtStore.getPortraitSrc(squadIds[dragSlot])}
              alt={HERO_DB[squadIds[dragSlot]].name}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-xl object-cover object-top"
            />
            <span className="text-xs font-bold pr-1">{HERO_DB[squadIds[dragSlot]].name}</span>
          </div>
          {hoverCell && !Number.isNaN(Number(hoverCell.split('-')[1])) && (
            <span className="px-2 py-0.5 rounded-md bg-[#19112b]/95 border border-[#f3ca72]/45 text-[10px] font-bold text-[#ffe6a6] whitespace-nowrap shadow-lg">
              {ROW_BONUS_LABELS[Number(hoverCell.split('-')[1])]}
            </span>
          )}
        </div>
      )}
      </div>

      {/* Sticky CTA Footer — всегда видна кнопка старта боя */}
      <div className="fixed inset-x-0 bottom-0 z-50 pointer-events-none">
        <div className="bg-gradient-to-t from-[#1b0526] via-[#1b0526]/90 to-transparent pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto w-full max-w-[1120px] px-2.5 sm:px-5 flex items-center justify-end gap-3">
            <span className="hidden md:flex items-center gap-1.5 text-xs font-semibold text-[#e9dcff]/90 whitespace-nowrap drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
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
