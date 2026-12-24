import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Coins,
  Crown,
  Eye,
  Gem,
  Gift,
  Hourglass,
  Lightbulb,
  ScrollText,
  Shield,
  Skull,
  Sparkles,
  Star,
  Swords,
} from 'lucide-react';
import { ArtStore } from '../game/art';
import { SFX } from '../game/audio';
import { factionBeats } from '../game/combatRules';
import {
  CHAPTER_CHEST_DIAMONDS,
  CHAPTER_CHEST_SCROLLS,
  CHAPTER_THEMES,
  COMBO_PAIRS,
  FACTIONS,
  HERO_DB,
  INSTANT_REWARD_MAX_DAILY,
  MAX_CAMPAIGN_CHAPTERS,
  MAX_CAMPAIGN_STAGE,
  SPELL_MAP,
  WORLDS,
  formatCash,
  getActiveSquadIds,
  getActiveSynergies,
  getAfkRewards,
  getChapterIndex,
  getEffectiveHeroLevel,
  getHeroFactions,
  getInstantRewardState,
  getDailyTip,
  getSquadPower,
  getStageEnemyIds,
  getStageEnemyPower,
  getStageEliteLevel,
  getStageLabel,
  getStageName,
  getStageTip,
  isChapterChestClaimed,
  getChapterEliteClearedCount,
  isChapterChestReady,
  isStageEliteCleared,
  isStageEliteUnlocked,
  isStageHardCleared,
  isStageHardUnlocked,
  isStageNightCleared,
  isStageNightUnlocked,
  CAMPAIGN_DIFFICULTY_NAME,
} from '../game/data';
import type { CampaignDifficulty } from '../game/data';
import type { FactionId, GameProgress, PlayableHeroId, UnitId } from '../game/types';
import type { ActiveModal } from './GameModals';
import { useSwipeClose } from '../hooks/useSwipeClose';

type FactionPair = { from: FactionId; to: FactionId; count: number };

interface FactionMarker {
  /** Враг этой фракции имеет преимущество хотя бы над одним героем отряда. */
  beatsSquad: boolean;
  /** Врага этой фракции бьёт хотя бы одна фракция отряда. */
  losesToSquad: boolean;
}

interface FactionMatchup {
  advHeroCount: number;
  vulnEnemyCount: number;
  advPairs: FactionPair[];
  vulnPairs: FactionPair[];
  markers: Partial<Record<FactionId, FactionMarker>>;
}

interface FactionActor {
  factions: FactionId[];
  isHybrid: boolean;
  primary?: FactionId;
}

function getActorInfo(id: UnitId): FactionActor {
  const cfg = HERO_DB[id];
  if (!cfg) return { factions: [], isHybrid: false, primary: undefined };
  return {
    factions: getHeroFactions(id),
    isHybrid: Boolean(cfg.faction2),
    primary: cfg.faction,
  };
}

function addPair(map: Map<string, FactionPair>, from: FactionId, to: FactionId) {
  const key = `${from}>${to}`;
  const cur = map.get(key);
  if (cur) cur.count += 1;
  else map.set(key, { from, to, count: 1 });
}

// Правила зеркалят counterMult из combatRules:
// - гибрид-защитник (faction2) всегда получает 1.0 — его нельзя «контрить»;
// - гибрид-атакующий бьёт, если любая из его фракций превосходит фракцию цели.
function analyzeFactions(squadIds: PlayableHeroId[], enemyIds: UnitId[]): FactionMatchup {
  const squad = squadIds.map((id) => ({ id, ...getActorInfo(id) }));
  const enemies = enemyIds.map((id, idx) => ({ id, idx, ...getActorInfo(id) }));

  const advPairsMap = new Map<string, FactionPair>();
  const vulnPairsMap = new Map<string, FactionPair>();
  const advHeroIds = new Set<PlayableHeroId>();
  const vulnEnemyIdxs = new Set<number>();

  enemies.forEach((enemy) => {
    if (!enemy.primary) return;
    squad.forEach((hero) => {
      if (!hero.primary) return;
      // Отряд атакует врага (враг-гибрид не получает бонус контр).
      if (!enemy.isHybrid) {
        const beating = hero.factions.filter((f) => factionBeats(f, enemy.primary!));
        if (beating.length > 0) {
          advHeroIds.add(hero.id);
          beating.forEach((f) => addPair(advPairsMap, f, enemy.primary!));
        }
      }
      // Враг атакует героя (герой-гибрид не считается уязвимым).
      if (!hero.isHybrid) {
        const beating = enemy.factions.filter((f) => factionBeats(f, hero.primary!));
        if (beating.length > 0) {
          vulnEnemyIdxs.add(enemy.idx);
          beating.forEach((f) => addPair(vulnPairsMap, f, hero.primary!));
        }
      }
    });
  });

  const markers: Partial<Record<FactionId, FactionMarker>> = {};
  const enemyFactionSet = new Set<FactionId>();
  enemies.forEach((e) => e.factions.forEach((f) => enemyFactionSet.add(f)));
  enemyFactionSet.forEach((f) => {
    const beatsSquad =
      enemies.some((e) => e.factions.includes(f)) &&
      squad.some((h) => Boolean(h.primary) && !h.isHybrid && factionBeats(f, h.primary!));
    const losesToSquad =
      enemies.some((e) => !e.isHybrid && e.primary === f) &&
      squad.some((h) => h.factions.some((sf) => factionBeats(sf, f)));
    markers[f] = { beatsSquad, losesToSquad };
  });

  return {
    advHeroCount: advHeroIds.size,
    vulnEnemyCount: vulnEnemyIdxs.size,
    advPairs: Array.from(advPairsMap.values()),
    vulnPairs: Array.from(vulnPairsMap.values()),
    markers,
  };
}

