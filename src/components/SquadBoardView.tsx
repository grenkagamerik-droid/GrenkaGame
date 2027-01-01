import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Layers,
  Shield,
  Sparkles,
  Swords,
  Users,
  Wand2,
} from 'lucide-react';
import { ArtStore } from '../game/art';
import { SFX } from '../game/audio';
import {
  FACTIONS,
  HERO_DB,
  HERO_TACTICS,
  ITEM_MAP,
  MAX_CAMPAIGN_STAGE,
  PLAYABLE_IDS,
  SPELL_MAP,
  getActiveSquadIds,
  getActiveSynergies,
  getEffectiveHeroLevel,
  getHeroPower,
  getHeroStat,
  getItemTier,
  getSquadLayout,
  getSquadPower,
  getStageEnemyIds,
  getStageEnemyPower,
  getStageLabel,
  getUnlockedHeroIds,
  hasEclipseResonance,
} from '../game/data';
import type { FactionId, GameProgress, PlayableHeroId } from '../game/types';

interface SquadBoardViewProps {
  prog: GameProgress;
  onMoveHero: (selectedIdx: number, targetCell: number) => void;
  onToggleSquadHero: (heroId: PlayableHeroId) => void;
  onAutoPickBestSquad: () => void;
  onAutoEquipSquad: () => void;
  onToggleFormat: () => void;
  onOpenSpell: () => void;
  onOpenPresets: () => void;
  onOpenHeroes: () => void;
  onOpenUpgrade: (id: PlayableHeroId) => void;
  onOpenMap: () => void;
  onLaunchBattle: () => void;
  onOpenModes: () => void;
}

const ROW_BONUS_LABELS = [
  'Передний ряд · Щит +18%',
  'Средний ряд · +10 энергии',
  'Задний ряд · Атака +12%',
];

const ROW_NAMES = ['передний ряд', 'средний ряд', 'задний ряд'];

