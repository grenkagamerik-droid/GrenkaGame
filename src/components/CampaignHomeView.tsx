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
  AFK_CAP_SEC,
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
import { getDailyBonus } from '../game/dailyBonus';
import type { FactionId, GameProgress, PlayableHeroId, UnitId } from '../game/types';
import type { ActiveModal } from './GameModals';
import { useSwipeClose } from '../hooks/useSwipeClose';
import { useFocusTrap } from '../hooks/useFocusTrap';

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
  /** Ежедневный бонус входа (день 4): забрать награду дня цикла. */
  onClaimDailyBonus: () => void;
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
  onClaimDailyBonus,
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
  // Блок 2 (A1/A2/A9): focus trap + ESC для «Совета дня».
  const tipTrapRef = useFocusTrap(tipOpen, { onClose: () => setTipOpen(false) });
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
  const dailyBonus = getDailyBonus(prog, Date.now());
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
    <section className="cmp-screen relative w-full h-full min-h-0 flex-1 flex flex-col overflow-hidden bg-[var(--ink-900)] animate-screen-in">
      {/* FULL-BLEED CAMPAIGN SCENIC PANORAMA */}
      {sceneSrc ? (
        <img
          src={sceneSrc}
          alt={WORLDS[activeChapter].place}
          referrerPolicy="no-referrer"
          className={`absolute inset-0 w-full h-full object-cover ${!prog.lite ? 'animate-drift' : ''}`}
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-[var(--ink-400)] via-[var(--ink-800)] to-[var(--ink-900)]" />
      )}

      {/* ATMOSPHERIC VIGNETTE SCRIMS (LEAVE SCENERY VISIBLE IN CENTER) */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[var(--ink-900)]/82 via-[var(--ink-900)]/28 to-[var(--ink-900)]/92" />

      {/* TOP STAGE TRAIL & CHAPTER SWITCHER (UPPER PATH WITH FLAGS) */}
      <div className="cmp-top relative z-10 w-full max-w-[1160px] mx-auto pl-3.5 pr-[76px] sm:pl-6 sm:pr-[98px] lg:pl-10 lg:pr-[98px] pt-16 sm:pt-[70px] space-y-2.5 sm:space-y-3">
        {/* Compact Chapter Selector Strip */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div ref={chapterStripRef} className="chiprow flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5 min-w-0">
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
                      ? 'bg-[var(--cinnabar-2)]/20 border-[var(--brass)]/70 text-[var(--paper)] shadow-sm'
                      : unlocked
                        ? 'bg-[var(--ink-800)]/75 border-[var(--brass)]/24 text-[var(--paper)] hover:bg-[var(--ink-500)]'
                        : 'bg-[var(--ink-900)]/55 border-white/5 text-[var(--jade-6)] cursor-not-allowed'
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
                          ? 'bg-[var(--jade-mid)]/15 border-[var(--jade-2)]/40 text-[var(--jade-3)]'
                          : cleared > 0
                            ? 'bg-[var(--cinnabar-2)]/12 border-[var(--brass)]/35 text-[var(--brass-light)]'
                            : 'bg-white/5 border-[var(--brass)]/22 text-[var(--paper)]'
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
              className="min-w-[44px] h-11 px-2.5 rounded-xl bg-[var(--ink-800)]/75 hover:bg-[var(--ink-500)] border border-[var(--brass)]/35 text-[11px] sm:text-xs font-semibold text-[var(--brass-light)] flex items-center justify-center gap-1.5 backdrop-blur-sm transition-colors shrink-0"
              aria-label="Совет дня"
              title="Совет дня"
            >
              <Lightbulb className="w-4 h-4 text-[var(--brass-soft)]" />
              <span className="hidden sm:inline">Совет дня</span>
            </button>
            <button
              type="button"
              onClick={() => {
                SFX.play('click');
                onOpenModal({ type: 'story', chapterIdx: activeChapter });
              }}
              className="min-w-[44px] h-11 sm:h-11 px-2.5 rounded-xl bg-[var(--ink-800)]/75 hover:bg-[var(--ink-500)] border border-[var(--brass)]/24 text-[11px] sm:text-xs font-semibold text-[var(--paper)] flex items-center gap-1.5 backdrop-blur-sm transition-colors shrink-0"
              aria-label="История главы"
            >
              <BookOpen className="w-3.5 h-3.5 text-[var(--brass-soft)]" />
              <span className="hidden sm:inline">История главы</span>
            </button>
          </div>
        </div>

        {/* Тонкая линейка прогресса активной главы (U1: дублирует счётчик в чипе
            главы, но даёт быстрый визуальный прогресс без отдельной пилюли). */}
        <div
          className="cmp-chapter-line flex items-center gap-1 px-0.5"
          role="progressbar"
          aria-label={`Прогресс главы ${activeChapter + 1}: ${chapterClearedCount} из 4 этапов`}
          aria-valuenow={chapterClearedCount}
          aria-valuemin={0}
          aria-valuemax={4}
        >
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`h-[3px] flex-1 rounded-full transition-colors ${
                i < chapterClearedCount
                  ? 'bg-gradient-to-r from-[var(--jade-2)] to-[var(--brass-3)]'
                  : 'bg-white/12'
              }`}
            />
          ))}
          <span className="ml-1 text-[9px] font-extrabold tabular-nums text-[var(--paper-2)]">
            {chapterClearedCount}/4
          </span>
        </div>

        {/* 4-этапная тропа флагов */}
        <div className="cmp-trail cmp-trail-card relative max-w-[680px] mx-auto py-2">
          {/* Glowing dashed trail line */}
          <div className="pointer-events-none absolute left-[12%] right-[12%] top-[22px] h-[3px] rounded-full bg-gradient-to-r from-[var(--jade-2)]/50 via-[var(--cinnabar-2)]/60 to-[var(--violet)]/40" />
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
                <div key={stNum} className="cmp-col rounded-2xl flex flex-col items-center gap-1 min-w-0">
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
                        ? 'cmp-now-ring bg-gradient-to-b from-[var(--cinnabar-4)] to-[var(--cinnabar-6)] text-[var(--ink-maroon)] border-[var(--paper)] ring-4 ring-[var(--cinnabar-2)]/30 scale-105'
                        : isDone
                          ? 'bg-[var(--jade-deep-3)]/90 text-white border-[var(--jade-mist)]/70'
                          : isBoss
                            ? 'bg-[var(--ink-night)]/90 text-[var(--brass-soft)] border-[var(--violet)]/60'
                            : 'bg-[var(--ink-700)]/90 text-[var(--paper)] border-white/25'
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
                    <span className="px-1.5 py-0.5 rounded-md bg-[var(--cinnabar-2)]/20 border border-[var(--brass)]/55 text-[9px] font-extrabold uppercase tracking-wide text-[var(--brass-light)] leading-none">
                      Дальше
                    </span>
                  )}
                  <span
                    className={`cmp-stage-label px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold whitespace-nowrap max-w-full backdrop-blur-sm ${
                      !isDone && !isBoss ? 'cmp-stage-extra ' : ''
                    }${
                      isNow
                        ? 'bg-[var(--ink-900)]/90 text-[var(--brass-light)] border border-[var(--brass)]/50'
                        : 'bg-[var(--ink-900)]/65 text-[var(--paper)]'
                    }`}
                  >
                    {getStageLabel(stNum)}
                  </span>
                  <span className="flex items-center justify-center gap-1 flex-wrap max-w-full">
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
                                ? 'text-[var(--brass-soft)] fill-[var(--brass-soft)]'
                                : 'text-white/20'
                            }`}
                          />
                        ))}
                      </span>
                    );
                  })()}
                  {/* Faction preview of stage enemies with ▲/▼ vs squad */}
                  <span
                    className="cmp-stage-meta flex items-center justify-center gap-x-1 gap-y-0.5 flex-wrap max-w-full"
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
                              className="text-[8px] font-black leading-none text-[var(--cinnabar-5)]"
                              aria-label="сильнее отряда"
                            >
                              ▲
                            </span>
                          )}
                          {marker?.losesToSquad && (
                            <span
                              className="text-[8px] font-black leading-none text-[var(--jade-3)]"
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
                      <span className="text-[9px] sm:text-[10px] font-bold text-[var(--jade-3)]/90 leading-none">
                        Пройден
                      </span>
                    )
                  ) : (
                    <span
                      className={`cmp-stage-meta text-[9px] sm:text-[10px] font-extrabold tabular-nums leading-none ${
                        deltaPct >= 5
                          ? 'text-[var(--jade-3)]'
                          : deltaPct >= -15
                            ? 'text-[var(--brass-3)]'
                            : 'text-[var(--cinnabar-5)]'
                      }`}
                      title={`БМ отряда ${squadPower.toLocaleString('ru-RU')} · БМ этапа ${enemyPower.toLocaleString(
                        'ru-RU'
                      )}`}
                    >
                      {`БМ ${deltaPct > 0 ? '+' : ''}${deltaPct}%`}
                    </span>
                  )}
                  </span>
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
                    className={`min-w-[44px] min-h-[44px] px-2 rounded-xl text-[10px] font-extrabold inline-flex items-center justify-center gap-1 border transition-colors whitespace-nowrap ${
                      isStageEliteCleared(prog, stNum)
                        ? 'bg-[var(--violet-deep)]/15 border-[var(--violet)]/45 text-[var(--violet-pale)]'
                        : 'bg-[var(--ink-night)]/75 border-[var(--violet)]/55 text-[var(--brass-light)] hover:bg-[var(--ink-indigo)]/70'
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
                    className={`min-w-[44px] min-h-[44px] px-2 rounded-xl text-[10px] font-extrabold inline-flex items-center justify-center gap-1 border transition-colors whitespace-nowrap ${
                      isStageHardCleared(prog, stNum)
                        ? 'bg-[var(--brass-4)]/20 border-[var(--brass-soft)]/50 text-[var(--brass-2)]'
                        : 'bg-[var(--ink-umber)]/75 border-[var(--brass-soft)]/55 text-[var(--brass-light)] hover:bg-[var(--ink-bark)]/70'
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
                    className={`min-w-[44px] min-h-[44px] px-2 rounded-xl text-[10px] font-extrabold inline-flex items-center justify-center gap-1 border transition-colors whitespace-nowrap ${
                      isStageNightCleared(prog, stNum)
                        ? 'bg-[var(--danger)]/25 border-[var(--cinnabar-3)]/60 text-[var(--cinnabar-mist)]'
                        : 'bg-[var(--ink-wine)]/80 border-[var(--cinnabar-3)]/60 text-[var(--paper)] hover:bg-[var(--ink-crimson)]/70'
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

      {/* CENTER STAGE: скроллящаяся середина (карточка боя, отряд, награды).
          Внутренний wrapper с m-auto центрирует контент и не клипует верх
          при переполнении на низких экранах (U1). */}
      <div className="cmp-center relative z-10 w-full max-w-[1040px] mx-auto flex-1 min-h-0 flex flex-col overflow-y-auto no-scrollbar px-3.5 sm:px-6 py-1">
       <div className="cmp-center-inner my-auto w-full flex flex-col items-center gap-2.5 sm:gap-4 py-1">
        {/* Ежедневный бонус входа (день 4): виден, пока сегодня не забран. */}
        {dailyBonus.canClaim && (
          <button
            type="button"
            onClick={onClaimDailyBonus}
            className="w-full max-w-[560px] rounded-2xl border border-[var(--brass)]/40 bg-[linear-gradient(160deg,rgba(46,34,22,0.92),rgba(20,14,10,0.94))] shadow-[0_10px_26px_rgba(0,0,0,0.45)] px-3.5 py-2 flex items-center gap-2.5 text-left transition-transform active:scale-[0.99]"
            title={`Ежедневный бонус: день ${dailyBonus.day} из 7 — серия ${dailyBonus.streak}`}
          >
            <span className="w-9 h-9 rounded-xl bg-[var(--cinnabar-2)]/25 border border-[var(--brass)]/50 flex items-center justify-center shrink-0">
              <Gift className="w-[18px] h-[18px] text-[var(--brass-light)]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] font-extrabold text-[var(--brass-light)] leading-tight">
                Ежедневный бонус · день {dailyBonus.day}/7
              </span>
              <span className="block text-[10px] text-[var(--paper-2)] leading-tight tabular-nums">
                +{dailyBonus.gold.toLocaleString('ru-RU')} зол.
                {dailyBonus.diamonds > 0 ? ` · +${dailyBonus.diamonds} алмазов` : ''}
              </span>
            </span>
            <span className="text-[10px] font-extrabold uppercase tracking-wide text-[var(--cinnabar-4)] shrink-0">
              Забрать
            </span>
          </button>
        )}
        {/* Карточка «Следующий бой»: этап, БМ, совет и фракции собраны в одну
            иерархию (U1). Кнопка-заголовок открывает разведку; title-хук
            «Нажми, чтобы разведать…» для ui-audit сохранён. */}
        <div className="cmp-brief w-full max-w-[560px] rounded-2xl border border-[var(--brass)]/28 bg-[linear-gradient(160deg,rgba(34,29,46,0.92),rgba(13,11,19,0.94))] shadow-[0_14px_34px_rgba(0,0,0,0.5)] backdrop-blur-md px-3.5 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="u-eyebrow !text-[9px]">Следующий бой</span>
            {!completedAll && (
              <span
                className={`text-[10px] font-extrabold tabular-nums ${
                  powerRatio >= 1.05
                    ? 'text-[var(--jade-3)]'
                    : powerRatio >= 0.85
                      ? 'text-[var(--brass-3)]'
                      : 'text-[var(--cinnabar-5)]'
                }`}
                title={`Боевой мощь врага: ${stageEnemyPower.toLocaleString('ru-RU')}`}
              >
                БМ врага {stageEnemyPower.toLocaleString('ru-RU')}
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={completedAll}
            onClick={() => {
              if (completedAll) return;
              SFX.play('click');
              onOpenModal({ type: 'scout', stageNum: currentStageNum });
            }}
            title={completedAll ? undefined : 'Нажми, чтобы разведать состав врагов этапа'}
            className="cmp-brief-btn min-h-[44px] w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] disabled:hover:bg-white/[0.04] border border-[var(--brass)]/22 hover:border-[var(--brass)]/50 transition-colors"
          >
            <span className="font-display text-lg leading-tight sm:text-xl font-bold text-[var(--paper)]">
              {completedAll
                ? 'Все главы пройдены'
                : `${getStageLabel(prog.stage)} · ${getStageName(prog.stage)}`}
            </span>
            {!completedAll && <Eye className="w-4 h-4 text-[var(--jade-pale)] shrink-0" />}
          </button>
          <p className="cmp-brief-tip text-center text-[11px] sm:text-xs text-[var(--paper-2)] drop-shadow line-clamp-2 leading-snug">
            {completedAll ? WORLDS[WORLDS.length - 1].epilogue : getStageTip(prog.stage)}
          </p>
          {!completedAll && (
            <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 pt-1">
              {!hasFactionClash ? (
                <span
                  className="px-2 py-0.5 rounded-full bg-white/8 border border-[var(--brass)]/24 text-[var(--paper-2)] text-[10px] sm:text-[11px] font-semibold whitespace-nowrap"
                  title="Нет активных контр-пар: фракции отряда и врагов нейтральны друг к другу"
                >
                  Фракции: нейтрально
                </span>
              ) : (
                <>
                  {currentMatchup.advHeroCount > 0 && (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--jade-mid)]/15 border border-[var(--jade-2)]/40 text-[var(--jade-mist)] text-[10px] sm:text-[11px] font-bold whitespace-nowrap tabular-nums"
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
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--danger)]/15 border border-[var(--cinnabar-3)]/40 text-[var(--cinnabar-pale)] text-[10px] sm:text-[11px] font-bold whitespace-nowrap tabular-nums"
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
          <div className="cmp-squad flex items-end justify-center gap-2 sm:gap-4 flex-wrap">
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
                      background: `linear-gradient(145deg, ${h.accent}, #1a0f11 65%, #e9b45f)`,
                    }}
                  >
                    <span
                      className="pointer-events-none absolute inset-[2px] flex items-center justify-center rounded-[14px] bg-[var(--ink-800)] text-2xl leading-none"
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
                      className={`relative rounded-[14px] object-cover object-top bg-[var(--ink-800)] ${
                        activeSquadIds.length <= 3
                          ? 'w-16 h-16 sm:w-20 sm:h-20'
                          : 'w-13 h-13 sm:w-16 sm:h-16'
                      }`}
                    />
                    {canUp && (
                      <span className="absolute -top-1.5 -right-1.5 w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-[var(--jade-mid)] border border-[var(--ink-900)] text-white text-[10px] font-black flex items-center justify-center shadow">
                        ↑
                      </span>
                    )}
                    <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[var(--ink-900)]/95 border border-[var(--brass)]/50 text-[9px] sm:text-[10px] font-extrabold text-[var(--paper)] tabular-nums whitespace-nowrap shadow">
                      Ур.{effLvl}
                    </span>
                  </div>
                  <span className="mt-2.5 text-[10px] sm:text-xs font-bold text-[var(--paper)] drop-shadow truncate max-w-[68px]">
                    {h.name}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Единая полоса наград (U1): AFK-сундук, сундук главы и мгновенная
              награда собраны в один слой вместо трёх конкурирующих пилюль. */}
          <div className="cmp-rewards relative w-full max-w-[560px] rounded-2xl border border-[var(--brass)]/26 bg-[var(--ink-800)]/88 backdrop-blur-md shadow-[0_12px_28px_rgba(0,0,0,0.45)] px-1.5 py-1.5 flex items-stretch gap-1">
            {afkBurst && (
              <div
                key={afkBurst.seq}
                className="pointer-events-none absolute -top-9 left-1/3 z-30 flex items-center gap-2 px-3.5 py-1 rounded-full bg-[var(--ink-500)] border border-[var(--brass)] text-xs font-bold text-[var(--brass-light)] shadow-xl whitespace-nowrap animate-float-rise"
              >
                <span>+{formatCash(afkBurst.gold)} зол.</span>
                {afkBurst.dia > 0 && <span className="text-[var(--jade-7)]">+{afkBurst.dia} алм.</span>}
              </div>
            )}

            <button
              type="button"
              onClick={handleChestClick}
              className="min-w-0 flex-1 min-h-[52px] group relative flex items-center gap-2.5 px-2 py-1.5 rounded-xl text-left hover:bg-white/[0.05] transition-colors active:scale-[0.99]"
              title={
                afk.sec >= AFK_CAP_SEC
                  ? 'Нажми, чтобы забрать накопленную AFK-добычу · кап 12 ч'
                  : 'Нажми, чтобы забрать накопленную AFK-добычу · копится до 12 ч'
              }
            >
              <span className="relative w-10 h-10 shrink-0 rounded-2xl bg-gradient-to-b from-[var(--cinnabar-4)] via-[var(--cinnabar-2)] to-[var(--cinnabar-6)] text-[var(--ink-maroon)] flex items-center justify-center shadow-inner group-hover:scale-105 transition-transform">
                <Gift className="w-5 h-5" />
                {afk.gold > 0 && (
                  <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-[var(--danger)] border border-[var(--paper)] animate-pulse" />
                )}
              </span>
              <span className="min-w-0 leading-tight">
                <span className="flex items-center gap-1.5 text-[10px] font-bold text-[var(--brass-soft)]">
                  <span className="whitespace-nowrap">{afk.gold > 0 ? 'Сундук' : 'Добыча'}</span>
                  <span className="shrink-0 text-[var(--paper-2)] font-semibold tabular-nums">{afkMinStr}</span>
                </span>
                <span className="mt-0.5 flex items-center gap-2.5 text-[13px] font-extrabold text-white tabular-nums">
                  <span className="inline-flex items-center gap-1 min-w-0">
                    <Coins className="w-3.5 h-3.5 shrink-0 text-[var(--brass-soft)]" />
                    <span className="truncate">{formatCash(afk.gold)}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 min-w-0 text-[var(--jade-7)]">
                    <Gem className="w-3.5 h-3.5 shrink-0 text-[var(--jade-pale)]" />
                    <span className="truncate">{formatCash(afk.dia)}</span>
                  </span>
                </span>
              </span>
            </button>

            <span className="w-px self-stretch my-1 bg-[var(--brass)]/18" aria-hidden />

            {/* Сундук главы: компактный тайл; полные условия и награды — в title. */}
            {chapterChestReady ? (
              <button
                type="button"
                onClick={() => onClaimChapterChest(activeChapter)}
                title="Сундук главы: 4/4 этапов и 4/4 чистых элит"
                aria-label={`Забрать сундук главы: +${CHAPTER_CHEST_DIAMONDS} алмазов и +${CHAPTER_CHEST_SCROLLS} свитков`}
                className="cmp-reward-tile relative w-[54px] shrink-0 min-h-[52px] rounded-xl btn-gold flex flex-col items-center justify-center gap-0.5 px-1 animate-pulse"
              >
                <Gem className="w-4 h-4" />
                <span className="text-[9px] font-extrabold tabular-nums leading-none">
                  +{CHAPTER_CHEST_DIAMONDS}
                </span>
                <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[var(--danger)] border border-white text-white text-[9px] font-black flex items-center justify-center">
                  !
                </span>
              </button>
            ) : chapterChestClaimed ? (
              <span
                className="cmp-reward-tile w-[54px] shrink-0 min-h-[52px] rounded-xl bg-[var(--jade-mid)]/12 border border-[var(--jade-2)]/30 text-[var(--jade-3)] flex flex-col items-center justify-center gap-0.5 px-1"
                title="Награда главы получена"
              >
                <Gem className="w-4 h-4" />
                <span className="text-[9px] font-extrabold leading-none">✓</span>
              </span>
            ) : (
              <span
                className="cmp-reward-tile w-[54px] shrink-0 min-h-[52px] rounded-xl bg-white/[0.04] border border-[var(--violet)]/30 text-[var(--paper)] flex flex-col items-center justify-center gap-0.5 px-1"
                title={`Сундук главы: +${CHAPTER_CHEST_DIAMONDS} алм., +${CHAPTER_CHEST_SCROLLS} свит. ${
                  remainingInChapter > 0
                    ? `Осталось этапов: ${remainingInChapter}`
                    : `Чистых элит: ${chapterElites}/4`
                }`}
              >
                <Gem className="w-4 h-4 text-[var(--violet-pale)]" />
                <span className="text-[9px] font-extrabold tabular-nums leading-none text-[var(--paper-2)]">
                  {remainingInChapter > 0 ? `ост.${remainingInChapter}` : `элит${chapterElites}/4`}
                </span>
              </span>
            )}

            <span className="w-px self-stretch my-1 bg-[var(--brass)]/18" aria-hidden />

            {/* Мгновенная награда (переехала из нижнего бара — U1). */}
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
              aria-label={
                instant.remaining > 0
                  ? `Мгновенная награда: ${instant.nextCost === 0 ? 'бесплатно' : `${instant.nextCost} алмазов`}, осталось ${instant.remaining} из ${INSTANT_REWARD_MAX_DAILY}`
                  : 'Мгновенные награды: дневной лимит исчерпан'
              }
              className={`cmp-reward-tile relative w-[54px] shrink-0 min-h-[52px] rounded-xl border flex flex-col items-center justify-center gap-0.5 px-1 transition-all ${
                instant.remaining > 0
                  ? 'bg-[var(--ink-500)]/80 hover:bg-[var(--ink-400)] border-[var(--brass)]/45 text-[var(--paper)] active:scale-95'
                  : 'bg-[var(--ink-900)]/60 border-[var(--brass)]/18 text-[var(--muted)] cursor-not-allowed'
              }`}
            >
              <Hourglass className="w-4 h-4 text-[var(--brass-soft)]" />
              <span className="text-[9px] font-extrabold tabular-nums leading-none">
                {instant.remaining <= 0
                  ? '0/3'
                  : instant.nextCost === 0
                    ? 'Беспл.'
                    : `${instant.nextCost}💎`}
              </span>
              {/* U7/L3: дневной лимит мгновенных наград виден на самой кнопке */}
              {instant.remaining > 0 && instant.nextCost === 0 && (
                <span className="text-[8px] font-bold tabular-nums leading-none text-[var(--paper-2)]">
                  {instant.remaining}/{INSTANT_REWARD_MAX_DAILY}
                </span>
              )}
              {instant.remaining > 0 && instant.nextCost === 0 && (
                <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[var(--danger)] border border-white text-white text-[9px] font-black flex items-center justify-center">
                  !
                </span>
              )}
            </button>
          </div>
        </div>
       </div>
      </div>

      {/* Нижняя панель действий (U1): футер вне скроллящейся середины,
          единственный primary-CTA «Старт»; мгновенная награда переехала в
          полосу наград выше. Кнопка «Строй» сохраняет текст для скриптов. */}
      <div className="cmp-footer relative z-20 shrink-0 px-3.5 sm:px-6 lg:px-8 pt-2 pb-2 sm:pb-4 bg-gradient-to-t from-[var(--ink-950)] via-[var(--ink-950)]/92 to-transparent">
        <div className="w-full max-w-[1160px] mx-auto flex flex-col gap-2">
          <div className="flex justify-center min-w-0">
            <div className="max-w-full px-3 py-1.5 rounded-2xl bg-[var(--ink-800)]/82 border border-[var(--brass)]/22 backdrop-blur-md text-[11px] sm:text-xs text-[var(--paper)] flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5">
              <span className="text-[var(--brass-soft)] font-semibold">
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

          <div className="flex items-stretch gap-2">
            <button
              type="button"
              onClick={onOpenSquadBoard}
              className="min-w-[44px] h-[52px] px-3.5 sm:px-4 rounded-2xl bg-[var(--ink-500)]/90 hover:bg-[var(--ink-400)] border border-[var(--jade-soft)]/35 text-[var(--paper)] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 backdrop-blur-md transition-colors whitespace-nowrap shadow-lg"
            >
              <Shield className="w-4 h-4 text-[var(--brass-soft)]" />
              <span>Строй · {prog.format} гер.</span>
            </button>

            <button
              type="button"
              onClick={completedAll ? onOpenChallenges : onLaunchCampaign}
              className="flex-1 min-w-0 h-[52px] sm:h-[54px] px-5 sm:px-9 rounded-2xl bg-gradient-to-b from-[var(--cinnabar-4)] via-[var(--cinnabar-2)] to-[var(--cinnabar-6)] hover:brightness-105 active:scale-[0.98] text-[var(--ink-maroon)] border-2 border-[var(--paper)]/80 font-display text-xl sm:text-2xl font-extrabold tracking-wide flex items-center justify-center gap-2 shadow-[0_6px_26px_rgba(255,90,60,0.4)] transition-all whitespace-nowrap"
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
      </div>

      {/* СОВЕТ ДНЯ: смена в полночь по UTC, карточка поверх карты */}
      {tipOpen && (
        <div
          ref={tipTrapRef}
          className="fixed inset-0 z-[80] bg-[var(--ink-950)]/70 backdrop-blur-sm flex items-center justify-center px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Совет дня"
          onClick={() => setTipOpen(false)}
        >
          <div
            {...tipSwipe.swipeHandlers}
            style={tipSwipe.swipeStyle}
            className="w-full max-w-[420px] rounded-3xl bg-gradient-to-b from-[var(--ink-700)] to-[var(--ink-900)] border border-[var(--brass)]/45 shadow-2xl p-4 sm:p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 mb-2">
              <span className="w-9 h-9 rounded-2xl bg-[var(--cinnabar-2)]/15 border border-[var(--brass)]/45 flex items-center justify-center shrink-0">
                <Lightbulb className="w-5 h-5 text-[var(--brass-soft)]" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-[var(--brass-light)]">Совет дня</div>
                <div className="text-[10px] text-[var(--paper-2)]">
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
                className="ml-auto min-w-[44px] h-11 px-3 rounded-2xl bg-[var(--ink-500)]/80 hover:bg-[var(--ink-400)] border border-[var(--brass)]/35 text-[var(--paper)] text-xs font-bold"
              >
                Понятно
              </button>
            </div>
            <p className="text-[13px] leading-relaxed text-[var(--paper)] m-0">{dailyTip.text}</p>
          </div>
        </div>
      )}
    </section>
  );
};
