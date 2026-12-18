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
  getHeroPower,
  getResonanceLevel,
  getSquadLayout,
  getSquadPower,
  getUnlockedHeroIds,
  hasEclipseResonance,
  isHeroBlessedToday,
  isHeroUnlocked,
} from '../game/data';
import type { BattleSpellId, GameProgress, PlayableHeroId, PreBattleContext } from '../game/types';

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
  const dragStartRef = useRef<{ x: number; y: number; slot: number; c: number; r: number; moved: boolean } | null>(
    null
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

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
    const synMult = 1 + synergies.length * 0.06 + (eclipse ? 0.08 : 0);
    return Math.round(raw * synMult);
  }, [isFactionTower, prog, squadIds, synergies, eclipse]);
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

  const powerDiff = context.enemyPower > 0 ? myPower - context.enemyPower : 1;
  const powerBadgeClass =
    context.enemyPower <= 0
      ? 'text-[#f3ca72]'
      : powerDiff >= 0
        ? 'text-emerald-300'
        : powerDiff > -context.enemyPower * 0.15
          ? 'text-amber-300'
          : 'text-rose-300';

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
    <div
      className="fixed inset-0 z-40 bg-[#050d15]/88 backdrop-blur-md overflow-y-auto p-2.5 sm:p-5 flex items-start sm:items-center justify-center"
      onPointerMove={handleBoardPointerMove}
      onPointerUp={handleBoardPointerUp}
      onPointerCancel={handleBoardPointerUp}
    >
      <div className="w-full max-w-[1120px] rounded-2xl bg-[#0c1a27] border border-[#f3ca72]/35 shadow-2xl overflow-hidden text-[#ebf4f8] my-auto animate-screen-in">
        {/* Top Dark Sapphire Header */}
        <div className="bg-[#091521] px-4 sm:px-6 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-display text-xl sm:text-2xl font-bold text-[#f4f9fc] leading-none">
                {context.title}
              </span>
              {context.modLabel && (
                <span className="px-2 py-0.5 rounded-md bg-[#f3ca72]/15 border border-[#f3ca72]/40 text-xs font-bold text-[#f5d58b]">
                  {context.modLabel}
                </span>
              )}
            </div>
            <div className="text-xs text-[#91b3c6] mt-1">{context.subtitle}</div>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-white/[0.04] border border-white/10 px-4 py-1.5 flex items-center gap-3.5 tabular-nums">
              <div className="text-right">
                <div className="text-[11px] text-[#8ab0c4] font-semibold">Твоя БМ</div>
                <div className={`text-sm sm:text-base font-extrabold ${powerBadgeClass}`}>
                  {myPower.toLocaleString('ru-RU')}
                </div>
              </div>
              {context.enemyPower > 0 && (
                <>
                  <span className="text-xs font-extrabold text-[#f3ca72]">VS</span>
                  <div>
                    <div className="text-[11px] text-rose-200/75 font-semibold">Враг</div>
                    <div className="text-sm sm:text-base font-extrabold text-rose-200">
                      {context.enemyPower.toLocaleString('ru-RU')}
                    </div>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                SFX.play('click');
                onClose();
              }}
              aria-label="Закрыть расстановку"
              className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-[#c9e1ee] hover:text-white transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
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
        <div className="p-4 sm:p-5 space-y-4">
          {/* 3x3 Player Board vs 3x3 Enemy Board */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Left: Player 3x3 Draggable Formation */}
            <div className="lg:col-span-6 rounded-xl bg-[#0f2131] border border-white/10 p-3.5 flex flex-col justify-between gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-[#eef6fb] flex items-center gap-2 flex-wrap">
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
                        {FACTIONS[factionTowerId].name} + Порядок
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#8db0c4]">
                    Перетяни героя в клетку или коснись двух клеток
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {quickUpgradeTarget && (
                    <button
                      type="button"
                      disabled={!quickUpgradeTarget.canAfford}
                      onClick={() => onQuickUpgradeHero(quickUpgradeTarget.id)}
                      className="min-h-[32px] px-2.5 rounded-lg btn-gold disabled:opacity-40 text-xs font-extrabold flex items-center gap-1 tabular-nums whitespace-nowrap"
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
                      className="min-h-[32px] px-2.5 rounded-lg btn-teal text-xs font-bold whitespace-nowrap"
                      title="Собрать сильнейший отряд автоматически"
                    >
                      Авто-строй
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onAutoEquip}
                    className="min-h-[32px] px-2.5 rounded-lg btn-teal text-xs font-bold flex items-center gap-1 whitespace-nowrap"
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
                    <div className="text-[11px] font-semibold text-[#8fb2c6]">
                      {ROW_BONUS_LABELS[r]}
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
                            className={`relative h-[70px] rounded-xl border p-1 sm:p-1.5 flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-0.5 sm:gap-2 text-center sm:text-left transition-all ${
                              isHovered
                                ? 'bg-emerald-500/20 border-emerald-400 scale-[1.02]'
                                : isSelected
                                  ? 'bg-[#1a3a52] border-[#f3ca72] text-white shadow-md'
                                  : heroId
                                    ? cellThreats.length > 0
                                      ? 'bg-[#2a1724] border-rose-400/75 text-white hover:border-[#f3ca72]'
                                      : 'bg-[#152d42] border-white/15 text-white hover:border-[#f3ca72]/70'
                                    : cellThreats.length > 0
                                      ? 'bg-rose-950/35 border-dashed border-rose-400/50 text-rose-200 hover:bg-rose-950/55'
                                      : 'bg-white/[0.025] border-dashed border-white/15 text-[#7596a9] hover:bg-white/[0.06]'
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
                                    className={`w-8 h-8 sm:w-11 sm:h-11 rounded-lg object-cover object-top border border-[#f3ca72]/60 shrink-0 ${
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
                                  <div className="text-[9px] sm:text-[11px] text-[#9ac0d4] tabular-nums leading-tight truncate">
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
                                {selectedSlot !== null ? 'Поставить' : 'Свободно'}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Active Faction Synergies, Eclipse & Daily Blessing */}
              <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-[#91b3c6]">Синергии:</span>
                {synergies.length === 0 && !eclipse && blessedCount === 0 ? (
                  <span className="text-[#7293a6]">Возьми 2+ героя одной фракции для бонуса</span>
                ) : (
                  <>
                    {synergies.map((f) => (
                      <span
                        key={f}
                        className="px-2 py-0.5 rounded-md bg-white/[0.08] border border-white/10 text-[#f5d58b] font-semibold"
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
                        ✦ Дар дня: {dailyBlessing.name} ×{blessedCount} (+15% АТК/Мана)
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Right: Enemy 3x3 Formation Scout */}
            <div className="lg:col-span-6 rounded-xl bg-[#181220] border border-rose-400/20 p-3.5 text-white flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-rose-200">
                    Строй противника ({context.enemies.length})
                  </div>
                  <div className="text-xs text-rose-100/65">
                    Разведка позиций · Уровень врагов ~{context.enemyLevel}
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-400/30 text-xs font-bold text-rose-200 tabular-nums">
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
                            className={`h-[70px] rounded-xl border p-1 sm:p-1.5 flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-0.5 sm:gap-2 text-center sm:text-left ${
                              cell?.isBoss
                                ? 'bg-[#361624] border-[#f3ca72]/80 shadow-[0_0_12px_rgba(243,202,114,0.2)]'
                                : cell
                                  ? 'bg-[#261a2c] border-rose-400/30'
                                  : 'bg-white/[0.025] border-dashed border-white/10'
                            }`}
                          >
                            {cell && eCfg ? (
                              <>
                                <div className="relative shrink-0">
                                  <img
                                    src={ArtStore.getPortraitSrc(cell.id)}
                                    alt={eCfg.name}
                                    referrerPolicy="no-referrer"
                                    className="w-8 h-8 sm:w-11 sm:h-11 rounded-lg object-cover object-top border border-rose-300/60"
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
                                        : cell.id === 'franco'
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

              <div className="pt-2.5 border-t border-white/10 text-xs text-[#e8d5b2] leading-relaxed">
                <span className="font-bold text-[#f3ca72]">Совет разведки:</span> {context.tip}
              </div>
            </div>
          </div>

          {/* Tactics Controls Strip */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center bg-white/[0.035] border border-white/10 rounded-xl p-3">
            {/* Battle Spell Picker */}
            <div className="lg:col-span-5 flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-[#95b8cc] mr-1">Заклинание:</span>
              {BATTLE_SPELLS.map((sp) => {
                const active = prog.activeSpell === sp.id;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => onSelectSpell(sp.id)}
                    title={sp.desc}
                    className={`min-h-[32px] px-2.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors border ${
                      active
                        ? 'bg-[#f3ca72]/18 border-[#f3ca72]/60 text-[#fff0c7]'
                        : 'bg-white/[0.04] border-white/10 text-[#b4d1e0] hover:bg-white/[0.09]'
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
              <span className="text-xs font-bold text-[#95b8cc] mr-1">План:</span>
              {TACTICAL_PLANS.map((p, idx) => {
                const active = (prog.plan ?? 0) === idx;
                return (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => onSelectPlan(idx)}
                    title={p.bonus}
                    className={`min-h-[32px] px-2.5 rounded-lg text-xs font-bold transition-colors border ${
                      active
                        ? 'bg-[#f3ca72] border-[#f3ca72] text-[#281604]'
                        : 'bg-white/[0.04] border-white/10 text-[#b4d1e0] hover:bg-white/[0.09]'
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
                className="min-h-[32px] px-3 rounded-lg btn-teal text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                title="Переключить формат отряда 3×3 / 5×5"
              >
                <Users className="w-3.5 h-3.5" /> {prog.format}×{prog.format}
              </button>
              {!isFactionTower && (
                <button
                  type="button"
                  onClick={onOpenPresets}
                  className="min-h-[32px] px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/12 text-[#d8ecf6] text-xs font-bold flex items-center gap-1 whitespace-nowrap transition-colors"
                >
                  <Bookmark className="w-3.5 h-3.5 text-[#f3ca72]" /> Пресеты
                </button>
              )}
            </div>
          </div>

          {/* Bottom Quick-Swap Hero Bar + Start Battle CTA */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scroll flex-1">
              {selectableIds.map((id) => {
                const inMain = squadIds.includes(id);
                const hpPct = isLab ? labHp[id] ?? 1 : 1;
                const blessed = blessingApplies && isHeroBlessedToday(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onToggleSquad(id)}
                    className={`relative w-[70px] shrink-0 rounded-xl p-1 border transition-all active:scale-95 ${
                      inMain
                        ? 'bg-[#17354a] border-[#f3ca72] text-white'
                        : 'bg-white/[0.03] border-white/10 text-[#8fb2c6] opacity-80 hover:opacity-100 hover:bg-white/[0.06]'
                    }`}
                    title={`${HERO_DB[id].name} (${inMain ? 'убрать из строя' : 'добавить в строй'})${blessed ? ' · Дар дня +15%' : ''}`}
                  >
                    {blessed && (
                      <span className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-[#f3ca72] text-[#281604] text-[9px] font-black flex items-center justify-center shadow z-10">
                        ✦
                      </span>
                    )}
                    <img
                      src={ArtStore.getPortraitSrc(id)}
                      alt={HERO_DB[id].name}
                      referrerPolicy="no-referrer"
                      className={`w-full aspect-square rounded-lg object-cover object-top ${
                        hpPct <= 0 ? 'grayscale opacity-50' : ''
                      }`}
                    />
                    <div className="text-[10px] font-bold truncate text-center mt-0.5 leading-tight">
                      {HERO_DB[id].name}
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

            <button
              type="button"
              onClick={() => {
                SFX.play('ult');
                onStartBattle();
              }}
              className="sm:w-[225px] min-h-[54px] px-6 rounded-xl btn-gold font-display text-xl font-bold flex items-center justify-center gap-2 shrink-0 shadow-lg"
            >
              <Flame className="w-5 h-5" /> НАЧАТЬ БОЙ
            </button>
          </div>
        </div>
      </div>

      {/* Floating Drag Ghost */}
      {dragSlot !== null && dragPos && squadIds[dragSlot] && (
        <div
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-xl bg-[#153145] border-2 border-[#f3ca72] p-1.5 shadow-2xl flex items-center gap-2 text-white"
          style={{ left: dragPos.x, top: dragPos.y }}
        >
          <img
            src={ArtStore.getPortraitSrc(squadIds[dragSlot])}
            alt={HERO_DB[squadIds[dragSlot]].name}
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-lg object-cover object-top"
          />
          <span className="text-xs font-bold pr-1">{HERO_DB[squadIds[dragSlot]].name}</span>
        </div>
      )}
    </div>
  );
};