// Рекомендации по ролям: в каких рядах герой раскрывается, а где проваливается.
const ROLE_ROW_HINTS: Record<string, { rows: number[]; text: string; warn: string }> = {
  'Танк': {
    rows: [0, 1],
    text: 'Танк → передний ряд: держит удар под Щитом +18%',
    warn: 'щит почти не работает — переставь в передний ряд',
  },
  'Боец': {
    rows: [0, 1],
    text: 'Боец → передний или средний ряд: ровный урон и живучесть',
    warn: 'теряет темп — ставь в передний или средний ряд',
  },
  'Убийца': {
    rows: [1, 2],
    text: 'Убийца → средний или задний ряд: обходит и прыгает в строй врага',
    warn: 'успеют снять до прыжка — лучше средний или задний ряд',
  },
  'Маг': {
    rows: [2],
    text: 'Маг → задний ряд: Атака +12% и защита от рывков',
    warn: 'под ударом — переставь в задний ряд',
  },
  'Стрелок': {
    rows: [2],
    text: 'Стрелок → задний ряд: Атака +12%, бьёт из-за спины',
    warn: 'уязвим — переставь в задний ряд',
  },
  'Поддержка': {
    rows: [2],
    text: 'Поддержка → задний ряд: лечит и баффает из безопасной зоны',
    warn: 'рискует первой — убери в задний ряд',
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
// getSquadPower для «а что если» без мутации живого прогресса.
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
  delta > 0 ? 'text-[var(--jade-3)]' : delta < 0 ? 'text-[var(--cinnabar-5)]' : 'text-[var(--paper-2)]';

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
    chip: 'bg-[var(--jade-mid)]/15 border-[var(--jade-2)]/45 text-[var(--jade-mist)]',
    number: 'text-[var(--jade-3)]',
    enemy: 'text-[var(--cinnabar-pale)]',
  },
  edge: {
    label: 'Небольшой перевес',
    chip: 'bg-[var(--jade-mid)]/10 border-[var(--jade-2)]/35 text-[var(--jade-mist)]',
    number: 'text-[var(--jade-3)]',
    enemy: 'text-[var(--cinnabar-pale)]',
  },
  even: {
    label: 'Почти на равных — решит расстановка',
    chip: 'bg-[var(--brass-4)]/15 border-[var(--brass-soft)]/45 text-[var(--brass-2)]',
    number: 'text-[var(--brass-3)]',
    enemy: 'text-[var(--cinnabar-pale)]',
  },
  weak: {
    label: 'Враг сильнее — усиль отряд',
    chip: 'bg-[var(--danger)]/15 border-[var(--cinnabar-3)]/45 text-[var(--cinnabar-pale)]',
    number: 'text-[var(--cinnabar-5)]',
    enemy: 'text-[var(--cinnabar-pale)]',
  },
  none: {
    label: '',
    chip: 'bg-white/5 border-[var(--brass)]/22 text-[var(--paper-2)]',
    number: 'text-[var(--jade-3)]',
    enemy: 'text-[var(--cinnabar-pale)]',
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

export const SquadBoardView: React.FC<SquadBoardViewProps> = ({
  prog,
  onMoveHero,
  onToggleSquadHero,
  onAutoPickBestSquad,
  onAutoEquipSquad,
  onToggleFormat,
  onOpenSpell,
  onOpenPresets,
  onOpenHeroes,
  onOpenUpgrade,
  onOpenMap,
  onLaunchBattle,
  onOpenModes,
}) => {
  const squadIds = getActiveSquadIds(prog);
  const layout = getSquadLayout(prog);
  const boardRef = useRef<HTMLDivElement | null>(null);

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [placing, setPlacing] = useState(false);
  const [hoverId, setHoverId] = useState<PlayableHeroId | null>(null);

  const [dragState, setDragState] = useState<{
    idx: number;
    heroId: PlayableHeroId;
    startX: number;
    startY: number;
    x: number;
    y: number;
    moved: boolean;
    overCell: number | null;
  } | null>(null);

  const safeIdx = Math.min(selectedIdx, Math.max(0, squadIds.length - 1));
  const selectedHeroId = squadIds[safeIdx] || 'bramor';
  const selectedHero = HERO_DB[selectedHeroId];
  const selectedOwned = prog.owned[selectedHeroId];
  const selectedEffLevel = getEffectiveHeroLevel(prog, selectedHeroId);
  const selectedSv = selectedOwned.soulVessel ?? 0;
  const selectedItemTier = getItemTier(prog, selectedOwned.item);
  const selectedPos = layout[safeIdx] || [1, 0];
  const activeSynergies = getActiveSynergies(squadIds);
  const eclipseActive = hasEclipseResonance(squadIds);
  const activeSpell = SPELL_MAP[prog.activeSpell];
  const isStage2Danger = prog.stage === 2;
  const completedAll = prog.stage > MAX_CAMPAIGN_STAGE;

  const squadPower = getSquadPower(prog);
  const enemyIds = completedAll ? [] : getStageEnemyIds(prog.stage, prog.format);
  const enemyPower = completedAll ? 0 : getStageEnemyPower(prog.stage, prog.format);
  const verdict = getPowerVerdict(squadPower, enemyPower);
  const verdictMeta = VERDICT_META[verdict];
  const advantageLine = advantageText(squadPower, enemyPower);
  const myBarPct =
    enemyPower > 0
      ? Math.max(10, Math.min(90, Math.round((squadPower / (squadPower + enemyPower)) * 100)))
      : 100;

  const unlockedRoster = getUnlockedHeroIds(prog);
  const sortedRoster = [...unlockedRoster].sort((a, b) => {
    const aActive = squadIds.includes(a) ? 1 : 0;
    const bActive = squadIds.includes(b) ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    return getHeroPower(prog, b) - getHeroPower(prog, a);
  });

  const squadKey = squadIds.join(',');
  const layoutKey = layout.map(([c, r]) => `${c}:${r}`).join('|');

  // «А что если» для каждого кандидата: подменяем выбранный слот (или убираем
  // героя из отряда) в клоне прогресса и честно пересчитываем getSquadPower + синергии.
  const candidateInfo = useMemo<Partial<Record<PlayableHeroId, CandidateInfo>>>(() => {
    const basePower = getSquadPower(prog);
    const baseSyn = getActiveSynergies(squadIds);
    const baseEclipse = hasEclipseResonance(squadIds);
    const evaluate = (nextIds: PlayableHeroId[]) => {
      const nextProg = cloneProgWithSquad(prog, nextIds, layout);
      const resolved = getActiveSquadIds(nextProg);
      const syn = getActiveSynergies(resolved);
      const ecl = hasEclipseResonance(resolved);
      return {
        power: getSquadPower(nextProg),
        addedSyn: syn.filter((f) => !baseSyn.includes(f)),
        lostSyn: baseSyn.filter((f) => !syn.includes(f)),
        eclipseGained: ecl && !baseEclipse,
      };
    };
    const map: Partial<Record<PlayableHeroId, CandidateInfo>> = {};
    for (const id of sortedRoster) {
      if (squadIds.includes(id)) {
        const removeRes = evaluate(squadIds.filter((x) => x !== id));
        map[id] = {
          inSquad: true,
          swapDelta: removeRes.power - basePower,
          clickDelta: removeRes.power - basePower,
          addedSyn: removeRes.addedSyn,
          lostSyn: removeRes.lostSyn,
          eclipseGained: removeRes.eclipseGained,
          clickAddedSyn: removeRes.addedSyn,
          clickEclipse: removeRes.eclipseGained,
        };
        continue;
      }
      const swapIds =
        squadIds.length > 0
          ? squadIds.map((x, i) => (i === safeIdx ? id : x))
          : [id];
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
  }, [prog, squadKey, layoutKey, safeIdx]);

  const hoveredInfo = hoverId ? candidateInfo[hoverId] : undefined;

  const dragActive = Boolean(dragState?.moved);
  const activeRow = dragActive && dragState?.overCell != null
    ? Math.floor(dragState.overCell / 3)
    : Math.min(2, Math.max(0, selectedPos[1] ?? 0));
  const activeHeroId = dragActive && dragState ? dragState.heroId : selectedHeroId;
  const activeAdvice = getRoleRowHint(activeHeroId);
  const activeRowMatch = activeAdvice.rows.includes(activeRow);

  const getCellFromPoint = (clientX: number, clientY: number): number | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }
    const col = Math.min(2, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 3)));
    const row = Math.min(2, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * 3)));
    return row * 3 + col;
  };

  useEffect(() => {
    if (!dragState) return;

    const onMove = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY);
      const moved = dragState.moved || dist > 8;
      const overCell = moved ? getCellFromPoint(e.clientX, e.clientY) : null;
      setDragState((prev) =>
        prev ? { ...prev, x: e.clientX, y: e.clientY, moved, overCell } : null
      );
    };

    const onUp = (e: PointerEvent) => {
      if (dragState.moved) {
        const dropCell = getCellFromPoint(e.clientX, e.clientY);
        const ownPos = layout[dragState.idx];
        const ownCell = ownPos ? ownPos[1] * 3 + ownPos[0] : -1;
        if (dropCell !== null && dropCell !== ownCell) {
          onMoveHero(dragState.idx, dropCell);
          setSelectedIdx(dragState.idx);
        }
        setPlacing(false);
      } else {
        setSelectedIdx(dragState.idx);
        setPlacing(true);
      }
      setDragState(null);
    };

    // Отмена (pointercancel / Esc) — карточка просто возвращается на место, без хода.
    const onCancel = () => {
      setDragState(null);
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDragState(null);
        setPlacing(false);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
    };
  }, [dragState, onMoveHero, layout]);

  const handleEmptyCellClick = (cellIndex: number) => {
    onMoveHero(safeIdx, cellIndex);
    setPlacing(false);
  };

  return (
    <div className="space-y-4 animate-screen-in">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-3 border-b border-white/10">
        <div>
          <div className="cine-kicker">Построение отряда</div>
          <h1 className="cine-title font-display text-3xl sm:text-4xl font-bold text-[var(--paper)] leading-none mt-1.5">
            Тактический строй 3×3
          </h1>
        </div>
        <div className="text-xs font-semibold text-[var(--paper-2)]">
          Перетаскивай героев между клетками · ряд задаёт бонус и роль
        </div>
      </div>

    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
      {/* Left: Controls + 3x3 Tactical Board + Unlocked Hero Swap Bar */}
      <div className="lg:col-span-7 flex flex-col gap-3.5">
        {/* Top Controls Row */}
        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={onOpenMap}
            className="min-w-[44px] min-h-[44px] px-3 rounded-2xl btn-teal text-xs sm:text-sm font-bold whitespace-nowrap"
          >
            Кампания
          </button>
          <button
            type="button"
            onClick={onToggleFormat}
            className="min-w-[44px] min-h-[44px] px-3 rounded-2xl btn-teal text-xs sm:text-sm font-bold tabular-nums whitespace-nowrap"
          >
            Формат {prog.format} гер. ⇄
          </button>
          <button
            type="button"
            onClick={onOpenSpell}
            className="min-w-[44px] min-h-[44px] px-3 rounded-2xl btn-teal text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Shield className="w-3.5 h-3.5 text-[var(--brass-soft)] shrink-0" />
            <span className="truncate">{activeSpell.name}</span>
          </button>
        </div>

        {/* Power Preview: Твой БМ vs Враг БМ + оценка шансов */}
        {!completedAll && (
          <div className="surface-panel rounded-2xl px-4 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-xs font-bold text-[var(--brass-soft)] shrink-0">
                  Этап {getStageLabel(prog.stage)}
                </span>
                <div className="flex items-center -space-x-1.5">
                  {enemyIds.map((id, i) => (
                    <img
                      key={`${id}-${i}`}
                      src={ArtStore.getPortraitSrc(id)}
                      alt={HERO_DB[id].name}
                      title={HERO_DB[id].name}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-full object-cover object-top border border-[var(--cinnabar-3)]/75 bg-[var(--ink-800)]"
                    />
                  ))}
                </div>
              </div>
              {enemyPower > 0 && (
                <span
                  className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold leading-tight ${verdictMeta.chip}`}
                >
                  {verdictMeta.label}
                </span>
              )}
            </div>

            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 tabular-nums">
              <div className="min-w-0">
                <div className="text-[11px] text-[var(--paper-2)] font-semibold">Твой БМ</div>
                <div className={`text-2xl font-extrabold leading-tight ${verdictMeta.number}`}>
                  {squadPower.toLocaleString('ru-RU')}
                </div>
              </div>
              <span className="text-xs font-extrabold text-[var(--brass-soft)] px-1">VS</span>
              <div className="min-w-0 text-right">
                <div className="text-[11px] text-[var(--cinnabar-pale)]/75 font-semibold">Враг БМ</div>
                <div className={`text-2xl font-extrabold leading-tight ${verdictMeta.enemy}`}>
                  {enemyPower.toLocaleString('ru-RU')}
                </div>
              </div>
            </div>

            {enemyPower > 0 && (
              <>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden flex">
                  <div className="h-full bg-[var(--jade-2)]/85" style={{ width: `${myBarPct}%` }} />
                  <div className="h-full bg-[var(--cinnabar-3)]/80" style={{ width: `${100 - myBarPct}%` }} />
                </div>
                <div className="text-[11px] text-[var(--paper-2)] leading-snug">
                  {advantageLine} · оценка по соотношению БМ
                </div>
              </>
            )}
          </div>
        )}

        {/* Perspective 3x3 Tactical Grid Board — Dark Sapphire Arena Floor */}
        <div
          ref={boardRef}
          className="relative min-h-[270px] sm:min-h-[310px] lg:min-h-[350px] grid grid-cols-3 grid-rows-3 rounded-[24px] bg-gradient-to-br from-[var(--ink-500)] via-[var(--ink-400)] to-[var(--ink-800)] border border-[var(--brass)]/40 overflow-hidden shadow-[0_26px_60px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,246,238,0.14)] ring-1 ring-white/10 select-none touch-none"
          style={{ clipPath: 'polygon(3% 0, 97% 0, 100% 100%, 0 100%)' }}
        >
          <svg
            className="pointer-events-none absolute inset-0 w-full h-full"
            viewBox="0 0 300 300"
            preserveAspectRatio="none"
          >
            <path
              fill="none"
              stroke="#8fe9da"
              strokeOpacity="0.22"
              strokeWidth="1.5"
              strokeDasharray="6 5"
              d="M12 100H288 M6 200H294 M108 0L98 300 M192 0L202 300"
            />
          </svg>

          {Array.from({ length: 9 }, (_, i) => {
            const col = i % 3;
            const row = Math.floor(i / 3);
            const occupantIdx = layout.findIndex(([c, r]) => c === col && r === row);
            const heroId = occupantIdx >= 0 ? squadIds[occupantIdx] : null;
            const isSelected = occupantIdx === safeIdx;
            const isRightFlankDanger = isStage2Danger && col === 2;
            const isDropTarget = dragState?.moved && dragState.overCell === i;
            const isBeingDragged = dragState?.moved && dragState.idx === occupantIdx;

            return (
              <div
                key={i}
                role="button"
                data-cell={i}
                tabIndex={0}
                onPointerDown={(e) => {
                  if (occupantIdx >= 0 && heroId) {
                    e.preventDefault();
                    setDragState({
                      idx: occupantIdx,
                      heroId,
                      startX: e.clientX,
                      startY: e.clientY,
                      x: e.clientX,
                      y: e.clientY,
                      moved: false,
                      overCell: i,
                    });
                  } else {
                    handleEmptyCellClick(i);
                  }
                }}
                onKeyDown={(e) => {
                  // A7: стрелки перемещают фокус по сетке 3×3 (Left/Right —
                  // по строке, Up/Down — по столбцу, без зацикливания).
                  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
                    const parent = e.currentTarget.parentElement;
                    if (!parent) return;
                    const cells = Array.from(
                      parent.querySelectorAll<HTMLElement>('[role="button"][data-cell]')
                    );
                    let next = i;
                    if (e.key === 'ArrowLeft') next = col > 0 ? i - 1 : i;
                    if (e.key === 'ArrowRight') next = col < 2 ? i + 1 : i;
                    if (e.key === 'ArrowUp') next = row > 0 ? i - 3 : i;
                    if (e.key === 'ArrowDown') next = row < 2 ? i + 3 : i;
                    if (next !== i) {
                      e.preventDefault();
                      cells[next]?.focus();
                    }
                    return;
                  }
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (occupantIdx >= 0) {
                      setSelectedIdx(occupantIdx);
                      setPlacing(true);
                    } else {
                      handleEmptyCellClick(i);
                    }
                  }
                }}
                aria-label={`Ряд ${row + 1}, позиция ${col + 1}`}
                className={`relative z-10 flex flex-col items-center justify-center p-1 transition-all focus-visible:outline-2 focus-visible:outline-[var(--brass-soft)] ${
                  isRightFlankDanger ? 'flank-danger-stripe' : ''
                } ${
                  isDropTarget
                    ? 'bg-[var(--cinnabar-2)]/25 ring-2 ring-inset ring-[var(--cinnabar-2)] z-20 scale-[1.03]'
                    : dragActive && !isBeingDragged
                      ? occupantIdx >= 0
                        ? 'bg-[var(--cinnabar-2)]/10 ring-1 ring-inset ring-[var(--cinnabar-2)]/45'
                        : 'bg-[var(--jade-2)]/[0.08] ring-1 ring-inset ring-[var(--jade-2)]/50'
                      : ''
                } ${
                  occupantIdx >= 0 ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                }`}
              >
                {heroId ? (
                  <div
                    className={`flex flex-col items-center transition-opacity ${
                      isBeingDragged ? 'opacity-30 scale-90' : ''
                    }`}
                  >
                    <div
                      className={`relative rounded-full p-[2px] transition-all ${
                        isSelected
                          ? 'ring-[3px] ring-[var(--cinnabar-2)] shadow-[0_6px_18px_rgba(255,106,77,0.4)] animate-unit-hop'
                          : placing
                            ? 'ring-2 ring-dashed ring-[var(--jade-2)]/70'
                            : ''
                      }`}
                    >
                      <img
                        src={ArtStore.getPortraitSrc(heroId)}
                        alt={HERO_DB[heroId].name}
                        referrerPolicy="no-referrer"
                        draggable={false}
                        className="w-12 h-12 sm:w-16 sm:h-16 lg:w-[72px] lg:h-[72px] rounded-full object-cover object-top border-2 border-[var(--brass)]/205 shadow-lg"
                      />
                    </div>
                    <span
                      className={`-mt-2 px-2.5 py-0.5 rounded-md text-[11px] sm:text-xs font-bold leading-tight shadow ${
                        isSelected
                          ? 'bg-[var(--cinnabar-2)] text-[var(--ink-maroon)]'
                          : 'bg-[var(--ink-800)]/92 border border-[var(--brass)]/28 text-[var(--paper)]'
                      }`}
                    >
                      {HERO_DB[heroId].name}
                    </span>
                  </div>
                ) : (
                  <span
                    className={`w-9 h-9 rotate-45 rounded-md border flex items-center justify-center transition-colors ${
                      isDropTarget || placing
                        ? 'border-2 border-[var(--brass)] bg-[var(--cinnabar-2)]/20 text-[var(--brass-soft)]'
                        : dragActive
                          ? 'border-2 border-[var(--jade-2)]/70 bg-[var(--jade-2)]/10 text-[var(--jade-mist)]'
                          : 'border-[var(--brass)]/32 bg-white/[0.04] text-[var(--paper-2)]'
                    }`}
                  >
                    <span className="-rotate-45 text-lg font-display leading-none">+</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Floating Pointer Drag Ghost — «взлетевшая» карточка с тенью и подсказкой ряда */}
        {dragState?.moved && (
          <div
            className="pointer-events-none fixed z-[80] -translate-x-1/2 -translate-y-1/2"
            style={{ left: dragState.x, top: dragState.y }}
          >
            <div className="flex flex-col items-center gap-1.5">
              <div className="rounded-full p-1 bg-[var(--cinnabar-2)] scale-110 rotate-3 shadow-[0_18px_38px_rgba(0,0,0,0.6)]">
                <img
                  src={ArtStore.getPortraitSrc(dragState.heroId)}
                  alt={HERO_DB[dragState.heroId].name}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-full object-cover object-top border-2 border-white"
                />
              </div>
              {dragState.overCell !== null && (
                <span className="px-2 py-0.5 rounded-md bg-[var(--ink-900)]/95 border border-[var(--brass)]/45 text-[10px] font-bold text-[var(--brass-light)] whitespace-nowrap shadow-lg">
                  {ROW_BONUS_LABELS[Math.floor(dragState.overCell / 3)]}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Row / Role Hint + Active Synergies */}
        <div className="surface-panel rounded-2xl px-3.5 py-2.5 space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="font-bold text-[var(--brass-soft)] flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 shrink-0" />
              {ROW_BONUS_LABELS[activeRow]}
            </span>
            <span className="text-[var(--paper-2)] font-medium">
              {dragActive
                ? 'Отпусти на подсвеченной клетке'
                : placing
                  ? 'Нажми на клетку, чтобы переставить'
                  : 'Клик по герою — подсказка по ряду и роли'}
            </span>
          </div>
          <div
            className={`leading-snug ${activeRowMatch ? 'text-[var(--paper)]' : 'text-[var(--brass-2)]'}`}
          >
            <span className="font-bold">{HERO_DB[activeHeroId].name}</span>
            {activeRowMatch
              ? ` · ${activeAdvice.text}`
              : ` (${activeAdvice.role}) в ${ROW_NAMES[activeRow]} — ${activeAdvice.warn}`}
          </div>
          <div className="pt-1.5 border-t border-white/[0.07] font-medium text-[var(--jade-3)] space-y-0.5">
            {activeSynergies.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {activeSynergies.map((f) => (
                  <span
                    key={f}
                    className="px-1.5 py-0.5 rounded-md border text-[11px] font-semibold"
                    style={{
                      color: FACTIONS[f].color,
                      borderColor: `${FACTIONS[f].color}55`,
                      backgroundColor: `${FACTIONS[f].color}14`,
                    }}
                  >
                    {FACTIONS[f].name} ({FACTIONS[f].bonus})
                  </span>
                ))}
              </div>
            ) : (
              <div>2+ героя одной фракции или Порядок/Хаос дают командный бонус</div>
            )}
            {eclipseActive && (
              <div className="text-[var(--violet-2)] font-bold">
                ✦ Затмение Эонов (Порядок + Хаос): +15% к урону всех ультимейтов!
              </div>
            )}
          </div>
        </div>

        {/* Unlocked Hero Quick-Swap Bar */}
        <div className="surface-panel rounded-2xl p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--paper)] tabular-nums">
              Быстрая замена · открыто {unlockedRoster.length}/{PLAYABLE_IDS.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onAutoPickBestSquad}
                className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl btn-emerald text-xs font-bold flex items-center gap-1"
              >
                <Sparkles className="w-3.5 h-3.5" /> Лучшие
              </button>
              <button
                type="button"
                onClick={onAutoEquipSquad}
                className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl btn-teal text-xs font-bold flex items-center gap-1"
              >
                <Wand2 className="w-3.5 h-3.5 text-[var(--jade-soft)]" /> Артефакты
              </button>
            </div>
          </div>

          {/* Candidate Hover Hint: дельта БМ и новые синергии при замене выбранного слота */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] px-2.5 py-1.5 text-[11px] leading-snug min-h-[46px]">
            {hoverId && hoveredInfo ? (
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="font-bold text-[var(--paper)]">{HERO_DB[hoverId].name}</span>
                  {hoveredInfo.inSquad ? (
                    <>
                      <span className="text-[var(--paper-2)]">уже в отряде · убрать:</span>
                      <span className={`font-bold tabular-nums ${deltaTextClass(hoveredInfo.swapDelta)}`}>
                        {formatDelta(hoveredInfo.swapDelta)}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-[var(--paper-2)]">вместо {selectedHero.name}:</span>
                      <span className={`font-bold tabular-nums ${deltaTextClass(hoveredInfo.swapDelta)}`}>
                        {formatDelta(hoveredInfo.swapDelta)}
                      </span>
                    </>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[var(--paper-2)]">
                  {hoveredInfo.addedSyn.map((f) => (
                    <span
                      key={f}
                      className="px-1.5 py-px rounded border border-[var(--jade-2)]/45 bg-[var(--jade-mid)]/10 text-[var(--jade-mist)] font-bold"
                    >
                      +{FACTIONS[f].name}
                    </span>
                  ))}
                  {hoveredInfo.lostSyn.map((f) => (
                    <span
                      key={f}
                      className="px-1.5 py-px rounded border border-[var(--cinnabar-3)]/45 bg-[var(--danger)]/10 text-[var(--cinnabar-pale)] font-bold"
                    >
                      −{FACTIONS[f].name}
                    </span>
                  ))}
                  {hoveredInfo.eclipseGained && (
                    <span className="px-1.5 py-px rounded border border-[var(--violet)]/45 bg-[var(--violet-deep)]/10 text-[var(--violet-pale)] font-bold">
                      +Затмение
                    </span>
                  )}
                  {!hoveredInfo.inSquad && (
                    <span>
                      При клике встанет в начало строя:{' '}
                      <span className={`font-bold tabular-nums ${deltaTextClass(hoveredInfo.clickDelta)}`}>
                        {formatDelta(hoveredInfo.clickDelta)}
                      </span>
                      {(hoveredInfo.clickAddedSyn.length > 0 || hoveredInfo.clickEclipse) && (
                        <span className="text-[var(--jade-3)] font-bold">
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
            ) : (
              <div className="text-[var(--paper-2)]">
                Под бойцом — <span className="text-[var(--jade-3)] font-bold">+N БМ</span> /{' '}
                <span className="text-[var(--cinnabar-5)] font-bold">−N БМ</span> при замене. Удержи или наведи на героя в строю, чтобы увидеть эффект снятия.
              </div>
            )}
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-8 gap-1.5">
            {sortedRoster.map((id) => {
              const activeIdx = squadIds.indexOf(id);
              const inActive = activeIdx >= 0;
              const own = prog.owned[id];
              const effLvl = getEffectiveHeroLevel(prog, id);
              const info = candidateInfo[id];
              const hovered = hoverId === id;
              const newSynergy = !inActive && Boolean(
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
                  onMouseEnter={() => setHoverId(id)}
                  onMouseLeave={() => setHoverId((prev) => (prev === id ? null : prev))}
                  onPointerDown={() => setHoverId(id)}
                  onFocus={() => setHoverId(id)}
                  onBlur={() => setHoverId((prev) => (prev === id ? null : prev))}
                  onClick={() => {
                    SFX.play('click');
                    setHoverId(null);
                    onToggleSquadHero(id);
                  }}
                  title={`${HERO_DB[id].name} · Ур.${effLvl} · ★${own.stars} (${
                    inActive ? 'убрать из боя' : 'поставить в бой'
                  })${info ? ` · ${formatDelta(info.swapDelta)}` : ''}${
                    newSynergy ? ` · новая синергия: ${synergyNames.join(', ')}` : ''
                  }`}
                  className={`min-w-[44px] min-h-[44px] relative p-1.5 rounded-2xl border transition-all active:scale-95 flex flex-col items-center ${
                    inActive
                      ? 'bg-[var(--ink-500)] border-[var(--brass)] text-white'
                      : newSynergy
                        ? 'bg-[var(--ink-500)] border-[var(--jade-2)]/70 text-white opacity-95 hover:opacity-100 ring-1 ring-[var(--jade-2)]/40'
                        : 'bg-white/[0.03] border-[var(--brass)]/22 text-[var(--paper-2)] opacity-85 hover:opacity-100 hover:bg-white/[0.06]'
                  } ${hovered ? 'ring-2 ring-[var(--cinnabar-2)]/70' : ''}`}
                >
                  <img
                    src={ArtStore.getPortraitSrc(id)}
                    alt={HERO_DB[id].name}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full object-cover object-top border border-white/40"
                  />
                  <span className="text-[9.5px] font-semibold whitespace-normal break-words text-center leading-tight min-h-[2.4em] max-w-full mt-1">
                    {HERO_DB[id].name}
                  </span>
                  <span
                    className={`text-[9px] font-bold tabular-nums h-3 leading-none mt-0.5 whitespace-nowrap ${
                      info
                        ? inActive
                          ? hovered
                            ? deltaTextClass(info.swapDelta)
                            : 'text-[var(--brass-soft)]/80'
                          : deltaTextClass(info.swapDelta)
                        : ''
                    }`}
                  >
                    {info
                      ? inActive
                        ? hovered
                          ? formatDelta(info.swapDelta)
                          : 'в строю'
                        : formatDelta(info.swapDelta)
                      : ''}
                  </span>
                  {newSynergy && (
                    <span
                      title={`Активирует синергию: ${synergyNames.join(', ')}`}
                      className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-[var(--jade-mid)] text-[var(--ink-maroon)] text-[9px] font-black flex items-center justify-center shadow"
                    >
                      ✦
                    </span>
                  )}
                  {inActive && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[var(--cinnabar-2)] text-[var(--ink-maroon)] text-[9px] font-extrabold flex items-center justify-center">
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right: Selected Hero Tactical Dossier & Launch CTA */}
      <div className="lg:col-span-5 surface-panel rounded-[26px] flex flex-col gap-5 p-5 sm:p-6">
        <div className="flex items-center gap-3.5">
          <img
            src={ArtStore.getPortraitSrc(selectedHeroId)}
            alt={selectedHero.name}
            referrerPolicy="no-referrer"
            className="w-[72px] h-[72px] rounded-2xl object-cover object-top border-2 border-[var(--brass)]/80 shadow-[0_14px_30px_rgba(0,0,0,0.5)] shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-[var(--brass-soft)]">
              {selectedHero.role} · {FACTIONS[selectedHero.faction].name}
            </div>
            <h2 className="cine-title font-display text-3xl font-bold text-[var(--paper)] leading-none mt-1">
              {selectedHero.name}
            </h2>
            <div className="text-xs font-medium text-[var(--paper-2)] tabular-nums mt-0.5">
              Ур. {selectedEffLevel} · ★ {selectedOwned.stars}/10
              {selectedSv > 0 ? ` · Сосуд +${selectedSv}` : ''}
              {selectedOwned.item
                ? ` · ${ITEM_MAP[selectedOwned.item].name}${selectedItemTier > 0 ? ` +${selectedItemTier}` : ''}`
                : ''}
            </div>
          </div>
        </div>

        {/* Unboxed Hairline-Divided Stats */}
        <div className="grid grid-cols-3 divide-x divide-white/10 py-3 border-y border-[var(--brass)]/22 text-center">
          <div>
            <div className="text-xs text-[var(--paper-2)]">Здоровье</div>
            <div className="text-base font-bold text-[var(--paper)] tabular-nums mt-0.5">
              {getHeroStat(selectedHeroId, 'hp', selectedEffLevel, selectedOwned.stars, selectedSv, selectedOwned.awakened ?? 0).toLocaleString('ru-RU')}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--paper-2)]">Атака</div>
            <div className="text-base font-bold text-[var(--paper)] tabular-nums mt-0.5">
              {getHeroStat(selectedHeroId, 'atk', selectedEffLevel, selectedOwned.stars, selectedSv, selectedOwned.awakened ?? 0).toLocaleString('ru-RU')}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--paper-2)]">Защита</div>
            <div className="text-base font-bold text-[var(--paper)] tabular-nums mt-0.5">
              {getHeroStat(selectedHeroId, 'def', selectedEffLevel, selectedOwned.stars, selectedSv, selectedOwned.awakened ?? 0).toLocaleString('ru-RU')}
            </div>
          </div>
        </div>

        {/* Ultimate & Tactics */}
        <div className="space-y-2 text-sm text-[var(--paper)]">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--brass-soft)]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Ультимейт: {selectedHero.ultName}</span>
          </div>
          <p className="leading-relaxed text-xs sm:text-sm">{HERO_TACTICS[selectedHeroId][0]}</p>
          <p className="text-xs text-[var(--paper-2)] leading-relaxed">
            Совет: {HERO_TACTICS[selectedHeroId][1]}
          </p>
        </div>

        {/* Squad Management Row */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onOpenPresets}
            className="min-w-[44px] min-h-[44px] px-2 rounded-2xl btn-teal text-xs font-bold flex items-center justify-center gap-1"
          >
            <Layers className="w-3.5 h-3.5 shrink-0" /> Составы
          </button>
          <button
            type="button"
            onClick={onOpenHeroes}
            className="min-w-[44px] min-h-[44px] px-2 rounded-2xl btn-teal text-xs font-bold flex items-center justify-center gap-1"
          >
            <Users className="w-3.5 h-3.5 shrink-0" /> Все герои
          </button>
          <button
            type="button"
            onClick={() => onOpenUpgrade(selectedHeroId)}
            className="min-w-[44px] min-h-[44px] px-2 rounded-2xl btn-emerald text-xs font-bold flex items-center justify-center gap-1"
          >
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" /> Настроить
          </button>
        </div>

        {/* Primary Action CTA — на мобиле закреплена у нижнего края скролла */}
        <div className="sticky bottom-0 z-20 -mx-2 px-2 pt-3 pb-1 bg-gradient-to-t from-[var(--ink-900)] via-[var(--ink-900)]/92 to-transparent">
        {completedAll ? (
          <button
            type="button"
            onClick={onOpenModes}
            className="min-w-[44px] w-full min-h-[50px] rounded-2xl btn-gold font-display text-lg font-bold tracking-wide flex items-center justify-center gap-2"
          >
            <Swords className="w-5 h-5" /> Режимы и испытания
          </button>
        ) : (
          <button
            type="button"
            onClick={onLaunchBattle}
            className="min-w-[44px] w-full min-h-[50px] rounded-2xl btn-gold font-display text-xl font-bold tracking-wide flex items-center justify-center gap-2"
          >
            <Swords className="w-5 h-5" /> В бой · {getStageLabel(prog.stage)}
          </button>
        )}
        </div>
      </div>
    </div>
    </div>
  );
};
