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
import { battleStarKey, battleStarsReward } from './game/combatRules';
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
  const [prog, setProg] = useState<GameProgress>(() => loadProgress());
  const [backups, setBackups] = useState<SaveBackupEntry[]>(() => loadSaveBackups());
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
  const [toast, setToast] = useState<string | null>(null);
  const [musicEnabled, setMusicEnabled] = useState(false);
  const [powerDelta, setPowerDelta] = useState<{ delta: number; seq: number } | null>(null);
  const prevPowerRef = useRef<number>(getSquadPower(prog));
  const progRef = useRef<GameProgress>(prog);

  const animatedGold = useAnimatedNumber(prog.gold);
  const animatedDiamonds = useAnimatedNumber(prog.diamonds);
  progRef.current = prog;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);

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

  const recordBackup = useCallback((snapshotProg: GameProgress, reason: string) => {
    const updated = createSaveBackup(snapshotProg, reason);
    setBackups(updated);
  }, []);

  const updateProg = useCallback(
    (updater: (prev: GameProgress) => GameProgress) => {
      setProg((prev) => {
        const next = updater(prev);
        if (!saveProgress(next)) {
          showToast('Запись недоступна. Экспортируй JSON в настройках.');
        }
        return next;
      });
    },
    [showToast]
  );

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

  const launchCampaignBattle = useCallback(
    (currentProg?: GameProgress) => {
      const p = currentProg || prog;
      if (p.stage > MAX_CAMPAIGN_STAGE) {
        openChallenges('labyrinth');
        return;
      }
      if (p.stage === 3 && !p.forkL) {
        setModal({ type: 'fork' });
        return;
      }
      setModal(null);
      setPreBattle(null);
      setBattleRunId((r) => r + 1);
      setBattleConfig({
        prog: p,
        training: false,
        practice: 4,
        trial: -1,
        leagueMatch: null,
      });
    },
    [prog, openChallenges]
  );

  const openCampaignPrep = useCallback(
    (currentProg?: GameProgress) => {
      const p = currentProg || prog;
      if (p.stage > MAX_CAMPAIGN_STAGE) {
        openChallenges('labyrinth');
        return;
      }
      if (p.stage === 3 && !p.forkL) {
        setModal({ type: 'fork' });
        return;
      }
      SFX.play('click');
      setModal(null);
      setPreBattle(buildPreBattleContext('campaign', p, p.stage));
    },
    [prog, openChallenges]
  );

  const openTowerPrep = useCallback(
    (floor: number) => {
      SFX.play('click');
      setModal(null);
      setPreBattle(buildPreBattleContext('tower', prog, Math.max(1, floor)));
    },
    [prog]
  );

  const openElitePrep = useCallback(
    (stageNum: number) => {
      if (!isStageEliteUnlocked(prog, stageNum)) {
        showToast('Элита открывается после прохождения этапа');
        return;
      }
      SFX.play('click');
      setModal(null);
      setPreBattle(buildPreBattleContext('elite', prog, stageNum));
    },
    [prog, showToast]
  );

  const openDifficultyPrep = useCallback(
    (stageNum: number, difficulty: 'hard' | 'night') => {
      if (difficulty === 'hard' && !isStageHardUnlocked(prog, stageNum)) {
        showToast('Героическая сложность открывается после прохождения этапа');
        return;
      }
      if (difficulty === 'night' && !isStageNightUnlocked(prog, stageNum)) {
        showToast('Кошмарная сложность открывается после героической');
        return;
      }
      SFX.play('click');
      setModal(null);
      setPreBattle(buildPreBattleContext('campaign', prog, stageNum, undefined, difficulty));
    },
    [prog, showToast]
  );

  const openWorldBossPrep = useCallback(() => {
    SFX.play('click');
    setModal(null);
    setPreBattle(buildPreBattleContext('boss', prog));
  }, [prog]);

  const openLabyrinthPrep = useCallback(
    (room: number) => {
      SFX.play('click');
      setModal(null);
      setPreBattle(buildPreBattleContext('labyrinth', prog, Math.min(LABYRINTH_MAX_ROOMS, Math.max(1, room))));
    },
    [prog]
  );

  const openFactionTowerPrep = useCallback(
    (faction: StandardFactionId, floor: number) => {
      const eligible = getFactionTowerEligibleIds(prog, faction);
      if (eligible.length === 0) {
        showToast('Нет открытых героев этой фракции — призови их в Храме');
        return;
      }
      SFX.play('click');
      setModal(null);
      setPreBattle(
        buildPreBattleContext(
          'faction_tower',
          prog,
          Math.min(FACTION_TOWER_MAX_FLOOR, Math.max(1, floor)),
          faction
        )
      );
    },
    [prog, showToast]
  );

  const confirmPreBattle = useCallback(() => {
    if (!preBattle) return;
    const ctx = preBattle;
    setPreBattle(null);
    setModal(null);
    setBattleRunId((r) => r + 1);
    if (ctx.mode === 'campaign') {
      setBattleConfig({
        prog,
        training: false,
        practice: 4,
        trial: -1,
        leagueMatch: null,
        stage: ctx.stageNum,
        difficulty: ctx.difficulty,
      });
    } else if (ctx.mode === 'elite') {
      setBattleConfig({
        prog,
        training: false,
        practice: 1,
        trial: -1,
        leagueMatch: null,
        eliteStage: ctx.stageNum ?? 1,
      });
    } else if (ctx.mode === 'tower') {
      setBattleConfig({
        prog,
        training: false,
        practice: 1,
        trial: -1,
        leagueMatch: null,
        towerFloor: ctx.towerFloor ?? 1,
      });
    } else if (ctx.mode === 'faction_tower' && ctx.factionTowerFaction) {
      setBattleConfig({
        prog,
        training: false,
        practice: 1,
        trial: -1,
        leagueMatch: null,
        factionTower: {
          faction: ctx.factionTowerFaction,
          floor: ctx.factionTowerFloor ?? 1,
          squadIds: getFactionTowerSquadIds(prog, ctx.factionTowerFaction),
        },
      });
    } else if (ctx.mode === 'boss') {
      setBattleConfig({
        prog,
        training: false,
        practice: 4,
        trial: -1,
        leagueMatch: null,
        worldBoss: true,
      });
    } else if (ctx.mode === 'labyrinth') {
      const lab = prog.labyrinth || createDefaultLabyrinthRun();
      setBattleConfig({
        prog,
        training: false,
        practice: 1,
        trial: -1,
        leagueMatch: null,
        labyrinthRoom: ctx.labyrinthRoom ?? lab.room,
        labyrinthRelics: [...lab.relics],
        labyrinthHpPct: { ...lab.allyHpPct },
        labyrinthBranch: lab.branch ?? 'standard',
        labyrinthMercenary: lab.mercenaryId ?? null,
      });
    }
  }, [preBattle, prog]);

  const startTrainingBattle = useCallback(
    (stageNum: number, trialIdx: number) => {
      if (trialIdx === 1) {
        const layout = getSquadLayout(prog);
        if (!layout.some(([, row]) => row === 2)) {
          showToast('Сначала поставь хотя бы одного героя в задний ряд');
          return;
        }
      }
      setModal(null);
      setBattleRunId((r) => r + 1);
      setBattleConfig({
        prog,
        training: true,
        practice: stageNum,
        trial: trialIdx,
        leagueMatch: null,
      });
    },
    [prog, showToast]
  );

  const startTowerBattle = useCallback(
    (floor: number) => {
      SFX.play('click');
      setModal(null);
      setBattleRunId((r) => r + 1);
      setBattleConfig({
        prog,
        training: false,
        practice: 1,
        trial: -1,
        leagueMatch: null,
        towerFloor: Math.max(1, floor),
      });
    },
    [prog]
  );

  const startFactionTowerBattle = useCallback(
    (faction: StandardFactionId, floor: number) => {
      const eligible = getFactionTowerEligibleIds(prog, faction);
      if (eligible.length === 0) {
        showToast('Нет открытых героев этой фракции');
        return;
      }
      SFX.play('click');
      setModal(null);
      setBattleRunId((r) => r + 1);
      setBattleConfig({
        prog,
        training: false,
        practice: 1,
        trial: -1,
        leagueMatch: null,
        factionTower: {
          faction,
          floor: Math.min(FACTION_TOWER_MAX_FLOOR, Math.max(1, floor)),
          squadIds: getFactionTowerSquadIds(prog, faction),
        },
      });
    },
    [prog, showToast]
  );

  const startLegendBossBattle = useCallback(
    (idx: number) => {
      const def = LEGEND_BOSSES[idx];
      if (!def) return;
      if (!isLegendBossUnlocked(prog, idx)) {
        showToast(`Босс-легенда откроется после главы ${def.chapter + 1}`);
        return;
      }
      SFX.play('click');
      setModal(null);
      setBattleRunId((r) => r + 1);
      setBattleConfig({
        prog,
        training: false,
        practice: def.stage,
        trial: -1,
        leagueMatch: null,
        legendBoss: idx,
      });
    },
    [prog, showToast]
  );

  const handleOpenPrepFromResult = useCallback(
    (res: BattleResultData) => {
      setModal(null);
      if (res.difficulty) {
        setPreBattle(buildPreBattleContext('campaign', prog, res.stage, undefined, res.difficulty));
        return;
      }
      if (res.factionTower) {
        openFactionTowerPrep(res.factionTower.faction, res.factionTower.floor);
      } else if (res.towerFloor) {
        openTowerPrep(res.towerFloor);
      } else if (res.labyrinthRoom) {
        openLabyrinthPrep(res.labyrinthRoom);
      } else {
        openCampaignPrep();
      }
    },
    [openFactionTowerPrep, openTowerPrep, openLabyrinthPrep, openCampaignPrep, prog]
  );

  const startWorldBossBattle = useCallback(() => {
    SFX.play('click');
    setModal(null);
    setBattleRunId((r) => r + 1);
    setBattleConfig({
      prog,
      training: false,
      practice: 4,
      trial: -1,
      leagueMatch: null,
      worldBoss: true,
    });
  }, [prog]);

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

  const openDraft = useCallback(
    (rivalIdx: number, kind: 'duel' | 'cup' | 'week') => {
      SFX.play('click');
      setModal({ type: 'draft', draft: createLeagueDraft(prog, rivalIdx, kind) });
    },
    [prog]
  );

  const startLeagueMatch = useCallback(
    (draft: LeagueDraft) => {
      const b = getLeagueBook(prog);
      b.order = draft.order;
      const nextProg = { ...prog, league: b };
      saveProgress(nextProg);
      setProg(nextProg);
      setModal(null);
      setBattleRunId((r) => r + 1);
      setBattleConfig({
        prog: nextProg,
        training: true,
        practice: 3,
        trial: -1,
        leagueMatch: draft,
      });
    },
    [prog]
  );

  const handleRestartBattle = useCallback(() => {
    setBattleRunId((r) => r + 1);
    setBattleConfig((prev) => (prev ? { ...prev, prog } : null));
  }, [prog]);

  /** N01: «Повторить без наград» — тот же исходный бой (состав, режим, сид), без наград. */
  const handleReplayBattle = useCallback(() => {
    const base = lastBattleConfigRef.current;
    const rep = lastResult?.replay;
    if (!base || !rep) return;
    setModal((m) => (m && m.type === 'result' ? null : m));
    setBattleRunId((r) => r + 1);
    setBattleConfig({ ...base, replay: rep });
  }, [lastResult]);

  const handleToggleSpeed = useCallback(() => {
    SFX.play('click');
    updateProg((p) => {
      const cur = getEffectiveSpeed(p);
      const nextSpeed: 1 | 2 | 3 = cur === 1 ? 2 : cur === 2 ? 3 : 1;
      return { ...p, speedMode: nextSpeed, fast: nextSpeed > 1 };
    });
  }, [updateProg]);

  /** HUD Blood сообщил о смене Авто/скорости — сохраняем в прогресс. */
  const handleBloodSettings = useCallback(
    (settings: { auto: boolean; speed: number }) => {
      const speedMode: 1 | 2 | 3 = settings.speed >= 4 ? 3 : settings.speed >= 2 ? 2 : 1;
      updateProg((p) => {
        const prevSpeedMode = p.speedMode ?? (p.fast ? 2 : 1);
        const prevAuto = p.auto !== false;
        if (prevAuto === settings.auto && prevSpeedMode === speedMode) return p;
        return { ...p, auto: settings.auto, speedMode, fast: speedMode > 1 };
      });
    },
    [updateProg]
  );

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

      // Compute MVP & battle history entry
      const sortedAllies = [...res.allies].sort(
        (a, b) => b.dmgDealt + b.healDone - (a.dmgDealt + a.healDone)
      );
      const mvp = sortedAllies[0];
      const totalDmg = res.worldBoss
        ? res.bossDamageDealt ?? res.allies.reduce((s, a) => s + a.dmgDealt, 0)
        : res.allies.reduce((s, a) => s + a.dmgDealt, 0);

      const mode: BattleHistoryEntry['mode'] = res.worldBoss
        ? 'boss'
        : res.labyrinthRoom
          ? 'labyrinth'
          : res.factionTower
            ? 'faction_tower'
            : res.towerFloor
              ? 'tower'
              : res.leagueMatch
                ? 'league'
                : res.trial >= 0
                  ? 'trial'
                  : res.training
                    ? 'training'
                    : res.eliteStage
                      ? 'elite'
                      : res.legendBoss !== undefined
                        ? 'elite'
                        : 'campaign';

      const title = res.worldBoss
        ? 'Мировой Лорд'
        : res.labyrinthRoom
          ? `Лабиринт · Зал ${res.labyrinthRoom}/${LABYRINTH_MAX_ROOMS}`
          : res.factionTower
            ? `${FACTION_TOWER_META[res.factionTower.faction].title} · Эт. ${res.factionTower.floor}`
            : res.towerFloor
              ? `Ярус ${res.towerFloor}`
              : res.leagueMatch
                ? res.leagueMatch.name
                : res.trial >= 0
                  ? TRIALS[res.trial].name
                  : res.legendBoss !== undefined
                    ? `Легенда · ${LEGEND_BOSSES[res.legendBoss].name}`
                    : res.eliteStage
                      ? `Элита · ${getStageLabel(res.stage)} · ${getStageName(res.stage)}`
                      : res.difficulty
                      ? `${res.difficulty === 'night' ? 'Кошмар' : 'Героик'} · ${getStageLabel(res.stage)} · ${getStageName(res.stage)}`
                      : `${getStageLabel(res.stage)} · ${getStageName(res.stage)}`;

      const historyEntry: BattleHistoryEntry = {
        ts: Date.now(),
        title,
        mode,
        win: res.win,
        mvpId: mvp?.id,
        mvpName: mvp?.name,
        totalDmg,
        combos: res.events.combo,
      };

      let autoBackupLabel: string | null = null;

      const applyBattleResult = (prev: GameProgress): GameProgress => {
        const next: GameProgress = { ...prev };

        // Update Account Stats & Battle History
        const prevStats = getAccountStats(prev);
        const heroUsage = { ...prevStats.heroUsage };
        res.allies.forEach((u) => {
          if (PLAYABLE_IDS.includes(u.id as PlayableHeroId)) {
            const hid = u.id as PlayableHeroId;
            heroUsage[hid] = (heroUsage[hid] || 0) + 1;
          }
        });
        next.stats = {
          ...prevStats,
          battles: prevStats.battles + 1,
          wins: prevStats.wins + (res.win ? 1 : 0),
          combosTriggered: prevStats.combosTriggered + res.events.combo,
          bossInterrupts: prevStats.bossInterrupts + res.interrupts,
          heroUsage,
        };
        next.history = [historyEntry, ...(prev.history || [])].slice(0, 20);

        // Рекорд звёзд этапа (кампания/сложности/элита): храним только лучший результат.
        if (res.win && res.stars !== undefined && res.stars > 0) {
          const starKey = battleStarKey(res);
          const prevStars = prev.battleStars ?? {};
          const bestBefore = prevStars[starKey] ?? 0;
          if (bestBefore < res.stars) {
            next.battleStars = { ...prevStars, [starKey]: res.stars };
          }
          const starBonus = battleStarsReward(bestBefore, res.stars);
          if (starBonus > 0) {
            next.gold += starBonus;
            res.starBonus = starBonus;
          }
        }

        // Update Daily Quests
        const q = { ...getDailyQuests(prev) };
        if (res.win || res.worldBoss) q.battlesWon += 1;
        if (res.events.combo > 0) q.upgradesOrCombos += res.events.combo;
        next.quests = q;

        // Сложность кампании (героическая/кошмарная): свои списки пройденных этапов + GP.
        if (res.difficulty) {
          if (res.win) {
            const stNum = res.stage;
            const listKey = res.difficulty === 'night' ? 'nightCleared' : 'hardCleared';
            const cleared = prev[listKey] ?? [];
            const firstClear = !cleared.includes(stNum);
            next.gold += res.goldEarned;
            next.diamonds += res.diamondsEarned;
            if (res.shardsEarned) {
              const applied = applyHeroShards(next.owned, res.shardsEarned.heroId, res.shardsEarned.count);
              next.owned = applied.nextOwned;
              if (applied.unlockedNow) autoBackupLabel = `Открыт герой: ${HERO_DB[res.shardsEarned.heroId].name}`;
            }
            if (firstClear) {
              next[listKey] = [...cleared, stNum].sort((a, b) => a - b);
              if (!autoBackupLabel && res.difficulty === 'night') {
                autoBackupLabel = `Кошмарный этап ${getStageLabel(stNum)} пройден`;
              }
            }
            const gp = getBaseGpForEvent('campaign', { stage: stNum, difficulty: res.difficulty });
            let s = addSeasonGp(next, gp, 'campaign').prog;
            s = { ...s, season: applySeasonMissionProgress(s.season, 'hard_clear', 1) };
            next.season = s.season;
          }
          return next;
        }

        // Босс-легенда (3.4): золото за каждую победу; алмазы, свиток, осколки и титул — за первое прохождение.
        if (res.legendBoss !== undefined) {
          const def = LEGEND_BOSSES[res.legendBoss];
          if (res.win && def) {
            const cleared = prev.legendCleared ?? [];
            const firstClear = !cleared.includes(res.legendBoss);
            next.gold += res.goldEarned;
            next.diamonds += res.diamondsEarned;
            if (res.scrollsEarned) next.scrolls = (prev.scrolls ?? 0) + res.scrollsEarned;
            if (res.shardsEarned) {
              const applied = applyHeroShards(next.owned, res.shardsEarned.heroId, res.shardsEarned.count);
              next.owned = applied.nextOwned;
              next.gold += applied.bonusGold;
              if (applied.unlockedNow) autoBackupLabel = `Открыт герой: ${HERO_DB[res.shardsEarned.heroId].name}`;
            }
            if (firstClear) {
              next.legendCleared = [...cleared, res.legendBoss].sort((a, b) => a - b);
              next.titles = Array.from(new Set([...(next.titles || []), def.title]));
              if (!autoBackupLabel) autoBackupLabel = `Титул получен: ${def.title}`;
            }
          }
          return next;
        }

        // Elite Campaign Stage: награды только за победу; первое прохождение отмечает этап.
        if (res.eliteStage) {
          if (res.win) {
            const eliteStageNum = res.eliteStage;
            const cleared = prev.eliteCleared ?? [];
            const firstClear = !cleared.includes(eliteStageNum);
            next.gold += res.goldEarned;
            next.diamonds += res.diamondsEarned;
            if (res.shardsEarned) {
              const applied = applyHeroShards(
                next.owned,
                res.shardsEarned.heroId,
                res.shardsEarned.count
              );
              next.owned = applied.nextOwned;
              next.gold += applied.bonusGold;
              if (applied.unlockedNow) {
                autoBackupLabel = `Открыт герой: ${HERO_DB[res.shardsEarned.heroId].name}`;
              }
            }
            if (firstClear) {
              next.eliteCleared = [...cleared, eliteStageNum].sort((a, b) => a - b);
              if (!autoBackupLabel) {
                autoBackupLabel = `Элитный этап ${getStageLabel(eliteStageNum)} пройден`;
              }
            }
            // Сезон: GP за элиту + прогресс миссии «элитные этапы».
            let s = addSeasonGp(next, getBaseGpForEvent('elite', { stage: eliteStageNum }), 'elite').prog;
            s = { ...s, season: applySeasonMissionProgress(s.season, 'elite_clear', 1) };
            next.season = s.season;
          }
          return next;
        }

        // World Boss Rewards & Best Record
        if (res.worldBoss) {
          const dmg = res.bossDamageDealt ?? totalDmg;
          next.gold += res.goldEarned;
          next.diamonds += res.diamondsEarned;
          const newBest = dmg > (prev.worldBossBest ?? 0);
          if (newBest) {
            next.worldBossBest = dmg;
            autoBackupLabel = `Рекорд Мирового Лорда: ${dmg.toLocaleString('ru-RU')}`;
          }
          // Сезон: GP за рекорд урона (новый порог / новый максимум).
          if (newBest) {
            let s = addSeasonGp(next, getBaseGpForEvent('world_boss'), 'world_boss').prog;
            s = { ...s, season: applySeasonMissionProgress(s.season, 'world_boss_thresh', 1) };
            next.season = s.season;
          }
          return next;
        }

        // Roguelike Labyrinth of Ember Progression
        if (res.labyrinthRoom) {
          const prevLab = prev.labyrinth || createDefaultLabyrinthRun();
          const nextHpPct: Partial<Record<PlayableHeroId, number>> = {
            ...prevLab.allyHpPct,
            ...(res.survivingHpPct || {}),
          };
          if (res.win) {
            next.gold += res.goldEarned;
            next.diamonds += res.diamondsEarned;
            next.scrolls = (prev.scrolls ?? 0) + (res.scrollsEarned ?? 0);
            // Сезон: GP за зал + бонус за закрытый забег.
            const runComplete = res.labyrinthRoom >= LABYRINTH_MAX_ROOMS;
            let s = addSeasonGp(next, getBaseGpForEvent('labyrinth') + (runComplete ? 15 : 0), 'labyrinth').prog;
            s = { ...s, season: applySeasonMissionProgress(s.season, 'labyrinth_run', runComplete ? 1 : 0) };
            next.season = s.season;
            if (prevLab.relics.includes('moon_blessing')) {
              (Object.keys(nextHpPct) as PlayableHeroId[]).forEach((hid) => {
                const v = nextHpPct[hid];
                if (v !== undefined && v > 0) {
                  nextHpPct[hid] = Math.min(1, v + 0.18);
                }
              });
            }
            if (res.labyrinthRoom >= LABYRINTH_MAX_ROOMS) {
              const clears = prevLab.clears + 1;
              next.labyrinth = {
                ...prevLab,
                room: LABYRINTH_MAX_ROOMS,
                completed: true,
                clears,
                pendingChoices: [],
                allyHpPct: nextHpPct,
                branch: 'standard',
              };
              autoBackupLabel = `Пройден Лабиринт Зари (забег #${clears})`;
            } else {
              next.labyrinth = {
                ...prevLab,
                room: res.labyrinthRoom + 1,
                pendingChoices: rollRelicChoices(prevLab.relics, prevLab.branch === 'elite'),
                allyHpPct: nextHpPct,
                branch: 'standard',
              };
            }
          } else {
            next.labyrinth = {
              ...prevLab,
              allyHpPct: nextHpPct,
            };
          }
          setChallengesTab('labyrinth');
          return next;
        }

        // Faction Tower Progression
        if (res.factionTower) {
          const { faction, floor } = res.factionTower;
          if (res.win) {
            next.gold += res.goldEarned;
            next.diamonds += res.diamondsEarned;
            next.scrolls = (prev.scrolls ?? 0) + (res.scrollsEarned ?? 0);
            if (res.shardsEarned) {
              const applied = applyHeroShards(
                next.owned,
                res.shardsEarned.heroId,
                res.shardsEarned.count
              );
              next.owned = applied.nextOwned;
              next.gold += applied.bonusGold;
              if (applied.unlockedNow) {
                autoBackupLabel = `Открыт герой: ${HERO_DB[res.shardsEarned.heroId].name}`;
              }
            }
            const curFloor = getFactionTowerFloor(prev, faction);
            if (curFloor === floor && floor <= FACTION_TOWER_MAX_FLOOR) {
              next.factionTowers = { ...(prev.factionTowers || {}), [faction]: floor + 1 };
              if (floor % 5 === 0) {
                autoBackupLabel = `${FACTION_TOWER_META[faction].title} · Страж #${floor}`;
              }
            }
            let s = addSeasonGp(next, getBaseGpForEvent('faction_tower', { floor }), 'faction_tower').prog;
            s = { ...s, season: applySeasonMissionProgress(s.season, 'faction_floor', 1) };
            next.season = s.season;
          }
          setChallengesTab('faction');
          return next;
        }

        // Tower of Ember Progression (бесконечная после 40-го яруса)
        if (res.towerFloor) {
          if (res.win) {
            next.gold += res.goldEarned;
            next.diamonds += res.diamondsEarned;
            next.scrolls = (prev.scrolls ?? 0) + (res.scrollsEarned ?? 0);
            const advanced = (prev.towerFloor ?? 1) === res.towerFloor;
            if (advanced) {
              next.towerFloor = res.towerFloor + 1;
              if (res.towerFloor % 5 === 0) {
                autoBackupLabel = `Пройден босс Башни · Ярус ${res.towerFloor}`;
              }
            }
            // Сезон: GP за ярус + прогресс миссий восхождения.
            let s = addSeasonGp(next, getBaseGpForEvent('tower', { floor: res.towerFloor }), 'tower').prog;
            s = { ...s, season: applySeasonMissionProgress(s.season, 'tower_floors', 1) };
            next.season = s.season;
            // Рекорд высоты (бесконечная башня): награда за каждый новый рекорд.
            if (res.towerFloor > (prev.towerBest ?? 0)) {
              next.towerBest = res.towerFloor;
              const rec = getTowerRecordReward(res.towerFloor);
              next.gold += rec.gold;
              const curShards = next.owned[rec.heroId]?.shards ?? 0;
              next.owned = { ...next.owned, [rec.heroId]: { ...next.owned[rec.heroId], shards: curShards + rec.shards } };
              if (!autoBackupLabel) autoBackupLabel = `Новый рекорд Башни: Ярус ${res.towerFloor}`;
            }
          }
          return next;
        }

        // League Match Post-Processing
        if (res.leagueMatch) {
          const m = res.leagueMatch;
          const e = [...m.events].reverse().find((x) => x.key) || m.events[m.events.length - 1];
          const logText = `${m.change.split(' · ')[0]} · ${
            m.kind === 'cup' ? 'Кубок' : m.kind === 'week' ? 'Неделя' : 'Дуэль'
          } · ${res.win ? 'победа' : 'поражение'} · ${e?.s || 'Время вышло'}`;

          const b = getLeagueBook(prev);
          b.log.unshift({ id: m.i, win: res.win, text: logText });
          b.log = b.log.slice(0, 24);
          if (res.win) {
            const award = m.kind === 'week' ? getWeekNumber() : m.i;
            if (!b.wins.includes(award)) b.wins = [award, ...b.wins].slice(0, 12);
          }
          if (m.kind === 'cup') {
            const opponents = b.rounds.slice(1);
            if (!res.win) opponents.unshift(m.i);
            if (res.win && !opponents.length) {
              if (!b.wins.includes(8)) b.wins = [8, ...b.wins].slice(0, 12);
              m.champion = true;
              autoBackupLabel = 'Победа в Кубке Лиги';
            }
            let advancing = opponents;
            do {
              const roundNext: number[] = [];
              for (let k = 0; k < advancing.length; k += 2) {
                const x = advancing[k];
                const y = advancing[k + 1];
                if (y === undefined) {
                  roundNext.push(x);
                  continue;
                }
                const victor = simulateQuickAiMatch(x, y);
                const loser = victor === x ? y : x;
                b.log.unshift({
                  id: victor,
                  win: true,
                  text: `Кубок · ИИ побеждает ${RIVALS[loser].name} · быстрый расчёт`,
                });
                b.log = b.log.slice(0, 24);
                roundNext.push(victor);
              }
              advancing = roundNext;
            } while (!res.win && advancing.length > 1);
            b.rounds = res.win ? advancing : [];
            if (!res.win && advancing.length > 0) {
              m.winner = RIVALS[advancing[0]].name;
            }
          }
          next.league = b;
          // Сезон лиги: 10 туров + плей-офф между дивизионами.
          const leagueSeason = applyLeagueSeasonResult(next, m.i, res.win);
          next.league = leagueSeason.league;
          if (leagueSeason.title) {
            next.titles = Array.from(new Set([...(next.titles || []), leagueSeason.title]));
          }
          if (leagueSeason.reward) {
            next.gold += leagueSeason.reward.gold;
            next.diamonds += leagueSeason.reward.diamonds;
          }
          if (leagueSeason.event) {
            showToast(leagueSeason.event);
            if (leagueSeason.title) autoBackupLabel = leagueSeason.event;
          }
          // Сезон: GP за победу в лиге (кубок даёт +20).
          if (res.win) {
            const isCupWin = m.kind === 'cup' && Boolean(m.champion);
            let s = addSeasonGp(next, isCupWin ? getBaseGpForEvent('league_cup') : getBaseGpForEvent('league'), isCupWin ? 'league_cup' : 'league').prog;
            s = { ...s, season: applySeasonMissionProgress(s.season, 'league_battles', 1) };
            next.season = s.season;
          }
          return next;
        }

        // Campaign / Trial Post-Processing
        if (res.win && !res.training && !res.eliteStage && prev.stage === res.stage) {
          next.gold += res.goldEarned;
          next.diamonds += res.diamondsEarned;
          if (res.stage % 4 === 0) {
            next.scrolls = (prev.scrolls ?? 0) + (res.scrollsEarned ?? 0);
            autoBackupLabel = `Победа над боссом ${getStageLabel(res.stage)}`;
          }
          // Сезон: GP за победу в кампании + прогресс миссий.
          let s = addSeasonGp(next, getBaseGpForEvent('campaign', { stage: res.stage }), 'campaign').prog;
          s = { ...s, season: applySeasonMissionProgress(s.season, 'campaign_tower_wins', 1) };
          next.season = s.season;
          next.stage = prev.stage + 1;
          setViewChapter(getChapterIndex(next.stage));
        }
        // Сезон: испытание (полигон/испытания) — GP за победу в испытании.
        if (res.trial >= 0 && res.win && !res.training) {
          const s = addSeasonGp(next, getBaseGpForEvent('trial'), 'trial').prog;
          next.season = s.season;
        }
        if (res.trial >= 0 && res.win) {
          const medals: [boolean, boolean, boolean] = prev.medals
            ? ([...prev.medals] as [boolean, boolean, boolean])
            : [false, false, false];
          const firstMedal = !medals[res.trial];
          medals[res.trial] = true;
          next.medals = medals;
          const weeklyHero = getWeeklyTrialHero();
          if (firstMedal && res.allies.some((a) => a.id === weeklyHero)) {
            next.gold += WEEKLY_TRIAL_REWARD.gold;
            next.diamonds += WEEKLY_TRIAL_REWARD.diamonds;
            showToast(`Герой недели в испытании: +${WEEKLY_TRIAL_REWARD.gold} золота, +${WEEKLY_TRIAL_REWARD.diamonds} алмазов`);
          }
        }
        return next;
      };

      const nextProg = applyBattleResult(progRef.current);
      updateProg(() => nextProg);

      if (autoBackupLabel) {
        recordBackup(nextProg, autoBackupLabel);
      }

      setLastResult(res);
      setModal({ type: 'result', result: res });
    },
    [updateProg, recordBackup]
  );

  // Squad & Progression Actions
  const handleMoveHero = (selectedIdx: number, targetCell: number) => {
    SFX.play('click');
    const col = targetCell % 3;
    const row = Math.floor(targetCell / 3);
    updateProg((prev) => {
      const current = getSquadLayout(prev);
      const occupantIdx = current.findIndex(([c, r]) => c === col && r === row);
      const nextLayout = current.map((p) => [...p] as [number, number]);
      if (occupantIdx >= 0 && occupantIdx !== selectedIdx) {
        nextLayout[occupantIdx] = nextLayout[selectedIdx];
      }
      nextLayout[selectedIdx] = [col, row];
      return {
        ...prev,
        layouts: { ...(prev.layouts || {}), [prev.format]: nextLayout },
      };
    });
  };

  const handleUpgradeHero = (id: PlayableHeroId, returnToResult?: boolean) => {
    if (!isHeroUnlocked(prog, id)) return;
    const own = prog.owned[id];
    const cost = own.level * 180;
    if (prog.gold < cost) {
      showToast('Недостаточно золота');
      return;
    }
    SFX.play('levelup');
    updateProg((prev) => {
      const q = { ...getDailyQuests(prev) };
      q.upgradesOrCombos += 1;
      const upSeason = applySeasonMissionProgress(prev.season, 'hero_upgrades', 1);
      return {
        ...prev,
        gold: prev.gold - prev.owned[id].level * 180,
        quests: q,
        season: upSeason,
        owned: {
          ...prev.owned,
          [id]: { ...prev.owned[id], level: prev.owned[id].level + 1 },
        },
      };
    });
    showToast(`${HERO_DB[id].name} · Ур. ${own.level + 1}`);
    if (returnToResult && lastResult) {
      const updated = { ...lastResult, improvedHero: id };
      setLastResult(updated);
      setModal({ type: 'result', result: updated });
    } else {
      setModal(null);
    }
  };

  const handleQuickLevelUp = (id: PlayableHeroId, steps: 1 | 5): boolean => {
    if (!isHeroUnlocked(prog, id)) return false;
    const startLvl = prog.owned[id].level;
    let totalCost = 0;
    for (let i = 0; i < steps; i++) totalCost += (startLvl + i) * 180;
    if (prog.gold < totalCost) {
      showToast('Недостаточно золота');
      return false;
    }
    SFX.play('levelup');
    updateProg((prev) => {
      const q = { ...getDailyQuests(prev) };
      q.upgradesOrCombos += 1;
      const upSeason = applySeasonMissionProgress(prev.season, 'hero_upgrades', 1);
      return {
        ...prev,
        gold: prev.gold - totalCost,
        quests: q,
        season: upSeason,
        owned: {
          ...prev.owned,
          [id]: { ...prev.owned[id], level: prev.owned[id].level + steps },
        },
      };
    });
    return true;
  };

  const handleResetHeroLevel = (id: PlayableHeroId) => {
    const own = prog.owned[id];
    if (!own || own.level <= 1) return;
    const refund = getHeroResetRefund(own.level);
    SFX.play('reset');
    updateProg((prev) => ({
      ...prev,
      gold: prev.gold + refund,
      owned: {
        ...prev.owned,
        [id]: { ...prev.owned[id], level: 1 },
      },
    }));
    showToast(`${HERO_DB[id].name} сброшен · +${refund.toLocaleString('ru-RU')} золота`);
  };

  const handleUnlockHeroFromShards = (id: PlayableHeroId) => {
    const own = prog.owned[id];
    const req = HERO_DB[id].unlockShards ?? 30;
    if (!own || isHeroUnlocked(prog, id) || (own.shards ?? 0) < req) return;
    SFX.play('victory');
    const next: GameProgress = {
      ...prog,
      owned: {
        ...prog.owned,
        [id]: {
          ...own,
          unlocked: true,
          shards: Math.max(0, (own.shards ?? 0) - req),
        },
      },
    };
    updateProg(() => next);
    recordBackup(next, `Открыт герой: ${HERO_DB[id].name}`);
    showToast(`Легенда открыта: ${HERO_DB[id].name}!`);
  };

  const handleUnlockAllCraftable = () => {
    const ready = PLAYABLE_IDS.filter(
      (id) => !isHeroUnlocked(prog, id) && (prog.owned[id].shards ?? 0) >= (HERO_DB[id].unlockShards ?? 30)
    );
    if (ready.length === 0) return;
    SFX.play('victory');
    const nextOwned = { ...prog.owned };
    for (const id of ready) {
      const req = HERO_DB[id].unlockShards ?? 30;
      nextOwned[id] = {
        ...nextOwned[id],
        unlocked: true,
        shards: Math.max(0, (nextOwned[id].shards ?? 0) - req),
      };
    }
    const next: GameProgress = { ...prog, owned: nextOwned };
    updateProg(() => next);
    const names = ready.map((id) => HERO_DB[id].name).join(', ');
    recordBackup(next, `Открыты из осколков: ${names}`);
    showToast(
      ready.length === 1
        ? `Легенда открыта: ${names}!`
        : `Открыто героев (${ready.length}): ${names}!`
    );
  };

  const handleUpgradeSoulVessel = (id: PlayableHeroId) => {
    const own = prog.owned[id];
    if (!own || !isHeroUnlocked(prog, id)) return;
    if (own.stars < 3) {
      showToast('Сосуд Души открывается на 3★ героя');
      return;
    }
    const cur = own.soulVessel ?? 0;
    if (cur >= MAX_SOUL_VESSEL) return;
    const cost = getSoulVesselCost(cur);
    if (prog.gold < cost) {
      showToast('Недостаточно золота');
      return;
    }
    SFX.play('levelup');
    updateProg((prev) => {
      const q = { ...getDailyQuests(prev) };
      q.upgradesOrCombos += 1;
      const upSeason = applySeasonMissionProgress(prev.season, 'hero_upgrades', 1);
      return {
        ...prev,
        gold: prev.gold - cost,
        quests: q,
        season: upSeason,
        owned: {
          ...prev.owned,
          [id]: { ...prev.owned[id], soulVessel: cur + 1 },
        },
      };
    });
    showToast(`Сосуд Души ${HERO_DB[id].name} · Ур. ${cur + 1}`);
  };

  const handleAwakenHero = (id: PlayableHeroId) => {
    const check = getAwakenCheck(prog, id);
    if (!check.ok) {
      if (!check.maxed && check.reason) showToast(check.reason);
      return;
    }
    SFX.play('levelup');
    updateProg((prev) => {
      const q = { ...getDailyQuests(prev) };
      q.upgradesOrCombos += 1;
      const awSeason = applySeasonMissionProgress(prev.season, 'awaken_hero', 1);
      return {
        ...prev,
        gold: prev.gold - check.gold,
        quests: q,
        season: awSeason,
        owned: {
          ...prev.owned,
          [id]: {
            ...prev.owned[id],
            awakened: check.tier,
            shards: Math.max(0, (prev.owned[id].shards ?? 0) - check.shards),
          },
        },
      };
    });
    showToast(`Пробуждение: ${HERO_DB[id].name} · ступень ${check.tier}`);
  };

  const handleToggleResonance = () => {
    SFX.play('click');
    updateProg((prev) => ({
      ...prev,
      resonanceEnabled: prev.resonanceEnabled === false,
    }));
  };

  const handleClaimGalleryReward = (id: PlayableHeroId) => {
    if (!isHeroUnlocked(prog, id)) return;
    if ((prog.galleryClaimed || []).includes(id)) return;
    SFX.play('victory');
    updateProg((prev) => ({
      ...prev,
      diamonds: prev.diamonds + GALLERY_REWARD_DIAMONDS,
      galleryClaimed: [...(prev.galleryClaimed || []), id],
    }));
    showToast(`Галерея: ${HERO_DB[id].name} · +${GALLERY_REWARD_DIAMONDS} алмазов!`);
  };

  const handleClaimAllGalleryRewards = () => {
    const claimed = prog.galleryClaimed || [];
    const pending = getUnlockedHeroIds(prog).filter((id) => !claimed.includes(id));
    if (pending.length === 0) return;
    const totalDiamonds = pending.length * GALLERY_REWARD_DIAMONDS;
    SFX.play('victory');
    updateProg((prev) => ({
      ...prev,
      diamonds: prev.diamonds + totalDiamonds,
      galleryClaimed: Array.from(new Set([...(prev.galleryClaimed || []), ...pending])),
    }));
    showToast(`Галерея (${pending.length} гер.): +${totalDiamonds.toLocaleString('ru-RU')} алмазов!`);
  };

  const handleUpgradeEmblem = (roleId: HeroRoleId) => {
    const cur = getEmblemLevel(prog, roleId);
    if (cur >= MAX_EMBLEM_LEVEL) return;
    const cost = getEmblemUpgradeCost(cur);
    if (prog.gold < cost) {
      showToast('Недостаточно золота для Эмблемы');
      return;
    }
    SFX.play('levelup');
    updateProg((prev) => {
      const q = { ...getDailyQuests(prev) };
      q.upgradesOrCombos += 1;
      const emSeason = applySeasonMissionProgress(prev.season, 'hero_upgrades', 1);
      return {
        ...prev,
        gold: prev.gold - cost,
        quests: q,
        season: emSeason,
        emblems: { ...(prev.emblems || {}), [roleId]: cur + 1 },
      };
    });
    const def = EMBLEM_MAP[roleId];
    showToast(`${def.icon} ${def.title} · Ур. ${cur + 1}!`);
  };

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

  const handleStartHeroTrial = useCallback(
    (heroId: PlayableHeroId) => {
      SFX.play('click');
      setModal(null);
      setPreBattle(null);
      setBattleRunId((r) => r + 1);
      setBattleConfig({
        prog,
        training: true,
        practice: 1,
        trial: -1,
        leagueMatch: null,
        trialHeroId: heroId,
      });
    },
    [prog]
  );

  const handleToggleAutoPush = useCallback(() => {
    SFX.play('click');
    updateProg((prev) => ({ ...prev, autoPush: !prev.autoPush }));
  }, [updateProg]);

  const handleUpgradeItemTier = (itemId: ItemId) => {
    const cur = getItemTier(prog, itemId);
    if (cur >= MAX_ITEM_TIER) return;
    const cost = getItemUpgradeCost(cur);
    if (prog.gold < cost) {
      showToast('Недостаточно золота для заточки');
      return;
    }
    SFX.play('levelup');
    updateProg((prev) => {
      const q = { ...getDailyQuests(prev) };
      q.upgradesOrCombos += 1;
      const itSeason = applySeasonMissionProgress(prev.season, 'hero_upgrades', 1);
      return {
        ...prev,
        gold: prev.gold - cost,
        quests: q,
        season: itSeason,
        itemTiers: { ...(prev.itemTiers || {}), [itemId]: cur + 1 },
      };
    });
    showToast(`${ITEM_MAP[itemId].name} заточен до +${cur + 1}!`);
  };

  const handleAutoEquipSquad = () => {
    SFX.play('equip');
    // Счётчик считаем ДО обновления состояния: updater setProg выполняется
    // асинхронно (в рендере), поэтому раньше тост читал ещё 0 и врал.
    const changed = getActiveSquadIds(prog).filter((id) => {
      const bestItem = RECOMMENDED_ITEMS[id]?.[0] || 'twilight_edge';
      return prog.owned[id]?.item !== bestItem;
    }).length;
    updateProg((prev) => {
      const nextOwned = { ...prev.owned };
      let applied = 0;
      for (const id of getActiveSquadIds(prev)) {
        const bestItem = RECOMMENDED_ITEMS[id]?.[0] || 'twilight_edge';
        if (nextOwned[id].item !== bestItem) {
          nextOwned[id] = { ...nextOwned[id], item: bestItem };
          applied++;
        }
      }
      return applied > 0 ? { ...prev, owned: nextOwned } : prev;
    });
    showToast(
      changed > 0
        ? `Оптимальные артефакты надеты (${changed})`
        : 'У всего отряда уже лучшие артефакты'
    );
  };

  const handleAutoPickBestSquad = () => {
    SFX.play('equip');
    const before = getSquadPower(prog);
    const picked = pickBestSquad(prog);
    const after = getSquadPower({ ...prog, squad: picked });
    updateProg((prev) =>
      prev === prog ? { ...prev, squad: picked } : { ...prev, squad: pickBestSquad(prev) }
    );
    const delta = after - before;
    showToast(
      delta > 0
        ? `Отряд собран: БМ +${delta.toLocaleString('ru-RU')}`
        : 'Отряд уже сильнейший по БМ'
    );
  };

  const handleToggleSquad = (id: PlayableHeroId) => {
    if (!isHeroUnlocked(prog, id)) {
      showToast(`Сначала открой ${HERO_DB[id].name} в Храме Призыва`);
      return;
    }
    SFX.play('click');
    updateProg((prev) => {
      const sq = prev.squad.filter((x) => isHeroUnlocked(prev, x));
      const idx = sq.indexOf(id);
      if (idx !== -1) {
        if (sq.length <= 1) return prev;
        sq.splice(idx, 1);
      } else {
        if (sq.length >= 5) sq.pop();
        sq.unshift(id);
      }
      return { ...prev, squad: sq };
    });
  };

  const handlePromoteHero = (id: PlayableHeroId) => {
    if (!isHeroUnlocked(prog, id)) return;
    SFX.play('click');
    updateProg((prev) => {
      const sq = prev.squad.filter((x) => x !== id && isHeroUnlocked(prev, x));
      sq.unshift(id);
      return { ...prev, squad: sq };
    });
  };

  const handleEquipItem = (id: PlayableHeroId, item: ItemId | null) => {
    SFX.play('equip');
    updateProg((prev) => ({
      ...prev,
      owned: { ...prev.owned, [id]: { ...prev.owned[id], item } },
    }));
    if (item) showToast(`${ITEM_MAP[item].name}: ${ITEM_MAP[item].desc}`);
  };

  const handleQuickClaimAfk = (): { gold: number; dia: number } | null => {
    const d = getAfkRewards(prog);
    if (d.gold <= 0 && d.dia <= 0) {
      showToast('Сундук пока копится');
      return null;
    }
    SFX.play('coin');
    updateProg((prev) => ({
      ...prev,
      gold: prev.gold + d.gold,
      diamonds: prev.diamonds + d.dia,
      lastAfk: Date.now(),
    }));
    showToast(`Собрано: +${d.gold.toLocaleString('ru-RU')} зол. и +${d.dia} алм.`);
    return { gold: d.gold, dia: d.dia };
  };

  const handleClaimAfk = () => {
    handleQuickClaimAfk();
  };

  const handleClaimInstantReward = (): { gold: number; dia: number } | null => {
    const state = getInstantRewardState(prog);
    if (state.remaining <= 0) {
      showToast('Дневной лимит мгновенных наград исчерпан');
      return null;
    }
    if (prog.diamonds < state.nextCost) {
      showToast(`Недостаточно алмазов (нужно ${state.nextCost})`);
      return null;
    }
    SFX.play('victory');
    updateProg((prev) => ({
      ...prev,
      gold: prev.gold + state.gold,
      diamonds: prev.diamonds - state.nextCost + state.dia,
      instantReward: { dayKey: state.dayKey, count: state.count + 1 },
    }));
    const netDia = state.dia - state.nextCost;
    const costNote =
      state.nextCost > 0
        ? ` (−${state.nextCost} 💎, итого ${netDia >= 0 ? '+' : '−'}${Math.abs(netDia)})`
        : '';
    showToast(
      `Мгновенная добыча: +${state.gold.toLocaleString('ru-RU')} зол. · +${state.dia} алм.${costNote}`
    );
    // Возвращаем чистую дельту: всплывашка на карте показывает именно её.
    return { gold: state.gold, dia: netDia };
  };

  const handleClaimChapterChest = (chapterIdx: number) => {
    if (!isChapterChestReady(prog, chapterIdx)) return;
    SFX.play('victory');
    const next: GameProgress = {
      ...prog,
      diamonds: prog.diamonds + CHAPTER_CHEST_DIAMONDS,
      scrolls: (prog.scrolls ?? 0) + CHAPTER_CHEST_SCROLLS,
      chapterChestsClaimed: Array.from(new Set([...(prog.chapterChestsClaimed || []), chapterIdx])),
    };
    updateProg(() => next);
    recordBackup(next, `Награда главы ${chapterIdx + 1}`);
    showToast(
      `Глава ${chapterIdx + 1} закрыта: +${CHAPTER_CHEST_DIAMONDS} алм. · +${CHAPTER_CHEST_SCROLLS} свиток!`
    );
  };

  // 4.4: Сундук лиги — после всех 10 туров сезона (один раз за seasonKey).
  const handleClaimLeagueChest = () => {
    if (!isLeagueChestReady(prog)) return;
    const seasonKey = getLeagueSeason(prog).seasonKey;
    SFX.play('victory');
    const next: GameProgress = {
      ...prog,
      diamonds: prog.diamonds + LEAGUE_CHEST_DIAMONDS,
      scrolls: (prog.scrolls ?? 0) + LEAGUE_CHEST_SCROLLS,
      leagueChestsClaimed: Array.from(new Set([...(prog.leagueChestsClaimed || []), seasonKey])),
    };
    updateProg(() => next);
    recordBackup(next, 'Сундук лиги');
    showToast(
      `Сундук лиги: +${LEAGUE_CHEST_DIAMONDS} алм. · +${LEAGUE_CHEST_SCROLLS} свитка!`
    );
  };

  // === СЕЗОН ПЛАМЕНИ: действия экрана сезона ===
  const handleBuySeasonPremium = () => {
    const next = buySeasonPremium(prog);
    if (!next) {
      showToast(prog.season?.premium ? 'Премиум сезона уже открыт' : 'Недостаточно алмазов (нужно 500)');
      return;
    }
    SFX.play('victory');
    updateProg(() => next);
    showToast('Премиум-ветка Сезона Пламени открыта!');
  };

  const applySeasonClaim = (res: ReturnType<typeof claimSeasonRewards>) => {
    if (!res) return false;
    SFX.play('victory');
    updateProg(() => res.prog);
    const parts = [`+${res.gold} зол.`];
    if (res.diamonds > 0) parts.push(`+${res.diamonds} алм.`);
    if (res.scrolls > 0) parts.push(`+${res.scrolls} свит.`);
    if (res.shardsAdded.length > 0) {
      parts.push(res.shardsAdded.map((sh) => `+${sh.count} оск. ${HERO_DB[sh.heroId].name}`).join(', '));
    }
    showToast(`Сезон-пасс (${res.levels.length} ур.): ${parts.join(' · ')}`);
    return true;
  };

  const handleClaimSeasonFree = (levels?: number[]) => {
    applySeasonClaim(claimSeasonRewards(prog, 'free', levels));
  };

  const handleClaimSeasonPremium = (levels?: number[]) => {
    applySeasonClaim(claimSeasonRewards(prog, 'premium', levels));
  };

  const handleClaimSeasonAll = () => {
    const a = claimSeasonRewards(prog, 'free');
    const afterFree = a ? a.prog : prog;
    const b = claimSeasonRewards(afterFree, 'premium');
    if (!a && !b) return;
    SFX.play('victory');
    const finalProg = b ? b.prog : afterFree;
    updateProg(() => finalProg);
    const gold = (a?.gold ?? 0) + (b?.gold ?? 0);
    const dia = (a?.diamonds ?? 0) + (b?.diamonds ?? 0);
    const n = (a?.levels.length ?? 0) + (b?.levels.length ?? 0);
    showToast(`Сезон-пасс: забрано ${n} наград · +${gold} зол. · +${dia} алм.`);
  };

  const handleClaimWeeklyMission = (id: string) => {
    const res = claimSeasonMission(prog, id, 'weekly');
    if (!res) return;
    SFX.play('victory');
    updateProg(() => res.prog);
    showToast(`Недельная миссия выполнена: +${res.gp} GP${res.gold ? ` · +${res.gold} зол.` : ''}`);
  };

  const handleClaimSeasonMission = (id: string) => {
    const res = claimSeasonMission(prog, id, 'season');
    if (!res) return;
    SFX.play('victory');
    updateProg(() => res.prog);
    showToast(`Сезонная миссия выполнена: +${res.gp} GP${res.diamonds ? ` · +${res.diamonds} алм.` : ''}`);
  };

  const handleClaimSeasonRanks = () => {
    const res = claimSeasonRanks(prog);
    if (!res) return;
    SFX.play('victory');
    updateProg(() => res.prog);
    showToast(`Ранг сезона: ${res.titles.map((t) => t.replace('Титул: ', '')).join(', ')} · +${res.diamonds} алм.`);
  };

  const handleClaimQuest = (idx: 0 | 1 | 2) => {
    const q = getDailyQuests(prog);
    const def = DAILY_QUEST_DEFS[idx];
    const progressValues = [q.battlesWon, q.summonsDone, q.upgradesOrCombos];
    if (q.claimed[idx] || progressValues[idx] < def.target) return;

    SFX.play('coin');
    updateProg((prev) => {
      const nextQ = {
        ...getDailyQuests(prev),
        claimed: [...getDailyQuests(prev).claimed] as [boolean, boolean, boolean],
      };
      nextQ.claimed[idx] = true;
      return {
        ...prev,
        gold: prev.gold + def.gold,
        diamonds: prev.diamonds + def.diamonds,
        scrolls: (prev.scrolls ?? 0) + def.scrolls,
        quests: nextQ,
      };
    });
    showToast(
      `Награда: +${def.gold} зол. · +${def.diamonds} алм.${def.scrolls > 0 ? ` · +${def.scrolls} свиток` : ''}`
    );
  };

  const handleClaimAllQuests = () => {
    const q = getDailyQuests(prog);
    const progressValues = [q.battlesWon, q.summonsDone, q.upgradesOrCombos];
    let addGold = 0;
    let addDia = 0;
    let addScrolls = 0;
    const nextClaimed = [...q.claimed] as [boolean, boolean, boolean];

    DAILY_QUEST_DEFS.forEach((def, idx) => {
      if (!nextClaimed[idx] && progressValues[idx] >= def.target) {
        nextClaimed[idx] = true;
        addGold += def.gold;
        addDia += def.diamonds;
        addScrolls += def.scrolls;
      }
    });

    if (addGold === 0 && addDia === 0) return;
    SFX.play('victory');
    updateProg((prev) => ({
      ...prev,
      gold: prev.gold + addGold,
      diamonds: prev.diamonds + addDia,
      scrolls: (prev.scrolls ?? 0) + addScrolls,
      quests: { ...getDailyQuests(prev), claimed: nextClaimed },
    }));
    const scrollTail = addScrolls % 10;
    const scrollWord =
      scrollTail === 1 && addScrolls % 100 !== 11
        ? 'свиток'
        : scrollTail >= 2 && scrollTail <= 4 && (addScrolls % 100 < 12 || addScrolls % 100 > 14)
          ? 'свитка'
          : 'свитков';
    showToast(
      `Все награды: +${addGold} зол. · +${addDia} алм.${addScrolls > 0 ? ` · +${addScrolls} ${scrollWord}` : ''}`
    );
  };

  const handleClaimAchievement = (id: string) => {
    const def = ACHIEVEMENT_DEFS.find((a) => a.id === id);
    if (!def) return;
    const already = (prog.achievementsClaimed || []).includes(id);
    if (already) return;
    const pr = def.getProgress(prog);
    if (pr.current < pr.target) return;

    SFX.play('victory');
    updateProg((prev) => ({
      ...prev,
      gold: prev.gold + def.gold,
      diamonds: prev.diamonds + def.diamonds,
      scrolls: (prev.scrolls ?? 0) + def.scrolls,
      achievementsClaimed: [...(prev.achievementsClaimed || []), id],
    }));
    showToast(
      `Достижение «${def.title}»: ${def.gold > 0 ? `+${def.gold} зол. · ` : ''}+${def.diamonds} алм. · +${def.scrolls} свит.`
    );
  };

  const handleClaimWorldBossChest = (tier: number) => {
    const claim = getWorldBossClaimSummary(prog, tier);
    if (!claim) return;

    SFX.play('victory');
    updateProg((prev) => {
      const next = getWorldBossClaimSummary(prev, tier);
      if (!next) return prev;
      return {
        ...prev,
        gold: prev.gold + next.gold,
        diamonds: prev.diamonds + next.diamonds,
        scrolls: (prev.scrolls ?? 0) + next.scrolls,
        worldBossClaimedTier: next.tier,
      };
    });
    const label =
      claim.tiers.length === 1
        ? WORLD_BOSS_TIERS.find((t) => t.tier === claim.tiers[0])?.name ?? 'Сундук'
        : `Сундуки Мирового Лорда (${claim.tiers.length})`;
    showToast(
      `${label}: +${claim.gold.toLocaleString('ru-RU')} зол. · +${claim.diamonds} алм. · +${claim.scrolls} свит.!`
    );
  };

  // === 21-HERO GACHA SUMMON ENGINE (WITH UNLOCKING, SHARDS & SACRED OATH) ===
  const handleSummon = (
    count: 1 | 5,
    mode: SummonBannerMode,
    useFree: boolean
  ): SummonPullResult[] | null => {
    const isSacred = mode === 'sacred';
    const scrollsAvail = prog.scrolls ?? 0;
    const diaCost = isSacred ? (count === 5 ? 1800 : 400) : count === 5 ? 1350 : 300;
    let useScrolls = 0;
    let useDiamonds = 0;

    if (useFree) {
      if (getFreeSummonRemainingMs(prog) > 0) {
        showToast('Бесплатный свиток ещё восстанавливается');
        return null;
      }
    } else if (scrollsAvail >= count) {
      useScrolls = count;
    } else if (prog.diamonds >= diaCost) {
      useDiamonds = diaCost;
    } else {
      showToast('Недостаточно свитков и алмазов');
      return null;
    }

    const wishHero: PlayableHeroId = prog.summonWish || 'aevira';
    const targetFaction: FactionId = prog.summonFaction || 'light';
    const factionPool = PLAYABLE_IDS.filter((id) => getHeroFactions(id).includes(targetFaction));
    const urPool: PlayableHeroId[] = ['aevira', 'maltheon'];
    const ssrLegends: PlayableHeroId[] = SSR_LEGEND_IDS;

    let normalPity = prog.summonPity ?? 0;
    let sacredPity = prog.sacredPity ?? 0;
    let totalGoldBonus = 0;
    let anyNewUnlock = false;
    let unlockedHeroName = '';

    const nextOwned: Record<PlayableHeroId, GameProgress['owned'][PlayableHeroId]> = { ...prog.owned };
    const results: SummonPullResult[] = [];

    for (let i = 0; i < count; i++) {
      let isPity = false;
      let rarity: SummonRarity = 'standard';

      if (isSacred) {
        sacredPity += 1;
        if (sacredPity >= SACRED_PITY_MAX) {
          isPity = true;
          rarity = 'mythic';
          sacredPity = 0;
        } else if (Math.random() < 0.24) {
          rarity = 'radiant';
        }
      } else {
        normalPity += 1;
        if (normalPity >= SUMMON_PITY_MAX) {
          isPity = true;
          rarity = 'mythic';
          normalPity = 0;
        } else if (Math.random() < 0.18) {
          rarity = 'radiant';
        }
      }

      // Pick hero id based on altar mechanics
      let id: PlayableHeroId;
      if (isSacred) {
        if (isPity) {
          // Guaranteed Order/Chaos UR legend (prefer still-locked UR first!)
          const lockedUr = urPool.filter((u) => !nextOwned[u].unlocked);
          const pickFrom = lockedUr.length > 0 ? lockedUr : urPool;
          id = pickFrom[Math.floor(Math.random() * pickFrom.length)];
        } else {
          const r = Math.random();
          if (r < 0.22) {
            id = urPool[Math.floor(Math.random() * urPool.length)];
          } else if (r < 0.56) {
            id = ssrLegends[Math.floor(Math.random() * ssrLegends.length)];
          } else {
            id = PLAYABLE_IDS[Math.floor(Math.random() * PLAYABLE_IDS.length)];
          }
        }
      } else if (isPity && mode === 'wish') {
        id = wishHero;
      } else if (mode === 'faction' && factionPool.length > 0 && Math.random() < 0.72) {
        id = factionPool[Math.floor(Math.random() * factionPool.length)];
      } else if (mode === 'wish') {
        const weightedPool: PlayableHeroId[] = [...PLAYABLE_IDS, wishHero, wishHero, wishHero];
        id = weightedPool[Math.floor(Math.random() * weightedPool.length)];
      } else {
        // Ember altar: exciting chance at SSR legends too
        const r = Math.random();
        if (r < 0.28) {
          id = LEGEND_HERO_IDS[Math.floor(Math.random() * LEGEND_HERO_IDS.length)];
        } else {
          id = PLAYABLE_IDS[Math.floor(Math.random() * PLAYABLE_IDS.length)];
        }
      }

      const heroDef = HERO_DB[id];
      const curState = { ...nextOwned[id] };
      const wasUnlocked = curState.unlocked !== false;

      let isNewUnlock = false;
      let starsBefore = curState.stars;
      let starsAfter = curState.stars;
      let starsGained = 0;
      let shardsGained = 0;
      let bonusGold = rarity === 'mythic' ? 400 : 0;

      if (!wasUnlocked) {
        const reqShards = heroDef.unlockShards ?? 30;
        // Full unlock on pity, radiant/mythic, or lucky direct roll (45% SSR / 30% UR)
        const directUnlockChance = heroDef.tier === 'UR' ? 0.32 : 0.5;
        const instantUnlock = isPity || rarity !== 'standard' || Math.random() < directUnlockChance;

        if (instantUnlock) {
          curState.unlocked = true;
          isNewUnlock = true;
          anyNewUnlock = true;
          unlockedHeroName = heroDef.name;
          if (rarity === 'standard') rarity = heroDef.tier === 'UR' ? 'mythic' : 'radiant';
        } else {
          shardsGained = heroDef.tier === 'UR' ? 10 : 12;
          curState.shards = (curState.shards ?? 0) + shardsGained;
          if (curState.shards >= reqShards) {
            curState.unlocked = true;
            curState.shards = Math.max(0, curState.shards - reqShards);
            isNewUnlock = true;
            anyNewUnlock = true;
            unlockedHeroName = heroDef.name;
            rarity = heroDef.tier === 'UR' ? 'mythic' : 'radiant';
          }
        }
      } else {
        const addStars = rarity === 'standard' ? 1 : 2;
        starsAfter = Math.min(10, starsBefore + addStars);
        starsGained = starsAfter - starsBefore;
        const overflowStars = addStars - starsGained;
        if (overflowStars > 0) bonusGold += overflowStars * 550;
        curState.stars = starsAfter;
      }

      totalGoldBonus += bonusGold;
      nextOwned[id] = curState;

      results.push({
        id,
        rarity,
        tier: heroDef.tier,
        isNewUnlock,
        starsBefore,
        starsAfter,
        starsGained,
        shardsGained,
        bonusGold,
        isPity,
      });
    }

    const q = { ...getDailyQuests(prog) };
    q.summonsDone += count;
    const next: GameProgress = {
      ...prog,
      scrolls: (prog.scrolls ?? 0) - useScrolls,
      diamonds: prog.diamonds - useDiamonds,
      gold: prog.gold + totalGoldBonus,
      owned: nextOwned,
      summonPity: normalPity,
      sacredPity,
      freeSummonAt: useFree ? Date.now() : prog.freeSummonAt,
      totalSummons: (prog.totalSummons ?? 0) + count,
      quests: q,
    };
    updateProg(() => next);

    if (anyNewUnlock || count === 5) {
      recordBackup(
        next,
        anyNewUnlock ? `Призыв легенды: ${unlockedHeroName}` : `Серия 5× в Храме Призыва`
      );
    }

    return results;
  };

  const handleExchangeDiamonds = () => {
    if (prog.diamonds < 100) {
      showToast('Не хватает алмазов');
      return;
    }
    SFX.play('coin');
    updateProg((prev) => ({
      ...prev,
      diamonds: prev.diamonds - 100,
      gold: prev.gold + 1000,
    }));
    showToast('Получено 1 000 золота');
  };

  const handleBuyMarketOffer = (offerId: string) => {
    const market = getDailyMarket(prog);
    if (market.purchasedIds.includes(offerId)) return;
    const offer = market.offers.find((o) => o.id === offerId);
    if (!offer) return;
    if (offer.currency === 'gold' && prog.gold < offer.price) {
      showToast('Недостаточно золота');
      return;
    }
    if (offer.currency === 'diamonds' && prog.diamonds < offer.price) {
      showToast('Недостаточно алмазов');
      return;
    }

    let toastMsg = `Куплено: ${offer.title}`;
    let unlockedHeroName: string | null = null;

    const curMarket = getDailyMarket(prog);
    const next: GameProgress = {
      ...prog,
      gold: offer.currency === 'gold' ? prog.gold - offer.price : prog.gold,
      diamonds: offer.currency === 'diamonds' ? prog.diamonds - offer.price : prog.diamonds,
      market: {
        ...curMarket,
        purchasedIds: [...curMarket.purchasedIds, offer.id],
      },
    };

    if (offer.kind === 'scrolls') {
      next.scrolls = (prog.scrolls ?? 0) + offer.amount;
    } else if (offer.kind === 'gold') {
      next.gold += offer.amount;
    } else if (offer.kind === 'shards' && offer.heroId) {
      const applied = applyHeroShards(prog.owned, offer.heroId, offer.amount);
      next.owned = applied.nextOwned;
      next.gold += applied.bonusGold;
      if (applied.unlockedNow) {
        unlockedHeroName = HERO_DB[offer.heroId].name;
        toastMsg = `Легенда открыта: ${HERO_DB[offer.heroId].name}!`;
      } else if (applied.starsAdded > 0) {
        toastMsg = `${HERO_DB[offer.heroId].name}: +${applied.starsAdded}★ из осколков!`;
      }
    }

    updateProg(() => next);
    SFX.play(unlockedHeroName ? 'victory' : 'coin');
    if (unlockedHeroName) {
      recordBackup(next, `Открыт герой в Лавке: ${unlockedHeroName}`);
    }
    showToast(toastMsg);
  };

  const handleRefreshMarket = () => {
    const market = getDailyMarket(prog);
    if (market.refreshCount >= MARKET_MAX_REFRESHES) {
      showToast('Достигнут дневной лимит обновлений лавки');
      return;
    }
    const cost = market.refreshCount === 0 ? 0 : MARKET_REFRESH_COST;
    if (prog.diamonds < cost) {
      showToast('Недостаточно алмазов для обновления');
      return;
    }
    SFX.play('click');
    updateProg((prev) => {
      const cur = getDailyMarket(prev);
      const nextCount = cur.refreshCount + 1;
      const daySeed = Math.floor(Date.now() / 86_400_000) * 10 + nextCount * 31;
      return {
        ...prev,
        diamonds: prev.diamonds - cost,
        market: {
          dayKey: cur.dayKey,
          refreshCount: nextCount,
          offers: generateDailyMarketOffers(daySeed),
          purchasedIds: [],
        },
      };
    });
    showToast(cost === 0 ? 'Лавка обновлена бесплатно!' : 'Ассортимент лавки обновлён!');
  };

  const handleClaimRoadMilestone = (id: string) => {
    const m = ROAD_OF_EMBERS_MILESTONES.find((x) => x.id === id);
    if (!m) return;
    if ((prog.roadClaimed || []).includes(id)) return;
    if (getRoadMilestoneProgress(prog, m) < m.targetValue) return;

    let nextOwned = prog.owned;
    let unlockedHeroName: string | null = null;
    let totalGold = m.gold;
    if (m.shards) {
      const applied = applyHeroShards(prog.owned, m.shards.heroId, m.shards.count);
      nextOwned = applied.nextOwned;
      totalGold += applied.bonusGold;
      if (applied.unlockedNow) unlockedHeroName = HERO_DB[m.shards.heroId].name;
    }
    const next: GameProgress = {
      ...prog,
      gold: prog.gold + totalGold,
      diamonds: prog.diamonds + m.diamonds,
      scrolls: (prog.scrolls ?? 0) + m.scrolls,
      owned: nextOwned,
      roadClaimed: [...(prog.roadClaimed || []), id],
    };

    updateProg(() => next);
    SFX.play('victory');
    if (unlockedHeroName) {
      recordBackup(next, `Путь Пламени · Открыт ${unlockedHeroName}`);
    }
    showToast(
      unlockedHeroName
        ? `Путь Пламени: открыт герой ${unlockedHeroName} · +${totalGold} зол. · +${m.diamonds} алм. · +${m.scrolls} свит.!`
        : `Веха «${m.title}»: +${totalGold} зол. · +${m.diamonds} алм. · +${m.scrolls} свит.`
    );
  };

  const handleClaimAllRoadMilestones = () => {
    const claimedSet = new Set(prog.roadClaimed || []);
    const ready = ROAD_OF_EMBERS_MILESTONES.filter(
      (m) => !claimedSet.has(m.id) && getRoadMilestoneProgress(prog, m) >= m.targetValue
    );
    if (ready.length === 0) return;

    let totalGold = 0;
    let totalDia = 0;
    let totalScrolls = 0;
    const unlockedNames: string[] = [];
    let nextOwned = prog.owned;

    ready.forEach((m) => {
      totalGold += m.gold;
      totalDia += m.diamonds;
      totalScrolls += m.scrolls;
      if (m.shards) {
        const applied = applyHeroShards(nextOwned, m.shards.heroId, m.shards.count);
        nextOwned = applied.nextOwned;
        totalGold += applied.bonusGold;
        if (applied.unlockedNow) unlockedNames.push(HERO_DB[m.shards.heroId].name);
      }
    });
    const next: GameProgress = {
      ...prog,
      gold: prog.gold + totalGold,
      diamonds: prog.diamonds + totalDia,
      scrolls: (prog.scrolls ?? 0) + totalScrolls,
      owned: nextOwned,
      roadClaimed: Array.from(new Set([...(prog.roadClaimed || []), ...ready.map((m) => m.id)])),
    };

    updateProg(() => next);
    SFX.play('victory');
    if (unlockedNames.length > 0) {
      recordBackup(next, `Путь Пламени: открыты ${unlockedNames.join(', ')}`);
    }
    showToast(
      unlockedNames.length > 0
        ? `Путь Пламени (${ready.length}): открыт ${unlockedNames.join(', ')} · +${totalGold} зол. · +${totalDia} алм. · +${totalScrolls} свит.`
        : `Путь Пламени (${ready.length}): +${totalGold} зол. · +${totalDia} алм. · +${totalScrolls} свит.`
    );
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify({ atlas: 1, date: Date.now(), progress: prog }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `astraea-${getStageLabel(prog.stage)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('Сохранение экспортировано в JSON');
  };

  const handleRestoreBackup = (backupId: string) => {
    const found = backups.find((b) => b.id === backupId);
    if (!found) return;
    SFX.play('reset');
    const restored = normalizeProgress(found.progress);
    saveProgress(restored);
    setProg(restored);
    setViewChapter(getChapterIndex(restored.stage));
    setModal(null);
    showToast(`Откат выполнен: ${found.reason}`);
  };

  // 4.3 «Забрать всё»: одним нажатием собрать все готовые награды хаба.
  const handleClaimEverything = () => {
    const res = claimAllReadyRewards(prog);
    if (!res) return;
    SFX.play('victory');
    updateProg(() => res.prog);
    if (res.unlockedNames.length > 0) {
      recordBackup(res.prog, `Забрать всё: открыт ${res.unlockedNames.join(', ')}`);
    }
    const parts: string[] = [];
    if (res.gold > 0) parts.push(`+${res.gold.toLocaleString('ru-RU')} зол.`);
    if (res.diamonds > 0) parts.push(`+${res.diamonds} алм.`);
    if (res.scrolls > 0) parts.push(`+${res.scrolls} свит.`);
    if (res.emblems > 0) parts.push(`+${res.emblems} эмбл.`);
    if (res.forge > 0) parts.push(`+${res.forge} горн`);
    if (res.unlockedNames.length > 0) parts.push(`герой: ${res.unlockedNames.join(', ')}`);
    showToast(`Собрано наград: ${res.count} (${res.categories.join(', ')}) · ${parts.join(' · ')}`);
  };

  // Derived Hub Data
  void artVersion;
  const squadPower = getSquadPower(prog);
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

  // Tactile floating +ΔБМ / -ΔБМ feedback whenever squadPower changes
  useEffect(() => {
    const diff = squadPower - prevPowerRef.current;
    prevPowerRef.current = squadPower;
    if (diff !== 0) {
      setPowerDelta({ delta: diff, seq: Date.now() });
    }
  }, [squadPower]);

  useEffect(() => {
    if (!powerDelta) return;
    const id = window.setTimeout(() => setPowerDelta(null), 1700);
    return () => window.clearTimeout(id);
  }, [powerDelta]);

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

