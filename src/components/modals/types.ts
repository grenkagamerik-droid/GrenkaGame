// Типы модалок шелла (вынесены из GameModals.tsx, день 4 / T11).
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
} from '../../game/types';
import type { ChallengesTab } from '../ArenaLeagueView';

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


export interface PendingImport {
  prog: GameProgress;
  date: string;
  source?: 'file' | 'code';
}

export interface GameModalsProps {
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