function formatFactionPairs(pairs: FactionPair[]): string {
  return [...pairs]
    .sort((a, b) => b.count - a.count)
    .map((p) => `${FACTIONS[p.from].name} → ${FACTIONS[p.to].name} ×${p.count}`)
    .join(' · ');
}

interface CampaignHomeViewProps {
  prog: GameProgress;
  viewChapter: number;
  artVersion: number;
  onChangeChapter: (chapterIdx: number) => void;
  onOpenHeroDetail: (heroId: PlayableHeroId) => void;
  onOpenSquadBoard: () => void;
  onLaunchCampaign: () => void;
  onOpenElitePrep: (stageNum: number) => void;
  onOpenDifficultyPrep: (stageNum: number, difficulty: CampaignDifficulty) => void;
  onOpenChallenges: () => void;
  onQuickClaimAfk: () => { gold: number; dia: number } | null;
  onClaimInstantReward: () => { gold: number; dia: number } | null;
  onClaimChapterChest: (chapterIdx: number) => void;
  onOpenModal: (modal: ActiveModal) => void;
}

export const CampaignHomeView: React.FC<CampaignHomeViewProps> = ({
  prog,
  viewChapter,
  artVersion,
  onChangeChapter,
  onOpenHeroDetail,
  onOpenSquadBoard,
  onLaunchCampaign,
  onOpenElitePrep,
  onOpenDifficultyPrep,
  onOpenChallenges,
  onQuickClaimAfk,
  onClaimInstantReward,
  onClaimChapterChest,
  onOpenModal,
}) => {
  void artVersion;

  const [afkBurst, setAfkBurst] = useState<{ gold: number; dia: number; seq: number } | null>(null);
  // Локальный секундный тик для AFK-таймера: перерисовывает только экран карты,
  // а не весь App (иначе ломается отсчёт Auto-Push в модалке результата).
  const [, setClock] = useState(0);
  const [tipOpen, setTipOpen] = useState(false);
  // 5.5: карточку совета дня тоже можно смахнуть вниз за шапку
  const tipSwipe = useSwipeClose(() => setTipOpen(false), { enabled: tipOpen });
  const dailyTip = useMemo(() => getDailyTip(), [tipOpen]);
  useEffect(() => {
    const id = window.setInterval(() => setClock((t) => t + 1), 1_000);
    return () => window.clearInterval(id);
  }, []);

  const currentChapter = getChapterIndex(prog.stage);
  const completedAll = prog.stage > MAX_CAMPAIGN_STAGE;
  const activeChapter = Math.min(MAX_CAMPAIGN_CHAPTERS - 1, Math.max(0, viewChapter));
  // На узких экранах ряд глав прокручивается: активную главу доскролливаем в видимую
  // часть полосы, чтобы выделенный чип не оставался за правым краем (360 px).
  const chapterStripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = chapterStripRef.current;
    if (!box) return;
    const el = box.querySelector<HTMLElement>('[data-chapter-active="true"]');
    if (!el) return;
    const br = box.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    if (er.right > br.right) box.scrollLeft += er.right - br.right + 6;
    else if (er.left < br.left) box.scrollLeft -= br.left - er.left + 6;
  }, [activeChapter]);
  const chapterStartStage = activeChapter * 4 + 1;
  const theme = CHAPTER_THEMES[activeChapter];
  const sceneSrc =
    activeChapter === 0 && ArtStore.bundle.mapChapter1
      ? ArtStore.bundle.mapChapter1
      : ArtStore.bundle.scenes[activeChapter === 4 ? 2 : Math.min(3, activeChapter)];

  const activeSquadIds = getActiveSquadIds(prog);
  const activeSynergies = getActiveSynergies(activeSquadIds);
  const activeSpell = SPELL_MAP[prog.activeSpell];
  const squadPower = getSquadPower(prog);
  const squadKey = `${prog.format}:${prog.squad.join(',')}`;
  const currentStageNum = Math.min(MAX_CAMPAIGN_STAGE, prog.stage);
  const stageEnemyPower = useMemo(
    () => (completedAll ? 0 : getStageEnemyPower(prog.stage, prog.format)),
    [completedAll, prog.stage, prog.format]
  );
  const powerRatio = stageEnemyPower > 0 ? squadPower / stageEnemyPower : 1.5;

  const afk = getAfkRewards(prog);
  const instant = getInstantRewardState(prog);
  const currentStageEnemyIds = useMemo(
    () => (completedAll ? [] : getStageEnemyIds(currentStageNum, prog.format)),
    [completedAll, currentStageNum, prog.format]
  );
  const currentMatchup = useMemo(
    () => analyzeFactions(activeSquadIds, currentStageEnemyIds),
    // squadKey покрывает состав/формат отряда; activeSquadIds пересоздаётся каждый рендер.
    [squadKey, currentStageEnemyIds]
  );
  const hasFactionClash =
    currentMatchup.advHeroCount > 0 || currentMatchup.vulnEnemyCount > 0;
  const advTooltip =
    currentMatchup.advPairs.length > 0
      ? `▲ +30% урона: ${formatFactionPairs(currentMatchup.advPairs)}`
      : undefined;
  const vulnTooltip =
    currentMatchup.vulnPairs.length > 0
      ? `▼ Враги бьют твоих героев (+30% получаемого урона): ${formatFactionPairs(
          currentMatchup.vulnPairs
        )}`
      : undefined;
  const chapterClearedCount = Math.max(0, Math.min(4, prog.stage - chapterStartStage));
  const remainingInChapter = Math.max(0, 4 - chapterClearedCount);
  const chapterChestReady = isChapterChestReady(prog, activeChapter);
  const chapterElites = getChapterEliteClearedCount(prog, activeChapter);
  const chapterChestClaimed = isChapterChestClaimed(prog, activeChapter);

  const afkMinStr = `${String(Math.floor(afk.sec / 60)).padStart(2, '0')}:${String(
    afk.sec % 60
  ).padStart(2, '0')}`;

  const activeComboCount = useMemo(
    () =>
      COMBO_PAIRS.filter((p) => activeSquadIds.includes(p.from) && activeSquadIds.includes(p.to))
        .length,
    [squadKey]
  );

  const stageCards = useMemo(
    () =>
      [0, 1, 2, 3].map((i) => {
        const stNum = chapterStartStage + i;
        const enemyIds = getStageEnemyIds(stNum, prog.format);
        const enemyFactions = Array.from(new Set(enemyIds.flatMap((id) => getHeroFactions(id))));
        const stageMatchup = analyzeFactions(activeSquadIds, enemyIds);
        const enemyPower = getStageEnemyPower(stNum, prog.format);
        return { enemyFactions, stageMatchup, enemyPower };
      }),
    [chapterStartStage, prog.format, squadKey]
  );

  const handleChestClick = () => {
    const claimed = onQuickClaimAfk();
    if (claimed) {
      setAfkBurst({ gold: claimed.gold, dia: claimed.dia, seq: Date.now() });
    } else {
      onOpenModal({ type: 'supplies', tab: 'afk' });
    }
  };

  const handleInstantClick = () => {
    const claimed = onClaimInstantReward();
    if (claimed) {
      setAfkBurst({ gold: claimed.gold, dia: claimed.dia, seq: Date.now() });
    }
  };

  return (
    <section className="relative w-full h-full flex-1 flex flex-col justify-between overflow-hidden bg-[#1e0832] animate-screen-in">
      {/* FULL-BLEED CAMPAIGN SCENIC PANORAMA */}
      {sceneSrc ? (
        <img
          src={sceneSrc}
          alt={WORLDS[activeChapter].place}
          referrerPolicy="no-referrer"
          className={`absolute inset-0 w-full h-full object-cover ${!prog.lite ? 'animate-drift' : ''}`}
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-[#412482] via-[#1d1c3b] to-[#1f0934]" />
      )}

      {/* ATMOSPHERIC VIGNETTE SCRIMS (LEAVE SCENERY VISIBLE IN CENTER) */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#1f0934]/82 via-[#19132f]/28 to-[#1f0934]/92" />

      {/* TOP STAGE TRAIL & CHAPTER SWITCHER (UPPER PATH WITH FLAGS) */}
      <div className="relative z-10 w-full max-w-[1160px] mx-auto pl-3.5 pr-[76px] sm:pl-6 sm:pr-[98px] lg:pl-10 lg:pr-[98px] pt-16 sm:pt-[70px] space-y-2.5 sm:space-y-3">
        {/* Compact Chapter Selector Strip */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div ref={chapterStripRef} className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5 min-w-0">
            {WORLDS.map((w, idx) => {
              const unlocked = idx <= currentChapter || completedAll;
              const active = idx === activeChapter;
              const cleared = Math.max(0, Math.min(4, prog.stage - (idx * 4 + 1)));
              const done = cleared >= 4;
              return (
                <button
                  key={w.place}
                  type="button"
                  disabled={!unlocked}
                  data-chapter-active={active ? 'true' : undefined}
                  onClick={() => {
                    SFX.play('click');
                    onChangeChapter(idx);
                  }}
                  title={`Глава ${idx + 1} · ${w.place}: пройдено ${cleared}/4`}
                  className={`shrink-0 min-w-[44px] h-11 sm:h-11 px-2 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold transition-all whitespace-nowrap border ${
                    active
                      ? 'bg-[#f3ca72]/20 border-[#f3ca72]/70 text-[#ffefc8] shadow-sm'
                      : unlocked
                        ? 'bg-[#250d40]/75 border-[#b08aff]/24 text-[#cad5ec] hover:bg-[#23284c]'
                        : 'bg-[#19112c]/55 border-white/5 text-[#6e7891] cursor-not-allowed'
                  }`}
                >
                  <span className="inline-flex items-center gap-1">
                    <span>
                      Гл.{idx + 1}
                      <span className="hidden sm:inline"> · {w.place}</span>
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border text-[10px] font-extrabold tabular-nums leading-none ${
                        done
                          ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                          : cleared > 0
                            ? 'bg-[#f3ca72]/12 border-[#f3ca72]/35 text-[#ffe6a0]'
                            : 'bg-white/5 border-[#b08aff]/22 text-[#cfbaf4]'
                      }`}
                    >
                      {done && <Check className="w-2.5 h-2.5" />}
                      {cleared}/4
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                SFX.play('click');
                setTipOpen(true);
              }}
              className="min-w-[44px] h-11 px-2.5 rounded-xl bg-[#250d40]/75 hover:bg-[#24294e] border border-[#f3ca72]/35 text-[11px] sm:text-xs font-semibold text-[#ffe9b8] flex items-center justify-center gap-1.5 backdrop-blur-sm transition-colors shrink-0"
              aria-label="Совет дня"
              title="Совет дня"
            >
              <Lightbulb className="w-4 h-4 text-[#f3ca72]" />
              <span className="hidden sm:inline">Совет дня</span>
            </button>
            <button
              type="button"
              onClick={() => {
                SFX.play('click');
                onOpenModal({ type: 'story', chapterIdx: activeChapter });
              }}
              className="min-w-[44px] h-11 sm:h-11 px-2.5 rounded-xl bg-[#250d40]/75 hover:bg-[#24294e] border border-[#b08aff]/24 text-[11px] sm:text-xs font-semibold text-[#e3e7fa] flex items-center gap-1.5 backdrop-blur-sm transition-colors shrink-0"
              aria-label="История главы"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#f3ca72]" />
              <span className="hidden sm:inline">История главы</span>
            </button>
          </div>
        </div>

        {/* 4-этапная тропа флагов */}
        <div className="relative max-w-[680px] mx-auto pt-1 pb-1">
          {/* Glowing dashed trail line */}
          <div className="pointer-events-none absolute left-[12%] right-[12%] top-[22px] h-[3px] rounded-full bg-gradient-to-r from-emerald-400/50 via-[#f3ca72]/60 to-purple-400/40" />
          <div className="relative grid grid-cols-4 gap-2">
            {[0, 1, 2, 3].map((i) => {
              const stNum = chapterStartStage + i;
              const isDone = stNum < prog.stage;
              const isNow = stNum === prog.stage;
              const isNext = stNum === prog.stage && !completedAll;
              const isBoss = stNum % 4 === 0;
              const { enemyFactions, stageMatchup, enemyPower } = stageCards[i];
              const enemyFactionsTitle = enemyFactions
                .map((f) => {
                  const marker = stageMatchup.markers[f];
                  const tags = [
                    marker?.beatsSquad ? '▲ бьёт твой отряд (+30%)' : '',
                    marker?.losesToSquad ? '▼ слабее твоего отряда' : '',
                  ].filter(Boolean);
                  return `${FACTIONS[f].name}${tags.length ? ` ${tags.join(' ')}` : ''}`;
                })
                .join(' · ');
              const deltaPct = enemyPower > 0 ? Math.round((squadPower / enemyPower - 1) * 100) : 0;
              return (
                <div key={stNum} className="flex flex-col items-center gap-1 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    SFX.play('click');
                    onOpenModal({ type: 'scout', stageNum: stNum });
                  }}
                  className="min-w-[44px] min-h-[44px] group flex flex-col items-center gap-1 min-w-0"
                  title={`${getStageLabel(stNum)} · ${getStageName(stNum)} · БМ ${enemyPower.toLocaleString(
                    'ru-RU'
                  )} (отряд ${squadPower.toLocaleString('ru-RU')})`}
                >
                  <span
                    className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-2xl flex items-center justify-center font-display text-xs sm:text-sm font-bold transition-transform group-hover:scale-110 shadow-lg border ${
                      isNow
                        ? 'bg-gradient-to-b from-[#fae08c] to-[#d99426] text-[#281604] border-[#fff6d6] ring-4 ring-[#f3ca72]/30 scale-105'
                        : isDone
                          ? 'bg-emerald-600/90 text-white border-emerald-200/70'
                          : isBoss
                            ? 'bg-purple-950/90 text-[#f5d58b] border-purple-400/60'
                            : 'bg-[#202042]/90 text-[#dfe5f9] border-white/25'
                    }`}
                  >
                    {isDone ? (
                      <Check className="w-4 h-4 stroke-[3]" />
                    ) : isBoss ? (
                      <Crown className="w-4 h-4" />
                    ) : (
                      getStageLabel(stNum)
                    )}
                  </span>
                  {isNext && (
                    <span className="px-1.5 py-0.5 rounded-md bg-[#f3ca72]/20 border border-[#f3ca72]/55 text-[9px] font-extrabold uppercase tracking-wide text-[#ffe6a0] leading-none">
                      Дальше
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold whitespace-nowrap max-w-full backdrop-blur-sm ${
                      isNow
                        ? 'bg-[#1a1533]/90 text-[#ffe6a0] border border-[#f3ca72]/50'
                        : 'bg-[#1a1533]/65 text-[#cdd8ee]'
                    }`}
                  >
                    {getStageLabel(stNum)}
                  </span>
                  {(() => {
                    const stStars = prog.battleStars?.[`campaign:${stNum}`] ?? 0;
                    if (stStars <= 0) return null;
                    return (
                      <span
                        className="inline-flex items-center gap-0.5 leading-none"
                        aria-label={`Звёзды этапа: ${stStars} из 3`}
                      >
                        {[0, 1, 2].map((si) => (
                          <Star
                            key={si}
                            className={`w-3 h-3 ${
                              si < stStars
                                ? 'text-[#f3ca72] fill-[#f3ca72]'
                                : 'text-white/20'
                            }`}
                          />
                        ))}
                      </span>
                    );
                  })()}
                  {/* Faction preview of stage enemies with ▲/▼ vs squad */}
                  <span
                    className="flex items-center justify-center gap-x-1 gap-y-0.5 flex-wrap max-w-full"
                    title={`Враги: ${enemyFactionsTitle || 'без фракций'}`}
                  >
                    {enemyFactions.map((f) => {
                      const marker = stageMatchup.markers[f];
                      return (
                        <span key={f} className="inline-flex items-center gap-0.5">
                          <span
                            className="w-2 h-2 rounded-full border border-white/30 shadow-sm"
                            style={{ backgroundColor: FACTIONS[f].color }}
                          />
                          {marker?.beatsSquad && (
                            <span
                              className="text-[8px] font-black leading-none text-rose-300"
                              aria-label="сильнее отряда"
                            >
                              ▲
                            </span>
                          )}
                          {marker?.losesToSquad && (
                            <span
                              className="text-[8px] font-black leading-none text-emerald-300"
                              aria-label="слабее отряда"
                            >
                              ▼
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </span>
                  {isDone ? (
                    isStageEliteUnlocked(prog, stNum) ? null : (
                      <span className="text-[9px] sm:text-[10px] font-bold text-emerald-300/90 leading-none">
                        Пройден
                      </span>
                    )
                  ) : (
                    <span
                      className={`text-[9px] sm:text-[10px] font-extrabold tabular-nums leading-none ${
                        deltaPct >= 5
                          ? 'text-emerald-300'
                          : deltaPct >= -15
                            ? 'text-amber-300'
                            : 'text-rose-300'
                      }`}
                      title={`БМ отряда ${squadPower.toLocaleString('ru-RU')} · БМ этапа ${enemyPower.toLocaleString(
                        'ru-RU'
                      )}`}
                    >
                      {`БМ ${deltaPct > 0 ? '+' : ''}${deltaPct}%`}
                    </span>
                  )}
                </button>
                {isDone && isStageEliteUnlocked(prog, stNum) && (
                  <button
                    type="button"
                    onClick={() => {
                      SFX.play('click');
                      onOpenElitePrep(stNum);
                    }}
                    aria-label={`Элитный этап ${getStageLabel(stNum)}`}
                    title={`Элита ${getStageLabel(stNum)} · враги ${getStageEliteLevel(stNum)} ур.${
                      isStageEliteCleared(prog, stNum)
                        ? ' · пройден'
                        : ' · награда за первое прохождение'
                    }`}
                    className={`min-w-[44px] min-h-[44px] min-w-[36px] px-2 rounded-xl text-[10px] font-extrabold inline-flex items-center justify-center gap-1 border transition-colors whitespace-nowrap ${
                      isStageEliteCleared(prog, stNum)
                        ? 'bg-fuchsia-500/15 border-fuchsia-400/45 text-fuchsia-200'
                        : 'bg-fuchsia-950/75 border-fuchsia-400/55 text-[#ffe6a0] hover:bg-fuchsia-900/70'
                    }`}
                  >
                    <Skull className="w-3 h-3 shrink-0" />
                    Элита{isStageEliteCleared(prog, stNum) ? ' ✓' : ''}
                  </button>
                )}
                {isDone && isStageHardUnlocked(prog, stNum) && (
                  <button
                    type="button"
                    onClick={() => {
                      SFX.play('click');
                      onOpenDifficultyPrep(stNum, isStageNightUnlocked(prog, stNum) && !isStageHardCleared(prog, stNum) ? 'hard' : 'hard');
                    }}
                    aria-label={`Героическая сложность ${getStageLabel(stNum)}`}
                    title={`${CAMPAIGN_DIFFICULTY_NAME.hard} ${getStageLabel(stNum)} · враги ×1.25${
                      isStageHardCleared(prog, stNum) ? ' · пройдена' : ''
                    }`}
                    className={`min-w-[44px] min-h-[44px] min-w-[36px] px-2 rounded-xl text-[10px] font-extrabold inline-flex items-center justify-center gap-1 border transition-colors whitespace-nowrap ${
                      isStageHardCleared(prog, stNum)
                        ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                        : 'bg-amber-950/75 border-amber-400/55 text-[#ffe6a0] hover:bg-amber-900/70'
                    }`}
                  >
                    <Shield className="w-3 h-3 shrink-0" />
                    Геро{isStageHardCleared(prog, stNum) ? ' ✓' : ''}
                  </button>
                )}
                {isStageHardCleared(prog, stNum) && isStageNightUnlocked(prog, stNum) && (
                  <button
                    type="button"
                    onClick={() => {
                      SFX.play('click');
                      onOpenDifficultyPrep(stNum, 'night');
                    }}
                    aria-label={`Кошмарная сложность ${getStageLabel(stNum)}`}
                    title={`${CAMPAIGN_DIFFICULTY_NAME.night} ${getStageLabel(stNum)} · враги ×1.5${
                      isStageNightCleared(prog, stNum) ? ' · пройдена' : ''
                    }`}
                    className={`min-w-[44px] min-h-[44px] min-w-[36px] px-2 rounded-xl text-[10px] font-extrabold inline-flex items-center justify-center gap-1 border transition-colors whitespace-nowrap ${
                      isStageNightCleared(prog, stNum)
                        ? 'bg-rose-500/25 border-rose-400/60 text-rose-100'
                        : 'bg-rose-950/80 border-rose-400/60 text-[#ffd9e0] hover:bg-rose-900/70'
                    }`}
                  >
                    <Skull className="w-3 h-3 shrink-0" />
                    Кошмар{isStageNightCleared(prog, stNum) ? ' ✓' : ''}
                  </button>
                )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* CENTER STAGE: ACTIVE SQUAD STANDING AT GOLDEN AFK CHEST (CAMPAIGN CAMP!) */}
      <div className="relative z-10 w-full max-w-[1040px] mx-auto flex-1 flex flex-col items-center justify-center px-3.5 sm:px-6 py-2 gap-3 sm:gap-4">
        {/* Stage Title Pill — clickable to Scout Enemies! ("100-5 Ультио Эрис") */}
        <div className="text-center space-y-1 max-w-[540px]">
          <button
            type="button"
            disabled={completedAll}
            onClick={() => {
              if (completedAll) return;
              SFX.play('click');
              onOpenModal({ type: 'scout', stageNum: currentStageNum });
            }}
            title={completedAll ? undefined : 'Нажми, чтобы разведать состав врагов этапа'}
            className="min-w-[44px] min-h-[44px] inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#240d3e]/86 hover:bg-[#202449]/95 disabled:hover:bg-[#240d3e]/86 border border-[#b08aff]/28 hover:border-[#f3ca72]/55 backdrop-blur-md shadow-lg transition-colors"
          >
            <span className="font-display text-base sm:text-xl font-bold text-[#fff6df]">
              {completedAll
                ? 'Все главы пройдены'
                : `${getStageLabel(prog.stage)} · ${getStageName(prog.stage)}`}
            </span>
            {!completedAll && (
              <>
                <span
                  className={`text-[11px] sm:text-xs font-extrabold tabular-nums ${
                    powerRatio >= 1.05
                      ? 'text-emerald-300'
                      : powerRatio >= 0.85
                        ? 'text-amber-300'
                        : 'text-rose-300'
                  }`}
                >
                  БМ {stageEnemyPower.toLocaleString('ru-RU')}
                </span>
                <Eye className="w-3.5 h-3.5 text-[#7dd3fc] shrink-0" />
              </>
            )}
          </button>
          <p className="text-[11px] sm:text-xs text-[#d6eaf5] drop-shadow line-clamp-2">
            {completedAll ? WORLDS[WORLDS.length - 1].epilogue : getStageTip(prog.stage)}
          </p>
          {!completedAll && (
            <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 pt-1">
              {!hasFactionClash ? (
                <span
                  className="px-2 py-0.5 rounded-full bg-white/8 border border-[#b08aff]/24 text-[#bfcae0] text-[10px] sm:text-[11px] font-semibold whitespace-nowrap"
                  title="Нет активных контр-пар: фракции отряда и врагов нейтральны друг к другу"
                >
                  Фракции: нейтрально
                </span>
              ) : (
                <>
                  {currentMatchup.advHeroCount > 0 && (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-[10px] sm:text-[11px] font-bold whitespace-nowrap tabular-nums"
                      title={advTooltip}
                    >
                      <span aria-hidden>▲</span>
                      <span>{currentMatchup.advHeroCount} преимущество</span>
                    </span>
                  )}
                  {currentMatchup.advHeroCount > 0 && currentMatchup.vulnEnemyCount > 0 && (
                    <span aria-hidden className="text-white/30 text-[11px] leading-none">
                      ·
                    </span>
                  )}
                  {currentMatchup.vulnEnemyCount > 0 && (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-400/40 text-rose-200 text-[10px] sm:text-[11px] font-bold whitespace-nowrap tabular-nums"
                      title={vulnTooltip}
                    >
                      <span aria-hidden>▼</span>
                      <span>{currentMatchup.vulnEnemyCount} уязвимость</span>
                    </span>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Squad Formation Arc standing behind the Golden Treasure Chest */}
        <div className="flex flex-col items-center gap-2.5 sm:gap-3 w-full">
          {/* Active Hero Squad */}
          <div className="flex items-end justify-center gap-2 sm:gap-4 flex-wrap">
            {activeSquadIds.map((id, idx) => {
              const own = prog.owned[id];
              const h = HERO_DB[id] ?? HERO_DB.bramor;
              const effLvl = getEffectiveHeroLevel(prog, id);
              const canUp = prog.gold >= (own?.level ?? 1) * 180;
              const isCenter = idx === Math.floor(activeSquadIds.length / 2);

              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onOpenHeroDetail(id)}
                  className={`min-w-[44px] min-h-[44px] group relative flex flex-col items-center transition-transform hover:-translate-y-1.5 ${
                    isCenter ? '-translate-y-1 sm:-translate-y-2' : ''
                  }`}
                  title={`${h.name} · Ур.${effLvl} · Нажми, чтобы открыть карточку`}
                >
                  {/* Ground aura shadow */}
                  <div
                    className="relative rounded-2xl p-[2px] shadow-2xl"
                    style={{
                      background: `linear-gradient(145deg, ${h.accent}, #1f2041 65%, #f3ca72)`,
                    }}
                  >
                    <span
                      className="pointer-events-none absolute inset-[2px] flex items-center justify-center rounded-[14px] bg-[#250e40] text-2xl leading-none"
                      aria-hidden
                    >
                      {h.emblem}
                    </span>
                    <img
                      src={ArtStore.getPortraitSrc(id)}
                      alt={h.name}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.style.visibility = 'hidden';
                      }}
                      className={`relative rounded-[14px] object-cover object-top bg-[#250e40] ${
                        activeSquadIds.length <= 3
                          ? 'w-16 h-16 sm:w-20 sm:h-20'
                          : 'w-13 h-13 sm:w-16 sm:h-16'
                      }`}
                    />
                    {canUp && (
                      <span className="absolute -top-1.5 -right-1.5 w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-emerald-500 border border-[#19132e] text-white text-[10px] font-black flex items-center justify-center shadow">
                        ↑
                      </span>
                    )}
                    <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#1a1430]/95 border border-[#f3ca72]/50 text-[9px] sm:text-[10px] font-extrabold text-[#ffefc8] tabular-nums whitespace-nowrap shadow">
                      Ур.{effLvl}
                    </span>
                  </div>
                  <span className="mt-2.5 text-[10px] sm:text-xs font-bold text-[#f2f9fd] drop-shadow truncate max-w-[68px]">
                    {h.name}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Centerpiece Glowing AFK Treasure Chest (1-Click Claim!) */}
          <div className="relative flex flex-col items-center mt-0.5">
            {afkBurst && (
              <div
                key={afkBurst.seq}
                className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#212749] border border-[#f2c45e] text-xs font-bold text-[#ffe699] shadow-xl whitespace-nowrap animate-float-rise"
              >
                <span>+{formatCash(afkBurst.gold)} зол.</span>
                {afkBurst.dia > 0 && <span className="text-sky-200">+{afkBurst.dia} алм.</span>}
              </div>
            )}

            <button
              type="button"
              onClick={handleChestClick}
              className="min-w-[44px] min-h-[44px] group relative flex items-center gap-3 px-4 sm:px-5 py-2 sm:py-2.5 rounded-2xl bg-[#1d1d3e]/90 hover:bg-[#252f56] border border-[#f3ca72]/55 shadow-[0_0_28px_rgba(243,202,114,0.22)] backdrop-blur-md transition-all active:scale-95"
              title="Нажми, чтобы забрать накопленную AFK-добычу"
            >
              <span className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-b from-[#ffe28a] via-[#f2b844] to-[#c47c16] text-[#2b1502] flex items-center justify-center shadow-inner shrink-0 group-hover:scale-105 transition-transform">
                <Gift className="w-5 h-5 sm:w-6 sm:h-6" />
                {afk.gold > 0 && (
                  <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-rose-500 border border-[#fff3d6] animate-pulse" />
                )}
              </span>

              <div className="text-left leading-tight">
                <div className="flex items-center gap-2 text-[11px] sm:text-xs font-bold text-[#f6d07a]">
                  <span>{afk.gold > 0 ? 'Сундук добычи' : 'Добыча копится'}</span>
                  <span className="text-[#cfbaf4] font-semibold tabular-nums">{afkMinStr}</span>
                </div>
                <div className="mt-0.5 flex items-center gap-3 text-xs sm:text-sm font-extrabold text-white tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Coins className="w-3.5 h-3.5 text-[#f4c65c]" /> {formatCash(afk.gold)}
                  </span>
                  <span className="inline-flex items-center gap-1 text-sky-200">
                    <Gem className="w-3.5 h-3.5 text-[#58c4e8]" /> {formatCash(afk.dia)}
                  </span>
                </div>
              </div>
            </button>
            {/* Chapter Progress 4-Crystal Strip + +300💎 Chapter Chest */}
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
              <div
                className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#191331]/82 border border-[#b08aff]/24 backdrop-blur-sm"
                title={`Пройдено этапов в главе ${activeChapter + 1}: ${chapterClearedCount} из 4`}
              >
                {[0, 1, 2, 3].map((i) => {
                  const filled = i < chapterClearedCount;
                  return (
                    <span
                      key={i}
                      className={`w-3 h-3 rotate-45 rounded-[2px] border transition-all ${
                        filled
                          ? 'bg-gradient-to-b from-[#e879f9] to-[#9333ea] border-[#fde68a] shadow-[0_0_8px_rgba(217,70,239,0.75)]'
                          : 'bg-[#1e1c3e] border-white/25'
                      }`}
                    />
                  );
                })}
                <span className="ml-1 text-[10px] sm:text-[11px] font-bold text-[#e1e7fa] tabular-nums">
                  Гл.{activeChapter + 1}: {chapterClearedCount}/4
                </span>
              </div>

              {chapterChestReady ? (
                <button
                  type="button"
                  onClick={() => onClaimChapterChest(activeChapter)}
                  title="Сундук главы: 4/4 этапов и 4/4 чистых элит"
                  className="min-w-[44px] relative min-h-[44px] px-3 py-1 rounded-full btn-gold text-[11px] font-extrabold inline-flex items-center gap-1.5 shadow-lg tabular-nums animate-pulse"
                >
                  <Gem className="w-3.5 h-3.5" />
                  <span>
                    +{CHAPTER_CHEST_DIAMONDS} · +{CHAPTER_CHEST_SCROLLS} свит.
                  </span>
                  <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-500 border border-white text-white text-[9px] font-black flex items-center justify-center">
                    !
                  </span>
                </button>
              ) : chapterChestClaimed ? (
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/18 border border-emerald-400/35 text-emerald-300 text-[10px] sm:text-[11px] font-bold">
                  Награда главы получена ✓
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-full bg-[#191331]/82 border border-purple-400/35 text-[#ffd9ff] text-[10px] sm:text-[11px] font-bold inline-flex items-center gap-1.5 tabular-nums backdrop-blur-sm">
                  <Gem className="w-3 h-3 text-[#eeb8ff]" />
                  <span>+{CHAPTER_CHEST_DIAMONDS}</span>
                  <ScrollText className="w-3 h-3 text-[#f3ca72]" />
                  <span className="text-[#cfbaf4] font-semibold">
                    {remainingInChapter > 0 ? `· ост. ${remainingInChapter}` : `· элит ${chapterElites}/4`}
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* BOTTOM CAMPAIGN ACTION BAR (STYLE: TACTICS LEFT | INSTANT + GOLDEN "СТАРТ" RIGHT) */}
      <div className="relative z-10 w-full max-w-[1160px] mx-auto px-3.5 sm:px-6 lg:px-8 pb-3 sm:pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2.5">
        {/* Left: Compact Tactical Ribbon */}
        <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2">
          <div className="px-3 py-1.5 rounded-2xl bg-[#240d3e]/82 border border-[#b08aff]/22 backdrop-blur-md text-[11px] sm:text-xs text-[#cdd8ee] flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
            <span className="text-[#f3cb73] font-semibold">
              {activeSynergies.length > 0
                ? activeSynergies.map((f) => FACTIONS[f].name).join(' · ')
                : theme.accentLabel}
            </span>
            <span className="text-white/25">·</span>
            <span>
              Связок: <strong className="text-white">{activeComboCount}</strong> · {activeSpell.name}
            </span>
          </div>
        </div>

        {/* Right: Formation Shortcut + Instant Rewards Hourglass + Iconic Gold "Старт" CTA */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenSquadBoard}
            className="min-w-[44px] h-12 sm:h-[52px] px-3.5 sm:px-4 rounded-full bg-[#1e2244]/90 hover:bg-[#263560] border border-sky-300/35 text-[#dff3fc] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 backdrop-blur-md transition-colors whitespace-nowrap shadow-lg"
          >
            <Shield className="w-4 h-4 text-[#f3ca72]" />
            <span>Строй · {prog.format} гер.</span>
          </button>

          {/* Instant Rewards Hourglass Button */}
          <button
            type="button"
            disabled={instant.remaining <= 0}
            onClick={handleInstantClick}
            title={
              instant.remaining > 0
                ? `Мгновенные награды: +${formatCash(instant.gold)} зол. и +${instant.dia} алм. (${
                    instant.nextCost === 0 ? 'Бесплатно' : `${instant.nextCost} алм.`
                  }, осталось ${instant.remaining}/${INSTANT_REWARD_MAX_DAILY})`
                : 'Дневной лимит мгновенных наград исчерпан (0/3)'
            }
            className={`min-w-[44px] relative h-12 sm:h-[52px] px-3 sm:px-3.5 rounded-full border backdrop-blur-md flex items-center gap-1.5 transition-all whitespace-nowrap shadow-lg ${
              instant.remaining > 0
                ? 'bg-[#20254a]/92 hover:bg-[#283866] border-[#f3ca72]/55 text-[#ffefc8] active:scale-95'
                : 'bg-[#1a1532]/70 border-[#b08aff]/22 text-[#7a86a0] cursor-not-allowed'
            }`}
          >
            <Hourglass className="w-4 h-4 text-[#f3ca72] shrink-0" />
            <div className="text-left leading-tight">
              <div className="text-[10px] font-bold text-[#dde5fa]">Мгнов.</div>
              <div className="text-[10px] sm:text-[11px] font-extrabold tabular-nums">
                {instant.remaining <= 0
                  ? '0/3'
                  : instant.nextCost === 0
                    ? 'Беспл.'
                    : `${instant.nextCost} 💎`}
              </div>
            </div>
            {instant.remaining > 0 && instant.nextCost === 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 border border-white text-white text-[9px] font-black flex items-center justify-center shadow">
                !
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={completedAll ? onOpenChallenges : onLaunchCampaign}
            className="min-w-[44px] flex-1 sm:flex-initial min-w-[138px] sm:min-w-[205px] h-12 sm:h-[54px] px-5 sm:px-9 rounded-full bg-gradient-to-b from-[#ffe79c] via-[#f2be4d] to-[#cc881c] hover:brightness-105 active:scale-[0.98] text-[#281503] border-2 border-[#fff4cc]/80 font-display text-xl sm:text-2xl font-extrabold tracking-wide flex items-center justify-center gap-2 shadow-[0_6px_26px_rgba(242,190,77,0.4)] transition-all whitespace-nowrap"
          >
            {completedAll ? (
              <>
                <Sparkles className="w-5 h-5" /> Испытания
              </>
            ) : (
              <>
                <Swords className="w-5 h-5" /> Старт
              </>
            )}
          </button>
        </div>
      </div>

      {/* СОВЕТ ДНЯ: смена в полночь по UTC, карточка поверх карты */}
      {tipOpen && (
        <div
          className="absolute inset-0 z-40 bg-[#0b0616]/70 backdrop-blur-sm flex items-center justify-center px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Совет дня"
          onClick={() => setTipOpen(false)}
        >
          <div
            {...tipSwipe.swipeHandlers}
            style={tipSwipe.swipeStyle}
            className="w-full max-w-[420px] rounded-3xl bg-gradient-to-b from-[#2c1550] to-[#1b0f33] border border-[#f3ca72]/45 shadow-2xl p-4 sm:p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 mb-2">
              <span className="w-9 h-9 rounded-2xl bg-[#f3ca72]/15 border border-[#f3ca72]/45 flex items-center justify-center shrink-0">
                <Lightbulb className="w-5 h-5 text-[#f3ca72]" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-[#ffe9b8]">Совет дня</div>
                <div className="text-[10px] text-[#b9a6d8]">
                  № {dailyTip.index + 1} из {dailyTip.total} · новый совет каждый день
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  SFX.play('click');
                  setTipOpen(false);
                }}
                aria-label="Закрыть совет дня"
                className="ml-auto min-w-[44px] h-11 px-3 rounded-2xl bg-[#3a2166]/80 hover:bg-[#472a7a] border border-[#b08aff]/35 text-[#e9dcff] text-xs font-bold"
              >
                Понятно
              </button>
            </div>
            <p className="text-[13px] leading-relaxed text-[#f1e9ff] m-0">{dailyTip.text}</p>
          </div>
        </div>
      )}
    </section>
  );
};
