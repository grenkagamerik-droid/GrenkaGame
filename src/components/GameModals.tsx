import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Check,
  Clock,
  Coins,
  Crown,
  Download,
  Flag,
  Gem,
  Hammer,
  HardDrive,
  HeartPulse,
  ImagePlus,
  Lightbulb,
  Lock,
  Music,
  RefreshCw,
  RotateCcw,
  ScrollText,
  ShieldCheck,
  ShoppingBag,
  Skull,
  Sparkles,
  Star,
  Swords,
  Trash2,
  Trophy,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { ArtStore } from '../game/art';
import { SFX } from '../game/audio';
import { getEffectiveSpeed } from '../game/data';
import { analyzeBattle, REPORT_AWARD_LABELS } from '../game/battleReport';
import type { ChallengesTab } from './ArenaLeagueView';
import { EmptyState } from './EmptyState';
import {
  CommanderProfileModalContent,
  DailyQuestsModalContent,
} from './ProfileQuestsModals';
import { SummonTempleView } from './SummonTempleView';
import { SeasonPassView } from './SeasonPassView';
import { SaveCodeBox } from './SaveCodeBox';
import { ResultModal } from './ResultModal';
import { useSwipeClose } from '../hooks/useSwipeClose';
import { useFocusTrap } from '../hooks/useFocusTrap';
import {
  AFK_CAP_SEC,
  AI_ORDERS,
  ASSET_SLOTS,
  BATTLE_SPELLS,
  COMBO_PAIRS,
  FACTIONS,
  FACTION_TOWER_MAX_FLOOR,
  FACTION_TOWER_META,
  HERO_DB,
  HERO_TACTICS,
  LABYRINTH_MAX_ROOMS,
  LEGEND_BOSSES,
  isLegendBossCleared,
  isLegendBossUnlocked,
  MARKET_MAX_REFRESHES,
  MARKET_REFRESH_COST,
  MAX_CAMPAIGN_STAGE,
  MAX_ITEM_TIER,
  MISSIONS,
  ARTIFACTS,
  PLAYABLE_IDS,
  PRESET_SQUADS,
  RIVALS,
  ROAD_OF_EMBERS_MILESTONES,
  TACTICAL_PLANS,
  TOWER_MAX_FLOOR,
  TRIALS,
  WORLDS,
  getAfkRewards,
  getBattleAdvice,
  getCampfireQuote,
  getChapterIndex,
  getDailyMarket,
  getHeroStat,
  getItemTier,
  getItemUpgradeCost,
  getLeagueBook,
  getRoadMilestoneProgress,
  getStageEnemyIds,
  getStageEnemyLevel,
  getStageLabel,
  getStageName,
  getUnlockedHeroIds,
  getWeeklyTrialHero,
  WEEKLY_TRIAL_BONUS,
  WEEKLY_TRIAL_REWARD,
  getWeekNumber,
  isHeroUnlocked,
  validateImportedProgress,
} from '../game/data';
import {
  COUNTER_BONUS,
  DEFAULT_MDEF_RATIO,
  KAEDE_BLEED_PCT,
  KAEDE_BLEED_DUR,
  KAEDE_BLEED_MAX_STACKS,
  MORVEYN_EXEC_THRESHOLD,
  MORVEYN_EXEC_BONUS,
  SELESTA_MARK_VULN,
  SELESTA_MARK_DUR,
  SELESTA_MARK_STACKS_STUN,
  SELESTA_STUN_DUR,
  TORN_CORA_DR,
  BATTLE_STAR_TIME,
  VEIL_MARK_BONUS,
} from '../game/combatRules';
import type {
  BattleResultData,
  BattleSpellId,
  FactionId,
  GameProgress,
  HubScreen,
  ItemId,
  LeagueDraft,
  PlayableHeroId,
  SaveBackupEntry,
  StandardFactionId,
  SummonBannerMode,
  SummonPullResult,
  UnitId,
} from '../game/types';
import type { ActiveModal, GameModalsProps, PendingImport } from './modals/types';
import { QuestSeasonModals } from './modals/QuestSeasonModals';
import { HeroModals } from './modals/HeroModals';
import { BattlePrepModals } from './modals/BattlePrepModals';
import { InfoModals } from './modals/InfoModals';
import { SaveModals } from './modals/SaveModals';

