import React from 'react';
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
import { ArtStore } from '../../game/art';
import {
  CommanderProfileModalContent,
  DailyQuestsModalContent,
} from '../ProfileQuestsModals';
import { SeasonPassView } from '../SeasonPassView';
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
} from '../../game/data';
import type { GameModalsProps } from './types';

type Props = GameModalsProps;

export const QuestSeasonModals: React.FC<Props> = ({ modal, prog, onClose, onClaimQuest, onClaimAllQuests, onClaimAchievement, onClaimRoadMilestone, onClaimAllRoadMilestones, onOpenHeroStudio, onBuySeasonPremium, onClaimSeasonFree, onClaimSeasonPremium, onClaimSeasonAll, onClaimWeeklyMission, onClaimSeasonMission, onClaimSeasonRanks }) => {
  if (!modal) return null;
  return (
    <>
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

    </>
  );
};
