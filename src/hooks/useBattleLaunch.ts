// Запуск боя и подготовка (сутки №3, блок 1, шаг 1c).
// Механический перенос функций из App.tsx без изменения поведения:
// те же проверки, те же SFX, те же сеттеры состояния — наружу они приходят
// аргументами (deps), внутри код не менялся.
import { useCallback, useEffect } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { SFX } from '../game/audio';
import {
  buildPreBattleContext,
  createDefaultLabyrinthRun,
  createLeagueDraft,
  FACTION_TOWER_MAX_FLOOR,
  getFactionTowerEligibleIds,
  getFactionTowerSquadIds,
  getEffectiveSpeed,
  getLeagueBook,
  getSquadLayout,
  isLegendBossUnlocked,
  isStageEliteUnlocked,
  LABYRINTH_MAX_ROOMS,
  LEGEND_BOSSES,
  MAX_CAMPAIGN_STAGE,
  saveProgress,
} from '../game/data';
import { isStageHardUnlocked, isStageNightUnlocked } from '../game/season';
import type { ActiveModal } from '../components/GameModals';
import type { ChallengesTab } from '../components/ArenaLeagueView';
import type {
  BattleResultData,
  BattleStartConfig,
  GameProgress,
  LeagueDraft,
  PlayableHeroId,
  PreBattleContext,
  StandardFactionId,
} from '../game/types';

export interface BattleLaunchDeps {
  prog: GameProgress;
  preBattle: PreBattleContext | null;
  battleConfig: BattleStartConfig | null;
  modal: ActiveModal;
  setModal: Dispatch<SetStateAction<ActiveModal>>;
  setPreBattle: Dispatch<SetStateAction<PreBattleContext | null>>;
  setBattleConfig: Dispatch<SetStateAction<BattleStartConfig | null>>;
  setBattleRunId: Dispatch<SetStateAction<number>>;
  openChallenges: (tab: ChallengesTab) => void;
  showToast: (msg: string) => void;
  updateProg: (updater: (prev: GameProgress) => GameProgress) => void;
  setProg: Dispatch<SetStateAction<GameProgress>>;
}

export function useBattleLaunch(deps: BattleLaunchDeps) {
  const {
    prog,
    preBattle,
    battleConfig,
    modal,
    setModal,
    setPreBattle,
    setBattleConfig,
    setBattleRunId,
    openChallenges,
    showToast,
    updateProg,
    setProg,
  } = deps;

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
    [prog, openChallenges, setModal, setPreBattle, setBattleRunId, setBattleConfig]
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
    [prog, openChallenges, setModal, setPreBattle]
  );

  const openTowerPrep = useCallback(
    (floor: number) => {
      SFX.play('click');
      setModal(null);
      setPreBattle(buildPreBattleContext('tower', prog, Math.max(1, floor)));
    },
    [prog, setModal, setPreBattle]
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
    [prog, showToast, setModal, setPreBattle]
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
    [prog, showToast, setModal, setPreBattle]
  );

  const openWorldBossPrep = useCallback(() => {
    SFX.play('click');
    setModal(null);
    setPreBattle(buildPreBattleContext('boss', prog));
  }, [prog, setModal, setPreBattle]);

  const openLabyrinthPrep = useCallback(
    (room: number) => {
      SFX.play('click');
      setModal(null);
      setPreBattle(buildPreBattleContext('labyrinth', prog, Math.min(LABYRINTH_MAX_ROOMS, Math.max(1, room))));
    },
    [prog, setModal, setPreBattle]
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
    [prog, showToast, setModal, setPreBattle]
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
  }, [preBattle, prog, setPreBattle, setModal, setBattleRunId, setBattleConfig]);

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
    [prog, showToast, setModal, setBattleRunId, setBattleConfig]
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
    [prog, setModal, setBattleRunId, setBattleConfig]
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
    [prog, showToast, setModal, setBattleRunId, setBattleConfig]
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
    [prog, showToast, setModal, setBattleRunId, setBattleConfig]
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
    [openFactionTowerPrep, openTowerPrep, openLabyrinthPrep, openCampaignPrep, prog, setModal, setPreBattle]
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
  }, [prog, setModal, setBattleRunId, setBattleConfig]);

  const openDraft = useCallback(
    (rivalIdx: number, kind: 'duel' | 'cup' | 'week') => {
      SFX.play('click');
      setModal({ type: 'draft', draft: createLeagueDraft(prog, rivalIdx, kind) });
    },
    [prog, setModal]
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
    [prog, setProg, setModal, setBattleRunId, setBattleConfig]
  );

  const handleRestartBattle = useCallback(() => {
    setBattleRunId((r) => r + 1);
    setBattleConfig((prev) => (prev ? { ...prev, prog } : null));
  }, [prog, setBattleRunId, setBattleConfig]);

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
    [prog, setModal, setPreBattle, setBattleRunId, setBattleConfig]
  );

  const handleToggleAutoPush = useCallback(() => {
    SFX.play('click');
    updateProg((prev) => ({ ...prev, autoPush: !prev.autoPush }));
  }, [updateProg]);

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

  return {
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
  };
}