export type { ActiveModal, GameModalsProps, PendingImport } from './modals/types';

export const GameModals: React.FC<GameModalsProps> = (props) => {
  const {
  modal: modalProp,
  prog,
  artVersion,
  musicEnabled,
  backups,
  onClose,
  onSetModal,
  onToast,
  onUpgradeHero,
  onToggleSquad,
  onPromoteHero,
  onEquipItem,
  onUpgradeItemTier,
  onApplyPreset,
  onSaveSlot,
  onLoadSlot,
  onSelectSpell,
  onSelectPlan,
  onPickFork,
  onClaimAfk,
  onClaimQuest,
  onClaimAllQuests,
  onClaimAchievement,
  onSelectWish,
  onSelectFaction,
  onSummon,
  onExchangeDiamonds,
  onBuyMarketOffer,
  onRefreshMarket,
  onClaimRoadMilestone,
  onClaimAllRoadMilestones,
  onStartTraining,
  onStartLegendBoss,
  onStartTower,
  onStartFactionTower,
  onStartWorldBoss,
  onStartLeagueMatch,
  onBeginCupMatch,
  onNextCampaignBattle,
  onReplayBattle,
  onOpenPrepFromResult,
  onGoScreen,
  onOpenChallengesTab,
  onOpenHeroStudio,
  onToggleSound,
  onToggleMusic,
  onToggleLite,
  onChangeSfxVolume,
  onToggleQuietHub,
  onCycleSpeed,
  onToggleBattleView,
  onCreateBackup,
  onRestoreBackup,
  onExportJson,
  onImportProgress,
  onResetProgress,
  onOpenDraft,
  onToggleAutoPush,
  onTestHero,
  onBuySeasonPremium,
  onClaimSeasonFree,
  onClaimSeasonPremium,
  onClaimSeasonAll,
  onClaimWeeklyMission,
  onClaimSeasonMission,
  onClaimSeasonRanks,
} = props;
  const [practiceStage, setPracticeStage] = useState(4);
  const [stripWhite, setStripWhite] = useState(true);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    prog: GameProgress;
    date: string;
    source?: 'file' | 'code';
  } | null>(null);
  const singleSlotRef = useRef<string | null>(null);
  const singleInputRef = useRef<HTMLInputElement | null>(null);

  // Блок 2 (A5): exit-анимация модалок — проп гаснет, содержимое ещё 150 мс
  // доигрывает .animate-screen-out и только тогда размонтируется.
  const [renderedModal, setRenderedModal] = useState<ActiveModal>(modalProp);
  const [exiting, setExiting] = useState(false);
  useEffect(() => {
    if (modalProp) {
      setRenderedModal(modalProp);
      setExiting(false);
      return;
    }
    if (!renderedModal) return;
    setExiting(true);
    const t = window.setTimeout(() => {
      setRenderedModal(null);
      setExiting(false);
    }, 150);
    return () => window.clearTimeout(t);
  }, [modalProp, renderedModal]);
  const modal = modalProp ?? renderedModal;

  // Сброс локальных подтверждений при смене модалки. Состояние и таймер
  // результата боя живут внутри <ResultModal/> (долг 3.4).
  useEffect(() => {
    setConfirmReset(false);
    setConfirmRestoreId(null);
    setPendingImport(null);
  }, [modal]);

  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && modal.type !== 'result') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, onClose]);

  // 5.5: свайп вниз за шапку закрывает модалку; результат боя — нельзя (защита от случайного).
  // Хук обязан вызываться до любого return (правила хуков).
  const { swipeHandlers, swipeStyle } = useSwipeClose(onClose, {
    enabled: !!modal && modal.type !== 'result',
  });

  // Блок 2 (A1–A3): focus trap — Tab цикл внутри диалога, стартовый фокус,
  // возврат триггеру. ESC остаётся на существующем обработчике выше.
  const trapRef = useFocusTrap(!!modal);

  if (!modal) return null;

  void artVersion;

  const isWide =
    modal.type === 'heroes' ||
    modal.type === 'assets' ||
    modal.type === 'profile' ||
    modal.type === 'quests' ||
    modal.type === 'road' ||
    modal.type === 'forge' ||
    modal.type === 'settings' ||
    modal.type === 'season' ||
    (modal.type === 'supplies' && (modal.tab === 'summon' || modal.tab === 'shop')) ||
    modal.type === 'result';

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 300_000) throw new Error('Too large');
      const raw = JSON.parse(await file.text());
      const d = new Date(raw.date);
      if (raw.atlas !== 1 || !Number.isSafeInteger(raw.date) || Number.isNaN(d.getTime())) {
        throw new Error('Bad format');
      }
      const valid = validateImportedProgress(raw.progress);
      setPendingImport({ prog: valid, date: d.toLocaleString('ru-RU'), source: 'file' });
    } catch {
      onToast('Файл повреждён или не поддерживается');
    }
  };

  return (
    <div
      ref={trapRef}
      role="dialog"
      aria-modal="true"
      aria-label={modal.type === 'result' ? 'Результат боя' : 'Диалог'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--ink-950)]/82 backdrop-blur-md p-3 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && modal.type !== 'result') onClose();
      }}
    >
      <div
        {...swipeHandlers}
        style={swipeStyle}
        data-swipe-close={modal.type !== 'result' ? 'on' : 'off'}
        className={`u-modal-frame relative w-full ${
          isWide ? 'max-w-[600px]' : 'max-w-[440px]'
        } max-h-[90dvh] rounded-[1.4rem] flex flex-col text-[var(--paper)] overflow-hidden ${
          exiting ? 'animate-screen-out' : 'animate-screen-in'
        }`}
      >
        <QuestSeasonModals {...props} />
        <HeroModals {...props} />
        <BattlePrepModals
          {...props}
          practiceStage={practiceStage}
          setPracticeStage={setPracticeStage}
        />
        <InfoModals {...props} />
        <SaveModals
          {...props}
          stripWhite={stripWhite}
          setStripWhite={setStripWhite}
          singleSlotRef={singleSlotRef}
          singleInputRef={singleInputRef}
          pendingImport={pendingImport}
          setPendingImport={setPendingImport}
          confirmReset={confirmReset}
          setConfirmReset={setConfirmReset}
          confirmRestoreId={confirmRestoreId}
          setConfirmRestoreId={setConfirmRestoreId}
          handleImportFile={handleImportFile}
        />

        {/* BATTLE RESULT MODAL */}
        {modal.type === 'result' && (
          <ResultModal
            result={modal.result}
            prog={prog}
            onGoScreen={onGoScreen}
            onOpenCup={() => onSetModal({ type: 'cup' })}
            onOpenUpgrade={(heroId) =>
              onSetModal({ type: 'upgrade', heroId, returnToResult: true })
            }
            onOpenDraft={onOpenDraft}
            onToggleAutoPush={onToggleAutoPush}
            onOpenPrepFromResult={onOpenPrepFromResult}
            onReplayBattle={onReplayBattle}
            onOpenChallengesTab={onOpenChallengesTab}
            onStartWorldBoss={onStartWorldBoss}
            onStartFactionTower={onStartFactionTower}
            onStartTower={onStartTower}
            onStartLegendBoss={onStartLegendBoss}
            onNextCampaignBattle={onNextCampaignBattle}
            onStartTraining={onStartTraining}
            onTestHero={onTestHero}
          />
        )}
      </div>
    </div>
  );
};
