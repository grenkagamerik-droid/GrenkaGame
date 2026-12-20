import React, { useState } from 'react';
import {
  Check,
  ChevronRight,
  Coins,
  Crown,
  Gem,
  Hammer,
  Lock,
  ScrollText,
  Sparkles,
  Star,
  Trophy,
  X,
} from 'lucide-react';
import {
  DAILY_BONUS_LABELS,
  SEASON_DAILY_GP_CAP,
  SEASON_LEVEL_THRESHOLDS,
  SEASON_MISSIONS,
  SEASON_PASS_LEVELS,
  SEASON_PASS_REWARDS,
  SEASON_PREMIUM_COST,
  SEASON_RANKS,
  getClaimableSeasonCounts,
  getDailyBonusMode,
  getSeasonInfo,
  getSeasonLevel,
  getSeasonLevelProgress,
  getSeasonPassStatus,
  getSeasonRank,
  getWeeklyMissionStatus,
  getSeasonMissionStatus,
  type SeasonMissionDef,
  type SeasonRewardBundle,
} from '../game/data';
import type { GameProgress } from '../game/types';

export type SeasonTab = 'pass' | 'weekly' | 'missions';

interface SeasonPassViewProps {
  prog: GameProgress;
  initialTab?: SeasonTab;
  onClose: () => void;
  onBuyPremium: () => void;
  onClaimFree: (levels?: number[]) => void;
  onClaimPremium: (levels?: number[]) => void;
  onClaimAll: () => void;
  onClaimWeekly: (id: string) => void;
  onClaimMission: (id: string) => void;
  onClaimRanks: () => void;
}

const RewardCell: React.FC<{ bundle: SeasonRewardBundle; premium?: boolean; claimed: boolean; locked: boolean }> = ({
  bundle,
  premium,
  claimed,
  locked,
}) => (
  <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] leading-tight tabular-nums">
    {(bundle.gold ?? 0) > 0 && (
      <span className="inline-flex items-center gap-0.5 text-[#f5d078]">
        <Coins className="w-3 h-3 text-[#f0be54]" />+{bundle.gold}
      </span>
    )}
    {(bundle.diamonds ?? 0) > 0 && (
      <span className="inline-flex items-center gap-0.5 text-sky-300">
        <Gem className="w-3 h-3 text-sky-400" />+{bundle.diamonds}
      </span>
    )}
    {bundle.scrolls ? (
      <span className="inline-flex items-center gap-0.5 text-purple-300">
        <ScrollText className="w-3 h-3 text-purple-400" />+{bundle.scrolls}
      </span>
    ) : null}
    {bundle.emblem ? (
      <span className="inline-flex items-center gap-0.5 text-amber-200">
        <Star className="w-3 h-3 text-amber-300" />эмбл.
      </span>
    ) : null}
    {bundle.forge ? (
      <span className="inline-flex items-center gap-0.5 text-sky-200">
        <Hammer className="w-3 h-3 text-sky-300" />+{bundle.forge}
      </span>
    ) : null}
    {bundle.shards ? (
      <span className="inline-flex items-center gap-0.5 text-[#ffe39c]">
        <Sparkles className="w-3 h-3 text-[#f3ca72]" />{bundle.shards.count} оск.
      </span>
    ) : null}
    {claimed && <Check className="w-3 h-3 text-emerald-400" />}
    {locked && <Lock className="w-3 h-3 text-[#7c6da3]" />}
    {premium && !claimed && !locked && <Crown className="w-3 h-3 text-[#f3ca72]" />}
  </span>
);

