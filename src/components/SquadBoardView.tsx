import React, { useEffect, useRef, useState } from 'react';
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
import type { GameProgress, PlayableHeroId } from '../game/types';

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
  const selectedHeroId = squadIds[safeIdx] || 'tigreal';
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
  const powerRatio = enemyPower > 0 ? squadPower / enemyPower : 1.5;

  const unlockedRoster = getUnlockedHeroIds(prog);
  const sortedRoster = [...unlockedRoster].sort((a, b) => {
    const aActive = squadIds.includes(a) ? 1 : 0;
    const bActive = squadIds.includes(b) ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    return getHeroPower(prog, b) - getHeroPower(prog, a);
  });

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
        if (dropCell !== null) {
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

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [dragState, onMoveHero]);

  const handleEmptyCellClick = (cellIndex: number) => {
    onMoveHero(safeIdx, cellIndex);
    setPlacing(false);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start animate-screen-in">
      {/* Left: Controls + 3x3 Tactical Board + Unlocked Hero Swap Bar */}
      <div className="lg:col-span-7 flex flex-col gap-3.5">
        {/* Top Controls Row */}
        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={onOpenMap}
            className="min-h-[42px] px-3 rounded-xl btn-teal text-xs sm:text-sm font-bold whitespace-nowrap"
          >
            Кампания
          </button>
          <button
            type="button"
            onClick={onToggleFormat}
            className="min-h-[42px] px-3 rounded-xl btn-teal text-xs sm:text-sm font-bold tabular-nums whitespace-nowrap"
          >
            Формат {prog.format}×{prog.format} ⇄
          </button>
          <button
            type="button"
            onClick={onOpenSpell}
            className="min-h-[42px] px-3 rounded-xl btn-teal text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Shield className="w-3.5 h-3.5 text-[#f3ca72] shrink-0" />
            <span className="truncate">{activeSpell.name}</span>
          </button>
        </div>

        {/* Opponent Preview & Live Combat Power Bar */}
        {!completedAll && (
          <div className="surface-panel rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-xs font-bold text-[#f3ca72] shrink-0">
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
                    className="w-8 h-8 rounded-full object-cover object-top border border-rose-400/75 bg-[#081520]"
                  />
                ))}
              </div>
            </div>

            <div className="text-xs font-bold tabular-nums flex items-center gap-2">
              <span className="text-emerald-300">Ты: {squadPower.toLocaleString('ru-RU')}</span>
              <span className="text-white/30">vs</span>
              <span
                className={
                  powerRatio >= 1.05
                    ? 'text-sky-200'
                    : powerRatio >= 0.85
                      ? 'text-amber-300'
                      : 'text-rose-300'
                }
              >
                Враг: {enemyPower.toLocaleString('ru-RU')}
              </span>
            </div>
          </div>
        )}

        {/* Perspective 3x3 Tactical Grid Board — Dark Sapphire Arena Floor */}
        <div
          ref={boardRef}
          className="relative min-h-[270px] sm:min-h-[310px] lg:min-h-[350px] grid grid-cols-3 grid-rows-3 rounded-2xl bg-gradient-to-br from-[#0e2636] via-[#133245] to-[#0a1d2b] border border-[#f3ca72]/35 overflow-hidden shadow-xl select-none touch-none"
          style={{ clipPath: 'polygon(3% 0, 97% 0, 100% 100%, 0 100%)' }}
        >
          <svg
            className="pointer-events-none absolute inset-0 w-full h-full"
            viewBox="0 0 300 300"
            preserveAspectRatio="none"
          >
            <path
              fill="none"
              stroke="#7ec4da"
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
                className={`relative z-10 flex flex-col items-center justify-center p-1 transition-all focus-visible:outline-2 focus-visible:outline-[#f3ca72] ${
                  isRightFlankDanger ? 'flank-danger-stripe' : ''
                } ${isDropTarget ? 'bg-[#f3ca72]/25 ring-2 ring-inset ring-[#f3ca72]' : ''} ${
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
                          ? 'ring-[3px] ring-[#f3ca72] shadow-[0_6px_18px_rgba(243,202,114,0.4)] animate-unit-hop'
                          : placing
                            ? 'ring-2 ring-dashed ring-emerald-400/70'
                            : ''
                      }`}
                    >
                      <img
                        src={ArtStore.getPortraitSrc(heroId)}
                        alt={HERO_DB[heroId].name}
                        referrerPolicy="no-referrer"
                        draggable={false}
                        className="w-12 h-12 sm:w-16 sm:h-16 lg:w-[72px] lg:h-[72px] rounded-full object-cover object-top border-2 border-white/85 shadow-lg"
                      />
                    </div>
                    <span
                      className={`-mt-2 px-2.5 py-0.5 rounded-md text-[11px] sm:text-xs font-bold leading-tight shadow ${
                        isSelected
                          ? 'bg-[#f3ca72] text-[#281604]'
                          : 'bg-[#0a1a28]/92 border border-white/15 text-[#eef6fb]'
                      }`}
                    >
                      {HERO_DB[heroId].name}
                    </span>
                  </div>
                ) : (
                  <span
                    className={`w-9 h-9 rotate-45 rounded-md border flex items-center justify-center transition-colors ${
                      isDropTarget || placing
                        ? 'border-2 border-[#f3ca72] bg-[#f3ca72]/20 text-[#f5d58b]'
                        : 'border-white/20 bg-white/[0.04] text-[#8db2c6]'
                    }`}
                  >
                    <span className="-rotate-45 text-lg font-display leading-none">+</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Floating Pointer Drag Ghost */}
        {dragState?.moved && (
          <div
            className="pointer-events-none fixed z-[80] -translate-x-1/2 -translate-y-1/2"
            style={{ left: dragState.x, top: dragState.y }}
          >
            <div className="rounded-full p-1 bg-[#f3ca72] shadow-[0_12px_28px_rgba(0,0,0,0.5)] scale-110">
              <img
                src={ArtStore.getPortraitSrc(dragState.heroId)}
                alt={HERO_DB[dragState.heroId].name}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-full object-cover object-top border-2 border-white"
              />
            </div>
          </div>
        )}

        {/* Active Synergies & Row Hint */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs px-1">
          <div className="font-medium text-emerald-300 space-y-0.5">
            <div>
              {activeSynergies.length > 0
                ? `Синергия: ${activeSynergies
                    .map((f) => `${FACTIONS[f].name} (${FACTIONS[f].bonus})`)
                    .join(' · ')}`
                : '2+ героя одной фракции или Порядок/Хаос дают командный бонус'}
            </div>
            {eclipseActive && (
              <div className="text-purple-300 font-bold">
                ✦ Затмение Эонов (Порядок + Хаос): +15% к урону всех ультимейтов!
              </div>
            )}
          </div>
          <span className="text-[#91b3c6] font-medium shrink-0">
            {placing ? 'Нажми на клетку для перемещения' : ROW_BONUS_LABELS[selectedPos[1]]}
          </span>
        </div>

        {/* Unlocked Hero Quick-Swap Bar */}
        <div className="surface-panel rounded-2xl p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#e6f2f8] tabular-nums">
              Быстрая замена · открыто {unlockedRoster.length}/{PLAYABLE_IDS.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onAutoPickBestSquad}
                className="min-h-[32px] px-2.5 rounded-lg btn-emerald text-xs font-bold flex items-center gap-1"
              >
                <Sparkles className="w-3.5 h-3.5" /> Лучшие
              </button>
              <button
                type="button"
                onClick={onAutoEquipSquad}
                className="min-h-[32px] px-2.5 rounded-lg btn-teal text-xs font-bold flex items-center gap-1"
              >
                <Wand2 className="w-3.5 h-3.5 text-sky-300" /> Артефакты
              </button>
            </div>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-8 gap-1.5">
            {sortedRoster.map((id) => {
              const activeIdx = squadIds.indexOf(id);
              const inActive = activeIdx >= 0;
              const own = prog.owned[id];
              const effLvl = getEffectiveHeroLevel(prog, id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    SFX.play('click');
                    onToggleSquadHero(id);
                  }}
                  title={`${HERO_DB[id].name} · Ур.${effLvl} · ★${own.stars} (${
                    inActive ? 'убрать из боя' : 'поставить в бой'
                  })`}
                  className={`relative p-1.5 rounded-xl border transition-all active:scale-95 flex flex-col items-center ${
                    inActive
                      ? 'bg-[#17354a] border-[#f3ca72] text-white'
                      : 'bg-white/[0.03] border-white/10 text-[#91b3c6] opacity-85 hover:opacity-100 hover:bg-white/[0.06]'
                  }`}
                >
                  <img
                    src={ArtStore.getPortraitSrc(id)}
                    alt={HERO_DB[id].name}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full object-cover object-top border border-white/40"
                  />
                  <span className="text-[10px] font-semibold truncate max-w-full mt-1">
                    {HERO_DB[id].name}
                  </span>
                  {inActive && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#f3ca72] text-[#281604] text-[9px] font-extrabold flex items-center justify-center">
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
      <div className="lg:col-span-5 surface-panel rounded-2xl flex flex-col gap-5 p-5 sm:p-6">
        <div className="flex items-center gap-3.5">
          <img
            src={ArtStore.getPortraitSrc(selectedHeroId)}
            alt={selectedHero.name}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-full object-cover object-top border-2 border-[#f3ca72]/80 shadow-md shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-[#f3ca72]">
              {selectedHero.role} · {FACTIONS[selectedHero.faction].name}
            </div>
            <h2 className="font-display text-2xl font-bold text-[#f4f9fc] leading-tight">
              {selectedHero.name}
            </h2>
            <div className="text-xs font-medium text-[#95b8cc] tabular-nums mt-0.5">
              Ур. {selectedEffLevel} · ★ {selectedOwned.stars}/10
              {selectedSv > 0 ? ` · Сосуд +${selectedSv}` : ''}
              {selectedOwned.item
                ? ` · ${ITEM_MAP[selectedOwned.item].name}${selectedItemTier > 0 ? ` +${selectedItemTier}` : ''}`
                : ''}
            </div>
          </div>
        </div>

        {/* Unboxed Hairline-Divided Stats */}
        <div className="grid grid-cols-3 divide-x divide-white/10 py-3 border-y border-white/10 text-center">
          <div>
            <div className="text-xs text-[#8db1c4]">Здоровье</div>
            <div className="text-base font-bold text-[#f1f8fc] tabular-nums mt-0.5">
              {getHeroStat(selectedHeroId, 'hp', selectedEffLevel, selectedOwned.stars, selectedSv).toLocaleString('ru-RU')}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#8db1c4]">Атака</div>
            <div className="text-base font-bold text-[#f1f8fc] tabular-nums mt-0.5">
              {getHeroStat(selectedHeroId, 'atk', selectedEffLevel, selectedOwned.stars, selectedSv).toLocaleString('ru-RU')}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#8db1c4]">Защита</div>
            <div className="text-base font-bold text-[#f1f8fc] tabular-nums mt-0.5">
              {getHeroStat(selectedHeroId, 'def', selectedEffLevel, selectedOwned.stars, selectedSv).toLocaleString('ru-RU')}
            </div>
          </div>
        </div>

        {/* Ultimate & Tactics */}
        <div className="space-y-2 text-sm text-[#c4dce9]">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#f3ca72]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Ультимейт: {selectedHero.ultName}</span>
          </div>
          <p className="leading-relaxed text-xs sm:text-sm">{HERO_TACTICS[selectedHeroId][0]}</p>
          <p className="text-xs text-[#8db1c4] leading-relaxed">
            Совет: {HERO_TACTICS[selectedHeroId][1]}
          </p>
        </div>

        {/* Squad Management Row */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onOpenPresets}
            className="min-h-[42px] px-2 rounded-xl btn-teal text-xs font-bold flex items-center justify-center gap-1"
          >
            <Layers className="w-3.5 h-3.5 shrink-0" /> Составы
          </button>
          <button
            type="button"
            onClick={onOpenHeroes}
            className="min-h-[42px] px-2 rounded-xl btn-teal text-xs font-bold flex items-center justify-center gap-1"
          >
            <Users className="w-3.5 h-3.5 shrink-0" /> Все герои
          </button>
          <button
            type="button"
            onClick={() => onOpenUpgrade(selectedHeroId)}
            className="min-h-[42px] px-2 rounded-xl btn-emerald text-xs font-bold flex items-center justify-center gap-1"
          >
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" /> Настроить
          </button>
        </div>

        {/* Primary Action CTA */}
        {completedAll ? (
          <button
            type="button"
            onClick={onOpenModes}
            className="w-full min-h-[50px] rounded-xl btn-gold font-display text-lg font-bold tracking-wide flex items-center justify-center gap-2"
          >
            <Swords className="w-5 h-5" /> Режимы и испытания
          </button>
        ) : (
          <button
            type="button"
            onClick={onLaunchBattle}
            className="w-full min-h-[50px] rounded-xl btn-gold font-display text-xl font-bold tracking-wide flex items-center justify-center gap-2"
          >
            <Swords className="w-5 h-5" /> В бой · {getStageLabel(prog.stage)}
          </button>
        )}
      </div>
    </div>
  );
};
