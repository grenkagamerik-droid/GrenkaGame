import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  BookOpen,
  Castle,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Coins,
  Compass,
  Flag,
  Gem,
  Music,
  ScrollText,
  Settings,
  Shield,
  ShoppingBag,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Gift,
} from 'lucide-react';
import type { ChallengesTab } from './components/ArenaLeagueView';
import { CampaignHomeView } from './components/CampaignHomeView';
import { TutorialOverlay } from './components/TutorialOverlay';
import { getTutorialStepForView, nextTutorialStep } from './game/tutorial';
import { FALLBACK_RELEASE, parseRelease, type Release } from './game/changelog';
import { WhatsNewModal } from './components/WhatsNewModal';
import { CityHubView } from './components/CityHubView';
import type { ActiveModal } from './components/GameModals';
import { SuburbHubView } from './components/SuburbHubView';

// Каждый тяжёлый экран — отдельный чанк: на старте нужен только сценический хаб.
const CombatView = lazy(() =>
  import('./components/CombatView').then((m) => ({ default: m.CombatView }))
);
const GameModals = lazy(() =>
  import('./components/GameModals').then((m) => ({ default: m.GameModals }))
);
const HeroStudioView = lazy(() =>
  import('./components/HeroStudioView').then((m) => ({ default: m.HeroStudioView }))
);
const ArenaLeagueView = lazy(() =>
  import('./components/ArenaLeagueView').then((m) => ({ default: m.ArenaLeagueView }))
);
const SummonTempleView = lazy(() =>
  import('./components/SummonTempleView').then((m) => ({ default: m.SummonTempleView }))
);
const SquadBoardView = lazy(() =>
  import('./components/SquadBoardView').then((m) => ({ default: m.SquadBoardView }))
);
const RelicForgeView = lazy(() =>
  import('./components/RelicForgeView').then((m) => ({ default: m.RelicForgeView }))
);
const BattlePrepView = lazy(() =>
  import('./components/BattlePrepView').then((m) => ({ default: m.BattlePrepView }))
);
import { ArtStore } from './game/art';
import { SFX } from './game/audio';
import { useGameProgress } from './hooks/useGameProgress';
import { useBattleLaunch } from './hooks/useBattleLaunch';
import { useHeroActions } from './hooks/useHeroActions';
import { useLabyrinth } from './hooks/useLabyrinth';
import { useSquadActions } from './hooks/useSquadActions';
import { useClaimActions } from './hooks/useClaimActions';
import { useSummon } from './hooks/useSummon';
import { useMarket } from './hooks/useMarket';
import { useSaveActions } from './hooks/useSaveActions';
import { battleStarKey, battleStarsReward } from './game/combatRules';
import { applyBattleResultPure, buildBattleHistoryEntry } from './game/battleApply';
import {
  ACHIEVEMENT_DEFS,
  CHAPTER_CHEST_DIAMONDS,
  CHAPTER_CHEST_SCROLLS,
  LEAGUE_CHEST_DIAMONDS,
  LEAGUE_CHEST_SCROLLS,
  getLeagueSeason,
  isLeagueChestReady,
  COMBO_PAIRS,
  DAILY_QUEST_DEFS,
  EMBLEM_MAP,
  FACTION_TOWER_MAX_FLOOR,
  FACTION_TOWER_META,
  GALLERY_REWARD_DIAMONDS,
  HERO_DB,
  ITEM_MAP,
  LABYRINTH_MAX_ROOMS,
  LABYRINTH_RELIC_MAP,
  LEGEND_HERO_IDS,
  MARKET_MAX_REFRESHES,
  MARKET_REFRESH_COST,
  MAX_CAMPAIGN_STAGE,
  MAX_EMBLEM_LEVEL,
  MAX_ITEM_TIER,
  MAX_SOUL_VESSEL,
  PLAYABLE_IDS,
  PRESET_SQUADS,
  RECOMMENDED_ITEMS,
  RIVALS,
  ROAD_OF_EMBERS_MILESTONES,
  SACRED_PITY_MAX,
  SPELL_MAP,
  SSR_LEGEND_IDS,
  SUMMON_PITY_MAX,
  TOWER_MAX_FLOOR,
  TRIALS,
  WORLD_BOSS_TIERS,
  WORLDS,
  addSeasonGp,
  applySeasonMissionProgress,
  buySeasonPremium,
  claimSeasonMission,
  claimSeasonRanks,
  claimSeasonRewards,
  getSeasonInfo,
  getSeasonRank,
  getClaimableSeasonCounts,
  buildPreBattleContext,
  createDefaultLabyrinthRun,
  getBaseGpForEvent,
  getTowerRecordReward,
  isStageHardCleared,
  isStageHardUnlocked,
  isStageNightCleared,
  isStageNightUnlocked,
  CAMPAIGN_DIFFICULTY_GP_MULT,
  createDefaultProgress,
  createLeagueDraft,
  createSaveBackup,
  formatCash,
  generateDailyMarketOffers,
  getAccountStats,
  getActiveSquadIds,
  getAfkRewards,
  applyHeroShards,
  getAwakenCheck,
  getChapterIndex,
  getClaimableAchievementCount,
  getClaimableQuestCount,
  getClaimableRoadCount,
  getDailyMarket,
  getDailyQuests,
  getEffectiveSpeed,
  getEmblemLevel,
  getEmblemUpgradeCost,
  getFactionTowerEligibleIds,
  getFactionTowerFloor,
  getFactionTowerSquadIds,
  getFreeSummonRemainingMs,
  getHeroFactions,
  getHeroResetRefund,
  getInstantRewardState,
  getItemTier,
  getItemUpgradeCost,
  getLabyrinthCurseReward,
  getLabyrinthMercenaryPool,
  getLabyrinthMerchantOffer,
  getLabyrinthRoomEvent,
  LABYRINTH_CAMPFIRE_HEAL_PCT,
  LABYRINTH_CURSE_HP_PENALTY,
  getLeagueBook,
  getRoadMilestoneProgress,
  getSoulVesselCost,
  getSquadLayout,
  getSquadPower,
  getStageLabel,
  getStageName,
  applyLeagueSeasonResult,
  getWeeklyTrialHero,
  WEEKLY_TRIAL_REWARD,
  LEGEND_BOSSES,
  isLegendBossUnlocked,
  getUnlockedHeroIds,
  getWeekNumber,
  getWorldBossClaimSummary,
  hasAnyClaimableChapterChest,
  isChapterChestReady,
  isHeroUnlocked,
  isStageEliteUnlocked,
  loadProgress,
  loadSaveBackups,
  normalizeProgress,
  pickBestSquad,
  rollRelicChoices,
  saveProgress,
  simulateQuickAiMatch,
} from './game/data';
import { claimAllReadyRewards, getClaimAllCount } from './game/claimAll';
import { debugSeedProgress, isDebugEnabled } from './game/debug';
import { DebugOverlay } from './components/DebugOverlay';
import type {
  BattleHistoryEntry,
  BattleResultData,
  BattleStartConfig,
  BattleSpellId,
  FactionId,
  GameProgress,
  HeroRoleId,
  HubScreen,
  ItemId,
  LabyrinthRelicId,
  LeagueDraft,
  LabyrinthRunState,
  PlayableHeroId,
  PreBattleContext,
  SaveBackupEntry,
  StandardFactionId,
  SummonBannerMode,
  SummonPullResult,
  SummonRarity,
} from './game/types';