const MissionRow: React.FC<{
  def: SeasonMissionDef;
  value: number;
  claimed: boolean;
  onClaim: () => void;
  tag?: string;
}> = ({ def, value, claimed, onClaim, tag }) => {
  const val = Math.min(def.target, value);
  const pct = Math.round((val / def.target) * 100);
  const done = val >= def.target;
  return (
    <div
      className={`rounded-2xl p-3 border transition-colors ${
        claimed
          ? 'bg-white/[0.02] border-[#b08aff]/20 opacity-65'
          : done
            ? 'bg-[#292d50] border-[#f3ca72]/55'
            : 'bg-white/[0.04] border-[#b08aff]/22'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="font-bold text-xs text-[#f3f1ff] flex items-center gap-1.5">
            {tag && (
              <span className="px-1.5 py-0.5 rounded-md bg-[#f3ca72]/15 border border-[#f3ca72]/40 text-[9px] font-extrabold text-[#f5d58b]">
                {tag}
              </span>
            )}
            {def.title}
          </div>
          <div className="text-[11px] text-[#acbcd6] leading-snug mt-0.5">{def.desc}</div>
          <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-bold tabular-nums pt-1">
            <span className="text-[#f5d078]">+{def.gp} GP</span>
            {(def.gold ?? 0) > 0 && <span className="text-[#f5d078] inline-flex items-center gap-0.5"><Coins className="w-3 h-3" />+{def.gold}</span>}
            {(def.diamonds ?? 0) > 0 && <span className="text-sky-300 inline-flex items-center gap-0.5"><Gem className="w-3 h-3" />+{def.diamonds}</span>}
            {def.scrolls ? <span className="text-purple-300 inline-flex items-center gap-0.5"><ScrollText className="w-3 h-3" />+{def.scrolls}</span> : null}
          </div>
        </div>
        <div className="shrink-0 flex flex-col items-end gap-1">
          <span className="text-[11px] font-bold text-[#ccb7f2] tabular-nums">
            {val}/{def.target}
          </span>
          {claimed ? (
            <span className="min-h-[36px] px-2.5 rounded-xl bg-white/[0.06] text-[#c4b2ea] text-[11px] font-bold inline-flex items-center gap-1">
              <Check className="w-3.5 h-3.5 text-emerald-400" /> Взято
            </span>
          ) : done ? (
            <button
              type="button"
              onClick={onClaim}
              className="min-w-[44px] min-h-[44px] px-3.5 rounded-xl btn-gold text-[11px] font-extrabold"
            >
              Забрать
            </button>
          ) : (
            <span className="min-h-[36px] px-2.5 rounded-xl bg-white/[0.04] border border-[#b08aff]/20 text-[#94a3bd] text-[11px] font-semibold inline-flex items-center">
              {pct}%
            </span>
          )}
        </div>
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-white/10 overflow-hidden">
        <div
          className={`h-full transition-[width] duration-300 ${done ? 'bg-gradient-to-r from-emerald-500 to-emerald-300' : 'bg-[#38bdf8]'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};

export const SeasonPassView: React.FC<SeasonPassViewProps> = ({
  prog,
  initialTab = 'pass',
  onClose,
  onBuyPremium,
  onClaimFree,
  onClaimPremium,
  onClaimAll,
  onClaimWeekly,
  onClaimMission,
  onClaimRanks,
}) => {
  const [tab, setTab] = useState<SeasonTab>(initialTab);
  const info = getSeasonInfo();
  const status = getSeasonPassStatus(prog);
  const season = status.season;
  const level = status.level;
  const rank = getSeasonRank(season.gp);
  const nextRank = SEASON_RANKS.find((r) => r.gp > season.gp) ?? null;
  const rankProgress = nextRank
    ? Math.min(100, Math.round(((season.gp - rank.gp) / Math.max(1, nextRank.gp - rank.gp)) * 100))
    : 100;
  const progress = getSeasonLevelProgress(season.gp);
  const counts = getClaimableSeasonCounts(prog);
  const ranksPending = SEASON_RANKS.some((r) => r.tier > 0 && r.tier <= rank.tier && !season.ranksClaimed.includes(r.tier));
  const dailyBonus = getDailyBonusMode();
  const weekly = getWeeklyMissionStatus(prog);
  const monthly = getSeasonMissionStatus(prog);
  const claimableMissions =
    weekly.defs.filter((d) => !weekly.claimed.includes(d.id) && (weekly.progress[d.id] || 0) >= d.target).length +
    SEASON_MISSIONS.filter((d) => !monthly.claimed.includes(d.id) && (monthly.progress[d.id] || 0) >= d.target).length;

  const levelPct = Math.min(100, Math.round((progress.into / Math.max(1, progress.into + progress.need)) * 100));

  return (
    <div className="flex flex-col max-h-[88dvh] bg-[#30175e] text-[#f0eeff]">
      {/* Header */}
      <div className="px-4 sm:px-5 py-4 bg-[#220b3a] border-b border-[#b08aff]/22">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-[#f3ca72] uppercase tracking-wider">Сезон Рассвета</div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#fbfaff] leading-tight">
              Сезон №{info.number} · День {info.day} из 28
            </h2>
            <div className="text-[11px] text-[#c4b2ea] mt-0.5 leading-snug">
              До конца сезона: {info.daysLeft} дн. · Неделя {info.week}/4 · Сегодня ×2: <strong className="text-[#f5d58b]">{DAILY_BONUS_LABELS[dailyBonus]}</strong>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="w-11 h-11 rounded-2xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] border border-[#b08aff]/22 text-[#e1ccfa] hover:text-white shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Rank + GP summary */}
        <div className="mt-3 rounded-2xl bg-[#2c1650] border border-[#b08aff]/25 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 border-2"
                style={{ backgroundColor: `${rank.color}22`, borderColor: rank.color }}
              >
                <Trophy className="w-4 h-4" style={{ color: rank.color }} />
              </span>
              <div className="min-w-0">
                <div className="font-display text-sm font-bold" style={{ color: rank.color }}>
                  {rank.name}
                </div>
                <div className="text-[10px] text-[#c4b2ea] tabular-nums">
                  {season.gp} GP · до след. ранга {nextRank ? `${nextRank.gp - season.gp} GP (${nextRank.name})` : '— максимум'}
                </div>
              </div>
            </div>
            {ranksPending && (
              <button
                type="button"
                onClick={onClaimRanks}
                className="min-w-[44px] min-h-[44px] px-3.5 rounded-xl btn-gold text-[11px] font-extrabold flex items-center gap-1"
              >
                <Sparkles className="w-3.5 h-3.5" /> Титул и награда
              </button>
            )}
          </div>
          <div className="h-2 rounded-full bg-white/10 overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${rankProgress}%`, backgroundColor: rank.color }} />
          </div>
        </div>

        {/* Level + tabs */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#c4b2ea] tabular-nums">
          <span>
            <strong className="text-[#f3f1ff]">Ур. {level}</strong> / {SEASON_PASS_LEVELS}
            {progress.nextAt !== null ? ` · ещё ${progress.need} GP до ур. ${level + 1}` : ' · максимум'}
          </span>
          <span>
            Сегодня GP: {season.dailyGp.got}/{SEASON_DAILY_GP_CAP}
          </span>
        </div>
        <div className="mt-1.5 h-2 rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#f3ca72] to-[#fde68a] transition-[width] duration-300"
            style={{ width: `${level >= SEASON_PASS_LEVELS ? 100 : levelPct}%` }}
          />
        </div>

        <div className="grid grid-cols-3 gap-2 mt-3">
          {(
            [
              ['pass', `Пасс${counts.total > 0 ? ` (${counts.total})` : ''}`],
              ['weekly', `Недельные${weekly.defs.some((d) => !weekly.claimed.includes(d.id) && (weekly.progress[d.id] || 0) >= d.target) ? ' !' : ''}`],
              ['missions', `Сезонные${monthly.defs.some((d) => !monthly.claimed.includes(d.id) && (monthly.progress[d.id] || 0) >= d.target) ? ' !' : ''}`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`min-w-[44px] min-h-[44px] px-2 rounded-2xl text-[11px] sm:text-xs font-bold transition-colors ${
                tab === key
                  ? 'bg-[#f3ca72] text-[#281604]'
                  : 'bg-white/[0.05] text-[#e1ccfa] border border-[#b08aff]/22 hover:bg-white/[0.09]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="p-4 sm:p-5 overflow-y-auto custom-scroll space-y-3">
        {tab === 'pass' && (
          <>
            {/* Premium CTA */}
            {!season.premium ? (
              <div className="rounded-2xl bg-gradient-to-r from-[#3a1e6e] to-[#2a1450] border border-[#f3ca72]/45 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#f5d58b] flex items-center gap-1.5">
                    <Crown className="w-4 h-4" /> Премиум-ветка сезона
                  </div>
                  <div className="text-[11px] text-[#c4b2ea] leading-snug">
                    Вторая награда на каждом из 30 уровней + крупный приз на 30-м. Один раз за сезон.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onBuyPremium}
                  className="min-w-[44px] min-h-[44px] px-4 rounded-xl btn-gold text-xs font-extrabold whitespace-nowrap"
                >
                  Открыть премиум · {SEASON_PREMIUM_COST} алмазов
                </button>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#292d50] border border-[#f3ca72]/55 p-3 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#f5d58b] flex items-center gap-1.5">
                  <Crown className="w-4 h-4" /> Премиум-ветка открыта
                </span>
                <span className="text-[11px] text-[#c4b2ea]">Сезон №{info.number}</span>
              </div>
            )}

            {counts.total > 0 && (
              <button
                type="button"
                onClick={onClaimAll}
                className="min-w-[44px] w-full min-h-[46px] rounded-2xl btn-gold font-display text-base font-bold"
              >
                Забрать всё ({counts.total})
              </button>
            )}

            {/* Level track */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SEASON_PASS_REWARDS.map((rw) => {
                const unlocked = rw.level <= level;
                const freeClaimed = season.claimedFree.includes(rw.level);
                const premClaimed = season.claimedPremium.includes(rw.level);
                const freeReady = unlocked && !freeClaimed;
                const premReady = unlocked && season.premium && !premClaimed;
                return (
                  <div
                    key={rw.level}
                    className={`rounded-2xl border p-2.5 space-y-1.5 ${
                      freeReady || premReady
                        ? 'bg-[#292d50] border-[#f3ca72]/55'
                        : unlocked
                          ? 'bg-white/[0.03] border-[#b08aff]/22'
                          : 'bg-white/[0.02] border-[#b08aff]/15 opacity-80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-display text-sm font-bold ${unlocked ? 'text-[#fff6e0]' : 'text-[#9d8cc4]'}`}>
                        Уровень {rw.level}
                      </span>
                      <span className="text-[10px] text-[#b9a7e0] tabular-nums">
                        {SEASON_LEVEL_THRESHOLDS[rw.level - 1]} GP
                      </span>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <RewardCell bundle={rw.free} claimed={freeClaimed} locked={!unlocked} />
                      </div>
                      {freeReady ? (
                        <button
                          type="button"
                          onClick={() => onClaimFree([rw.level])}
                          className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl btn-emerald text-[10px] font-extrabold shrink-0"
                        >
                          Забрать
                        </button>
                      ) : null}
                    </div>
                    <div className="flex items-start justify-between gap-2 pt-1 border-t border-[#b08aff]/15">
                      <div className="min-w-0">
                        <RewardCell bundle={rw.premium} premium claimed={premClaimed} locked={!unlocked || !season.premium} />
                      </div>
                      {premReady ? (
                        <button
                          type="button"
                          onClick={() => onClaimPremium([rw.level])}
                          className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl btn-gold text-[10px] font-extrabold shrink-0"
                        >
                          Забрать
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {tab === 'weekly' && (
          <>
            <div className="text-[11px] text-[#c4b2ea] leading-snug">
              {weekly.defs.length} миссии на неделю {info.week}/4. Сброс в начале следующей недели. Осталось забрать: {claimableMissions}.
            </div>
            <div className="space-y-2">
              {weekly.defs.map((def) => (
                <MissionRow
                  key={def.id}
                  def={def}
                  value={weekly.progress[def.id] || 0}
                  claimed={weekly.claimed.includes(def.id)}
                  onClaim={() => onClaimWeekly(def.id)}
                  tag="Неделя"
                />
              ))}
            </div>
          </>
        )}

        {tab === 'missions' && (
          <>
            <div className="text-[11px] text-[#c4b2ea] leading-snug">
              Сезонные цели на все 28 дней. Награды крупные — забирай по мере выполнения.
            </div>
            <div className="space-y-2">
              {SEASON_MISSIONS.map((def) => (
                <MissionRow
                  key={def.id}
                  def={def}
                  value={monthly.progress[def.id] || 0}
                  claimed={monthly.claimed.includes(def.id)}
                  onClaim={() => onClaimMission(def.id)}
                  tag="Сезон"
                />
              ))}
            </div>
          </>
        )}

        <div className="text-[10px] text-[#9d8cc4] leading-snug pt-1 flex items-center gap-1">
          <ChevronRight className="w-3 h-3" /> GP начисляются за все режимы: кампания, элита, сложность, башня, фракции,
          лабиринт, Лорд, лига и испытания.
        </div>
      </div>
    </div>
  );
};
