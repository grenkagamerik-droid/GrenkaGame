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
  Play,
  ScrollText,
  Shield,
  Skull,
  Sparkles,
  Star,
  Swords,
} from 'lucide-react';
import { ArtStore } from '../game/art';
import { CineScene } from './CineScene';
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

  // Киноплёнка глав: активный кадр доскролливаем в видимую часть (место под док справа).
  const chapterStripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = chapterStripRef.current;
    if (!box) return;
    const el = box.querySelector<HTMLElement>('[data-chapter-active="true"]');
    if (!el) return;
    const br = box.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    if (er.right > br.right - 72) box.scrollLeft += er.right - br.right + 72 + 6;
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

  // Сцена-постер: для дракона (гл. 6) кадрируем правее, чтобы в кадр попали
  // герб-флаг и город, а не только морда; для остальных — центр.
  const scenePosition =
    activeChapter >= 5 ? '70% 30%' : activeChapter === 3 ? '50% 42%' : 'center 34%';

  // Лента этапов главы: статусы, фракции, звёзды, БМ.
  const stageReel = [0, 1, 2, 3].map((i) => {
    const stNum = chapterStartStage + i;
    const card = stageCards[i];
    return {
      stNum,
      enemyFactions: card.enemyFactions,
      stageMatchup: card.stageMatchup,
      enemyPower: card.enemyPower,
      isDone: stNum < prog.stage,
      isNow: stNum === prog.stage,
      isBoss: stNum % 4 === 0,
      deltaPct: card.enemyPower > 0 ? Math.round((squadPower / card.enemyPower - 1) * 100) : 0,
    };
  });

  // Дополнительные сложности пройденных этапов — отдельная «лента бонусов»
  // под киноплёнкой, чтобы не растягивать кадры этапов.
  type ExtraDifficulty = {
    key: string;
    kind: 'elite' | 'hard' | 'night';
    stNum: number;
    label: string;
    cleared: boolean;
  };
  const extras: ExtraDifficulty[] = [];
  for (const st of stageReel) {
    if (!st.isDone) continue;
    const label = getStageLabel(st.stNum);
    if (isStageEliteUnlocked(prog, st.stNum)) {
      extras.push({
        key: `elite-${st.stNum}`,
        kind: 'elite',
        stNum: st.stNum,
        label,
        cleared: isStageEliteCleared(prog, st.stNum),
      });
    }
    if (isStageHardUnlocked(prog, st.stNum)) {
      extras.push({
        key: `hard-${st.stNum}`,
        kind: 'hard',
        stNum: st.stNum,
        label,
        cleared: isStageHardCleared(prog, st.stNum),
      });
    }
    if (isStageHardCleared(prog, st.stNum) && isStageNightUnlocked(prog, st.stNum)) {
      extras.push({
        key: `night-${st.stNum}`,
        kind: 'night',
        stNum: st.stNum,
        label,
        cleared: isStageNightCleared(prog, st.stNum),
      });
    }
  }

  return (
    <section className="cmp-screen prem-screen relative w-full h-full min-h-0 flex-1 flex flex-col overflow-hidden bg-[var(--ink-900)] animate-screen-in">
      {/* День 5, «Кинематограф»: ПРЕМЬЕРА БОЯ.
          Композиция-постер: полноэкранная сцена → гигантский заголовок
          следующего боя → герои в полный рост на сцене → киноплёнка этапов →
          плавающий пульт наград и круглая кнопка «Старт». */}
      <CineScene
        src={sceneSrc}
        alt={WORLDS[activeChapter].place}
        position={scenePosition}
        imgClassName={!prog.lite ? 'animate-drift prem-scene-img' : 'prem-scene-img'}
      />
      <div className="cine-grain pointer-events-none absolute inset-0 z-[2]" aria-hidden />

      {/* КИНОПЛЁНКА ГЛАВ: кадры глав под HUD (справа место под док) */}
      <div className="prem-chapters relative z-20 w-full shrink-0 pt-[66px]">
        <div ref={chapterStripRef} className="prem-chapters-rail flex items-center gap-1.5 overflow-x-auto no-scrollbar pl-3 pr-[72px]">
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
                aria-label={`Глава ${idx + 1} · ${w.place}: пройдено ${cleared}/4`}
                className={`prem-chapter relative shrink-0 rounded-[10px] flex flex-col items-center justify-center gap-1 border transition-all ${
                  active ? 'is-active' : unlocked ? 'is-unlocked' : 'is-locked'
                }`}
              >
                <span className="prem-chapter-label font-display text-[13px] font-bold leading-none tabular-nums">
                  Гл.{idx + 1}
                </span>
                <span className="flex items-center gap-[3px] leading-none" aria-hidden>
                  {[0, 1, 2, 3].map((si) => (
                    <span
                      key={si}
                      className={`w-[6px] h-[3px] rounded-full ${
                        si < cleared
                          ? active
                            ? 'bg-[var(--ink-maroon)]'
                            : 'bg-[var(--jade-3)]'
                          : active
                            ? 'bg-[var(--ink-maroon)]/25'
                            : 'bg-white/20'
                      }`}
                    />
                  ))}
                </span>
                {done && (
                  <span
                    className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[var(--jade-mid)] text-white border border-[#08070d] flex items-center justify-center"
                    aria-hidden
                  >
                    <Check className="w-2 h-2 stroke-[3]" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ПОСТЕР: глава + гигантский заголовок следующего боя + синопсис */}
      <div className="prem-head relative z-20 w-full shrink-0 pl-4 pr-[66px] mt-1.5">
        <div className="flex items-center gap-2">
          <span
            className="h-1.5 w-1.5 rounded-full bg-[var(--cinnabar-4)] shadow-[0_0_10px_2px_rgba(255,90,60,0.75)]"
            aria-hidden
          />
          <span className="prem-kicker">
            Глава {String(activeChapter + 1).padStart(2, '0')} · {WORLDS[activeChapter].place}
          </span>
          <div className="prem-tools ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                SFX.play('click');
                setTipOpen(true);
              }}
              className="prem-tool"
              aria-label="Совет дня"
              title="Совет дня"
            >
              <Lightbulb className="w-[17px] h-[17px]" />
            </button>
            <button
              type="button"
              onClick={() => {
                SFX.play('click');
                onOpenModal({ type: 'story', chapterIdx: activeChapter });
              }}
              className="prem-tool"
              aria-label="История главы"
              title="История главы"
            >
              <BookOpen className="w-[16px] h-[16px]" />
            </button>
          </div>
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
          className="prem-bill group block w-full text-left disabled:cursor-default"
        >
          <span className="prem-bill-kicker">
            <span>{completedAll ? 'Эпилог' : 'Следующий бой'}</span>
            {!completedAll && (
              <span className="prem-bill-num">{getStageLabel(prog.stage)}</span>
            )}
            {completedAll && (
              <span className="prem-bill-num">
                {MAX_CAMPAIGN_CHAPTERS}/{MAX_CAMPAIGN_CHAPTERS}
              </span>
            )}
            <span
              className="prem-bill-progress tabular-nums"
              aria-label={`Прогресс главы ${activeChapter + 1}: ${chapterClearedCount} из 4 этапов`}
            >
              Этапов {chapterClearedCount}/4
            </span>
          </span>
          <span className="prem-bill-row">
            <span className="prem-bill-title cine-title">
              {completedAll ? 'Все главы пройдены' : getStageName(prog.stage)}
            </span>
            {!completedAll && (
              <span className="prem-bill-eye" aria-hidden>
                <Eye className="w-[18px] h-[18px]" />
              </span>
            )}
          </span>
        </button>

        <p className="prem-tip">
          {completedAll ? WORLDS[WORLDS.length - 1].epilogue : getStageTip(prog.stage)}
        </p>

        <div className="prem-chips flex flex-wrap items-center gap-1.5">
          {!completedAll && (
            <span
              className={`px-2.5 py-1 rounded-full prem-chip text-[10px] font-extrabold tabular-nums ${
                powerRatio >= 1.05
                  ? 'text-[var(--jade-3)]'
                  : powerRatio >= 0.85
                    ? 'text-[var(--brass-3)]'
                    : 'text-[var(--cinnabar-5)]'
              }`}
              title={`Боевая мощь врага: ${stageEnemyPower.toLocaleString('ru-RU')}`}
            >
              БМ врага {stageEnemyPower.toLocaleString('ru-RU')}
            </span>
          )}
          {!completedAll && !hasFactionClash && (
            <span
              className="px-2.5 py-1 rounded-full prem-chip text-[10px] font-semibold text-[var(--paper-2)] whitespace-nowrap"
              title="Нет активных контр-пар: фракции отряда и врагов нейтральны друг к другу"
            >
              Фракции: нейтрально
            </span>
          )}
          {!completedAll && hasFactionClash && (
            <>
              {currentMatchup.advHeroCount > 0 && (
                <span
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--jade-mid)]/20 border border-[var(--jade-2)]/45 text-[var(--jade-mist)] text-[10px] font-bold whitespace-nowrap tabular-nums"
                  title={advTooltip}
                >
                  <span aria-hidden>▲</span>
                  <span>{currentMatchup.advHeroCount} преимущество</span>
                </span>
              )}
              {currentMatchup.vulnEnemyCount > 0 && (
                <span
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--danger)]/20 border border-[var(--cinnabar-3)]/45 text-[var(--cinnabar-pale)] text-[10px] font-bold whitespace-nowrap tabular-nums"
                  title={vulnTooltip}
                >
                  <span aria-hidden>▼</span>
                  <span>{currentMatchup.vulnEnemyCount} уязвимость</span>
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {/* СЦЕНА: герои в полный рост на фоне номера-плаката */}
      <div className="prem-stage relative z-20 flex-1 min-h-[100px] w-full flex flex-col justify-end">
        {/* Гигантский номер главы — фон-плакат за составом */}
        <div
          className="prem-bignum pointer-events-none absolute z-0 select-none"
          data-n={String(activeChapter + 1).padStart(2, '0')}
          aria-hidden
        />
        <div className="prem-stage-light pointer-events-none absolute z-0" aria-hidden />
        <div className="prem-billing">
          <span>{activeSynergies.length > 0 ? activeSynergies.map((f) => FACTIONS[f].name).join(' · ') : theme.accentLabel}</span>
          <span className="prem-billing-dot" aria-hidden>·</span>
          <span>Связок: {activeComboCount}</span>
          <span className="prem-billing-dot" aria-hidden>·</span>
          <span>{activeSpell.name}</span>
        </div>
        <div
          className="prem-cast"
          data-count={activeSquadIds.length}
        >
          {activeSquadIds.map((id, idx) => {
            const own = prog.owned[id];
            const h = HERO_DB[id] ?? HERO_DB.bramor;
            const effLvl = getEffectiveHeroLevel(prog, id);
            const canUp = prog.gold >= (own?.level ?? 1) * 180;
            const centerIdx = Math.floor(activeSquadIds.length / 2);
            const dist = Math.abs(idx - centerIdx);
            return (
              <button
                key={id}
                type="button"
                onClick={() => onOpenHeroDetail(id)}
                aria-label={`${h.name}, уровень ${effLvl}`}
                title={`${h.name} · Ур.${effLvl} · Нажми, чтобы открыть карточку`}
                className={`prem-actor prem-actor-d${dist} group relative shrink-0`}
              >
                {canUp && (
                  <span className="prem-actor-up" aria-hidden>
                    ↑
                  </span>
                )}
                <img
                  src={ArtStore.getSpriteSrc(id)}
                  alt={h.name}
                  referrerPolicy="no-referrer"
                  draggable={false}
                  onError={(e) => {
                    const el = e.currentTarget;
                    if (el.dataset.fallback === '1') {
                      el.style.visibility = 'hidden';
                      return;
                    }
                    el.dataset.fallback = '1';
                    el.src = ArtStore.getPortraitSrc(id);
                    el.classList.add('prem-actor-portrait');
                  }}
                  className="prem-actor-img"
                />
                <span className="prem-actor-tag">
                  <span className="prem-actor-name">{h.name}</span>
                  <span className="prem-actor-lvl">Ур.{effLvl}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* КИНОПЛЁНКА ЭТАПОВ: 4 кадра главы + лента доп. сложностей */}
      <div className="prem-reel relative z-20 w-full shrink-0 px-2.5 pb-1">
        <div className="prem-film">
          <div className="relative grid grid-cols-4 gap-1.5">
            {stageReel.map((st) => {
              const {
                stNum,
                enemyFactions,
                stageMatchup,
                enemyPower,
                isDone,
                isNow,
                isBoss,
                deltaPct,
              } = st;
              const isNext = isNow && !completedAll;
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
              const stStars = prog.battleStars?.[`campaign:${stNum}`] ?? 0;
              return (
                <button
                  key={stNum}
                  type="button"
                  onClick={() => {
                    SFX.play('click');
                    onOpenModal({ type: 'scout', stageNum: stNum });
                  }}
                  title={`${getStageLabel(stNum)} · ${getStageName(stNum)} · БМ ${enemyPower.toLocaleString(
                    'ru-RU'
                  )} (отряд ${squadPower.toLocaleString('ru-RU')})`}
                  className={`prem-frame group flex flex-col justify-between gap-1 min-w-0 text-left ${
                    isNow
                      ? 'is-now cmp-now-ring'
                      : isDone
                        ? 'is-done'
                        : isBoss
                          ? 'is-boss'
                          : ''
                  }`}
                >
                  <span className="flex items-center justify-between gap-1">
                    <span className="prem-frame-num font-display text-[15px] font-bold leading-none tabular-nums">
                      {getStageLabel(stNum)}
                    </span>
                    {isDone ? (
                      <span className="prem-frame-ico text-[var(--jade-3)]" aria-hidden>
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </span>
                    ) : isBoss ? (
                      <span className="prem-frame-ico text-[var(--brass-light)]" aria-hidden>
                        <Crown className="w-3.5 h-3.5" />
                      </span>
                    ) : isNext ? (
                      <span className="prem-frame-ico text-[var(--ink-maroon)] prem-frame-ico-play" aria-hidden>
                        <Swords className="w-3 h-3" />
                      </span>
                    ) : (
                      <span className="prem-frame-ico text-white/35" aria-hidden>
                        <Eye className="w-3 h-3" />
                      </span>
                    )}
                  </span>

                  <span className="flex items-center justify-between gap-1 min-w-0">
                    <span
                      className="prem-frame-dots inline-flex items-center gap-0.5"
                      title={`Враги: ${enemyFactionsTitle || 'без фракций'}`}
                    >
                      {enemyFactions.map((f) => {
                        const marker = stageMatchup.markers[f];
                        return (
                          <span key={f} className="inline-flex items-center gap-0.5">
                            <span
                              className="w-1.5 h-1.5 rounded-full border border-white/30"
                              style={{ backgroundColor: FACTIONS[f].color }}
                            />
                            {marker?.beatsSquad && (
                              <span
                                className="text-[7px] font-black leading-none text-[var(--cinnabar-5)]"
                                aria-label="сильнее отряда"
                              >
                                ▲
                              </span>
                            )}
                            {marker?.losesToSquad && (
                              <span
                                className="text-[7px] font-black leading-none text-[var(--jade-3)]"
                                aria-label="слабее отряда"
                              >
                                ▼
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </span>
                    {stStars > 0 && (
                      <span
                        className="inline-flex items-center gap-0.5 leading-none"
                        aria-label={`Звёзды этапа: ${stStars} из 3`}
                      >
                        {[0, 1, 2].map((si) => (
                          <Star
                            key={si}
                            className={`w-2.5 h-2.5 ${
                              si < stStars
                                ? 'text-[var(--brass-soft)] fill-[var(--brass-soft)]'
                                : 'text-white/20'
                            }`}
                          />
                        ))}
                      </span>
                    )}
                  </span>

                  <span className="flex items-center justify-between gap-1 min-w-0">
                    {isDone ? (
                      <span className="prem-frame-status text-[var(--jade-3)]">Пройден</span>
                    ) : isNow ? (
                      <span className="prem-frame-status text-[var(--brass-light)]">
                        Дальше
                      </span>
                    ) : (
                      <span
                        className={`prem-frame-status tabular-nums ${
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
                        БМ {deltaPct > 0 ? '+' : ''}
                        {deltaPct}%
                      </span>
                    )}
                    {isDone && isStageEliteUnlocked(prog, stNum) && (
                      <span className="text-[8px] font-extrabold leading-none text-[var(--violet-pale)]">
                        Э {isStageEliteCleared(prog, stNum) ? '✓' : '·'}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {extras.length > 0 && (
          <div className="prem-extras flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1.5">
            {extras.map((ex) => {
              const isElite = ex.kind === 'elite';
              const isHard = ex.kind === 'hard';
              const aria = isElite
                ? `Элитный этап ${ex.label}`
                : isHard
                  ? `Героическая сложность ${ex.label}`
                  : `Кошмарная сложность ${ex.label}`;
              const title = isElite
                ? `Элита ${ex.label} · враги ${getStageEliteLevel(ex.stNum)} ур.${
                    ex.cleared ? ' · пройден' : ' · награда за первое прохождение'
                  }`
                : isHard
                  ? `${CAMPAIGN_DIFFICULTY_NAME.hard} ${ex.label} · враги ×1.25${
                      ex.cleared ? ' · пройдена' : ''
                    }`
                  : `${CAMPAIGN_DIFFICULTY_NAME.night} ${ex.label} · враги ×1.5${
                      ex.cleared ? ' · пройдена' : ''
                    }`;
              const tone = isElite
                ? 'border-[var(--violet)]/55 text-[var(--violet-pale)]'
                : isHard
                  ? 'border-[var(--brass-soft)]/55 text-[var(--brass-light)]'
                  : 'border-[var(--cinnabar-3)]/60 text-[var(--cinnabar-mist)]';
              return (
                <button
                  key={ex.key}
                  type="button"
                  aria-label={aria}
                  title={title}
                  onClick={() => {
                    SFX.play('click');
                    if (isElite) onOpenElitePrep(ex.stNum);
                    else if (isHard) onOpenDifficultyPrep(ex.stNum, 'hard');
                    else onOpenDifficultyPrep(ex.stNum, 'night');
                  }}
                  className={`prem-extra shrink-0 inline-flex items-center gap-1 px-2.5 rounded-full text-[10px] font-extrabold whitespace-nowrap border bg-[var(--ink-950)]/70 backdrop-blur ${tone} ${
                    ex.cleared ? 'opacity-70' : ''
                  }`}
                >
                  {isHard ? (
                    <Shield className="w-3 h-3 shrink-0" />
                  ) : (
                    <Skull className="w-3 h-3 shrink-0" />
                  )}
                  {isElite ? 'Элита' : isHard ? 'Геро' : 'Кошмар'} {ex.label}
                  {ex.cleared ? ' ✓' : ''}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ПУЛЬТ ПРЕМЬЕРЫ: награды слева, «Строй» и большая круглая «Старт» справа */}
      <div className="prem-bar relative z-30 w-full shrink-0 px-3 pt-1.5 pb-2.5">
        {afkBurst && (
          <div
            key={afkBurst.seq}
            className="pointer-events-none absolute left-3 bottom-[64px] z-30 flex items-center gap-2 px-3.5 py-1 rounded-full bg-[var(--ink-500)] border border-[var(--brass)] text-xs font-bold text-[var(--brass-light)] shadow-xl whitespace-nowrap animate-float-rise"
          >
            <span>+{formatCash(afkBurst.gold)} зол.</span>
            {afkBurst.dia > 0 && <span className="text-[var(--jade-7)]">+{afkBurst.dia} алм.</span>}
          </div>
        )}
        <div className="flex items-end justify-between gap-2">
          {/* НАГРАДЫ: медальоны */}
          <div className="prem-rewards flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={handleChestClick}
              title={
                afk.sec >= AFK_CAP_SEC
                  ? 'Нажми, чтобы забрать накопленную AFK-добычу · кап 12 ч'
                  : 'Нажми, чтобы забрать накопленную AFK-добычу · копится до 12 ч'
              }
              aria-label={`AFK-сундук: ${formatCash(afk.gold)} золота, ${formatCash(afk.dia)} алмазов`}
              className="prem-medal relative"
            >
              <span className="relative inline-flex items-center justify-center">
                <Gift className="w-[15px] h-[15px] text-[var(--brass-light)]" />
                {afk.gold > 0 && (
                  <span className="absolute -top-1 -right-1.5 w-1.5 h-1.5 rounded-full bg-[var(--danger)] shadow" />
                )}
              </span>
              <span className="prem-medal-txt tabular-nums">{afkMinStr}</span>
            </button>

            {dailyBonus.canClaim && (
              <button
                type="button"
                onClick={onClaimDailyBonus}
                title={`Ежедневный бонус: день ${dailyBonus.day} из 7 — серия ${dailyBonus.streak}`}
                aria-label={`Забрать ежедневный бонус: день ${dailyBonus.day} из 7`}
                className="prem-medal prem-medal-hot relative"
              >
                <Sparkles className="w-[15px] h-[15px] text-[var(--brass-light)]" />
                <span className="prem-medal-txt tabular-nums">{dailyBonus.day}/7</span>
                <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[var(--danger)] border border-white text-white text-[8px] font-black flex items-center justify-center">
                  !
                </span>
              </button>
            )}

            {chapterChestReady ? (
              <button
                type="button"
                onClick={() => onClaimChapterChest(activeChapter)}
                title="Сундук главы: 4/4 этапов и 4/4 чистых элит"
                aria-label={`Забрать сундук главы: +${CHAPTER_CHEST_DIAMONDS} алмазов и +${CHAPTER_CHEST_SCROLLS} свитков`}
                className="prem-medal prem-medal-gold relative animate-pulse"
              >
                <Gem className="w-[15px] h-[15px]" />
                <span className="prem-medal-txt tabular-nums">+{CHAPTER_CHEST_DIAMONDS}</span>
                <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[var(--danger)] border border-white text-white text-[9px] font-black flex items-center justify-center">
                  !
                </span>
              </button>
            ) : chapterChestClaimed ? (
              <span
                className="prem-medal prem-medal-claimed"
                title="Награда главы получена"
                aria-label="Награда главы получена"
              >
                <Gem className="w-[15px] h-[15px]" />
                <span className="prem-medal-txt">✓</span>
              </span>
            ) : (
              <span
                className="prem-medal"
                title={`Сундук главы: +${CHAPTER_CHEST_DIAMONDS} алм., +${CHAPTER_CHEST_SCROLLS} свит. ${
                  remainingInChapter > 0
                    ? `Осталось этапов: ${remainingInChapter}`
                    : `Чистых элит: ${chapterElites}/4`
                }`}
                aria-label={`Сундук главы: ${
                  remainingInChapter > 0
                    ? `осталось этапов: ${remainingInChapter}`
                    : `чистых элит: ${chapterElites} из 4`
                }`}
              >
                <Gem className="w-[15px] h-[15px] text-[var(--violet-pale)]" />
                <span className="prem-medal-txt tabular-nums">
                  {remainingInChapter > 0 ? `-${remainingInChapter}` : `${chapterElites}/4`}
                </span>
              </span>
            )}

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
              className={`prem-medal relative ${
                instant.remaining > 0 ? '' : 'opacity-45 cursor-not-allowed'
              }`}
            >
              <Hourglass className="w-[15px] h-[15px] text-[var(--brass-soft)]" />
              <span className="prem-medal-txt tabular-nums">
                {instant.remaining <= 0
                  ? '0/3'
                  : instant.nextCost === 0
                    ? `${instant.remaining}/3`
                    : `${instant.nextCost}💎`}
              </span>
              {instant.remaining > 0 && instant.nextCost === 0 && (
                <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[var(--danger)] border border-white text-white text-[9px] font-black flex items-center justify-center">
                  !
                </span>
              )}
            </button>
          </div>

          {/* ДЕЙСТВИЯ: Строй + круглая кнопка Старт (проигрыватель) */}
          <div className="prem-actions flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenSquadBoard}
              title={`Составы отряда: формат ${prog.format} героя и пресеты`}
              className="prem-build"
            >
              <Shield className="w-4 h-4 text-[var(--brass-light)]" />
              <span>Строй</span>
            </button>
            <button
              type="button"
              onClick={completedAll ? onOpenChallenges : onLaunchCampaign}
              className="prem-play"
            >
              {completedAll ? (
                <>
                  <Sparkles className="w-[20px] h-[20px]" />
                  <span className="prem-play-label prem-play-label-long">Испытания</span>
                </>
              ) : (
                <>
                  <Play className="w-[22px] h-[22px] fill-current" />
                  <span className="prem-play-label">Старт</span>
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
            className="w-full max-w-[420px] rounded-[28px] cine-glass-strong shadow-2xl p-5"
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
