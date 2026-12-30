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
import {
  CommanderProfileModalContent,
  DailyQuestsModalContent,
} from './ProfileQuestsModals';
import { SummonTempleView } from './SummonTempleView';
import { SeasonPassView } from './SeasonPassView';
import { SaveCodeBox } from './SaveCodeBox';
import { useSwipeClose } from '../hooks/useSwipeClose';
import {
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

export type ActiveModal =
  | null
  | { type: 'heroes' }
  | { type: 'upgrade'; heroId: PlayableHeroId; returnToResult?: boolean }
  | { type: 'presets' }
  | { type: 'spell' }
  | { type: 'scout'; stageNum: number }
  | { type: 'story'; chapterIdx: number }
  | { type: 'fork' }
  | { type: 'supplies'; tab: 'afk' | 'summon' | 'shop' }
  | { type: 'road' }
  | { type: 'quests' }
  | { type: 'profile' }
  | { type: 'forge' }
  | { type: 'modes' }
  | { type: 'draft'; draft: LeagueDraft; swapSlot?: number }
  | { type: 'cup' }
  | { type: 'journal' }
  | { type: 'trophies' }
  | { type: 'combos' }
  | { type: 'rules' }
  | { type: 'assets' }
  | { type: 'settings' }
  | { type: 'result'; result: BattleResultData }
  | { type: 'season'; tab?: 'pass' | 'weekly' | 'missions' };

interface GameModalsProps {
  modal: ActiveModal;
  prog: GameProgress;
  artVersion: number;
  musicEnabled: boolean;
  backups: SaveBackupEntry[];
  onClose: () => void;
  onSetModal: (m: ActiveModal) => void;
  onToast: (msg: string) => void;
  onUpgradeHero: (id: PlayableHeroId, returnToResult?: boolean) => void;
  onToggleSquad: (id: PlayableHeroId) => void;
  onPromoteHero: (id: PlayableHeroId) => void;
  onEquipItem: (id: PlayableHeroId, item: ItemId | null) => void;
  onUpgradeItemTier: (itemId: ItemId) => void;
  onApplyPreset: (idx: number) => void;
  onSaveSlot: (slot: 'A' | 'B') => void;
  onLoadSlot: (slot: 'A' | 'B') => void;
  onSelectSpell: (id: BattleSpellId) => void;
  onSelectPlan: (plan: 0 | 1 | 2) => void;
  onPickFork: (choice: 1 | 2) => void;
  onClaimAfk: () => void;
  onClaimQuest: (idx: 0 | 1 | 2) => void;
  onClaimAllQuests: () => void;
  onClaimAchievement: (id: string) => void;
  onSelectWish: (heroId: PlayableHeroId) => void;
  onSelectFaction: (faction: FactionId) => void;
  onSummon: (count: 1 | 5, mode: SummonBannerMode, useFree: boolean) => SummonPullResult[] | null;
  onExchangeDiamonds: () => void;
  onBuyMarketOffer: (offerId: string) => void;
  onRefreshMarket: () => void;
  onClaimRoadMilestone: (id: string) => void;
  onClaimAllRoadMilestones: () => void;
  onStartTraining: (stageNum: number, trialIdx: number) => void;
  onStartLegendBoss?: (idx: number) => void;
  onStartTower: (floor: number) => void;
  onStartFactionTower: (faction: StandardFactionId, floor: number) => void;
  onStartWorldBoss: () => void;
  onStartLeagueMatch: (draft: LeagueDraft) => void;
  onBeginCupMatch: () => void;
  onNextCampaignBattle: () => void;
  /** N01: запустить исходный бой заново без наград (кнопка «Повторить без наград»). */
  onReplayBattle?: () => void;
  onOpenPrepFromResult: (res: BattleResultData) => void;
  onGoScreen: (screen: HubScreen) => void;
  onOpenChallengesTab: (tab: ChallengesTab) => void;
  onOpenHeroStudio: (id: PlayableHeroId) => void;
  onToggleSound: () => void;
  onToggleMusic: () => void;
  onToggleLite: () => void;
  onChangeSfxVolume: (v: number) => void;
  onToggleQuietHub: () => void;
  onCycleSpeed: () => void;
  onToggleBattleView: () => void;
  onCreateBackup: () => void;
  onRestoreBackup: (backupId: string) => void;
  onExportJson: () => void;
  onImportProgress: (next: GameProgress) => void;
  onResetProgress: () => void;
  onOpenDraft: (rivalIdx: number, kind: 'duel' | 'cup' | 'week') => void;
  onToggleAutoPush: () => void;
  onTestHero: (heroId: PlayableHeroId) => void;
  onBuySeasonPremium: () => void;
  onClaimSeasonFree: (levels?: number[]) => void;
  onClaimSeasonPremium: (levels?: number[]) => void;
  onClaimSeasonAll: () => void;
  onClaimWeeklyMission: (id: string) => void;
  onClaimSeasonMission: (id: string) => void;
  onClaimSeasonRanks: () => void;
}

export const GameModals: React.FC<GameModalsProps> = ({
  modal,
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
}) => {
  const [practiceStage, setPracticeStage] = useState(4);
  const [stripWhite, setStripWhite] = useState(true);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    prog: GameProgress;
    date: string;
    source?: 'file' | 'code';
  } | null>(null);
  const [resultUpgradeHero, setResultUpgradeHero] = useState<PlayableHeroId>('bramor');
  const [resultStatMode, setResultStatMode] = useState<'dmg' | 'tank' | 'heal'>('dmg');
  const [autoPushCountdown, setAutoPushCountdown] = useState<number | null>(null);
  const singleSlotRef = useRef<string | null>(null);
  const singleInputRef = useRef<HTMLInputElement | null>(null);
  // Колбэки следующего боя держим в ref: их пересоздание в App не должно
  // перезапускать секундный таймер Auto-Push.
  const autoPushCbRef = useRef({ onNextCampaignBattle, onStartTower, onStartFactionTower });
  autoPushCbRef.current = { onNextCampaignBattle, onStartTower, onStartFactionTower };

  const isAutoPushMode = (r: BattleResultData): boolean =>
    !r.isReplay &&
    !r.training &&
    !r.leagueMatch &&
    !r.worldBoss &&
    !r.labyrinthRoom &&
    !r.trialHeroId &&
    r.legendBoss === undefined &&
    !r.eliteStage &&
    !r.difficulty &&
    ((r.factionTower && r.factionTower.floor < FACTION_TOWER_MAX_FLOOR) ||
      Boolean(r.towerFloor) ||
      (!r.towerFloor && !r.factionTower && r.stage < MAX_CAMPAIGN_STAGE));

  useEffect(() => {
    setConfirmReset(false);
    setConfirmRestoreId(null);
    setPendingImport(null);
    setResultStatMode('dmg');
    if (modal?.type === 'result') {
      const firstPlayable = (modal.result.allies ?? []).find((a) =>
        PLAYABLE_IDS.includes(a.id as PlayableHeroId)
      );
      if (firstPlayable) setResultUpgradeHero(firstPlayable.id as PlayableHeroId);
    }
    // Auto-Push 3-second countdown for Campaign, Tower & Faction Tower victories
    if (modal?.type === 'result' && prog.autoPush && modal.result.win && isAutoPushMode(modal.result)) {
      setAutoPushCountdown(3);
    } else {
      setAutoPushCountdown(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modal, prog.autoPush]);

  useEffect(() => {
    if (autoPushCountdown === null || modal?.type !== 'result') return;
    if (autoPushCountdown <= 0) {
      const r = modal.result;
      const cb = autoPushCbRef.current;
      setAutoPushCountdown(null);
      if (r.factionTower && r.factionTower.floor < FACTION_TOWER_MAX_FLOOR) {
        cb.onStartFactionTower(r.factionTower.faction, r.factionTower.floor + 1);
      } else if (r.towerFloor) {
        cb.onStartTower(r.towerFloor + 1);
      } else if (!r.towerFloor && !r.factionTower && r.stage < MAX_CAMPAIGN_STAGE) {
        cb.onNextCampaignBattle();
      }
      return;
    }
    const id = window.setTimeout(() => setAutoPushCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => window.clearTimeout(id);
  }, [autoPushCountdown, modal]);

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
      role="dialog"
      aria-modal="true"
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
        } max-h-[90dvh] rounded-[1.4rem] flex flex-col text-[var(--paper)] overflow-hidden animate-screen-in`}
      >
        {/* DAILY QUESTS */}
        {modal.type === 'quests' && (
          <DailyQuestsModalContent
            prog={prog}
            onClaimQuest={onClaimQuest}
            onClaimAllQuests={onClaimAllQuests}
            onClose={onClose}
          />
        )}

        {/* СЕЗОН ПЛАМЕНИ: сезон-пасс, ранги, миссии */}
        {modal.type === 'season' && (
          <SeasonPassView
            prog={prog}
            initialTab={modal.tab || 'pass'}
            onClose={onClose}
            onBuyPremium={onBuySeasonPremium}
            onClaimFree={onClaimSeasonFree}
            onClaimPremium={onClaimSeasonPremium}
            onClaimAll={onClaimSeasonAll}
            onClaimWeekly={onClaimWeeklyMission}
            onClaimMission={onClaimSeasonMission}
            onClaimRanks={onClaimSeasonRanks}
          />
        )}

        {/* ROAD OF EMBERS MILESTONE TRACK */}
        {modal.type === 'road' && (() => {
          const claimedSet = new Set(prog.roadClaimed || []);
          const claimableCount = ROAD_OF_EMBERS_MILESTONES.filter(
            (m) => !claimedSet.has(m.id) && getRoadMilestoneProgress(prog, m) >= m.targetValue
          ).length;

          return (
            <>
              <div className="flex items-center justify-between px-5 py-4 bg-[var(--ink-800)] border-b border-[var(--brass)]/22 shrink-0">
                <div>
                  <h2 className="font-display text-xl font-bold text-[var(--paper)] flex items-center gap-2">
                    <Flag className="w-5 h-5 text-[var(--brass-soft)]" /> Путь Пламени
                  </h2>
                  <div className="text-xs text-[var(--paper-2)] mt-0.5">
                    Вехи Кампании и Башни Зари · Осколки SSR/UR, свитки и алмазы
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {claimableCount > 0 && (
                    <button
                      type="button"
                      onClick={onClaimAllRoadMilestones}
                      className="min-w-[44px] min-h-[44px] px-3 rounded-2xl btn-gold text-xs font-extrabold whitespace-nowrap"
                    >
                      Забрать все ({claimableCount})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Закрыть"
                    className="w-11 h-11 shrink-0 rounded-2xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] border border-[var(--brass)]/22 text-[var(--paper)] hover:text-white transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-4 overflow-y-auto custom-scroll space-y-2.5">
                {ROAD_OF_EMBERS_MILESTONES.map((m) => {
                  const progress = getRoadMilestoneProgress(prog, m);
                  const pct = Math.min(100, Math.round((progress / m.targetValue) * 100));
                  const isClaimed = claimedSet.has(m.id);
                  const canClaim = !isClaimed && progress >= m.targetValue;
                  const shardHero = m.shards ? HERO_DB[m.shards.heroId] : null;

                  return (
                    <div
                      key={m.id}
                      className={`rounded-2xl p-3.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        canClaim
                          ? 'bg-[var(--ink-500)] border-[var(--brass)]/60'
                          : isClaimed
                            ? 'bg-white/[0.025] border-[var(--brass)]/20 opacity-75'
                            : 'bg-white/[0.04] border-[var(--brass)]/22'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md bg-[var(--cinnabar-2)]/15 border border-[var(--brass)]/35 text-[11px] font-extrabold text-[var(--brass-soft)] tabular-nums">
                            {m.label}
                          </span>
                          <span className="font-bold text-sm text-[var(--paper)]">{m.title}</span>
                          <span className="text-[11px] text-[var(--paper-2)] tabular-nums ml-auto sm:ml-0">
                            {Math.min(progress, m.targetValue)}/{m.targetValue}
                          </span>
                        </div>

                        <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                          <div
                            className={`h-full transition-[width] ${
                              isClaimed
                                ? 'bg-[var(--jade-2)]'
                                : canClaim
                                  ? 'bg-[var(--cinnabar-2)]'
                                  : 'bg-[var(--jade-4)]/75'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 text-xs tabular-nums">
                          <span className="inline-flex items-center gap-1 text-[var(--brass-soft)] font-semibold">
                            <Coins className="w-3.5 h-3.5" /> {m.gold.toLocaleString('ru-RU')}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[var(--jade-soft)] font-semibold">
                            <Gem className="w-3.5 h-3.5" /> {m.diamonds}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[var(--violet-2)] font-semibold">
                            <ScrollText className="w-3.5 h-3.5" /> ×{m.scrolls}
                          </span>
                          {m.shards && shardHero && (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white/[0.06] border border-[var(--brass)]/30 text-[var(--brass-light)] font-bold">
                              <img
                                src={ArtStore.getPortraitSrc(m.shards.heroId)}
                                alt={shardHero.name}
                                referrerPolicy="no-referrer"
                                className="w-4 h-4 rounded-full object-cover object-top"
                              />
                              +{m.shards.count} оск. {shardHero.name}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!canClaim}
                        onClick={() => onClaimRoadMilestone(m.id)}
                        className={`min-w-[44px] min-h-[44px] px-4 rounded-2xl text-xs font-extrabold shrink-0 flex items-center justify-center gap-1 ${
                          isClaimed
                            ? 'bg-[var(--jade-mid)]/15 text-[var(--jade-3)] border border-[var(--jade-2)]/30 cursor-default'
                            : canClaim
                              ? 'btn-gold'
                              : 'bg-white/[0.05] text-[var(--muted)] border border-[var(--brass)]/22 cursor-not-allowed'
                        }`}
                      >
                        {isClaimed ? (
                          <>
                            <Check className="w-3.5 h-3.5" /> Получено
                          </>
                        ) : canClaim ? (
                          'Забрать'
                        ) : (
                          'В пути'
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          );
        })()}

        {/* COMMANDER PROFILE, ACHIEVEMENTS & BATTLE HISTORY */}
        {modal.type === 'profile' && (
          <CommanderProfileModalContent
            prog={prog}
            onOpenHeroStudio={onOpenHeroStudio}
            onClaimAchievement={onClaimAchievement}
            onClose={onClose}
          />
        )}

        {/* RELIC FORGE (АРТЕФАКТЫ +0..+5) */}
        {modal.type === 'forge' && (
          <>
            <div className="flex items-center justify-between px-5 py-4 bg-[var(--ink-800)] border-b border-[var(--brass)]/22">
              <div>
                <h2 className="font-display text-xl font-bold text-[var(--paper)] flex items-center gap-2">
                  <Hammer className="w-5 h-5 text-[var(--brass-soft)]" /> Кузница Артефактов
                </h2>
                <div className="text-xs text-[var(--paper-2)] tabular-nums mt-0.5">
                  Казна: {prog.gold.toLocaleString('ru-RU')} золота · Заточка усиливает артефакт у всех героев
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть"
                className="w-11 h-11 shrink-0 rounded-2xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] border border-[var(--brass)]/22 text-[var(--paper)] hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto custom-scroll space-y-2.5">
              {ARTIFACTS.map((item) => {
                const tier = getItemTier(prog, item.id);
                const maxed = tier >= MAX_ITEM_TIER;
                const cost = getItemUpgradeCost(tier);
                const canAfford = !maxed && prog.gold >= cost;

                return (
                  <div
                    key={item.id}
                    className="rounded-2xl bg-white/[0.04] border border-[var(--brass)]/22 p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-[var(--paper)]">{item.name}</span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold tabular-nums ${
                            tier > 0
                              ? 'bg-[var(--cinnabar-2)]/18 text-[var(--brass-soft)] border border-[var(--brass)]/35'
                              : 'bg-white/[0.06] text-[var(--paper-2)]'
                          }`}
                        >
                          +{tier} / +{MAX_ITEM_TIER}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--paper-2)]">{item.desc}</div>
                      <div className="text-xs font-medium text-[var(--brass-soft)]">
                        Заточка: {item.forgeBonus}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onUpgradeItemTier(item.id)}
                      className={`min-w-[44px] min-h-[44px] px-3.5 rounded-2xl text-xs font-extrabold flex items-center gap-1.5 tabular-nums shrink-0 ${
                        maxed
                          ? 'bg-white/[0.06] text-[var(--jade-3)] cursor-default'
                          : 'btn-gold disabled:opacity-40'
                      }`}
                    >
                      {maxed ? (
                        <>
                          <Check className="w-3.5 h-3.5" /> МАКС.
                        </>
                      ) : (
                        <>
                          <span>Заточить</span>
                          <span>·</span>
                          <Coins className="w-3.5 h-3.5" />
                          <span>{cost.toLocaleString('ru-RU')}</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* HEROES QUICK MODAL */}
        {modal.type === 'heroes' && (
          <>
            <div className="flex items-center justify-between px-5 py-4 bg-[var(--ink-800)] border-b border-[var(--brass)]/22">
              <div>
                <h2 className="font-display text-xl font-bold text-[var(--paper)]">Герои и снаряжение</h2>
                <div className="text-xs text-[var(--paper-2)] tabular-nums mt-0.5">
                  В казне: {prog.gold.toLocaleString('ru-RU')} золота · Отряд: {prog.format} гер.
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть"
                className="w-11 h-11 shrink-0 rounded-2xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] border border-[var(--brass)]/22 text-[var(--paper)] hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto custom-scroll space-y-3">
              {getUnlockedHeroIds(prog).map((id) => {
                const h = HERO_DB[id];
                const own = prog.owned[id];
                const cost = own.level * 180;
                const sqIdx = prog.squad.indexOf(id);
                const inSquad = sqIdx !== -1;
                const inMain = inSquad && sqIdx < prog.format;

                return (
                  <div key={id} className="rounded-2xl bg-white/[0.04] border border-[var(--brass)]/22 p-3.5 space-y-2.5">
                    <div className="flex items-center gap-3">
                      <img
                        src={ArtStore.getPortraitSrc(id)}
                        alt={h.name}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-2xl object-cover object-top border border-[var(--brass)]/60 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="font-display text-base font-bold text-[var(--paper)]">{h.name}</span>
                          <span className="text-xs font-medium text-[var(--paper-2)]">
                            {h.role} · {FACTIONS[h.faction].name}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-[var(--brass-soft)] tabular-nums">
                          ★ {own.stars}/10 · Ур. {own.level} · {h.ultName}
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-[var(--paper)] leading-relaxed">
                      {HERO_TACTICS[id][0]}{' '}
                      <span className="text-[var(--paper-2)]">{HERO_TACTICS[id][1]}</span>
                    </p>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleSquad(id)}
                        className={`min-w-[44px] min-h-[44px] px-3 rounded-xl text-xs font-bold transition-colors ${
                          inMain
                            ? 'btn-gold'
                            : inSquad
                              ? 'btn-teal'
                              : 'bg-white/[0.07] hover:bg-white/[0.13] border border-[var(--brass)]/22 text-[var(--paper)]'
                        }`}
                      >
                        {inMain ? 'В бою' : inSquad ? 'В резерве' : '+ В отряд'}
                      </button>

                      {inSquad && !inMain && (
                        <button
                          type="button"
                          onClick={() => onPromoteHero(id)}
                          className="min-w-[44px] min-h-[44px] px-3 rounded-xl text-xs font-semibold btn-teal"
                        >
                          В основу
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onSetModal({ type: 'upgrade', heroId: id })}
                        className="min-w-[44px] min-h-[44px] px-3 rounded-xl text-xs font-bold btn-emerald tabular-nums"
                      >
                        Ур.+ ({cost})
                      </button>

                      <select
                        value={own.item || ''}
                        onChange={(e) => onEquipItem(id, (e.target.value || null) as ItemId | null)}
                        aria-label={`Предмет для ${h.name}`}
                        className="min-h-[38px] flex-1 min-w-[155px] px-2.5 rounded-xl text-xs font-semibold bg-[var(--ink-500)] text-[var(--paper)] border border-[var(--brass)]/28 outline-none"
                      >
                        <option value="" className="bg-[var(--ink-500)] text-white">Предмет: нет</option>
                        {ARTIFACTS.map((it) => (
                          <option key={it.id} value={it.id} className="bg-[var(--ink-500)] text-white">
                            {it.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* UPGRADE MODAL */}
        {modal.type === 'upgrade' && (() => {
          const h = HERO_DB[modal.heroId];
          const own = prog.owned[modal.heroId];
          const cost = own.level * 180;
          const canAfford = prog.gold >= cost;

          return (
            <div className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[var(--brass-soft)]">
                    Улучшение · В казне {prog.gold.toLocaleString('ru-RU')}
                  </div>
                  <div className="flex items-center gap-3 mt-2">
                    <img
                      src={ArtStore.getPortraitSrc(modal.heroId)}
                      alt={h.name}
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-2xl object-cover object-top border border-[var(--brass)]/70"
                    />
                    <div>
                      <h2 className="font-display text-2xl font-bold text-[var(--paper)]">{h.name}</h2>
                      <p className="text-xs text-[var(--paper-2)]">
                        Уровень {own.level} → {own.level + 1} · Базовые параметры
                      </p>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Закрыть"
                  className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] text-[var(--paper)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="divide-y divide-white/10 border-y border-[var(--brass)]/22 text-sm">
                {(
                  [
                    ['hp', 'Здоровье'],
                    ['atk', 'Атака'],
                    ['def', 'Защита'],
                  ] as const
                ).map(([k, label]) => (
                  <div key={k} className="py-2.5 flex items-center justify-between">
                    <span className="text-[var(--paper-2)]">{label}</span>
                    <span className="font-bold text-[var(--paper)] tabular-nums">
                      {getHeroStat(modal.heroId, k, own.level, own.stars, own.soulVessel ?? 0, own.awakened ?? 0)} →{' '}
                      <span className="text-[var(--jade-3)]">
                        {getHeroStat(modal.heroId, k, own.level + 1, own.stars, own.soulVessel ?? 0, own.awakened ?? 0)}
                      </span>
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={!canAfford}
                  onClick={() => onUpgradeHero(modal.heroId, modal.returnToResult)}
                  className="min-w-[44px] min-h-[46px] rounded-2xl btn-gold font-bold text-sm tabular-nums disabled:opacity-45"
                >
                  {canAfford ? `Улучшить · ${cost} золота` : `Не хватает золота (нужно ${cost})`}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-w-[44px] min-h-[44px] rounded-2xl btn-teal text-sm font-semibold"
                >
                  Отмена
                </button>
              </div>
            </div>
          );
        })()}

        {/* PRESETS */}
        {modal.type === 'presets' && (
          <div className="p-5 space-y-4 overflow-y-auto custom-scroll">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-[var(--paper)]">Составы отряда</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть"
                className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] text-[var(--paper)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[var(--paper-2)]">
              Готовые тактики для {prog.format} гер. Сохрани свой строй в слот A или B перед сменой.
            </p>
            <div className="space-y-2">
              {PRESET_SQUADS.map((p, idx) => {
                const lockedCount = p.ids.filter((id) => !isHeroUnlocked(prog, id)).length;
                return (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => onApplyPreset(idx)}
                    className="min-w-[44px] w-full min-h-[50px] px-3.5 rounded-2xl btn-teal flex items-center justify-between gap-3 text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex -space-x-2 shrink-0">
                        {p.ids.slice(0, 3).map((id) => (
                          <img
                            key={id}
                            src={ArtStore.getPortraitSrc(id)}
                            alt={HERO_DB[id].name}
                            referrerPolicy="no-referrer"
                            className={`w-8 h-8 rounded-full object-cover object-top border border-[var(--brass)]/70 ${
                              !isHeroUnlocked(prog, id) ? 'grayscale opacity-55' : ''
                            }`}
                          />
                        ))}
                      </span>
                      <span className="font-semibold text-sm leading-snug break-words">{p.name}</span>
                    </div>
                    {lockedCount > 0 && (
                      <span className="text-xs font-bold text-[var(--brass-soft)] flex items-center gap-1 shrink-0">
                        <Lock className="w-3 h-3" /> {lockedCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="space-y-2 pt-3 border-t border-[var(--brass)]/22">
              {(['A', 'B'] as const).map((slot) => {
                const saved = prog.savedTeams?.[slot];
                return (
                  <div key={slot} className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onSaveSlot(slot)}
                      className="min-w-[44px] min-h-[44px] rounded-2xl btn-teal text-xs font-semibold"
                    >
                      Записать {slot}
                    </button>
                    <button
                      type="button"
                      disabled={!saved}
                      onClick={() => onLoadSlot(slot)}
                      className="min-w-[44px] min-h-[44px] rounded-2xl btn-emerald disabled:opacity-40 text-xs font-semibold"
                    >
                      {saved ? `Взять ${slot} · ${saved.format} гер.` : 'Пусто'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* SPELL */}
        {modal.type === 'spell' && (
          <div className="p-5 space-y-3.5 overflow-y-auto custom-scroll">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-[var(--paper)]">Боевое заклинание</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть"
                className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] text-[var(--paper)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              {BATTLE_SPELLS.map((sp) => {
                const active = prog.activeSpell === sp.id;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => onSelectSpell(sp.id)}
                    className={`min-w-[44px] min-h-[44px] w-full p-3.5 rounded-2xl text-left flex items-center justify-between gap-3 border transition-colors ${
                      active
                        ? 'bg-[var(--ink-500)] text-white border-[var(--brass)]/70'
                        : 'bg-white/[0.04] text-[var(--paper)] border-[var(--brass)]/22 hover:bg-white/[0.08]'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-sm">
                        {sp.name}{' '}
                        <span className="text-xs font-normal text-[var(--paper-2)]">
                          · перезарядка {sp.cd} с
                        </span>
                      </div>
                      <p className="text-xs text-[var(--paper-2)] mt-0.5 leading-relaxed">{sp.desc}</p>
                    </div>
                    {active && <Check className="w-5 h-5 text-[var(--brass-soft)] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* SCOUT */}
        {modal.type === 'scout' && (() => {
          const stageNum = Math.min(MAX_CAMPAIGN_STAGE, modal.stageNum);
          const mission = MISSIONS[stageNum - 1];
          const enemyIds: UnitId[] = getStageEnemyIds(stageNum, prog.format);
          const enLvl = getStageEnemyLevel(stageNum);
          const currentPlan = prog.plan ?? 0;

          return (
            <div className="p-5 space-y-4 overflow-y-auto custom-scroll">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-[var(--brass-soft)]">
                    Разведка · Этап {getStageLabel(stageNum)}
                  </div>
                  <h2 className="font-display text-2xl font-bold text-[var(--paper)]">{mission.name}</h2>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Закрыть"
                  className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] text-[var(--paper)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                {enemyIds.map((id, idx) => {
                  const h = HERO_DB[id];
                  const mult = 1 + (enLvl - 1) * 0.14;
                  const hp = Math.round(h.hp * mult * (h.isBoss && prog.format === 5 ? 1.5 : 1));
                  return (
                    <div
                      key={`${id}-${idx}`}
                      className="rounded-2xl flex items-center gap-3 bg-white/[0.04] p-3 border border-[var(--brass)]/22"
                    >
                      <img
                        src={ArtStore.getPortraitSrc(id)}
                        alt={h.name}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-full object-cover object-top border border-[var(--cinnabar-3)]/60"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[var(--paper)]">
                          {h.name} <span className="text-xs font-medium text-[var(--paper-2)]">· {h.role}</span>
                        </div>
                        <div className="text-xs text-[var(--paper-2)] tabular-nums">
                          {h.ultName} · {hp.toLocaleString('ru-RU')} ОЗ
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--brass)]/22">
                <div className="text-xs font-bold text-[var(--brass-soft)]">Тактика отряда</div>
                {TACTICAL_PLANS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectPlan(p.id)}
                    className={`min-w-[44px] w-full min-h-[44px] px-3.5 rounded-2xl text-left text-xs font-bold flex items-center justify-between transition-colors ${
                      currentPlan === p.id ? 'btn-gold' : 'btn-teal'
                    }`}
                  >
                    <span>
                      {p.name} · {p.bonus}
                    </span>
                    {currentPlan === p.id && <Check className="w-4 h-4 shrink-0" />}
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

        {/* STORY */}
        {modal.type === 'story' && (() => {
          const w = WORLDS[modal.chapterIdx];
          return (
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="text-xs font-semibold text-[var(--brass-soft)]">{w.place}</div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Закрыть"
                  className="w-11 h-11 shrink-0 rounded-2xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] border border-[var(--brass)]/22 text-[var(--paper)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-3">
                <img
                  src={ArtStore.getPortraitSrc(w.speaker)}
                  alt={HERO_DB[w.speaker].name}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-2xl object-cover object-top border border-[var(--brass)]/70"
                />
                <h2 className="font-display text-2xl font-bold text-[var(--paper)]">{HERO_DB[w.speaker].name}</h2>
              </div>
              <p className="text-sm text-[var(--paper)] leading-relaxed">{w.intro}</p>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[44px] w-full min-h-[44px] rounded-2xl btn-teal text-sm font-semibold"
              >
                К карте
              </button>
            </div>
          );
        })()}

        {/* FORK */}
        {modal.type === 'fork' && (
          <div className="p-5 space-y-4">
            <div className="text-xs font-semibold text-[var(--brass-soft)]">Развилка · у Каменных ворот</div>
            <h2 className="font-display text-2xl font-bold text-[var(--paper)]">До перевала один шаг</h2>
            <p className="text-sm text-[var(--paper)] leading-relaxed">
              Кому поможем по пути? Решение даст особое преимущество в бою с Небесным Стражем.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => onPickFork(1)}
                className="min-w-[44px] w-full min-h-[48px] px-4 rounded-2xl btn-teal text-sm font-semibold text-left flex items-center justify-between"
              >
                <span>Помочь деревне</span>
                <span className="text-xs text-[var(--brass-soft)]">Щит 20% всем</span>
              </button>
              <button
                type="button"
                onClick={() => onPickFork(2)}
                className="min-w-[44px] w-full min-h-[48px] px-4 rounded-2xl btn-teal text-sm font-semibold text-left flex items-center justify-between"
              >
                <span>Выручить разведчика</span>
                <span className="text-xs text-[var(--jade-soft)]">+40 энергии всем</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[44px] w-full min-h-[44px] rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] border border-[var(--brass)]/22 text-[var(--paper)] text-sm font-semibold transition-colors"
              >
                Позже
              </button>
            </div>
          </div>
        )}

        {/* SUPPLIES / SUMMON TEMPLE / SHOP */}
        {modal.type === 'supplies' && (() => {
          const afk = getAfkRewards(prog);
          const minStr = `${String(Math.floor(afk.sec / 60)).padStart(2, '0')}:${String(
            afk.sec % 60
          ).padStart(2, '0')}`;
          return (
            <div className="flex flex-col max-h-[88dvh]">
              <div className="flex items-center justify-between px-5 py-4 bg-[var(--ink-800)] border-b border-[var(--brass)]/22 shrink-0">
                <h2 className="font-display text-xl font-bold text-[var(--paper)]">Запасы и Храм Призыва</h2>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Закрыть"
                  className="w-11 h-11 shrink-0 rounded-2xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] border border-[var(--brass)]/22 text-[var(--paper)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 bg-[var(--ink-800)] border-b border-[var(--brass)]/22 shrink-0">
                {(
                  [
                    ['afk', 'AFK-сундук'],
                    ['summon', 'Храм Призыва'],
                    ['shop', 'Лавка'],
                  ] as const
                ).map(([t, label]) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => onSetModal({ type: 'supplies', tab: t })}
                    className={`min-w-[44px] min-h-[44px] text-xs font-bold border-b-2 transition-colors ${
                      modal.tab === t
                        ? 'border-[var(--brass)] text-[var(--paper)] bg-white/[0.04]'
                        : 'border-transparent text-[var(--paper-2)] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="p-5 space-y-4 overflow-y-auto custom-scroll">
                {modal.tab === 'afk' && (
                  <>
                    <div className="text-center">
                      <div className="text-xs text-[var(--paper-2)]">
                        Накоплено за время пути · Бонус Башни: Ярус {prog.towerFloor ?? 1}
                      </div>
                      <div className="font-display text-3xl font-bold text-[var(--paper)] tabular-nums mt-1">
                        {minStr}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 divide-x divide-white/10 py-3 border-y border-[var(--brass)]/22 text-center">
                      <div>
                        <div className="text-xs text-[var(--paper-2)]">Золото</div>
                        <div className="text-lg font-extrabold text-[var(--brass-soft)] tabular-nums flex items-center justify-center gap-1 mt-0.5">
                          <Coins className="w-4 h-4" /> {afk.gold.toLocaleString('ru-RU')}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[var(--paper-2)]">Алмазы</div>
                        <div className="text-lg font-extrabold text-[var(--jade-soft)] tabular-nums flex items-center justify-center gap-1 mt-0.5">
                          <Gem className="w-4 h-4" /> {afk.dia.toLocaleString('ru-RU')}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onClaimAfk}
                      className="min-w-[44px] w-full min-h-[46px] rounded-2xl btn-gold font-bold text-sm"
                    >
                      Забрать добычу
                    </button>
                  </>
                )}

                {modal.tab === 'summon' && (
                  <SummonTempleView
                    prog={prog}
                    onSelectWish={onSelectWish}
                    onSelectFaction={onSelectFaction}
                    onOpenHeroStudio={onOpenHeroStudio}
                    onExecuteSummon={onSummon}
                    onTestHero={onTestHero}
                  />
                )}

                {modal.tab === 'shop' && (() => {
                  const market = getDailyMarket(prog);
                  const canRefresh = market.refreshCount < MARKET_MAX_REFRESHES;
                  const refreshIsFree = market.refreshCount === 0;
                  const canAffordRefresh = refreshIsFree || prog.diamonds >= MARKET_REFRESH_COST;

                  return (
                    <div className="space-y-4">
                      {/* Market Header & Refresh */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--brass)]/22">
                        <div>
                          <div className="text-sm font-bold text-[var(--paper)] flex items-center gap-1.5">
                            <ShoppingBag className="w-4 h-4 text-[var(--brass-soft)]" /> Походная лавка дня
                          </div>
                          <div className="text-xs text-[var(--paper-2)] tabular-nums mt-0.5">
                            Золото: {prog.gold.toLocaleString('ru-RU')} · Алмазы: {prog.diamonds.toLocaleString('ru-RU')} · Обновлений: {market.refreshCount}/{MARKET_MAX_REFRESHES}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={!canRefresh || !canAffordRefresh}
                          onClick={onRefreshMarket}
                          className="min-w-[44px] min-h-[44px] px-3 rounded-2xl btn-teal disabled:opacity-40 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          {!canRefresh
                            ? 'Лимит на сегодня'
                            : refreshIsFree
                              ? 'Обновить · Бесплатно'
                              : `Обновить · ${MARKET_REFRESH_COST} алм.`}
                        </button>
                      </div>

                      {/* 6 Rotating Daily Offers */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {market.offers.map((offer) => {
                          const bought = market.purchasedIds.includes(offer.id);
                          const canAfford =
                            offer.currency === 'gold'
                              ? prog.gold >= offer.price
                              : prog.diamonds >= offer.price;

                          return (
                            <div
                              key={offer.id}
                              className={`rounded-2xl p-3 border flex flex-col justify-between gap-2.5 ${
                                bought
                                  ? 'bg-white/[0.02] border-[var(--brass)]/20 opacity-65'
                                  : 'bg-white/[0.045] border-[var(--brass)]/24'
                              }`}
                            >
                              <div className="flex items-start gap-2.5">
                                {offer.kind === 'shards' && offer.heroId ? (
                                  <img
                                    src={ArtStore.getPortraitSrc(offer.heroId)}
                                    alt={HERO_DB[offer.heroId].name}
                                    referrerPolicy="no-referrer"
                                    className="w-11 h-11 rounded-2xl object-cover object-top border border-[var(--brass)]/70 shrink-0"
                                  />
                                ) : (
                                  <span className="w-11 h-11 rounded-2xl bg-[var(--ink-800)] border border-[var(--brass)]/24 flex items-center justify-center shrink-0">
                                    {offer.kind === 'scrolls' ? (
                                      <ScrollText className="w-5 h-5 text-[var(--violet-2)]" />
                                    ) : (
                                      <Coins className="w-5 h-5 text-[var(--brass-soft)]" />
                                    )}
                                  </span>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="text-xs font-bold text-[var(--paper)] leading-snug">
                                      {offer.title}
                                    </span>
                                    {offer.discountLabel && (
                                      <span className="px-1.5 py-0.5 rounded bg-[var(--cinnabar-2)]/18 border border-[var(--brass)]/35 text-[10px] font-extrabold text-[var(--brass-soft)] shrink-0">
                                        {offer.discountLabel}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-[var(--paper-2)] mt-0.5 leading-snug">
                                    {offer.subtitle}
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                disabled={bought || !canAfford}
                                onClick={() => onBuyMarketOffer(offer.id)}
                                className={`min-w-[44px] min-h-[44px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 tabular-nums ${
                                  bought
                                    ? 'bg-[var(--jade-mid)]/15 text-[var(--jade-3)] border border-[var(--jade-2)]/25 cursor-default'
                                    : offer.currency === 'gold'
                                      ? 'btn-gold disabled:opacity-40'
                                      : 'btn-emerald disabled:opacity-40'
                                }`}
                              >
                                {bought ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" /> Куплено
                                  </>
                                ) : (
                                  <>
                                    {offer.currency === 'gold' ? (
                                      <Coins className="w-3.5 h-3.5" />
                                    ) : (
                                      <Gem className="w-3.5 h-3.5" />
                                    )}
                                    <span>{offer.price.toLocaleString('ru-RU')}</span>
                                  </>
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {/* Quick Diamond-to-Gold Exchange */}
                      <div className="pt-3 border-t border-[var(--brass)]/22 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-[var(--paper-2)]">
                          Быстрый обмен казны: 100 алмазов → 1 000 золота
                        </span>
                        <button
                          type="button"
                          disabled={prog.diamonds < 100}
                          onClick={onExchangeDiamonds}
                          className="min-w-[44px] min-h-[44px] px-3.5 rounded-xl btn-teal disabled:opacity-40 text-xs font-bold"
                        >
                          Обменять 100 алм.
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          );
        })()}

        {/* MODES / TRAINING */}
        {modal.type === 'modes' && (
          <div className="p-5 space-y-4 overflow-y-auto custom-scroll">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-[var(--brass-soft)]">Вне кампании</div>
                <h2 className="font-display text-2xl font-bold text-[var(--paper)]">Полигон и испытания</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть"
                className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] text-[var(--paper)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--paper-2)] leading-relaxed">
              Проверь отряд против знакомых врагов. Золото и алмазы здесь не начисляются.
            </p>
            <div className="space-y-2.5">
              <select
                value={practiceStage}
                onChange={(e) => setPracticeStage(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 rounded-2xl bg-[var(--ink-500)] text-[var(--paper)] text-sm font-semibold border border-[var(--brass)]/28 outline-none"
              >
                {MISSIONS.slice(0, Math.min(MAX_CAMPAIGN_STAGE, Math.max(4, prog.stage))).map((m, i) => (
                  <option key={m.name} value={i + 1} className="bg-[var(--ink-500)] text-white">
                    {getStageLabel(i + 1)} · {m.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onStartTraining(practiceStage, -1)}
                className="min-w-[44px] w-full min-h-[46px] rounded-2xl btn-gold font-bold text-sm"
              >
                Начать тренировку
              </button>
            </div>

            <div className="space-y-2 pt-3 border-t border-[var(--brass)]/22">
              <div className="text-xs font-bold text-[var(--brass-soft)]">Испытания на медали</div>
              <div className="text-[11px] text-[var(--paper)] leading-snug">
                Герой недели — <span className="font-bold text-[var(--brass-soft)]">{HERO_DB[getWeeklyTrialHero()].name}</span>: +{Math.round(WEEKLY_TRIAL_BONUS * 100)}% БМ в испытаниях и +{WEEKLY_TRIAL_REWARD.gold} золота, +{WEEKLY_TRIAL_REWARD.diamonds} алмазов за первое прохождение с ним.
              </div>
              {TRIALS.map((tr, i) => (
                <button
                  key={tr.name}
                  type="button"
                  onClick={() => onStartTraining(tr.level, i)}
                  className="min-w-[44px] min-h-[44px] w-full p-3.5 rounded-2xl text-left btn-teal"
                >
                  <div className="text-sm font-bold text-[var(--brass-soft)]">
                    {prog.medals?.[i] ? '★ ' : '☆ '}
                    {tr.name}
                  </div>
                  <div className="text-xs text-[var(--paper)] mt-0.5">{tr.goal}</div>
                </button>
              ))}
            </div>

            {onStartLegendBoss && (
              <div className="space-y-2 pt-3 border-t border-[var(--brass)]/22">
                <div className="text-xs font-bold text-[var(--brass-soft)]">Боссы-легенды</div>
                <div className="text-[11px] text-[var(--paper)] leading-snug">
                  5 хард-боёв за осколки легенд и титул. Открываются после полного прохождения своей главы; награды первого прохождения выдаются один раз.
                </div>
                {LEGEND_BOSSES.map((lb, i) => {
                  const unlocked = isLegendBossUnlocked(prog, i);
                  const cleared = isLegendBossCleared(prog, i);
                  return (
                    <button
                      key={lb.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => onStartLegendBoss(i)}
                      className={`min-w-[44px] min-h-[44px] w-full p-3.5 rounded-2xl text-left ${unlocked ? 'btn-teal' : 'bg-[var(--ink-700)] border border-[var(--brass)]/16 opacity-60'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm font-bold text-[var(--brass-soft)]">
                          {cleared ? '🏆 ' : unlocked ? '⚔ ' : '🔒 '}
                          {lb.name}
                        </div>
                        <div className="text-[10px] font-bold text-[var(--paper)] whitespace-nowrap">ур. {lb.enemyLevel}</div>
                      </div>
                      <div className="text-xs text-[var(--paper)] mt-0.5">{lb.epithet}</div>
                      <div className="text-[11px] text-[var(--paper)] mt-1 leading-snug">
                        {cleared
                          ? `Пройден · титул «${lb.title}» · повтор: +${lb.gold.toLocaleString('ru-RU')} зол.`
                          : unlocked
                            ? `Награда: +${lb.gold.toLocaleString('ru-RU')} зол. · +${lb.diamonds} алм. · +${lb.scrolls} свит. · ${lb.shards} осколков ${HERO_DB[lb.shardHeroId].name} · титул «${lb.title}»`
                            : `Откроется после главы ${lb.chapter + 1}`}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* LEAGUE DRAFT */}
        {modal.type === 'draft' && (() => {
          const d = modal.draft;
          const locked = d.kind === 'week';

          if (modal.swapSlot !== undefined) {
            const slotIdx = modal.swapSlot;
            const currentId = d.mine[slotIdx];
            const candidates = getUnlockedHeroIds(prog).filter((id) => !d.mine.includes(id));
            return (
              <div className="p-5 space-y-4 overflow-y-auto custom-scroll">
                <h2 className="font-display text-2xl font-bold text-[var(--paper)]">
                  Вместо {HERO_DB[currentId].name}
                </h2>
                <div className="grid grid-cols-2 gap-2">
                  {candidates.map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        const nextMine = [...d.mine];
                        nextMine[slotIdx] = id;
                        onSetModal({
                          type: 'draft',
                          draft: { ...d, mine: nextMine, swapped: true },
                        });
                      }}
                      className="min-w-[44px] min-h-[46px] px-2.5 rounded-2xl btn-teal flex items-center gap-2 text-xs font-bold"
                    >
                      <img
                        src={ArtStore.getPortraitSrc(id)}
                        alt={HERO_DB[id].name}
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-full object-cover object-top border border-[var(--brass)]/70"
                      />
                      <span>{HERO_DB[id].name}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => onSetModal({ type: 'draft', draft: d })}
                  className="min-w-[44px] w-full min-h-[44px] rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] border border-[var(--brass)]/22 text-[var(--paper)] text-sm font-semibold"
                >
                  Назад
                </button>
              </div>
            );
          }

          return (
            <div className="p-5 space-y-4 overflow-y-auto custom-scroll">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[var(--brass-soft)]">
                    Соперник · ИИ · Ур. 3 без предметов
                  </div>
                  <h2 className="font-display text-2xl font-bold text-[var(--paper)]">
                    {d.name} · {d.style}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Закрыть"
                  className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] text-[var(--paper)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-center gap-2.5">
                {d.enemy.map((id, i) =>
                  i < 2 || d.open ? (
                    <img
                      key={`${id}-${i}`}
                      src={ArtStore.getPortraitSrc(id)}
                      alt={HERO_DB[id].name}
                      referrerPolicy="no-referrer"
                      title={HERO_DB[id].name}
                      className="w-12 h-12 rounded-full object-cover object-top border-2 border-[var(--brass)]/75"
                    />
                  ) : (
                    <div
                      key={i}
                      className="w-12 h-12 rounded-full bg-[var(--ink-500)] text-[var(--brass-soft)] border-2 border-[var(--brass)]/50 flex items-center justify-center font-bold"
                    >
                      ?
                    </div>
                  )
                )}
              </div>

              <p className="text-xs text-[var(--paper-2)] text-center">{d.change}</p>

              {!d.open ? (
                <button
                  type="button"
                  onClick={() => onSetModal({ type: 'draft', draft: { ...d, open: true } })}
                  className="min-w-[44px] w-full min-h-[46px] rounded-2xl btn-gold font-bold text-sm"
                >
                  Раскрыть состав соперника
                </button>
              ) : (
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-[var(--brass-soft)] text-center">
                    {locked
                      ? 'Фиксированный отряд недели'
                      : d.swapped
                        ? 'Замена сделана'
                        : 'Можно заменить одного героя (нажми на портрет)'}
                  </div>
                  <div className="flex items-center justify-center gap-2.5">
                    {d.mine.map((id, i) => (
                      <button
                        key={`${id}-${i}`}
                        type="button"
                        disabled={locked || d.swapped}
                        onClick={() => onSetModal({ type: 'draft', draft: d, swapSlot: i })}
                        className="min-w-[44px] min-h-[44px] rounded-full transition-transform hover:scale-105 disabled:opacity-75 disabled:hover:scale-100"
                        title={HERO_DB[id].name}
                      >
                        <img
                          src={ArtStore.getPortraitSrc(id)}
                          alt={HERO_DB[id].name}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-full object-cover object-top border-2 border-[var(--jade-4)]/80"
                        />
                      </button>
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[var(--paper-2)]" htmlFor="league-order">
                      Приказ для АВТО-режима
                    </label>
                    <select
                      id="league-order"
                      value={d.order}
                      onChange={(e) =>
                        onSetModal({
                          type: 'draft',
                          draft: { ...d, order: Number(e.target.value) as 0 | 1 | 2 },
                        })
                      }
                      className="w-full min-h-[42px] px-3 rounded-2xl bg-[var(--ink-500)] border border-[var(--brass)]/28 text-[var(--paper)] text-sm font-semibold outline-none"
                    >
                      {AI_ORDERS.map((lbl, idx) => (
                        <option key={lbl} value={idx} className="bg-[var(--ink-500)] text-white">
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => onStartLeagueMatch(d)}
                    className="min-w-[44px] w-full min-h-[48px] rounded-2xl btn-gold font-display text-lg font-bold flex items-center justify-center gap-2"
                  >
                    <Swords className="w-5 h-5" /> Начать бой
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-w-[44px] min-h-[44px] rounded-2xl btn-teal text-xs font-semibold"
                >
                  Назад
                </button>
                <button
                  type="button"
                  onClick={() => onSetModal({ type: 'combos' })}
                  className="min-w-[44px] min-h-[44px] rounded-2xl btn-teal text-xs font-semibold"
                >
                  Связки ульт
                </button>
              </div>
            </div>
          );
        })()}

        {/* CUP */}
        {modal.type === 'cup' && (() => {
          const book = getLeagueBook(prog);
          const rounds = book.rounds.length ? book.rounds : [0, 1, 2, 3, 4, 5, 6];
          const names = ['Ты', ...rounds.map((i) => RIVALS[i].name)];
          const phaseLabel =
            rounds.length === 7 ? 'Четвертьфинал' : rounds.length === 3 ? 'Полуфинал' : 'Финал';

          return (
            <div className="p-5 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs font-semibold text-[var(--brass-soft)]">Местный кубок · 3×3</div>
                  <h2 className="font-display text-2xl font-bold text-[var(--paper)]">{phaseLabel}</h2>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Закрыть"
                  className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] text-[var(--paper)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-[var(--paper-2)] leading-relaxed">
                Все соперники — ИИ. Другие пары сетки сражаются по упрощённым правилам.
              </p>
              <div className="space-y-2">
                {Array.from({ length: Math.floor(names.length / 2) }, (_, pairIdx) => (
                  <div
                    key={pairIdx}
                    className={`rounded-2xl flex items-center justify-between px-3.5 py-2.5 border text-sm font-bold ${
                      pairIdx === 0
                        ? 'bg-[var(--ink-500)] border-[var(--brass)]/60 text-[var(--paper)]'
                        : 'bg-white/[0.04] border-[var(--brass)]/22 text-[var(--paper)]'
                    }`}
                  >
                    <span>{names[pairIdx * 2]}</span>
                    <span className="text-xs text-[var(--brass-soft)]">×</span>
                    <span>{names[pairIdx * 2 + 1]}</span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={onBeginCupMatch}
                className="min-w-[44px] w-full min-h-[46px] rounded-2xl btn-gold font-bold text-sm"
              >
                Бой с {names[1]}
              </button>
            </div>
          );
        })()}

        {/* JOURNAL */}
        {modal.type === 'journal' && (() => {
          const book = getLeagueBook(prog);
          return (
            <div className="p-5 space-y-3 overflow-y-auto custom-scroll">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl font-bold text-[var(--paper)]">Журнал лиги</h2>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Закрыть"
                  className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] text-[var(--paper)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {book.log.length === 0 ? (
                <p className="text-sm text-[var(--paper-2)] py-6 text-center">
                  Здесь появятся результаты дуэлей и кубковых встреч.
                </p>
              ) : (
                <div className="divide-y divide-white/10">
                  {book.log.map((entry, idx) => (
                    <div key={idx} className="py-3 text-xs">
                      <div className="font-bold text-[var(--paper)]">
                        ИИ · {RIVALS[entry.id]?.name || 'Соперник'} ·{' '}
                        <span className={entry.win ? 'text-[var(--jade-3)]' : 'text-[var(--cinnabar-5)]'}>
                          {entry.win ? 'Победа' : 'Поражение'}
                        </span>
                      </div>
                      <p className="text-[var(--paper-2)] mt-0.5">{entry.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {/* TROPHIES */}
        {modal.type === 'trophies' && (() => {
          const wins = getLeagueBook(prog).wins;
          const trophyItems = [
            { name: 'Перо Кая', key: 0 },
            { name: 'Жемчуг Миры', key: 1 },
            { name: 'Искра Соль', key: 2 },
            { name: 'Кубок ветров', key: 8 },
            { name: 'Звезда недели', key: getWeekNumber() },
          ];
          return (
            <div className="p-5 space-y-4 overflow-y-auto custom-scroll">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[var(--paper)]">Зал трофеев</h2>
                  <p className="text-xs text-[var(--paper-2)]">Памятные знаки лиги и медали испытаний</p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Закрыть"
                  className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] text-[var(--paper)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2">
                {trophyItems.map((t) => {
                  const earned = wins.includes(t.key);
                  return (
                    <div
                      key={t.name}
                      className={`rounded-2xl flex items-center justify-between px-3.5 py-2.5 border text-sm font-semibold ${
                        earned
                          ? 'bg-[var(--ink-500)] border-[var(--brass)]/55 text-[var(--paper)]'
                          : 'bg-white/[0.03] border-[var(--brass)]/22 text-[var(--muted)]'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <Trophy className={`w-4 h-4 ${earned ? 'text-[var(--brass-soft)]' : 'opacity-35'}`} />
                        {t.name}
                      </span>
                      <span className="text-xs">{earned ? 'Получен' : 'Не открыт'}</span>
                    </div>
                  );
                })}
              </div>
              <div className="pt-3 border-t border-[var(--brass)]/22 space-y-1.5">
                <div className="text-xs font-bold text-[var(--brass-soft)]">Медали испытаний</div>
                <div className="text-[11px] text-[var(--paper)]">
                  Герой недели: {HERO_DB[getWeeklyTrialHero()].name} (+{Math.round(WEEKLY_TRIAL_BONUS * 100)}% БМ в испытаниях)
                </div>
                {TRIALS.map((tr, i) => (
                  <div key={tr.name} className="flex items-center justify-between text-sm py-1">
                    <span className={prog.medals?.[i] ? 'font-bold text-[var(--paper)]' : 'text-[var(--muted)]'}>
                      {prog.medals?.[i] ? '★ ' : '☆ '}
                      {tr.name}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {/* RULES: контр-фракции, типы урона, статусы */}
        {modal.type === 'rules' && (() => {
          const counterRows: { f: FactionId; stronger: FactionId; weaker: FactionId }[] = [
            { f: 'nature', stronger: 'tech', weaker: 'dark' },
            { f: 'tech', stronger: 'light', weaker: 'nature' },
            { f: 'light', stronger: 'dark', weaker: 'tech' },
            { f: 'dark', stronger: 'nature', weaker: 'light' },
          ];
          const counterPct = Math.round((COUNTER_BONUS - 1) * 100);
          const statuses: { name: string; desc: string; color: string }[] = [
            {
              name: 'Кровотечение',
              desc: `${Math.round(KAEDE_BLEED_PCT * 100)}% АТК/с, ${KAEDE_BLEED_DUR} с, до ${KAEDE_BLEED_MAX_STACKS} стаков. Тикает раз в секунду, игнорирует защиту.`,
              color: '#ffd0c4',
            },
            {
              name: 'Метка',
              desc: `+${Math.round(SELESTA_MARK_VULN * 100)}% получаемого урона ${SELESTA_MARK_DUR} с; ${SELESTA_MARK_STACKS_STUN} стака — оглушение ${SELESTA_STUN_DUR} с.`,
              color: '#f8d9a8',
            },
            {
              name: 'Казнь',
              desc: `+${Math.round(MORVEYN_EXEC_BONUS * 100)}% урона по цели ниже ${Math.round(MORVEYN_EXEC_THRESHOLD * 100)}% ОЗ.`,
              color: '#e2d6c2',
            },
            {
              name: 'Щит и оглушение',
              desc: 'Щит поглощает урон до уменьшения ОЗ. Оглушение отменяет атаки и ульты.',
              color: '#d6fbf3',
            },
            {
              name: 'Тлеющее Ядро',
              desc: 'При смертельном ударе герой остаётся жив на 1 ОЗ и не может умереть до конца эффекта.',
              color: '#f8d9a8',
            },
          ];
          return (
            <div className="p-5 space-y-4 overflow-y-auto custom-scroll">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[var(--paper)]">Правила боя</h2>
                  <p className="text-xs text-[var(--paper-2)]">Контр-фракции, типы урона и статусы</p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Закрыть"
                  className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] text-[var(--paper)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-[var(--brass-soft)]">
                  Контр-фракции · +{counterPct}% урона
                </div>
                {counterRows.map((r) => (
                  <div
                    key={r.f}
                    className="rounded-2xl bg-white/[0.04] border border-[var(--brass)]/22 px-3.5 py-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs"
                  >
                    <span className="font-bold" style={{ color: FACTIONS[r.f].color }}>
                      {FACTIONS[r.f].name}
                    </span>
                    <span className="text-[var(--paper-2)]">сильнее</span>
                    <span className="font-bold" style={{ color: FACTIONS[r.stronger].color }}>
                      {FACTIONS[r.stronger].name}
                    </span>
                    <span className="text-[var(--jade-6)]">·</span>
                    <span className="text-[var(--paper-2)]">слабее</span>
                    <span className="font-bold" style={{ color: FACTIONS[r.weaker].color }}>
                      {FACTIONS[r.weaker].name}
                    </span>
                  </div>
                ))}
                <p className="text-xs text-[var(--paper-2)] leading-relaxed">
                  Порядок ↔ Хаос бьют друг друга взаимно. Гибридный герой (например, Каэдэ: Хаос + Тьма) бьёт по
                  выгодной фракции и не получает бонуса контр как защитник.
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-[var(--brass-soft)]">Типы урона</div>
                <div className="rounded-2xl bg-white/[0.04] border border-[var(--brass)]/22 px-3.5 py-2.5 space-y-1 text-xs text-[var(--paper)]">
                  <p>
                    <span className="font-bold text-[var(--brass-light)]">Физ. урон</span> снижается защитой (DEF).
                  </p>
                  <p>
                    <span className="font-bold text-[var(--jade-pale)]">Маг. урон</span> снижается магической защитой
                    (MDEF = {Math.round(DEFAULT_MDEF_RATIO * 100)}% от DEF).
                  </p>
                  <p className="text-[var(--paper-2)]">Маги и поддержка бьют магией, остальные роли — физикой.</p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-[var(--brass-soft)]">Статусы и механики</div>
                {statuses.map((s) => (
                  <div key={s.name} className="rounded-2xl bg-white/[0.04] border border-[var(--brass)]/22 px-3.5 py-2.5">
                    <div className="text-xs font-bold" style={{ color: s.color }}>
                      {s.name}
                    </div>
                    <p className="text-xs text-[var(--paper)] leading-snug mt-0.5">{s.desc}</p>
                  </div>
                ))}
                <p className="text-xs text-[var(--paper-2)] leading-relaxed">
                  Дополнительно: метка охотника Кейна даёт +{Math.round(VEIL_MARK_BONUS * 100)}% урона по цели, а
                  «Древесная кора» Торна снижает входящий урон на {Math.round(TORN_CORA_DR * 100)}%, пока ОЗ выше 50%.
                </p>
              </div>
            </div>
          );
        })()}

        {/* COMBOS */}
        {modal.type === 'combos' && (
          <div className="p-5 space-y-4 overflow-y-auto custom-scroll">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-[var(--paper)]">
                Связки ультимейтов ({COMBO_PAIRS.length})
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть"
                className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] text-[var(--paper)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--paper-2)] leading-relaxed">
              Примени вторую ульту в течение 3,2 с после первой. В бою над картами появится золотая линия связи.
              Связки подряд в течение 7 с складываются в «Созвучие»: каждая следующая усиливает эффект на 12% (до ×3).
            </p>
            <div className="space-y-2.5">
              {COMBO_PAIRS.map((p) => (
                <div key={p.name} className="rounded-2xl bg-white/[0.04] border border-[var(--brass)]/22 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <img
                      src={ArtStore.getPortraitSrc(p.from)}
                      alt={HERO_DB[p.from].name}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-full object-cover object-top border border-[var(--brass)]/60"
                    />
                    <span className="text-xs font-bold text-[var(--brass-soft)]">→</span>
                    <img
                      src={ArtStore.getPortraitSrc(p.to)}
                      alt={HERO_DB[p.to].name}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-full object-cover object-top border border-[var(--brass)]/60"
                    />
                    <div className="text-sm font-bold text-[var(--paper)]">
                      {HERO_DB[p.from].name} → {HERO_DB[p.to].name}
                    </div>
                  </div>
                  <div className="text-xs font-bold text-[var(--brass-soft)]">{p.name}</div>
                  <p className="text-xs text-[var(--paper-2)] leading-relaxed">{p.desc}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ASSETS */}
        {modal.type === 'assets' && (
          <>
            <div className="flex items-center justify-between px-5 py-4 bg-[var(--ink-800)] border-b border-[var(--brass)]/22">
              <div>
                <h2 className="font-display text-xl font-bold text-[var(--paper)]">
                  Менеджер ассетов ({ArtStore.getCustomCount()}/20)
                </h2>
                <div className="text-xs text-[var(--paper-2)] mt-0.5">
                  Локальная подмена портретов, спрайтов и арены в IndexedDB
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть"
                className="w-11 h-11 shrink-0 rounded-2xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] border border-[var(--brass)]/22 text-[var(--paper)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto custom-scroll space-y-3">
              <div className="rounded-2xl bg-white/[0.04] border border-[var(--brass)]/22 p-3.5 space-y-2.5">
                <div className="flex flex-wrap gap-2">
                  <label className="flex-1 min-h-[42px] px-3 rounded-2xl btn-gold text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer">
                    <ImagePlus className="w-4 h-4" /> Загрузить несколько файлов
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        if (!e.target.files?.length) return;
                        const n = await ArtStore.massUpload(e.target.files, stripWhite);
                        e.target.value = '';
                        onToast(
                          n > 0
                            ? `Загружено ассетов: ${n}`
                            : 'Имена не распознаны — выберите нужный слот ниже'
                        );
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={async () => {
                      await ArtStore.resetCustomAssets();
                      onToast('Пользовательские ассеты сброшены');
                    }}
                    className="min-w-[44px] min-h-[44px] px-3.5 rounded-2xl bg-[var(--ink-crimson)]/70 hover:bg-[var(--danger-wine)]/80 border border-[var(--cinnabar-3)]/30 text-[var(--cinnabar-mist)] text-xs font-bold flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Сброс
                  </button>
                </div>
                <label className="flex items-center gap-2 text-xs text-[var(--paper-2)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stripWhite}
                    onChange={(e) => setStripWhite(e.target.checked)}
                    className="accent-[var(--brass-soft)]"
                  />
                  Умная очистка белого фона (flood-fill от углов)
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ASSET_SLOTS.map((slot) => {
                  const url = ArtStore.customDataUrls[slot.key];
                  return (
                    <button
                      key={slot.key}
                      type="button"
                      onClick={() => {
                        singleSlotRef.current = slot.key;
                        singleInputRef.current?.click();
                      }}
                      className={`min-w-[44px] min-h-[44px] p-2.5 rounded-2xl flex items-center gap-2.5 text-left border transition-colors ${
                        url
                          ? 'bg-[var(--ink-teal)]/45 border-[var(--jade-2)]/45'
                          : 'bg-white/[0.04] border-[var(--brass)]/22 hover:bg-white/[0.08]'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-xl bg-[var(--ink-800)] border border-[var(--brass)]/28 flex items-center justify-center shrink-0 overflow-hidden">
                        {url ? (
                          <img src={url} alt={slot.label} className="w-full h-full object-contain" />
                        ) : (
                          <span className="text-[var(--paper-2)] text-lg">+</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--paper)] truncate">{slot.label}</div>
                        <div className="text-[11px] text-[var(--paper-2)] truncate">{slot.file}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <input
                ref={singleInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  const key = singleSlotRef.current;
                  if (!f || !key) return;
                  const slot = ASSET_SLOTS.find((s) => s.key === key);
                  if (slot) {
                    await ArtStore.uploadFileToSlot(f, slot, stripWhite);
                    onToast(`Слот «${slot.label}» обновлён`);
                  }
                }}
              />
            </div>
          </>
        )}

        {/* SETTINGS & SAVE VAULT */}
        {modal.type === 'settings' && (
          <div className="p-5 space-y-4 overflow-y-auto custom-scroll">
            <div className="sticky top-0 z-10 -mx-5 -mt-5 px-5 pt-4 pb-3 bg-gradient-to-b from-[var(--ink-500)] via-[var(--ink-500)] to-[var(--ink-500)] flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-[var(--paper)]">Настройки и Сейв-Хранилище</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть"
                className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] text-[var(--paper)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pendingImport ? (
              <div className="rounded-2xl bg-white/[0.04] border border-[var(--brass)]/45 p-4 space-y-3">
                <div className="font-bold text-sm text-[var(--paper)]">Заменить текущий прогресс?</div>
                <p className="text-xs text-[var(--paper-2)] leading-relaxed">
                  {pendingImport.source === 'code' ? 'Из кода сохранения' : 'Из файла'}: Этап{' '}
                  {getStageLabel(pendingImport.prog.stage)} · {pendingImport.date}. Текущий
                  прогресс будет предварительно сохранён в Сейв-Хранилище.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onImportProgress(pendingImport.prog);
                      setPendingImport(null);
                    }}
                    className="min-w-[44px] min-h-[44px] rounded-2xl btn-gold text-xs font-bold"
                  >
                    Заменить
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingImport(null)}
                    className="min-w-[44px] min-h-[44px] rounded-2xl btn-teal text-xs font-semibold"
                  >
                    Отмена
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Audio & Performance Switches */}
                <div className="space-y-2">
                  <div className="rounded-2xl flex items-center justify-between bg-white/[0.04] border border-[var(--brass)]/22 px-4 py-2.5">
                    <span className="text-sm font-medium text-[var(--paper)]">Звуковые эффекты и вибрация</span>
                    <button
                      type="button"
                      onClick={onToggleSound}
                      className={`min-w-[44px] min-h-[44px] px-4 rounded-xl text-xs font-bold transition-colors ${
                        !prog.muted
                          ? 'bg-[var(--jade-mid)]/20 text-[var(--jade-mist)] border border-[var(--jade-2)]/40'
                          : 'bg-white/[0.06] text-[var(--paper-2)]'
                      }`}
                    >
                      {!prog.muted ? 'Вкл' : 'Выкл'}
                    </button>
                  </div>

                  {/* 5.3 Громкость эффектов: общий усилитель SFX, слышно сразу */}
                  <div className="rounded-2xl bg-white/[0.04] border border-[var(--brass)]/22 px-4 py-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-[var(--paper)] flex items-center gap-2">
                        <Volume2 className="w-4 h-4 text-[var(--brass-soft)]" /> Громкость эффектов
                      </span>
                      <span className="text-xs font-bold text-[var(--brass-soft)] tabular-nums">
                        {Math.round((prog.sfxVolume ?? 1) * 100)}%
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={Math.round((prog.sfxVolume ?? 1) * 100)}
                        aria-label="Громкость звуковых эффектов"
                        onChange={(e) => onChangeSfxVolume(Number(e.target.value) / 100)}
                        className="flex-1 h-11 min-w-[44px] accent-[var(--brass-soft)]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          SFX.unlock();
                          SFX.play('coin');
                        }}
                        className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-[var(--brass)]/22 text-[var(--paper)] text-xs font-semibold"
                      >
                        Звук
                      </button>
                    </div>
                  </div>

                  <div className="rounded-2xl flex items-center justify-between bg-white/[0.04] border border-[var(--brass)]/22 px-4 py-2.5">
                    <span className="text-sm font-medium text-[var(--paper)] flex items-center gap-2">
                      <Music className="w-4 h-4 text-[var(--brass-soft)]" /> Фоновая музыка глав
                    </span>
                    <button
                      type="button"
                      onClick={onToggleMusic}
                      className={`min-w-[44px] min-h-[44px] px-4 rounded-xl text-xs font-bold transition-colors ${
                        musicEnabled
                          ? 'bg-[var(--cinnabar-2)] text-[var(--ink-maroon)]'
                          : 'bg-white/[0.06] text-[var(--paper-2)]'
                      }`}
                    >
                      {musicEnabled ? 'Вкл' : 'Выкл'}
                    </button>
                  </div>

                  <div className="rounded-2xl flex items-center justify-between bg-white/[0.04] border border-[var(--brass)]/22 px-4 py-2.5">
                    <span className="text-sm font-medium text-[var(--paper)]">Лёгкие эффекты (экономия батареи)</span>
                    <button
                      type="button"
                      onClick={onToggleLite}
                      className={`min-w-[44px] min-h-[44px] px-4 rounded-xl text-xs font-bold transition-colors ${
                        prog.lite
                          ? 'bg-[var(--cinnabar-2)] text-[var(--ink-maroon)]'
                          : 'bg-white/[0.06] text-[var(--paper-2)]'
                      }`}
                    >
                      {prog.lite ? 'Вкл' : 'Выкл'}
                    </button>
                  </div>

                  {/* 5.3 Тихий хаб: клики/экипировка в меню молчат, бой не затрагивается */}
                  <div className="rounded-2xl flex items-center justify-between bg-white/[0.04] border border-[var(--brass)]/22 px-4 py-2.5">
                    <span className="text-sm font-medium text-[var(--paper)]">Тихий хаб (без кликов в меню)</span>
                    <button
                      type="button"
                      onClick={onToggleQuietHub}
                      className={`min-w-[44px] min-h-[44px] px-4 rounded-xl text-xs font-bold transition-colors ${
                        prog.quietHub
                          ? 'bg-[var(--jade-mid)]/20 text-[var(--jade-mist)] border border-[var(--jade-2)]/40'
                          : 'bg-white/[0.06] text-[var(--paper-2)]'
                      }`}
                    >
                      {prog.quietHub ? 'Вкл' : 'Выкл'}
                    </button>
                  </div>

                  {/* 5.3 Скорость боя и вид — те же переключатели, что в бою, но по умолчанию */}
                  <div className="rounded-2xl flex items-center justify-between bg-white/[0.04] border border-[var(--brass)]/22 px-4 py-2.5">
                    <span className="text-sm font-medium text-[var(--paper)]">Скорость боя по умолчанию</span>
                    <button
                      type="button"
                      onClick={onCycleSpeed}
                      className={`min-w-[44px] min-h-[44px] px-4 rounded-xl text-xs font-bold transition-colors ${
                        getEffectiveSpeed(prog) > 1
                          ? 'bg-[var(--cinnabar-2)] text-[var(--ink-maroon)]'
                          : 'bg-white/[0.06] text-[var(--paper-2)]'
                      }`}
                    >
                      {getEffectiveSpeed(prog)}x
                    </button>
                  </div>
                </div>

                {/* SAVE VAULT */}
                <div className="rounded-2xl bg-white/[0.035] border border-[var(--brass)]/22 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[var(--brass-soft)] flex items-center gap-1.5">
                      <HardDrive className="w-4 h-4" /> Сейв-Хранилище ({backups.length}/4)
                    </div>
                    <button
                      type="button"
                      onClick={onCreateBackup}
                      className="min-w-[44px] min-h-[44px] px-3 rounded-xl btn-emerald text-xs font-bold"
                    >
                      + Создать сейв
                    </button>
                  </div>

                  <p className="text-xs text-[var(--paper-2)]">
                    Авто-сейвы создаются автоматически после боссов, крупных призывов и важных вех.
                  </p>

                  {backups.length === 0 ? (
                    <div className="text-xs text-[var(--paper-2)] text-center py-2">
                      Резервных копий пока нет — нажми «Создать сейв».
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {backups.map((b) => (
                        <div
                          key={b.id}
                          className="rounded-2xl bg-[var(--ink-800)] border border-[var(--brass)]/22 px-3.5 py-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[var(--paper)] leading-snug break-words">{b.reason}</div>
                            <div className="text-[11px] text-[var(--paper-2)] tabular-nums">
                              Этап {b.stageLabel} · Ярус {b.towerFloor} · БМ {b.power.toLocaleString('ru-RU')} ·{' '}
                              {new Date(b.ts).toLocaleTimeString('ru-RU', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          </div>

                          {confirmRestoreId === b.id ? (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  onRestoreBackup(b.id);
                                  setConfirmRestoreId(null);
                                }}
                                className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl bg-[var(--cinnabar-2)] text-[var(--ink-maroon)] text-xs font-extrabold"
                              >
                                Да
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRestoreId(null)}
                                className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl bg-white/10 text-[var(--paper)] text-xs font-bold"
                              >
                                ✕
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRestoreId(b.id)}
                              className="min-w-[44px] min-h-[44px] px-3 rounded-xl btn-teal text-xs font-bold shrink-0"
                            >
                              Откатить
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 5.2 Код сохранения: одна строка вместо файла */}
                <SaveCodeBox
                  prog={prog}
                  onPendingImport={(p, when) => setPendingImport({ prog: p, date: when, source: 'code' })}
                  onToast={onToast}
                />

                {/* JSON Export / Import */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onExportJson}
                    className="min-w-[44px] min-h-[44px] rounded-2xl btn-teal text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Экспорт JSON
                  </button>
                  <label className="min-h-[42px] rounded-2xl btn-teal text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" /> Импорт JSON
                    <input type="file" accept=".json,application/json" className="hidden" onChange={handleImportFile} />
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onGoScreen('more')}
                    className="min-w-[44px] min-h-[44px] rounded-2xl bg-[var(--cinnabar-2)]/12 hover:bg-[var(--cinnabar-2)]/20 border border-[var(--brass)]/35 text-[var(--paper)] text-xs font-bold transition-colors"
                  >
                    Арсенал
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetModal({ type: 'assets' })}
                    className="min-w-[44px] min-h-[44px] rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-[var(--brass)]/22 text-[var(--paper)] text-xs font-semibold transition-colors"
                  >
                    Ассеты ({ArtStore.getCustomCount()}/20)
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetModal({ type: 'combos' })}
                    className="min-w-[44px] min-h-[44px] rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-[var(--brass)]/22 text-[var(--paper)] text-xs font-semibold transition-colors"
                  >
                    Связки ({COMBO_PAIRS.length})
                  </button>
                </div>

                <div className="pt-3 border-t border-[var(--brass)]/22">
                  {!confirmReset ? (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="min-w-[44px] w-full min-h-[44px] rounded-2xl bg-[var(--ink-wine)]/60 hover:bg-[var(--ink-crimson)]/70 border border-[var(--cinnabar-3)]/30 text-[var(--cinnabar-pale)] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Сбросить прогресс кампании
                    </button>
                  ) : (
                    <div className="rounded-2xl bg-[var(--ink-wine)]/60 border border-[var(--cinnabar-3)]/40 p-3.5 space-y-2.5">
                      <p className="text-xs font-medium text-[var(--cinnabar-mist)] leading-relaxed">
                        Начать игру заново? Перед сбросом мы сохраним резервную копию в Сейв-Хранилище.
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={onResetProgress}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-[var(--danger-deep)] hover:bg-[var(--danger)] text-white text-xs font-bold"
                        >
                          Да, сбросить
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmReset(false)}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-[var(--paper)] text-xs font-semibold"
                        >
                          Отмена
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* BATTLE RESULT MODAL */}
        {modal.type === 'result' && (() => {
          const r = modal.result;
          const m = r.leagueMatch;
          const allies = r.allies ?? [];

          if (m) {
            const keyEvent = [...m.events].reverse().find((x) => x.key) || m.events[m.events.length - 1];
            const isCup = m.kind === 'cup';
            return (
              <div className="p-5 space-y-4 overflow-y-auto custom-scroll">
                <div>
                  <div className="text-xs font-semibold text-[var(--brass-soft)]">Лига · ИИ · {m.name}</div>
                  <h2 className="font-display text-3xl font-bold text-[var(--paper)] mt-0.5">
                    {m.champion ? 'Кубок твой!' : r.win ? 'Победа!' : 'Реванш близко'}
                  </h2>
                </div>

                <p className="text-sm text-[var(--paper)] leading-relaxed">
                  {m.winner ? `Кубок выиграл ${m.winner}. ` : ''}
                  {r.win ? 'Отметка добавлена в Зал трофеев.' : getBattleAdvice(r, prog)}
                </p>

                <div className="rounded-2xl bg-white/[0.04] border border-[var(--brass)]/22 p-3.5">
                  <div className="text-xs font-bold text-[var(--brass-soft)]">Решающий эпизод</div>
                  <div className="text-xs text-[var(--paper)] mt-1">
                    {keyEvent ? `${keyEvent.t} с · ${keyEvent.s}` : 'Истекло время боя'}
                  </div>
                </div>

                <details className="rounded-2xl bg-white/[0.03] border border-[var(--brass)]/22 px-3.5 py-2.5 text-xs">
                  <summary className="font-bold text-[var(--jade-pale)] cursor-pointer">
                    Ход боя и статистика
                  </summary>
                  <div className="mt-2 space-y-1.5 max-h-40 overflow-y-auto custom-scroll">
                    {m.events.map((ev, i) => (
                      <div key={i} className="text-[var(--paper-2)] border-b border-[var(--brass)]/22 pb-1">
                        <span className="tabular-nums font-semibold text-[var(--paper)]">{ev.t} с</span> · {ev.s}
                      </div>
                    ))}
                  </div>
                </details>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      onGoScreen('arena');
                      if (isCup) onSetModal({ type: 'cup' });
                      else onOpenDraft(m.i, m.kind);
                    }}
                    className={`min-w-[44px] w-full min-h-[46px] rounded-2xl font-bold text-sm ${
                      r.win ? 'btn-gold' : 'btn-teal'
                    }`}
                  >
                    {isCup ? 'К сетке кубка' : m.kind === 'week' ? 'Повторить неделю' : 'Реванш'}
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onGoScreen('heroes')}
                      className={`min-w-[44px] min-h-[44px] rounded-2xl text-xs font-bold ${
                        !r.win ? 'btn-gold' : 'btn-teal'
                      }`}
                    >
                      Усилить героев
                    </button>
                    <button
                      type="button"
                      onClick={() => onGoScreen('arena')}
                      className="min-w-[44px] min-h-[44px] rounded-2xl btn-teal text-xs font-semibold"
                    >
                      Испытания
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          const campfire = getCampfireQuote(r);
          const epilogue =
            r.win && !r.training && !r.towerFloor && !r.worldBoss && !r.eliteStage && !r.difficulty && r.legendBoss === undefined && r.stage % 4 === 0
              ? WORLDS[getChapterIndex(r.stage)].epilogue
              : null;
          const maxDmg = Math.max(1, ...allies.map((u) => u.dmgDealt));
          const report = analyzeBattle(r);
          const reportMvp = report.heroes.find((h) => h.id === report.mvpId) ?? null;
          const maxMetricVal = Math.max(
            1,
            ...allies.map((u) =>
              resultStatMode === 'dmg'
                ? u.dmgDealt
                : resultStatMode === 'tank'
                  ? u.dmgTaken ?? 0
                  : u.healDone
            )
          );

          const isBossTrial = Boolean(r.worldBoss);
          const isTower = Boolean(r.towerFloor);
          const isFactionTower = Boolean(r.factionTower);
          const isLab = Boolean(r.labyrinthRoom);
          const isHeroDemo = Boolean(r.trialHeroId);
          const canAutoPushMode = isAutoPushMode(r);
          const bossDmg = r.bossDamageDealt ?? 0;

          return (
            <div className="relative p-5 space-y-4 overflow-y-auto custom-scroll">
              {(r.win || isBossTrial) && !prog.lite && (
                <div className="pointer-events-none absolute top-4 left-4 right-4 h-0 overflow-visible">
                  {Array.from({ length: 14 }, (_, i) => (
                    <span
                      key={i}
                      className="absolute text-lg animate-confetti"
                      style={{
                        left: `${i * 7}%`,
                        color: ['#e9b45f', '#8ff2da', '#d6fbf3'][i % 3],
                        animationDelay: `${(i % 4) * 0.12}s`,
                      }}
                    >
                      ✦
                    </span>
                  ))}
                </div>
              )}

              {r.isReplay && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--jade-9)]/15 border border-[var(--jade-soft)]/45 text-[11px] font-extrabold text-[var(--jade-pale)]">
                  ▶ Реплей · награды не начисляются
                </div>
              )}
              <div>
                <div className="text-xs font-semibold text-[var(--brass-soft)]">
                  {isHeroDemo && r.trialHeroId
                    ? `Пробный бой легенды · ${HERO_DB[r.trialHeroId].name}`
                    : isBossTrial
                      ? 'Испытание Мирового Лорда · 45 с'
                      : isLab
                        ? `Лабиринт Зари · Зал ${r.labyrinthRoom}/${LABYRINTH_MAX_ROOMS}`
                        : isFactionTower && r.factionTower
                          ? `${FACTION_TOWER_META[r.factionTower.faction].title} · Этаж ${r.factionTower.floor}`
                          : isTower
                            ? `Башня Зари · Ярус ${r.towerFloor}`
                            : r.trial >= 0
                              ? TRIALS[r.trial].name
                              : r.training
                                ? 'Тренировка'
                                : r.legendBoss !== undefined
                                ? `Легенда · ${LEGEND_BOSSES[r.legendBoss]?.name ?? ''}`
                                : r.eliteStage
                                  ? `Элита · ${getStageLabel(r.stage)} · ${getStageName(r.stage)}`
                                  : r.difficulty
                                    ? `${r.difficulty === 'night' ? 'Кошмарная' : 'Героическая'} сложность · ${getStageLabel(r.stage)} · ${getStageName(r.stage)}`
                                    : `${getStageLabel(r.stage)} · ${getStageName(r.stage)}`}
                </div>
                {r.legendBoss !== undefined && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--brass-4)]/15 border border-[var(--brass-soft)]/45 text-[11px] font-extrabold text-[var(--paper-bright)]">
                      <Skull className="w-3.5 h-3.5" /> Босс-легенда{r.win ? ' повержен' : ''}
                    </div>
                    {r.win && r.legendFirstClear && LEGEND_BOSSES[r.legendBoss] && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--cinnabar-2)]/20 border border-[var(--brass)]/55 text-[11px] font-extrabold text-[var(--brass-light)]">
                        🏆 Новый титул: {LEGEND_BOSSES[r.legendBoss].title}
                      </div>
                    )}
                  </div>
                )}
                {r.eliteStage && (
                  <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--violet-deep)]/15 border border-[var(--violet)]/45 text-[11px] font-extrabold text-[var(--violet-pale)]">
                    <Skull className="w-3.5 h-3.5" /> Элитный этап{r.win ? ' пройден' : ''}
                  </div>
                )}
                {r.difficulty && (
                  <div
                    className={`mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${
                      r.difficulty === 'night'
                        ? 'bg-[var(--danger)]/20 border-[var(--cinnabar-3)]/50 text-[var(--cinnabar-mist)]'
                        : 'bg-[var(--brass-4)]/20 border-[var(--brass-soft)]/50 text-[var(--paper-bright)]'
                    }`}
                  >
                    <Skull className="w-3.5 h-3.5" />
                    {r.difficulty === 'night' ? 'Кошмарная сложность' : 'Героическая сложность'}
                    {r.win ? ' пройдена' : ''}
                  </div>
                )}
                <div className="flex items-center gap-3.5 mt-2">
                  {(r.win || isBossTrial || isHeroDemo) && (
                    <img
                      src={ArtStore.getPortraitSrc(
                        r.trialHeroId
                          ? r.trialHeroId
                          : r.shardsEarned
                            ? r.shardsEarned.heroId
                            : isBossTrial
                              ? 'guardian'
                              : 'drake'
                      )}
                      alt="Награда"
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-full object-cover object-top border-2 border-[var(--brass)]/80 shrink-0"
                    />
                  )}
                  <div>
                    <h2 className="font-display text-3xl font-bold text-[var(--paper)]">
                      {isHeroDemo && r.trialHeroId
                        ? r.win
                          ? `${HERO_DB[r.trialHeroId].name} в действии!`
                          : 'Тест завершён'
                        : isBossTrial
                          ? `${bossDmg.toLocaleString('ru-RU')} урона!`
                          : r.win
                            ? 'Победа!'
                            : 'Попробуем ещё?'}
                    </h2>
                    {r.stars !== undefined && (
                      <div
                        className="flex flex-wrap items-center gap-0.5 mt-1.5"
                        aria-label={`Звёзды боя: ${r.stars} из 3`}
                      >
                        {[0, 1, 2].map((i) => (
                          <Star
                            key={i}
                            className={`w-5 h-5 transition-transform ${
                              i < (r.stars ?? 0)
                                ? 'text-[var(--brass-soft)] fill-[var(--brass-soft)] drop-shadow-[0_0_6px_rgba(255,106,77,0.55)]'
                                : 'text-white/25'
                            }`}
                          />
                        ))}
                        <span className="text-[11px] font-semibold text-[var(--paper-2)] ml-1.5">
                          {r.stars >= 3
                            ? 'Идеальный бой!'
                            : [
                                ...(r.win ? [] : ['Одержи победу']),
                                ...(r.win && (r.allyDeaths ?? 0) > 0
                                  ? ['Без потерь союзников']
                                  : []),
                                ...(r.win && (r.elapsedSec ?? 0) > BATTLE_STAR_TIME
                                  ? [`Уложись в ${BATTLE_STAR_TIME} с`]
                                  : []),
                              ].join(' · ')}
                        </span>
                        {r.starBonus ? (
                          <span className="text-[11px] font-extrabold text-[var(--brass-light)] ml-1.5">
                            +{r.starBonus} GP
                          </span>
                        ) : null}
                      </div>
                    )}
                    <div className="text-xs font-semibold text-[var(--jade-3)] tabular-nums mt-1 flex flex-wrap items-center gap-2">
                      {isHeroDemo && r.trialHeroId ? (
                        <span className="text-[var(--paper)]">
                          Понравилась ульта «{HERO_DB[r.trialHeroId].ultName}»? Призови легенду в Храме!
                        </span>
                      ) : isBossTrial ? (
                        <span>
                          Добыча: +{r.goldEarned} зол. · +{r.diamondsEarned} алм. (Проверь сундуки во
                          вкладке «Испытания»!)
                        </span>
                      ) : r.trial >= 0 && r.win ? (
                        <span>★ Медаль испытания получена</span>
                      ) : r.training ? (
                        <span className="text-[var(--paper-2)]">Без наград кампании</span>
                      ) : r.win ? (
                        <>
                          <span>
                            Начислено: +{r.goldEarned} зол. · +{r.diamondsEarned} алм.
                          </span>
                          {(r.scrollsEarned ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[var(--violet-2)] font-extrabold">
                              <ScrollText className="w-3.5 h-3.5" /> +{r.scrollsEarned} свиток
                            </span>
                          )}
                          {r.shardsEarned && (
                            <span className="inline-flex items-center gap-1 text-[var(--brass-light)] font-extrabold">
                              <Sparkles className="w-3.5 h-3.5 text-[var(--brass-soft)]" /> +
                              {r.shardsEarned.count} оск. {HERO_DB[r.shardsEarned.heroId].name}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-[var(--cinnabar-5)]">Награда за победу не получена</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {!isHeroDemo && (
                <div className="space-y-1.5 text-sm text-[var(--paper)] leading-relaxed">
                  <p>{getBattleAdvice(r, prog)}</p>
                  {campfire && <p className="text-xs italic text-[var(--brass-soft)]/90">{campfire}</p>}
                  {epilogue && <p className="text-xs font-semibold text-[var(--jade-3)]">{epilogue}</p>}
                </div>
              )}

              {/* V12: Разбор боя — оценка, факты, медали, причины и советы */}
              {!isHeroDemo && (
                <div
                  data-battle-report
                  data-report-grade={report.grade}
                  data-report-win={r.win ? '1' : '0'}
                  className="rounded-2xl bg-[var(--ink-800)]/92 border border-[var(--brass)]/28 p-3.5 space-y-3 min-w-0"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-[var(--brass-soft)] uppercase tracking-wide flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5" /> Разбор боя
                      </div>
                      <div
                        data-report-verdict
                        className="text-xs text-[var(--paper)] leading-snug mt-1"
                      >
                        {report.verdict}
                      </div>
                      <div className="text-[10px] font-semibold text-[var(--paper-2)]/75 mt-1">
                        {report.gradeLabel} · рейтинг {report.rating} / 100
                      </div>
                    </div>
                    <div
                      data-report-rating={report.rating}
                      aria-label={`Оценка боя: ${report.grade}, ${report.rating} из 100`}
                      className={`shrink-0 w-14 h-14 rounded-2xl border-2 flex flex-col items-center justify-center ${
                        report.grade === 'S'
                          ? 'bg-[var(--brass-soft)]/20 border-[var(--brass-soft)] text-[var(--paper-bright)]'
                          : report.grade === 'A'
                            ? 'bg-[var(--jade-mid)]/15 border-[var(--jade-2)]/70 text-[var(--jade-mist)]'
                            : report.grade === 'B'
                              ? 'bg-[var(--violet-deep)]/15 border-[var(--violet)]/60 text-[var(--violet-pale)]'
                              : 'bg-white/[0.05] border-[var(--brass)]/30 text-[var(--paper-2)]'
                      }`}
                    >
                      <span className="font-display text-2xl font-extrabold leading-none">
                        {report.grade}
                      </span>
                      <span className="text-[9px] font-bold tabular-nums mt-0.5 opacity-85">
                        {report.rating}
                      </span>
                    </div>
                  </div>

                  {report.facts.length > 0 && (
                    <div className="grid grid-cols-2 gap-1.5">
                      {report.facts.map((f) => (
                        <div
                          key={f.id}
                          data-report-fact={f.id}
                          className="rounded-xl bg-white/[0.04] border border-[var(--brass)]/16 px-2.5 py-1.5 min-w-0"
                        >
                          <div className="text-[9px] font-semibold uppercase tracking-wide text-[var(--paper-2)]/65 leading-tight break-words">
                            {f.label}
                          </div>
                          <div className="text-xs font-extrabold text-[var(--paper)] tabular-nums leading-tight mt-0.5 break-words">
                            {f.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {report.awards.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--brass-soft)] flex items-center gap-1">
                        <Trophy className="w-3 h-3" /> Награды боя
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {report.awards.map((a) => (
                          <span
                            key={a.id}
                            data-report-award={a.id}
                            className="inline-flex items-center gap-1 max-w-full rounded-lg bg-white/[0.05] border border-[var(--brass)]/25 px-1.5 py-1 text-[10px] leading-tight"
                          >
                            <img
                              src={ArtStore.getPortraitSrc(a.heroId)}
                              alt={a.heroName}
                              referrerPolicy="no-referrer"
                              className="w-4 h-4 rounded-full object-cover object-top border border-[var(--brass)]/50 shrink-0"
                            />
                            <span className="font-extrabold text-[var(--paper)]">{a.label}</span>
                            <span className="text-[var(--paper-2)]/85 break-words">
                              {a.heroName} · {a.value}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {report.moments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5" data-report-moments>
                      {report.moments.map((m) => (
                        <span
                          key={m.id}
                          data-report-moment={m.id}
                          className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-1 text-[10px] font-semibold ${
                            m.tone === 'bad'
                              ? 'bg-[var(--cinnabar)]/10 border-[var(--cinnabar-5)]/35 text-[var(--cinnabar-pale)]'
                              : 'bg-[var(--jade-mid)]/10 border-[var(--jade-2)]/30 text-[var(--jade-mist)]'
                          }`}
                        >
                          {m.label}: <b className="tabular-nums">{m.value}</b>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2">
                    <div
                      data-report-reasons
                      className="rounded-xl bg-white/[0.03] border border-[var(--brass)]/14 px-2.5 py-2"
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--brass-soft)] flex items-center gap-1">
                        {r.win ? (
                          <Sparkles className="w-3 h-3" />
                        ) : (
                          <ShieldCheck className="w-3 h-3" />
                        )}
                        {r.win ? 'Что получилось' : 'Почему так вышло'}
                      </div>
                      <ul className="mt-1 space-y-0.5 text-[11px] text-[var(--paper-2)] leading-snug">
                        {report.reasons.map((line, i) => (
                          <li key={i} data-report-reason className="break-words">
                            · {line}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div
                      data-report-tips
                      className="rounded-xl bg-[var(--ink-umber)]/45 border border-[var(--brass-soft)]/25 px-2.5 py-2"
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--brass-light)] flex items-center gap-1">
                        <Lightbulb className="w-3 h-3" /> Советы к следующему бою
                      </div>
                      <ul className="mt-1 space-y-0.5 text-[11px] text-[var(--paper)] leading-snug">
                        {report.tips.map((line, i) => (
                          <li key={i} data-report-tip className="break-words">
                            · {line}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}

              {/* Astrea-Style Post-Match Report */}
              {allies.length > 0 && (
                <div className="rounded-2xl bg-white/[0.04] border border-[var(--brass)]/22 p-3.5 space-y-3 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--brass)]/22">
                    {reportMvp && (
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={ArtStore.getPortraitSrc(reportMvp.id)}
                          alt={reportMvp.name}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover object-top border-2 border-[var(--brass)] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-[var(--brass-soft)] flex items-center gap-1">
                            <Crown className="w-3.5 h-3.5" /> Итоги боя · MVP
                          </div>
                          <div className="font-display text-base font-bold text-[var(--paper)] truncate">
                            {reportMvp.name}
                          </div>
                          <div className="text-[10px] font-semibold text-[var(--paper-2)]/75 leading-snug break-words">
                            оценка {reportMvp.grade} · {reportMvp.summary}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Astrea Metric Switcher */}
                    <div className="flex items-center gap-1 bg-white/[0.06] p-1 rounded-xl border border-[var(--brass)]/22">
                      {(
                        [
                          ['dmg', 'Урон'],
                          ['tank', 'Танк'],
                          ['heal', 'Хил'],
                        ] as const
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setResultStatMode(k)}
                          className={`min-w-[44px] min-h-[45px] px-2.5 py-1 rounded-md text-xs font-bold inline-flex items-center justify-center transition-colors ${
                            resultStatMode === k
                              ? 'bg-[var(--cinnabar-2)] text-[var(--ink-maroon)]'
                              : 'text-[var(--paper-2)] hover:text-white'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {allies.map((u) => {
                      const val =
                        resultStatMode === 'dmg'
                          ? u.dmgDealt
                          : resultStatMode === 'tank'
                            ? u.dmgTaken ?? 0
                            : u.healDone;
                      const pct = Math.round((val / maxMetricVal) * 100);
                      const hr = report.heroes.find((h) => h.id === u.id);
                      const isMvp = report.mvpId === u.id;
                      const isGold = !isMvp && u.dmgDealt >= maxDmg * 0.7;
                      const barClass =
                        resultStatMode === 'dmg'
                          ? 'bg-gradient-to-r from-[var(--cinnabar-6)] to-[var(--cinnabar-2)]'
                          : resultStatMode === 'tank'
                            ? 'bg-gradient-to-r from-[var(--jade-mid)] to-[var(--jade-soft)]'
                            : 'bg-gradient-to-r from-[var(--jade-deep)] to-[var(--jade-mid)]';
                      const extraAwards = hr
                        ? hr.awards.filter((a) => a !== 'mvp')
                        : [];
                      return (
                        <div
                          key={u.id}
                          data-result-hero={u.id}
                          data-hero-grade={hr?.grade ?? 'C'}
                          className="space-y-1 text-xs min-w-0"
                        >
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                              <img
                                src={ArtStore.getPortraitSrc(u.id)}
                                alt={u.name}
                                referrerPolicy="no-referrer"
                                className="w-6 h-6 rounded-full object-cover object-top border border-[var(--brass)]/60 shrink-0"
                              />
                              <span className="font-bold text-[var(--paper)] truncate">{u.name}</span>
                              {isMvp ? (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-px rounded-md bg-[var(--cinnabar-2)]/15 border border-[var(--brass)]/50 text-[10px] font-extrabold text-[var(--brass-soft)] shrink-0">
                                  <Crown className="w-2.5 h-2.5" /> MVP
                                </span>
                              ) : (
                                <span
                                  className={`text-[10px] font-bold shrink-0 ${
                                    isGold ? 'text-[var(--brass-2)]/80' : 'text-[var(--paper-2)]'
                                  }`}
                                >
                                  {isGold ? 'Золото' : 'Серебро'}
                                </span>
                              )}
                              {hr && (
                                <span
                                  data-hero-grade-badge
                                  title={`Оценка бойца: ${hr.grade}`}
                                  className="px-1 py-px rounded bg-[var(--brass-soft)]/15 border border-[var(--brass)]/30 text-[9px] font-extrabold text-[var(--brass-light)] shrink-0"
                                >
                                  {hr.grade}
                                </span>
                              )}
                              {extraAwards.map((a) => (
                                <span
                                  key={a}
                                  data-hero-award={a}
                                  title={REPORT_AWARD_LABELS[a]}
                                  className="px-1 py-px rounded bg-[var(--jade-mid)]/12 border border-[var(--jade-2)]/30 text-[9px] font-bold text-[var(--jade-mist)] shrink-0"
                                >
                                  {a === 'shield'
                                    ? 'Щит'
                                    : a === 'healer'
                                      ? 'Хил'
                                      : a === 'killer'
                                        ? 'Убийца'
                                        : 'Оплот'}
                                </span>
                              ))}
                            </div>
                            <span className="text-xs font-bold tabular-nums text-[var(--paper)] shrink-0">
                              {val.toLocaleString('ru-RU')}
                              {u.kills > 0 ? (
                                <span className="text-[var(--brass-soft)]"> ×{u.kills}</span>
                              ) : null}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className={`h-full transition-[width] duration-200 ${barClass}`}
                              style={{ width: `${Math.max(pct, val > 0 ? 4 : 0)}%` }}
                            />
                          </div>
                          {u.healDone > 0 && (
                            <div className="text-[10px] font-semibold text-[var(--jade-3)]/90 tabular-nums pl-8 truncate">
                              лечение {u.healDone.toLocaleString('ru-RU')}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Auto-Push Campaign / Tower Toggle & Countdown */}
              {canAutoPushMode && (
                <div className="rounded-2xl bg-[var(--ink-800)] border border-[var(--brass)]/35 px-4 py-3 text-white flex items-center justify-between gap-2">
                  <div className="text-xs">
                    <div className="font-bold text-[var(--brass-soft)]">
                      Авто-поход (
                      {isFactionTower && r.factionTower
                        ? FACTION_TOWER_META[r.factionTower.faction].title
                        : isTower
                          ? 'Башня Зари'
                          : 'Кампания'}
                      )
                    </div>
                    <div className="text-xs text-[var(--paper-2)] tabular-nums mt-0.5">
                      {autoPushCountdown !== null
                        ? `Следующий бой через ${autoPushCountdown} с…`
                        : prog.autoPush
                          ? 'Включён — автопереход после побед'
                          : 'Автоматически запускает следующий бой после победы'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {autoPushCountdown !== null && (
                      <button
                        type="button"
                        onClick={() => setAutoPushCountdown(null)}
                        className="min-w-[44px] min-h-[45px] px-2.5 py-1.5 rounded-xl bg-[var(--danger-deep)] hover:bg-[var(--danger)] text-white text-xs font-extrabold inline-flex items-center justify-center"
                      >
                        Стоп
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAutoPushCountdown(null);
                        onToggleAutoPush();
                      }}
                      className={`min-h-[45px] min-w-[44px] px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center ${
                        prog.autoPush
                          ? 'bg-[var(--jade-soft)] text-[var(--ink-maroon)]'
                          : 'bg-white/10 text-[var(--paper)] hover:bg-white/18'
                      }`}
                    >
                      {prog.autoPush ? 'ВКЛ' : 'ВЫКЛ'}
                    </button>
                  </div>
                </div>
              )}

              {r.win && !r.training && !r.improvedHero && !r.isReplay && !isHeroDemo && allies.length > 0 && (
                <div className="flex gap-2">
                  <select
                    value={resultUpgradeHero}
                    onChange={(e) => setResultUpgradeHero(e.target.value as PlayableHeroId)}
                    className="flex-1 min-h-[42px] px-3 rounded-2xl bg-[var(--ink-500)] border border-[var(--brass)]/28 text-[var(--paper)] text-xs font-semibold outline-none"
                  >
                    {allies
                      .filter((a) => PLAYABLE_IDS.includes(a.id as PlayableHeroId))
                      .map((u) => (
                        <option key={u.id} value={u.id} className="bg-[var(--ink-500)] text-white">
                          {u.name}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      setAutoPushCountdown(null);
                      onSetModal({
                        type: 'upgrade',
                        heroId: resultUpgradeHero,
                        returnToResult: true,
                      });
                    }}
                    className="min-w-[44px] min-h-[44px] px-4 rounded-2xl btn-emerald text-xs font-bold whitespace-nowrap"
                  >
                    ↑ Улучшить
                  </button>
                </div>
              )}

              {/* Sticky CTA-футер: главные действия результата всегда в кадре на телефоне */}
              <div className="sticky bottom-0 z-10 -mx-5 -mb-5 mt-1 px-5 pb-4 pt-3 bg-[var(--ink-800)]/95 backdrop-blur-md border-t border-[var(--brass)]/22 space-y-2">
                {!r.win && !isBossTrial && !isHeroDemo && !r.isReplay && !r.training && (
                  <button
                    type="button"
                    onClick={() => {
                      setAutoPushCountdown(null);
                      onOpenPrepFromResult(r);
                    }}
                    className="min-w-[44px] w-full min-h-[46px] rounded-2xl btn-gold font-bold text-sm"
                  >
                    Сменить строй и заклинание
                  </button>
                )}

                {r.replay && onReplayBattle && (
                  <button
                    type="button"
                    data-replay-btn
                    onClick={() => {
                      setAutoPushCountdown(null);
                      onReplayBattle();
                    }}
                    className="min-w-[44px] w-full min-h-[44px] rounded-2xl bg-[var(--ink-400)] border border-[var(--jade-soft)]/35 text-[var(--jade-pale)] text-xs font-bold"
                  >
                    ↻ Повторить без наград
                  </button>
                )}

                {r.isReplay ? (
                  <button
                    type="button"
                    onClick={() => {
                      setAutoPushCountdown(null);
                      onGoScreen('map');
                    }}
                    className="min-w-[44px] w-full min-h-[46px] rounded-2xl btn-gold font-bold text-sm"
                  >
                    На карту
                  </button>
                ) : (
                <button
                  type="button"
                  onClick={() => {
                    setAutoPushCountdown(null);
                    if (isHeroDemo && r.trialHeroId) {
                      onGoScreen('summon');
                    } else if (isLab) {
                      onOpenChallengesTab('labyrinth');
                    } else if (isBossTrial) {
                      onStartWorldBoss();
                    } else if (isFactionTower && r.factionTower) {
                      const nextFloor =
                        r.win && r.factionTower.floor < FACTION_TOWER_MAX_FLOOR
                          ? r.factionTower.floor + 1
                          : r.factionTower.floor;
                      onStartFactionTower(r.factionTower.faction, nextFloor);
                    } else if (isTower && r.towerFloor) {
                      const nextFloor = r.win ? r.towerFloor + 1 : r.towerFloor;
                      onStartTower(nextFloor);
                    } else if (r.legendBoss !== undefined && onStartLegendBoss) {
                      onStartLegendBoss(r.legendBoss);
                    } else if (r.win && !r.training) {
                      if (r.stage >= MAX_CAMPAIGN_STAGE) onOpenChallengesTab('labyrinth');
                      else onNextCampaignBattle();
                    } else if (!r.training) {
                      onNextCampaignBattle();
                    } else {
                      onStartTraining(r.practice, r.trial);
                    }
                  }}
                  className={`min-w-[44px] w-full min-h-[46px] rounded-2xl font-bold text-sm ${
                    r.win || isBossTrial || isHeroDemo ? 'btn-gold' : 'btn-teal'
                  }`}
                >
                  {isHeroDemo && r.trialHeroId
                    ? `Призвать ${HERO_DB[r.trialHeroId].name} в Храме →`
                    : isLab
                      ? r.win
                        ? 'Выбрать реликвию в Лабиринте →'
                        : 'Вернуться в Лабиринт'
                      : isBossTrial
                        ? 'Ещё попытка на Лорда'
                        : isFactionTower && r.factionTower
                          ? r.win && r.factionTower.floor < FACTION_TOWER_MAX_FLOOR
                            ? `Следующий этаж (${r.factionTower.floor + 1})`
                            : `Повторить этаж ${r.factionTower.floor}`
                          : isTower && r.towerFloor
                            ? r.win
                              ? `Следующий ярус (${r.towerFloor + 1})`
                              : `Повторить ярус ${r.towerFloor}`
                            : r.legendBoss !== undefined
                              ? r.win
                                ? 'Повторить легенду'
                                : 'Ещё раз в бой'
                              : r.win && !r.training
                                ? r.stage >= MAX_CAMPAIGN_STAGE
                                  ? 'В Лабиринт и Башню'
                                  : 'Следующий бой'
                                : 'Повторить бой'}
                </button>
                )}

                <div className="grid grid-cols-2 gap-2">
                  {isHeroDemo && r.trialHeroId ? (
                    <button
                      type="button"
                      onClick={() => onTestHero(r.trialHeroId!)}
                      className="min-w-[44px] min-h-[44px] rounded-2xl btn-teal text-xs font-bold"
                    >
                      Повторить тест
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setAutoPushCountdown(null);
                        if (isLab) onOpenChallengesTab('labyrinth');
                        else if (isFactionTower) onOpenChallengesTab('faction');
                        else if (isTower) onOpenChallengesTab('tower');
                        else if (isBossTrial) onOpenChallengesTab('boss');
                        else onGoScreen('heroes');
                      }}
                      className="min-w-[44px] min-h-[44px] rounded-2xl btn-teal text-xs font-bold"
                    >
                      {isLab
                        ? 'В Лабиринт'
                        : isFactionTower
                          ? 'К башням'
                          : isTower
                            ? 'К Башне Зари'
                            : isBossTrial
                              ? 'К Лорду'
                              : r.win
                                ? 'Герои'
                                : 'Усилить героев'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setAutoPushCountdown(null);
                      onGoScreen('map');
                    }}
                    className="min-w-[44px] min-h-[44px] rounded-2xl btn-teal text-xs font-semibold"
                  >
                    Кампания
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