function useAnimatedNumber(target: number, durationMs = 420): number {
  const [display, setDisplay] = useState(target);
  const fromRef = useRef(target);

  useEffect(() => {
    const startVal = fromRef.current;
    if (startVal === target) return;
    let rafId = 0;
    const startAt = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - startAt) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const val = Math.round(startVal + (target - startVal) * eased);
      setDisplay(val);
      fromRef.current = val;
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        fromRef.current = target;
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return display;
}

export function App() {
  const {
    prog,
    setProg,
    progRef,
    backups,
    setBackups,
    toast,
    setToast,
    showToast,
    powerDelta,
    setPowerDelta,
    updateProg,
    recordBackup,
    squadPower,
  } = useGameProgress();
  const [screen, setScreen] = useState<HubScreen>('map');
  const [challengesTab, setChallengesTab] = useState<ChallengesTab>('labyrinth');
  const [suburbMode, setSuburbMode] = useState<ChallengesTab | null>(null);
  const [heroStudioMode, setHeroStudioMode] = useState<'list' | 'detail'>('list');
  const [rightDockOpen, setRightDockOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true
  );
  const [selectedRival, setSelectedRival] = useState(0);
  const [selectedStudioHero, setSelectedStudioHero] = useState<PlayableHeroId>(
    () => loadProgress().squad[0] || 'bramor'
  );
  const [viewChapter, setViewChapter] = useState<number>(() => getChapterIndex(loadProgress().stage));
  const [modal, setModal] = useState<ActiveModal>(null);
  const [preBattle, setPreBattle] = useState<PreBattleContext | null>(null);
  const [lastResult, setLastResult] = useState<BattleResultData | null>(null);
  const [battleConfig, setBattleConfig] = useState<BattleStartConfig | null>(null);
  const [battleRunId, setBattleRunId] = useState(0);
  const [artVersion, setArtVersion] = useState(0);
  const [musicEnabled, setMusicEnabled] = useState(false);

  const animatedGold = useAnimatedNumber(prog.gold);
  const animatedDiamonds = useAnimatedNumber(prog.diamonds);

  // Initialize Art Atlases + IndexedDB custom overrides once
  useEffect(() => {
    const unsub = ArtStore.subscribe(() => setArtVersion((v) => v + 1));
    ArtStore.init().catch(() => showToast('Не удалось загрузить иллюстрации'));
    const unlock = () => SFX.unlock();
    window.addEventListener('pointerup', unlock, { once: true });
    return () => {
      unsub();
      window.removeEventListener('pointerup', unlock);
    };
  }, [showToast]);

  // Sync SFX mute setting & ambient music chapter
  useEffect(() => {
    SFX.enabled = !prog.muted;
  }, [prog.muted]);

  // 5.3: громкость эффектов и «тихий хаб» (в бою звук боя остаётся полным)
  useEffect(() => {
    SFX.setVolume(prog.sfxVolume ?? 1);
  }, [prog.sfxVolume]);

  useEffect(() => {
    SFX.quietHub = !!(prog.quietHub && !battleConfig);
  }, [prog.quietHub, battleConfig]);

  const currentChapter = getChapterIndex(prog.stage);

  useEffect(() => {
    SFX.setMusic(musicEnabled, currentChapter);
  }, [musicEnabled, currentChapter]);

  const goScreen = useCallback((next: HubScreen, mapChapterOverride?: number) => {
    SFX.play('click');
    document.querySelector('main')?.scrollTo({ top: 0 });
    setBattleConfig(null);
    setModal(null);
    if (next === 'map' && mapChapterOverride !== undefined) {
      setViewChapter(mapChapterOverride);
    }
    if (next === 'arena') {
      setSuburbMode(null);
    }
    if (next === 'heroes') {
      setHeroStudioMode('list');
    }
    setScreen(next);
  }, []);

  const openChallenges = useCallback((tab: ChallengesTab) => {
    SFX.play('click');
    document.querySelector('main')?.scrollTo({ top: 0 });
    setChallengesTab(tab);
    setSuburbMode(tab);
    setBattleConfig(null);
    setModal(null);
    setScreen('arena');
  }, []);

  const openHeroStudio = useCallback((heroId?: PlayableHeroId) => {
    SFX.play('click');
    document.querySelector('main')?.scrollTo({ top: 0 });
    setBattleConfig(null);
    setModal(null);
    if (heroId) {
      setSelectedStudioHero(heroId);
      setHeroStudioMode('detail');
    } else {
      setHeroStudioMode('list');
    }
    setScreen('heroes');
  }, []);

  // 1c: запуск боя и подготовка — src/hooks/useBattleLaunch.ts (механический перенос)
  const {
    launchCampaignBattle,
    openCampaignPrep,
    openTowerPrep,
    openElitePrep,
    openDifficultyPrep,
    openWorldBossPrep,
    openLabyrinthPrep,
    openFactionTowerPrep,
    confirmPreBattle,
    startTrainingBattle,
    startTowerBattle,
    startFactionTowerBattle,
    startLegendBossBattle,
    handleOpenPrepFromResult,
    startWorldBossBattle,
    openDraft,
    startLeagueMatch,
    handleRestartBattle,
    handleToggleSpeed,
    handleBloodSettings,
    handleStartHeroTrial,
    handleToggleAutoPush,
  } = useBattleLaunch({
    prog,
    preBattle,
    setModal,
    setPreBattle,
    setBattleConfig,
    setBattleRunId,
    openChallenges,
    showToast,
    updateProg,
    setProg,
  });

  // Global keyboard shortcut: B opens Pre-Battle Formation when idle in hub
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (battleConfig || modal || preBattle) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.code === 'KeyB' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        openCampaignPrep();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [battleConfig, modal, preBattle, openCampaignPrep]);


  /** N01: «Повторить без наград» — тот же исходный бой (состав, режим, сид), без наград. */
  const handleReplayBattle = useCallback(() => {
    const base = lastBattleConfigRef.current;
    const rep = lastResult?.replay;
    if (!base || !rep) return;
    setModal((m) => (m && m.type === 'result' ? null : m));
    setBattleRunId((r) => r + 1);
    setBattleConfig({ ...base, replay: rep });
  }, [lastResult]);

  const lastBattleConfigRef = useRef<BattleStartConfig | null>(null);

  const handleBattleEnd = useCallback(
    (res: BattleResultData) => {
      setBattleConfig((prev) => {
        lastBattleConfigRef.current = prev;
        return null;
      });

      // 6.3: просмотр реплея — только результат, без наград и прогресса
      if (res.isReplay) {
        const clean: BattleResultData = {
          ...res,
          goldEarned: 0,
          diamondsEarned: 0,
          scrollsEarned: 0,
          shardsEarned: undefined,
          starBonus: 0,
        };
        setLastResult(clean);
        setModal({ type: 'result', result: clean });
        return;
      }

      // 2.5D Hero Trial Showcase: skip account progression/stats and open result directly
      if (res.trialHeroId) {
        setLastResult(res);
        setModal({ type: 'result', result: res });
        return;
      }

      // 1b: чистое применение результата — src/game/battleApply.ts
      const historyEntry = buildBattleHistoryEntry(res);
      const { prog: nextProg, autoBackupLabel, effects } = applyBattleResultPure(
        progRef.current,
        res,
        historyEntry
      );
      updateProg(() => nextProg);

      if (effects.challengesTab) setChallengesTab(effects.challengesTab);
      if (effects.viewChapter !== undefined) setViewChapter(effects.viewChapter);
      effects.toasts.forEach((t) => showToast(t));

      if (autoBackupLabel) {
        recordBackup(nextProg, autoBackupLabel);
      }

      setLastResult(res);
      setModal({ type: 'result', result: res });
    },
    [updateProg, recordBackup, showToast]
  );

  // Squad & Progression Actions
  // 1d: герой-хендлеры — src/hooks/useHeroActions.ts (механический перенос)
  const {
    handleMoveHero,
    handleUpgradeHero,
    handleQuickLevelUp,
    handleResetHeroLevel,
    handleUnlockHeroFromShards,
    handleUnlockAllCraftable,
    handleUpgradeSoulVessel,
    handleAwakenHero,
    handleToggleResonance,
    handleClaimGalleryReward,
    handleClaimAllGalleryRewards,
    handleUpgradeEmblem,
  } = useHeroActions({ prog, lastResult, setLastResult, setModal, showToast, updateProg, recordBackup });

  // 1d: хендлеры Лабиринта Зари — src/hooks/useLabyrinth.ts (механический перенос)
  const {
    handlePickLabyrinthRelic,
    handleSelectLabyrinthBranch,
    handleHireLabyrinthMercenary,
    handleLabyrinthCampHeal,
    handleLabyrinthEvent,
    handleResetLabyrinth,
  } = useLabyrinth({ prog, showToast, updateProg });


  // 1e: отряд и артефакты — src/hooks/useSquadActions.ts (механический перенос)
  const {
    handleUpgradeItemTier,
    handleAutoEquipSquad,
    handleAutoPickBestSquad,
    handleToggleSquad,
    handlePromoteHero,
    handleEquipItem,
  } = useSquadActions({ prog, showToast, updateProg });


  // 1f: награды/сезон/квесты/достижения — src/hooks/useClaimActions.ts (механический перенос)
  const {
    handleQuickClaimAfk,
    handleClaimAfk,
    handleClaimInstantReward,
    handleClaimChapterChest,
    handleClaimLeagueChest,
    handleBuySeasonPremium,
    handleClaimSeasonFree,
    handleClaimSeasonPremium,
    handleClaimSeasonAll,
    handleClaimWeeklyMission,
    handleClaimSeasonMission,
    handleClaimSeasonRanks,
    handleClaimQuest,
    handleClaimAllQuests,
    handleClaimAchievement,
    handleClaimWorldBossChest,
  } = useClaimActions({ prog, showToast, updateProg, recordBackup });


  // === 21-HERO GACHA SUMMON ENGINE (WITH UNLOCKING, SHARDS & SACRED OATH) ===
  // 1f: gacha-призыв — src/hooks/useSummon.ts (механический перенос)
  const { handleSummon } = useSummon({ prog, showToast, updateProg, recordBackup });


  // 1f: лавка/обмен/Путь Пламени — src/hooks/useMarket.ts (механический перенос)
  const {
    handleExchangeDiamonds,
    handleBuyMarketOffer,
    handleRefreshMarket,
    handleClaimRoadMilestone,
    handleClaimAllRoadMilestones,
  } = useMarket({ prog, showToast, updateProg, recordBackup });


  // 1f: сохранения и «Забрать всё» — src/hooks/useSaveActions.ts (механический перенос)
  const {
    handleExportJson,
    handleRestoreBackup,
    handleClaimEverything,
  } = useSaveActions({
    prog,
    backups,
    setProg,
    setViewChapter,
    setModal,
    showToast,
    updateProg,
    recordBackup,
  });


  // Derived Hub Data
  void artVersion;
  const claimableQuests = getClaimableQuestCount(prog);
  const seasonInfo = getSeasonInfo();
  const seasonRank = getSeasonRank(prog.season?.gp ?? 0);
  const seasonClaimable = getClaimableSeasonCounts(prog).total;
  const claimableAch = getClaimableAchievementCount(prog);
  const claimableRoad = getClaimableRoadCount(prog);
  const claimAllCount = getClaimAllCount(prog);
  const scrollsCount = prog.scrolls ?? 0;
  const freeSummonReady = getFreeSummonRemainingMs(prog) === 0;
  const unlockedCount = getUnlockedHeroIds(prog).length;
  const unclaimedGalleryCount = getUnlockedHeroIds(prog).filter(
    (id) => !(prog.galleryClaimed || []).includes(id)
  ).length;
  const craftableHeroCount = PLAYABLE_IDS.filter(
    (id) => !isHeroUnlocked(prog, id) && (prog.owned[id].shards ?? 0) >= (HERO_DB[id].unlockShards ?? 30)
  ).length;
  const hasPendingLabRelics = (prog.labyrinth?.pendingChoices.length ?? 0) > 0;
  const hasBossChest = WORLD_BOSS_TIERS.some(
    (t) => (prog.worldBossBest ?? 0) >= t.threshold && (prog.worldBossClaimedTier ?? 0) < t.tier
  );

  const instantState = getInstantRewardState(prog);
  const cityHasAlert = freeSummonReady || claimableAch > 0;
  const suburbHasAlert = hasPendingLabRelics || hasBossChest;
  const campaignHasAlert =
    (instantState.remaining > 0 && instantState.nextCost === 0) || hasAnyClaimableChapterChest(prog);
  const heroesHasAlert = unclaimedGalleryCount > 0 || craftableHeroCount > 0;
  const codexHasAlert = claimableAch > 0;
  const isScenicHub = screen === 'map' || screen === 'home' || (screen === 'arena' && suburbMode === null);

  const flagshipId: PlayableHeroId =
    prog.flagshipHero && PLAYABLE_IDS.includes(prog.flagshipHero) && isHeroUnlocked(prog, prog.flagshipHero)
      ? prog.flagshipHero
      : prog.squad[0] || 'bramor';

  // 5.1: если игрок сразу нажал «Старт» с шага 0 — в бою показываем шаг 1 (про ульту).
  useEffect(() => {
    if (battleConfig && prog.tutorialStep === 0) {
      updateProg((p) => (p.tutorialStep === 0 ? { ...p, tutorialStep: 1 } : p));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [battleConfig]);

  // 5.1 Онбординг: «Дальше» ведёт по шагам, крестик закрывает обучение навсегда (step 4).
  const handleTutorialNext = () => {
    SFX.play('click');
    updateProg((p) => ({ ...p, tutorialStep: nextTutorialStep(p.tutorialStep ?? 0) }));
  };
  const handleTutorialSkip = () => {
    SFX.play('click');
    updateProg((p) => ({ ...p, tutorialStep: 4 }));
  };
  const tutorialStep = prog.tutorialStep ?? 4;
  const tutorialView = battleConfig ? 'battle' : preBattle ? 'prep' : 'hub';
  const tutorialVisibleStep = getTutorialStepForView(tutorialStep, tutorialView, Boolean(modal));

  // 5.6 «Что нового»: service worker обновился (controllerchange из main.tsx) —
  // показываем модалку со списком изменений новой версии.
  const [swRelease, setSwRelease] = useState<Release | null>(null);
  const debugOn = isDebugEnabled(typeof window !== 'undefined' ? window.location.search : '');
  useEffect(() => {
    const onSwUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      setSwRelease(parseRelease(detail) ?? FALLBACK_RELEASE);
    };
    window.addEventListener('grenka:sw-updated', onSwUpdated);
    return () => window.removeEventListener('grenka:sw-updated', onSwUpdated);
  }, []);

  return (
    <div className="relative h-dvh w-full max-w-[430px] mx-auto u-aurora text-[var(--paper)] flex flex-col overflow-hidden shadow-[0_0_90px_rgba(0,0,0,0.75)] [transform:translateZ(0)]">
      {/* Live 2.5D Combat View */}
      {battleConfig && (
        <Suspense fallback={<BattleFallback />}>
          <CombatView
          key={battleRunId}
          config={battleConfig}
          prog={prog}
          musicEnabled={musicEnabled}
          tutorialHold={tutorialVisibleStep === 1}
          onSettingsChange={handleBloodSettings}
          onToggleAuto={() => updateProg((p) => ({ ...p, auto: !p.auto }))}
          onToggleSpeed={handleToggleSpeed}
          onToggleRenderMode={() =>
            updateProg((p) => ({ ...p, battleView: p.battleView === '3d' ? 'side' : '3d' }))
          }
          onBattleEnd={handleBattleEnd}
          onRestartBattle={handleRestartBattle}
          onEditFormation={() => {
            const prevCfg = battleConfig;
            setBattleConfig(null);
            if (prevCfg?.trialHeroId) {
              setScreen('summon');
            } else if (prevCfg?.factionTower) {
              setPreBattle(
                buildPreBattleContext(
                  'faction_tower',
                  prog,
                  prevCfg.factionTower.floor,
                  prevCfg.factionTower.faction
                )
              );
            } else if (prevCfg?.labyrinthRoom) {
              setPreBattle(buildPreBattleContext('labyrinth', prog, prevCfg.labyrinthRoom));
            } else if (prevCfg?.towerFloor) {
              setPreBattle(buildPreBattleContext('tower', prog, prevCfg.towerFloor));
            } else if (prevCfg?.worldBoss) {
              setPreBattle(buildPreBattleContext('boss', prog));
            } else if (prevCfg?.leagueMatch) {
              setChallengesTab('league');
              setSuburbMode('league');
              setScreen('arena');
            } else if (prevCfg?.eliteStage) {
              setPreBattle(buildPreBattleContext('elite', prog, prevCfg.eliteStage));
            } else {
              setPreBattle(buildPreBattleContext('campaign', prog, prog.stage));
            }
          }}
          onRetreatToSquad={() => {
            const prevCfg = battleConfig;
            setBattleConfig(null);
            if (prevCfg?.trialHeroId) {
              setScreen('summon');
            } else if (prevCfg?.factionTower) {
              setChallengesTab('faction');
              setSuburbMode('faction');
              setScreen('arena');
            } else if (prevCfg?.labyrinthRoom) {
              setChallengesTab('labyrinth');
              setSuburbMode('labyrinth');
              setScreen('arena');
            } else if (prevCfg?.towerFloor) {
              setChallengesTab('tower');
              setSuburbMode('tower');
              setScreen('arena');
            } else if (prevCfg?.worldBoss) {
              setChallengesTab('boss');
              setSuburbMode('boss');
              setScreen('arena');
            } else if (prevCfg?.leagueMatch) {
              setChallengesTab('league');
              setSuburbMode('league');
              setScreen('arena');
            } else if (prevCfg?.eliteStage) {
              setPreBattle(buildPreBattleContext('elite', prog, prevCfg.eliteStage));
            } else {
              setPreBattle(buildPreBattleContext('campaign', prog, prog.stage));
            }
          }}
          />
        </Suspense>
      )}

      {/* Unified 3x3 vs 3x3 Pre-Battle Formation Screen */}
      {preBattle && !battleConfig && (
        <Suspense fallback={<BattleFallback />}>
        <BattlePrepView
          prog={prog}
          context={preBattle}
          onClose={() => setPreBattle(null)}
          onStartBattle={confirmPreBattle}
          onMoveCell={(col, row, slotIdx) => handleMoveHero(slotIdx, row * 3 + col)}
          onToggleSquad={handleToggleSquad}
          onSelectSpell={(id) => {
            SFX.play('click');
            updateProg((p) => ({ ...p, activeSpell: id }));
          }}
          onSelectPlan={(planIdx) => {
            SFX.play('click');
            updateProg((p) => ({ ...p, plan: planIdx as 0 | 1 | 2 }));
          }}
          onToggleFormat={() => {
            SFX.play('click');
            const nextFormat: 3 | 5 = prog.format === 3 ? 5 : 3;
            const nextProg: GameProgress = { ...prog, format: nextFormat };
            saveProgress(nextProg);
            setProg(nextProg);
            setPreBattle(
              buildPreBattleContext(
                preBattle.mode,
                nextProg,
                preBattle.stageNum ??
                  preBattle.towerFloor ??
                  preBattle.labyrinthRoom ??
                  preBattle.factionTowerFloor,
                preBattle.factionTowerFaction
              )
            );
          }}
          onAutoBuild={handleAutoPickBestSquad}
          onAutoEquip={handleAutoEquipSquad}
          onOpenPresets={() => setModal({ type: 'presets' })}
          onQuickUpgradeHero={(id) => {
            handleQuickLevelUp(id, 1);
          }}
        />
        </Suspense>
      )}

      {/* Full-Viewport Client Shell */}
      <div className="relative flex-1 w-full flex flex-col overflow-hidden bg-transparent">
        {/* FLOATING TOP HUD (Transparent sky gradient on Scenic Hubs, Solid Sapphire on Interior Views) */}
        <header
          className={`absolute top-2 left-2 right-2 sm:left-3 sm:right-3 lg:left-4 lg:right-4 z-30 flex items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 h-[52px] sm:h-[56px] rounded-2xl transition-colors ${
            isScenicHub
              ? 'u-hud-scenic pointer-events-none'
              : 'u-hud'
          }`}
        >
          {/* Left: Commander Mini-Profile + Golden БМ */}
          <button
            type="button"
            onClick={() => {
              SFX.play('click');
              setModal({ type: 'profile' });
            }}
            className="min-w-[44px] min-h-[44px] pointer-events-auto relative flex items-center gap-2 sm:gap-2.5 text-left group shrink-0"
            title="Открыть профиль командира, достижения и историю боёв"
          >
            <div className="relative">
              <img
                src={ArtStore.getPortraitSrc(flagshipId)}
                alt={HERO_DB[flagshipId].name}
                referrerPolicy="no-referrer"
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-[10px] object-cover object-top border-2 shadow-lg group-hover:scale-105 transition-transform"
                style={{ borderColor: seasonRank.color }}
              />
              {claimableAch > 0 && (
                <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[var(--danger)] border border-white/75 text-white text-[10px] font-black flex items-center justify-center shadow">
                  !
                </span>
              )}
            </div>
            <div className="leading-tight">
              <div className="font-display text-[15px] sm:text-[17px] font-bold text-[var(--paper)] drop-shadow tracking-[0.04em] group-hover:text-[var(--cinnabar-bright)] transition-colors whitespace-nowrap">
                Астрея
              </div>
              <div className="flex items-center gap-1 text-[9px] sm:text-[10px] font-bold leading-none whitespace-nowrap" style={{ color: seasonRank.color }}>
                <Trophy className="w-2.5 h-2.5" /> {seasonRank.name}<span className="hidden min-[420px]:inline"> · Сезон №{seasonInfo.number}</span>
              </div>
              <div className="relative flex items-center gap-1.5 text-[11px] sm:text-xs font-extrabold text-[var(--brass-soft)] tabular-nums whitespace-nowrap drop-shadow">
                <span>БМ {squadPower.toLocaleString('ru-RU')}</span>
                {powerDelta && (
                  <span
                    key={powerDelta.seq}
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold shadow animate-float-rise ${
                      powerDelta.delta > 0
                        ? 'bg-[var(--jade-mid)]/30 text-[var(--jade-mist)] border border-[var(--jade-2)]/50'
                        : 'bg-[var(--danger)]/30 text-[var(--cinnabar-pale)] border border-[var(--cinnabar-3)]/50'
                    }`}
                  >
                    {powerDelta.delta > 0
                      ? `+${powerDelta.delta.toLocaleString('ru-RU')}`
                      : powerDelta.delta.toLocaleString('ru-RU')}
                  </span>
                )}
              </div>
            </div>
          </button>

          {/* Right: Translucent Currency Pills + Settings */}
          <div className="pointer-events-auto flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => goScreen('summon')}
              className="min-w-[44px] min-h-[44px] flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 py-1 rounded-xl bg-[var(--ink-900)]/85 hover:bg-[var(--ink-600)]/90 border border-[var(--brass)]/32 backdrop-blur-xl text-[11px] sm:text-xs font-bold tabular-nums transition-colors whitespace-nowrap shadow-[0_8px_22px_rgba(0,0,0,0.45)]"
              title="Открыть Храм Призыва"
            >
              <span className="hidden min-[480px]:flex items-center gap-1 rounded-full bg-[var(--ink-500)]/70 border border-[var(--brass)]/35 pl-1 pr-1.5 py-0.5 text-[var(--paper)]">
                <span className="w-4 h-4 rounded-full bg-gradient-to-br from-[var(--paper-3)] to-[var(--cinnabar-2)] flex items-center justify-center shadow-inner">
                  <ScrollText className="w-2.5 h-2.5 text-[var(--ink-maroon)]" />
                </span>
                {scrollsCount}
              </span>
              <span className="flex items-center gap-1 rounded-full bg-[var(--ink-coal)]/70 border border-[var(--brass)]/40 pl-1 pr-1.5 py-0.5 text-[var(--brass-light)]">
                <span className="w-4 h-4 rounded-full bg-gradient-to-br from-[var(--cinnabar-4)] to-[var(--cinnabar-6)] flex items-center justify-center shadow-inner">
                  <Coins className="w-2.5 h-2.5 text-[var(--ink-maroon)]" />
                </span>
                {formatCash(animatedGold)}
              </span>
              <span className="flex items-center gap-1 rounded-full bg-[var(--ink-400)]/70 border border-[var(--jade-8)]/35 pl-1 pr-1.5 py-0.5 text-[var(--jade-pale)]">
                <span className="w-4 h-4 rounded-full bg-gradient-to-br from-[var(--jade-soft)] to-[var(--jade-mid)] flex items-center justify-center shadow-inner">
                  <Gem className="w-2.5 h-2.5 text-[var(--ink-maroon)]" />
                </span>
                {formatCash(animatedDiamonds)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                SFX.play('click');
                setModal({ type: 'settings' });
              }}
              aria-label="Настройки и сохранения"
              title="Настройки и Сейв-Хранилище"
              className="w-11 h-11 rounded-xl flex items-center justify-center bg-[var(--ink-900)]/85 hover:bg-[var(--ink-600)]/90 border border-[var(--brass)]/32 backdrop-blur-xl text-[var(--paper-2)] hover:text-[var(--cinnabar-bright)] transition-colors shrink-0 shadow-[0_8px_22px_rgba(0,0,0,0.45)]"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* COLLAPSIBLE RIGHT VERTICAL GLASS DOCK (Scenic Hubs only) */}
        {isScenicHub && !battleConfig && !preBattle && !modal && (
          <aside className="absolute right-2 sm:right-3.5 top-[64px] sm:top-[72px] z-20 flex flex-col items-center">
            <div className="u-dock rounded-2xl p-1.5 flex flex-col items-center gap-1">
              {claimAllCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    SFX.play('click');
                    handleClaimEverything();
                  }}
                  className="relative min-h-[44px] w-12 sm:w-14 py-1.5 rounded-2xl bg-gradient-to-b from-[var(--cinnabar-2)]/30 to-[var(--cinnabar-deep)]/25 hover:from-[var(--cinnabar-2)]/45 hover:to-[var(--cinnabar-deep)]/35 border border-[var(--brass)]/55 text-[var(--brass-light)] flex flex-col items-center justify-center gap-0.5 transition-colors"
                  title="Забрать все готовые награды"
                  aria-label={`Забрать всё: готово наград — ${claimAllCount}`}
                >
                  <Gift className="w-4 h-4 sm:w-5 sm:h-5 text-[var(--brass-soft)]" />
                  <span className="text-[9px] sm:text-[10px] font-bold leading-none">Собрать</span>
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--danger)] border border-white/75 text-white text-[10px] font-black flex items-center justify-center shadow tabular-nums">
                    {claimAllCount}
                  </span>
                </button>
              )}
              {rightDockOpen && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      SFX.play('click');
                      setModal({ type: 'quests' });
                    }}
                    className="min-h-[44px] relative w-12 sm:w-14 py-1.5 rounded-2xl hover:bg-white/10 text-[var(--paper)] flex flex-col items-center justify-center gap-0.5 transition-colors"
                    title="Ежедневные поручения"
                  >
                    <ClipboardList className="w-4 h-4 sm:w-5 sm:h-5 text-[var(--jade-pale)]" />
                    <span className="text-[9px] sm:text-[10px] font-bold leading-none">Задания</span>
                    {claimableQuests > 0 && (
                      <span className="absolute top-0.5 right-1 w-4 h-4 rounded-full bg-[var(--danger)] border border-[var(--brass)]/200 text-white text-[9px] font-black flex items-center justify-center shadow">
                        !
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      SFX.play('click');
                      setModal({ type: 'road' });
                    }}
                    className="min-h-[44px] relative w-12 sm:w-14 py-1.5 rounded-2xl hover:bg-white/10 text-[var(--paper)] flex flex-col items-center justify-center gap-0.5 transition-colors"
                    title="Путь Пламени — вехи прогресса"
                  >
                    <Flag className="w-4 h-4 sm:w-5 sm:h-5 text-[var(--brass-soft)]" />
                    <span className="text-[9px] sm:text-[10px] font-bold leading-none">Путь</span>
                    {claimableRoad > 0 && (
                      <span className="absolute top-0.5 right-1 w-4 h-4 rounded-full bg-[var(--danger)] border border-[var(--brass)]/200 text-white text-[9px] font-black flex items-center justify-center shadow">
                        !
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      SFX.play('click');
                      setModal({ type: 'supplies', tab: 'shop' });
                    }}
                    className="min-h-[44px] w-12 sm:w-14 py-1.5 rounded-2xl hover:bg-white/10 text-[var(--paper)] flex flex-col items-center justify-center gap-0.5 transition-colors"
                    title="Походная Лавка дня"
                  >
                    <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5 text-[var(--jade-3)]" />
                    <span className="text-[9px] sm:text-[10px] font-bold leading-none">Лавка</span>
                  </button>

                  <div className="w-8 h-px bg-white/12 my-0.5" />

                  <button
                    type="button"
                    onClick={() => {
                      SFX.unlock();
                      setMusicEnabled((v) => !v);
                    }}
                    className={`min-h-[44px] w-12 sm:w-14 py-1.5 rounded-2xl hover:bg-white/10 flex flex-col items-center justify-center gap-0.5 transition-colors ${
                      musicEnabled ? 'text-[var(--brass-soft)]' : 'text-[var(--paper-2)]'
                    }`}
                    title={musicEnabled ? 'Выключить музыку' : 'Включить музыку'}
                  >
                    <Music className="w-4 h-4" />
                    <span className="text-[9px] font-semibold leading-none">Музыка</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => updateProg((p) => ({ ...p, muted: !p.muted }))}
                    className={`min-h-[44px] w-12 sm:w-14 py-1.5 rounded-2xl hover:bg-white/10 flex flex-col items-center justify-center gap-0.5 transition-colors ${
                      prog.muted ? 'text-[var(--muted)]' : 'text-[var(--paper)]'
                    }`}
                    title={prog.muted ? 'Включить звук' : 'Выключить звук'}
                  >
                    {prog.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    <span className="text-[9px] font-semibold leading-none">Звук</span>
                  </button>
                </>
              )}

              {/* Collapse / Expand Chevron */}
              <button
                type="button"
                onClick={() => {
                  SFX.play('click');
                  setRightDockOpen((v) => !v);
                }}
                aria-label={rightDockOpen ? 'Свернуть панель' : 'Развернуть панель'}
                className="relative w-11 h-11 rounded-2xl bg-white/[0.06] hover:bg-white/15 text-[var(--jade-pale)] flex items-center justify-center transition-colors"
              >
                {rightDockOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                {!rightDockOpen && (claimAllCount > 0 || claimableQuests > 0 || claimableRoad > 0) && (
                  <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[var(--danger)] border border-[var(--brass)]/200" />
                )}
              </button>
            </div>
          </aside>
        )}

        {/* ACTIVE HUB SCREEN CONTENT */}
        {/* U-переходы: смена экрана появляется мягким enter-кадром
            (animate-screen-in уважает prefers-reduced-motion). */}
        <main
          key={screen}
          className="flex-1 overflow-y-auto custom-scroll flex flex-col animate-screen-in"
        >
          {/* SCENIC HUB 1: КАМПАНИЯ (Default Landing Screen) */}
          {screen === 'map' && (
            <CampaignHomeView
              prog={prog}
              viewChapter={viewChapter}
              artVersion={artVersion}
              onChangeChapter={setViewChapter}
              onOpenHeroDetail={(id) => openHeroStudio(id)}
              onOpenSquadBoard={() => goScreen('team')}
              onLaunchCampaign={() => openCampaignPrep()}
              onOpenElitePrep={openElitePrep}
              onOpenDifficultyPrep={openDifficultyPrep}
              onOpenChallenges={() => goScreen('arena')}
              onQuickClaimAfk={handleQuickClaimAfk}
              onClaimInstantReward={handleClaimInstantReward}
              onClaimChapterChest={handleClaimChapterChest}
              onOpenModal={setModal}
            />
          )}

          {/* SCENIC HUB 2: ГОРОД (City Panorama) */}
          {screen === 'home' && (
            <CityHubView
              prog={prog}
              artVersion={artVersion}
              onGoScreen={goScreen}
              onOpenModal={setModal}
              onToggleResonance={handleToggleResonance}
              onSelectFlagship={(heroId) => {
                updateProg((p) => ({ ...p, flagshipHero: heroId }));
                showToast(`Советник Города: ${HERO_DB[heroId].name}`);
              }}
            />
          )}

          {/* SCENIC HUB 3: ПРИГОРОД (Suburb Panorama when no sub-mode selected) */}
          {screen === 'arena' && suburbMode === null && (
            <SuburbHubView
              prog={prog}
              artVersion={artVersion}
              onEnterMode={(tab) => openChallenges(tab)}
            />
          )}

          {/* INTERIOR SCREENS (padded below floating top bar inside 1280px container) */}
          {!isScenicHub && (
            <div className="w-full max-w-[1280px] mx-auto px-3 sm:px-6 lg:px-8 pt-[68px] sm:pt-[74px] pb-6 flex-1 flex flex-col">
              {/* DRILL-DOWN BACK BARS for City / Suburb / Campaign sub-screens */}
              {(screen === 'summon' || screen === 'forge' || screen === 'team' || (screen === 'arena' && suburbMode !== null)) && (
                <div className="flex items-center justify-between gap-2 mb-3 pb-2.5 border-b border-[var(--brass)]/22">
                  <button
                    type="button"
                    onClick={() => {
                      if (screen === 'arena') {
                        SFX.play('click');
                        setSuburbMode(null);
                      } else if (screen === 'team') {
                        goScreen('map');
                      } else {
                        goScreen('home');
                      }
                    }}
                    className="min-w-[44px] min-h-[44px] px-3 rounded-xl u-btn-ghost text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4 text-[var(--jade-pale)]" />
                    {screen === 'arena'
                      ? 'Пригород'
                      : screen === 'team'
                        ? 'Кампания'
                        : 'Город'}
                  </button>

                  <span className="text-xs font-semibold text-[var(--paper-2)]">
                    {screen === 'summon'
                      ? 'Храм Призыва и Клятва UR'
                      : screen === 'forge'
                        ? 'Кузница Артефактов'
                        : screen === 'team'
                          ? 'Тактический строй 3×3'
                          : 'Испытания Пригорода'}
                  </span>
                </div>
              )}

              {/* HEROES: 2-MODE LIST & FULL-ART INFO */}
              {screen === 'heroes' && (
                <HeroStudioView
                  prog={prog}
                  selectedHeroId={selectedStudioHero}
                  viewMode={heroStudioMode}
                  onViewModeChange={setHeroStudioMode}
                  onSelectHero={setSelectedStudioHero}
                  onQuickLevelUp={handleQuickLevelUp}
                  onResetHeroLevel={handleResetHeroLevel}
                  onUnlockHeroFromShards={handleUnlockHeroFromShards}
                  onUnlockAllCraftable={handleUnlockAllCraftable}
                  onUpgradeSoulVessel={handleUpgradeSoulVessel}
                  onAwakenHero={handleAwakenHero}
                  onUpgradeEmblem={handleUpgradeEmblem}
                  onClaimGalleryReward={handleClaimGalleryReward}
                  onClaimAllGalleryRewards={handleClaimAllGalleryRewards}
                  onToggleResonance={handleToggleResonance}
                  onAutoEquipSquad={handleAutoEquipSquad}
                  onToggleSquad={handleToggleSquad}
                  onPromoteHero={handlePromoteHero}
                  onEquipItem={handleEquipItem}
                  onSelectFlagship={(heroId) => {
                    if (prog.flagshipHero !== heroId) {
                      updateProg((p) => ({ ...p, flagshipHero: heroId }));
                      showToast(`Советник Города: ${HERO_DB[heroId].name}`);
                    }
                    goScreen('home');
                  }}
                  onOpenSummon={() => goScreen('summon')}
                  onOpenForge={() => goScreen('forge')}
                  onOpenSquadBoard={() => goScreen('team')}
                />
              )}

              {/* DRILL-DOWN: SUMMON SANCTUARY HALL */}
              {screen === 'summon' && (
                <SummonTempleView
                  prog={prog}
                  fullPage
                  onSelectWish={(heroId) => {
                    updateProg((p) => ({ ...p, summonWish: heroId }));
                    showToast(`Избранный герой: ${HERO_DB[heroId].name}`);
                  }}
                  onSelectFaction={(faction) => {
                    updateProg((p) => ({ ...p, summonFaction: faction }));
                  }}
                  onOpenHeroStudio={openHeroStudio}
                  onExecuteSummon={handleSummon}
                  onTestHero={handleStartHeroTrial}
                />
              )}

              {/* DRILL-DOWN: RELIC FORGE HALL */}
              {screen === 'forge' && (
                <RelicForgeView
                  prog={prog}
                  onForgeItem={handleUpgradeItemTier}
                  onAutoEquipSquad={handleAutoEquipSquad}
                  onOpenHero={openHeroStudio}
                />
              )}

              {/* DRILL-DOWN: SQUAD FORMATION BOARD */}
              {screen === 'team' && (
                <SquadBoardView
                  prog={prog}
                  onMoveHero={handleMoveHero}
                  onToggleSquadHero={handleToggleSquad}
                  onAutoPickBestSquad={handleAutoPickBestSquad}
                  onAutoEquipSquad={handleAutoEquipSquad}
                  onToggleFormat={() => {
                    SFX.play('click');
                    updateProg((p) => ({ ...p, format: p.format === 3 ? 5 : 3 }));
                  }}
                  onOpenSpell={() => setModal({ type: 'spell' })}
                  onOpenPresets={() => setModal({ type: 'presets' })}
                  onOpenHeroes={() => openHeroStudio()}
                  onOpenUpgrade={(id) => openHeroStudio(id)}
                  onOpenMap={() => {
                    setViewChapter(currentChapter);
                    goScreen('map');
                  }}
                  onLaunchBattle={() => openCampaignPrep()}
                  onOpenModes={() => openChallenges('labyrinth')}
                />
              )}

              {/* DRILL-DOWN: SUBURB CHALLENGES (LABYRINTH, TOWER, FACTION TOWERS, WORLD BOSS, LEAGUE) */}
              {screen === 'arena' && suburbMode !== null && (
                <ArenaLeagueView
                  key={challengesTab}
                  prog={prog}
                  selectedRival={selectedRival}
                  initialTab={challengesTab}
                  onSelectRival={(i) => {
                    SFX.play('click');
                    setSelectedRival(i);
                  }}
                  onChallenge={(i) => openDraft(i, 'duel')}
                  onOpenCup={() => setModal({ type: 'cup' })}
                  onOpenWeekly={() => openDraft(getWeekNumber() % 7, 'week')}
                  onOpenJournal={() => setModal({ type: 'journal' })}
                  onStartTower={openTowerPrep}
                  onStartFactionTower={openFactionTowerPrep}
                  onStartWorldBoss={openWorldBossPrep}
                  onClaimBossChest={handleClaimWorldBossChest}
                  onClaimLeagueChest={handleClaimLeagueChest}
                  onStartLabyrinthRoom={openLabyrinthPrep}
                  onPickLabyrinthRelic={handlePickLabyrinthRelic}
                  onSelectLabyrinthBranch={handleSelectLabyrinthBranch}
                  onHireLabyrinthMercenary={handleHireLabyrinthMercenary}
                  onLabyrinthCampHeal={handleLabyrinthCampHeal}
                  onLabyrinthEvent={handleLabyrinthEvent}
                  onResetLabyrinth={handleResetLabyrinth}
                />
              )}

              {/* 5TH TAB: КОДЕКС (Clean Codex, Combos, History, Achievements, Assets & Saves) */}
              {screen === 'more' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start animate-screen-in">
                  <div className="lg:col-span-5 relative min-h-[210px] lg:min-h-[420px] rounded-2xl u-panel overflow-hidden">
                    {ArtStore.bundle.scenes[3] ? (
                      <img
                        src={ArtStore.bundle.scenes[3]}
                        alt="Кодекс Астреи"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-[var(--ink-400)] to-[var(--ink-800)]" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[var(--ink-900)]/92 via-transparent to-transparent" />
                    <div className="absolute left-4 right-4 bottom-4 space-y-1">
                      <div className="font-display text-2xl font-bold text-[var(--paper)]">
                        Кодекс Астреи
                      </div>
                      <div className="text-xs sm:text-sm text-[var(--paper)]">
                        Открыто {unlockedCount}/{PLAYABLE_IDS.length} героев · {COMBO_PAIRS.length} связок ульт ·{' '}
                        {backups.length}/4 сейвов
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(
                      [
                        {
                          title: 'Профиль, Достижения и Бои',
                          sub: `12 вех командира, статистика и лента MVP (${claimableAch} доступно)`,
                          icon: Award,
                          alert: claimableAch > 0,
                          action: () => setModal({ type: 'profile' }),
                        },
                        {
                          title: 'Связки ультимейтов',
                          sub: `${COMBO_PAIRS.length} командных комбинаций для ${PLAYABLE_IDS.length} героев`,
                          icon: Trophy,
                          alert: false,
                          action: () => setModal({ type: 'combos' }),
                        },
                        {
                          title: 'Правила боя',
                          sub: 'Контр-фракции +30%, физ/маг урон, статусы',
                          icon: Shield,
                          alert: false,
                          action: () => setModal({ type: 'rules' }),
                        },
                        {
                          title: 'Зал трофеев',
                          sub: 'Награды лиги и медали испытаний',
                          icon: Trophy,
                          alert: false,
                          action: () => setModal({ type: 'trophies' }),
                        },
                        {
                          title: 'Боевые заклинания',
                          sub: `Активно: ${SPELL_MAP[prog.activeSpell].name}`,
                          icon: Shield,
                          alert: false,
                          action: () => setModal({ type: 'spell' }),
                        },
                        {
                          title: 'Хроники глав',
                          sub: `Сюжет всех 6 глав Астреи`,
                          icon: BookOpen,
                          alert: false,
                          action: () => setModal({ type: 'story', chapterIdx: currentChapter }),
                        },
                        {
                          title: 'Полигон и испытания',
                          sub: `Тренировка этапов и ${TRIALS.length} испытания на медали`,
                          icon: Swords,
                          alert: false,
                          action: () => setModal({ type: 'modes' }),
                        },
                        {
                          title: 'Менеджер ассетов',
                          sub: `Загружено ${ArtStore.getCustomCount()}/20 пользовательских слотов`,
                          icon: Compass,
                          alert: false,
                          action: () => setModal({ type: 'assets' }),
                        },
                        {
                          title: 'Сейв-Хранилище и Настройки',
                          sub: `Авто-сейвов: ${backups.length}/4 · Музыка · Экспорт JSON`,
                          icon: Settings,
                          alert: false,
                          action: () => setModal({ type: 'settings' }),
                        },
                      ] as const
                    ).map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.title}
                          type="button"
                          onClick={() => {
                            SFX.play('click');
                            item.action();
                          }}
                          className="min-w-[44px] min-h-[44px] relative u-card hover:bg-white/[0.04] p-3.5 text-left flex items-start gap-3 group"
                        >
                          <span className="w-10 h-10 rounded-2xl bg-white/[0.06] border border-[var(--brass)]/22 text-[var(--brass-soft)] flex items-center justify-center shrink-0">
                            <Icon className="w-5 h-5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-sm text-[var(--paper)] flex items-start justify-between gap-1">
                              <span className="leading-snug break-words">{item.title}</span>
                              <ArrowUpRight className="w-4 h-4 text-[var(--brass-soft)] opacity-60 group-hover:opacity-100 shrink-0" />
                            </div>
                            <p className="text-xs text-[var(--paper-2)] mt-0.5 leading-snug">{item.sub}</p>
                          </div>
                          {item.alert && (
                            <span className="absolute top-2.5 right-2.5 w-2.5 h-2.5 rounded-full bg-[var(--danger)] shadow" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </main>

        {/* UNIFIED PERSISTENT 5-TAB BOTTOM NAVIGATION BAR (Desktop & Mobile) */}
        <nav className="u-nav-wrap relative shrink-0 z-30 pt-2 px-2.5 pb-[max(8px,env(safe-area-inset-bottom))] text-[var(--paper-dim)]">
          <div className="u-nav-bar max-w-[640px] mx-auto grid grid-cols-5 items-stretch gap-1 rounded-2xl p-1">
            {(
              [
                {
                  key: 'home' as HubScreen,
                  label: 'Город',
                  Icon: Castle,
                  active: screen === 'home' || screen === 'summon' || screen === 'forge',
                  alert: cityHasAlert,
                  center: false,
                },
                {
                  key: 'arena' as HubScreen,
                  label: 'Пригород',
                  Icon: Compass,
                  active: screen === 'arena',
                  alert: suburbHasAlert,
                  center: false,
                },
                {
                  key: 'map' as HubScreen,
                  label: 'Кампания',
                  Icon: Swords,
                  active: screen === 'map' || screen === 'team',
                  alert: campaignHasAlert,
                  center: true,
                },
                {
                  key: 'heroes' as HubScreen,
                  label: 'Герои',
                  Icon: Users,
                  active: screen === 'heroes',
                  alert: heroesHasAlert,
                  center: false,
                },
                {
                  key: 'more' as HubScreen,
                  label: 'Кодекс',
                  Icon: BookOpen,
                  active: screen === 'more',
                  alert: codexHasAlert,
                  center: false,
                },
              ] as const
            ).map(({ key, label, Icon, active, alert, center }) => (
              <button
                key={key}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  if (key === 'map') setViewChapter(currentChapter);
                  goScreen(key);
                }}
                className={`min-w-[44px] relative min-h-[54px] sm:min-h-[56px] flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 px-1 rounded-xl transition-all ${
                  active
                    ? center
                      ? 'u-nav-seal'
                      : 'u-nav-active'
                    : center
                      ? 'u-nav-center-off'
                      : 'hover:bg-white/[0.06] hover:text-[var(--paper)]'
                }`}
              >
                {active && !center && <span className="u-nav-dot" aria-hidden="true" />}
                <span
                  className={`relative inline-flex items-center justify-center transition-transform ${
                    center
                      ? active
                        ? 'w-9 h-9 sm:w-10 sm:h-10 rounded-full u-nav-seal ring-2 ring-[var(--brass-light)]/80 -mt-1 sm:mt-0'
                        : 'w-8 h-8 sm:w-9 sm:h-9 rounded-full u-nav-center-off'
                      : ''
                  }`}
                >
                  <Icon
                    className={
                      center
                        ? 'w-4 h-4 sm:w-5 sm:h-5'
                        : active
                          ? 'w-5 h-5'
                          : 'w-5 h-5'
                    }
                  />
                  {alert && (
                    <span className="absolute -top-1.5 -right-2 w-4 h-4 rounded-full bg-[var(--danger)] border border-[var(--brass)]/205 text-white text-[9px] font-black flex items-center justify-center shadow">
                      !
                    </span>
                  )}
                </span>
                <span
                  className={`text-[9px] sm:text-xs font-bold tracking-tight truncate max-w-full ${
                    active
                      ? center
                        ? 'text-[var(--paper-white)]'
                        : 'text-[var(--brass-light)]'
                      : center
                        ? 'text-[var(--brass-soft)]'
                        : ''
                  }`}
                >
                  {label}
                </span>
              </button>
            ))}
          </div>
        </nav>
      </div>

      {/* Modals Layer */}
      <Suspense fallback={null}>
        <GameModals
        modal={modal}
        prog={prog}
        onReplayBattle={handleReplayBattle}
        artVersion={artVersion}
        musicEnabled={musicEnabled}
        backups={backups}
        onClose={() => setModal(null)}
        onSetModal={setModal}
        onToast={showToast}
        onUpgradeHero={handleUpgradeHero}
        onToggleSquad={handleToggleSquad}
        onPromoteHero={handlePromoteHero}
        onEquipItem={handleEquipItem}
        onUpgradeItemTier={handleUpgradeItemTier}
        onApplyPreset={(idx) => {
          SFX.play('click');
          const preset = PRESET_SQUADS[idx];
          const unlockedIds = preset.ids.filter((id) => isHeroUnlocked(prog, id));
          const lockedNames = preset.ids
            .filter((id) => !isHeroUnlocked(prog, id))
            .map((id) => HERO_DB[id].name);
          if (unlockedIds.length === 0) {
            showToast(`Сначала открой героев состава в Храме Призыва (${lockedNames.join(', ')})`);
            return;
          }
          const backfill = getUnlockedHeroIds(prog).filter((id) => !unlockedIds.includes(id));
          const finalSquad = [...unlockedIds, ...backfill].slice(0, 5);
          updateProg((prev) => {
            const nextLayouts = { ...(prev.layouts || {}) };
            delete nextLayouts[prev.format];
            return { ...prev, squad: finalSquad, layouts: nextLayouts };
          });
          setModal(null);
          showToast(
            lockedNames.length > 0
              ? `Состав применён частично (нужно призвать: ${lockedNames.join(', ')})`
              : `Применён состав: ${preset.name}`
          );
        }}
        onSaveSlot={(slot) => {
          SFX.play('click');
          updateProg((prev) => ({
            ...prev,
            savedTeams: {
              ...(prev.savedTeams || {}),
              [slot]: {
                format: prev.format,
                ids: [...prev.squad],
                layout: getSquadLayout(prev),
              },
            },
          }));
          showToast(`Строй сохранён в слот ${slot}`);
        }}
        onLoadSlot={(slot) => {
          const saved = prog.savedTeams?.[slot];
          if (!saved) return;
          SFX.play('click');
          const nextProg: GameProgress = {
            ...prog,
            format: saved.format,
            squad: [...saved.ids],
            layouts: {
              ...(prog.layouts || {}),
              [saved.format]: saved.layout.map((p) => [...p] as [number, number]),
            },
          };
          saveProgress(nextProg);
          setProg(nextProg);
          if (preBattle) {
            setPreBattle(
              buildPreBattleContext(
                preBattle.mode,
                nextProg,
                preBattle.stageNum ??
                  preBattle.towerFloor ??
                  preBattle.labyrinthRoom ??
                  preBattle.factionTowerFloor,
                preBattle.factionTowerFaction
              )
            );
          }
          setModal(null);
          showToast(`Загружен слот ${slot}`);
        }}
        onSelectSpell={(id: BattleSpellId) => {
          SFX.play('click');
          updateProg((p) => ({ ...p, activeSpell: id }));
          setModal(null);
          showToast(`Заклинание: ${SPELL_MAP[id].name}`);
        }}
        onSelectPlan={(plan) => {
          SFX.play('click');
          updateProg((p) => ({ ...p, plan }));
          setModal(null);
          showToast(`Тактика: ${['Натиск', 'Бастион', 'Импульс'][plan]}`);
        }}
        onPickFork={(choice) => {
          SFX.play('click');
          const next = { ...prog, forkL: choice };
          saveProgress(next);
          setProg(next);
          launchCampaignBattle(next);
        }}
        onClaimAfk={handleClaimAfk}
        onClaimQuest={handleClaimQuest}
        onClaimAllQuests={handleClaimAllQuests}
        onClaimAchievement={handleClaimAchievement}
        onSelectWish={(heroId) => {
          updateProg((p) => ({ ...p, summonWish: heroId }));
          showToast(`Избранный герой: ${HERO_DB[heroId].name}`);
        }}
        onSelectFaction={(faction) => {
          updateProg((p) => ({ ...p, summonFaction: faction }));
        }}
        onSummon={handleSummon}
        onExchangeDiamonds={handleExchangeDiamonds}
        onBuyMarketOffer={handleBuyMarketOffer}
        onRefreshMarket={handleRefreshMarket}
        onClaimRoadMilestone={handleClaimRoadMilestone}
        onClaimAllRoadMilestones={handleClaimAllRoadMilestones}
        onStartTraining={startTrainingBattle}
        onStartLegendBoss={startLegendBossBattle}
        onStartTower={startTowerBattle}
        onStartFactionTower={startFactionTowerBattle}
        onStartWorldBoss={startWorldBossBattle}
        onStartLeagueMatch={startLeagueMatch}
        onBeginCupMatch={() => {
          const b = getLeagueBook(prog);
          if (!b.rounds.length) b.rounds = [0, 1, 2, 3, 4, 5, 6];
          const nextProg = { ...prog, league: b };
          saveProgress(nextProg);
          setProg(nextProg);
          setModal({ type: 'draft', draft: createLeagueDraft(nextProg, b.rounds[0], 'cup') });
        }}
        onNextCampaignBattle={launchCampaignBattle}
        onOpenPrepFromResult={handleOpenPrepFromResult}
        onGoScreen={goScreen}
        onOpenChallengesTab={openChallenges}
        onOpenHeroStudio={openHeroStudio}
        onToggleSound={() => updateProg((p) => ({ ...p, muted: !p.muted }))}
        onToggleMusic={() => {
          SFX.unlock();
          setMusicEnabled((v) => !v);
        }}
        onToggleLite={() => updateProg((p) => ({ ...p, lite: !p.lite }))}
        onCycleSpeed={handleToggleSpeed}
        onToggleBattleView={() =>
          updateProg((p) => ({ ...p, battleView: p.battleView === '3d' ? 'side' : '3d' }))
        }
        onChangeSfxVolume={(v) => updateProg((p) => ({ ...p, sfxVolume: Math.max(0, Math.min(1, v)) }))}
        onToggleQuietHub={() => updateProg((p) => ({ ...p, quietHub: !p.quietHub }))}
        onCreateBackup={() => {
          SFX.play('coin');
          recordBackup(prog, 'Ручной сейв командира');
          showToast('Резервная копия сохранена в Сейв-Хранилище');
        }}
        onRestoreBackup={handleRestoreBackup}
        onExportJson={handleExportJson}
        onImportProgress={(imported) => {
          recordBackup(prog, 'Авто-сейв перед импортом JSON');
          saveProgress(imported);
          setProg(imported);
          setViewChapter(getChapterIndex(imported.stage));
          setModal(null);
          setScreen('map');
          showToast('Прогресс загружен из JSON');
        }}
        onResetProgress={() => {
          recordBackup(prog, 'Авто-сейв перед сбросом');
          const fresh = createDefaultProgress();
          saveProgress(fresh);
          setProg(fresh);
          setViewChapter(0);
          setModal(null);
          setScreen('map');
          showToast('Прогресс сброшен (старый сейв сохранён в Хранилище)');
        }}
        onOpenDraft={openDraft}
        onToggleAutoPush={handleToggleAutoPush}
        onTestHero={handleStartHeroTrial}
        onBuySeasonPremium={handleBuySeasonPremium}
        onClaimSeasonFree={handleClaimSeasonFree}
        onClaimSeasonPremium={handleClaimSeasonPremium}
        onClaimSeasonAll={handleClaimSeasonAll}
        onClaimWeeklyMission={handleClaimWeeklyMission}
        onClaimSeasonMission={handleClaimSeasonMission}
        onClaimSeasonRanks={handleClaimSeasonRanks}
        />
      </Suspense>

      {/* 5.1 Онбординг: карточка-подсказка поверх хаба или боя */}
      {tutorialVisibleStep !== null && (
        <TutorialOverlay
          step={tutorialVisibleStep}
          mode={battleConfig ? 'battle' : 'hub'}
          onNext={handleTutorialNext}
          onSkip={handleTutorialSkip}
        />
      )}

      {/* 6.6 Debug-оверлей: только при ?debug=1 в адресе */}
      {debugOn && (
        <DebugOverlay
          onSeedSave={() => {
            updateProg(debugSeedProgress);
            showToast('Отладка: сейв усилен (золото, алмазы, герои)');
          }}
        />
      )}

      {/* 5.6 «Что нового» после обновления service worker */}
      {swRelease && (
        <WhatsNewModal
          release={swRelease}
          onReload={() => window.location.reload()}
          onClose={() => setSwRelease(null)}
        />
      )}

      {/* Floating Toast Notification */}
      {toast && (
        <div className="fixed top-20 sm:top-16 left-1/2 -translate-x-1/2 z-[70] max-w-[92vw] px-4 py-2 rounded-xl u-plaque border-[var(--cinnabar-2)]/50 text-[var(--brass-light)] text-xs font-bold text-center pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
}

function BattleFallback() {
  return (
    <div className="h-dvh w-full max-w-[430px] mx-auto bg-[var(--ink-900)] text-[var(--paper)] flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 rounded-full border-2 border-[var(--brass)]/30 border-t-[var(--brass)] animate-spin" />
        <span className="text-xs font-bold text-[var(--paper-2)]">Загрузка арены…</span>
      </div>
    </div>
  );
}

export default App;

