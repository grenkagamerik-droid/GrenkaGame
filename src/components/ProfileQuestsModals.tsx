import React, { useState } from 'react';
import {
  Award,
  Check,
  Coins,
  Crown,
  Gem,
  History,
  ScrollText,
  Sparkles,
  Star,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import { ArtStore } from '../game/art';
import {
  ACHIEVEMENT_DEFS,
  COMBO_PAIRS,
  DAILY_QUEST_DEFS,
  HERO_DB,
  MAX_CAMPAIGN_STAGE,
  PLAYABLE_IDS,
  TRIALS,
  getAccountStats,
  getClaimableAchievementCount,
  getDailyQuests,
  getEffectiveHeroLevel,
  getLeagueBook,
  getSeasonInfo,
  getSeasonLevel,
  getSeasonPassStatus,
  getSeasonRank,
  getSquadPower,
  getStageLabel,
  getUnlockedHeroIds,
  isHeroUnlocked,
} from '../game/data';
import type { BattleHistoryEntry, GameProgress, PlayableHeroId } from '../game/types';

interface DailyQuestsModalProps {
  prog: GameProgress;
  onClaimQuest: (idx: 0 | 1 | 2) => void;
  onClaimAllQuests: () => void;
  onClose: () => void;
}

export const DailyQuestsModalContent: React.FC<DailyQuestsModalProps> = ({
  prog,
  onClaimQuest,
  onClaimAllQuests,
  onClose,
}) => {
  const quests = getDailyQuests(prog);
  const progressValues = [quests.battlesWon, quests.summonsDone, quests.upgradesOrCombos];
  const claimableCount = DAILY_QUEST_DEFS.filter(
    (q, idx) => !quests.claimed[idx] && progressValues[idx] >= q.target
  ).length;
  const completedCount = quests.claimed.filter(Boolean).length;

  return (
    <div className="flex flex-col bg-[#2a2438] text-[#f6efe1]">
      <div className="flex items-center justify-between px-5 py-4 bg-[#15121d] border-b border-[#e8b45a]/22">
        <div>
          <h2 className="font-display text-xl font-bold text-[#f6efe1]">Поручения дня</h2>
          <div className="text-xs text-[#e2d6c2] tabular-nums mt-0.5">
            Выполнено сегодня: {completedCount} / {DAILY_QUEST_DEFS.length}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть"
          className="w-11 h-11 rounded-xl flex items-center justify-center bg-[#100e17]/80 hover:bg-[#221d2e] border border-[#e8b45a]/30 text-[#f6efe1] hover:text-[#ff7a58] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-5 space-y-3">
        {DAILY_QUEST_DEFS.map((def, idx) => {
          const val = Math.min(def.target, progressValues[idx]);
          const pct = Math.round((val / def.target) * 100);
          const done = val >= def.target;
          const claimed = quests.claimed[idx];

          return (
            <div
              key={def.id}
              className={`rounded-2xl p-4 border transition-colors ${
                claimed
                  ? 'bg-white/[0.02] border-[#e8b45a]/20 opacity-65'
                  : done
                    ? 'bg-[#2a2438] border-[#e8b45a]/55 shadow-sm'
                    : 'bg-white/[0.04] border-[#e8b45a]/22'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="font-bold text-sm text-[#f6efe1]">{def.title}</div>
                  <p className="text-xs text-[#e2d6c2] leading-relaxed">{def.desc}</p>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-bold tabular-nums pt-1">
                    <span className="inline-flex items-center gap-1 text-[#e9b45f]">
                      <Coins className="w-3.5 h-3.5 text-[#e9b45f]" /> +{def.gold}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#7fe6d2]">
                      <Gem className="w-3.5 h-3.5 text-[#4fd3bc]" /> +{def.diamonds}
                    </span>
                    {def.scrolls > 0 && (
                      <span className="inline-flex items-center gap-1 text-[#c5a8ff]">
                        <ScrollText className="w-3.5 h-3.5 text-[#a988f5]" /> +{def.scrolls} свиток
                      </span>
                    )}
                  </div>
                </div>

                <div className="shrink-0 flex flex-col items-end gap-1.5">
                  <span className="text-xs font-bold text-[#e2d6c2] tabular-nums">
                    {val} / {def.target}
                  </span>
                  {claimed ? (
                    <span className="min-h-[34px] px-3 rounded-xl bg-white/[0.06] text-[#e2d6c2] text-xs font-bold inline-flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 text-[#5fe3c8]" /> Получено
                    </span>
                  ) : done ? (
                    <button
                      type="button"
                      onClick={() => onClaimQuest(def.id)}
                      className="min-w-[44px] min-h-[44px] px-4 rounded-xl btn-gold text-xs font-extrabold"
                    >
                      Забрать
                    </button>
                  ) : (
                    <span className="min-h-[34px] px-3 rounded-xl bg-white/[0.04] border border-[#e8b45a]/20 text-[#b9ac97] text-xs font-semibold inline-flex items-center">
                      В пути
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-3 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-300 ${
                    done ? 'bg-gradient-to-r from-[#2fc7ab] to-[#8ff2da]' : 'bg-[#7fe6d2]'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}

        {claimableCount > 1 && (
          <button
            type="button"
            onClick={onClaimAllQuests}
            className="min-w-[44px] w-full min-h-[46px] rounded-2xl btn-gold font-display text-base font-bold"
          >
            Забрать все награды ({claimableCount})
          </button>
        )}
      </div>
    </div>
  );
};

interface CommanderProfileModalProps {
  prog: GameProgress;
  onOpenHeroStudio: (id: PlayableHeroId) => void;
  onClaimAchievement: (id: string) => void;
  onClose: () => void;
}

const MODE_LABELS: Record<BattleHistoryEntry['mode'], string> = {
  campaign: 'Кампания',
  elite: 'Элита',
  league: 'Лига ИИ',
  trial: 'Испытание',
  training: 'Полигон',
  tower: 'Башня Зари',
  faction_tower: 'Башня фракции',
  boss: 'Мировой Лорд',
  labyrinth: 'Лабиринт',
};

export const CommanderProfileModalContent: React.FC<CommanderProfileModalProps> = ({
  prog,
  onOpenHeroStudio,
  onClaimAchievement,
  onClose,
}) => {
  const [tab, setTab] = useState<'stats' | 'achievements' | 'history'>('stats');
  const stats = getAccountStats(prog);
  const history = prog.history || [];
  const squadPower = getSquadPower(prog);
  const leagueWins = getLeagueBook(prog).wins.length;
  const medalsCount = (prog.medals || [false, false, false]).filter(Boolean).length;
  const unlockedIds = getUnlockedHeroIds(prog);
  const totalStars = unlockedIds.reduce((acc, id) => acc + prog.owned[id].stars, 0);
  const winRate = stats.battles > 0 ? Math.round((stats.wins / stats.battles) * 100) : 0;
  const claimableAch = getClaimableAchievementCount(prog);
  const claimedSet = new Set(prog.achievementsClaimed || []);

  const flagshipId: PlayableHeroId =
    prog.flagshipHero && PLAYABLE_IDS.includes(prog.flagshipHero) && isHeroUnlocked(prog, prog.flagshipHero)
      ? prog.flagshipHero
      : prog.squad[0] || 'bramor';

  let favoriteId: PlayableHeroId = flagshipId;
  let maxUses = 0;
  for (const id of unlockedIds) {
    const u = stats.heroUsage[id] || 0;
    if (u > maxUses) {
      maxUses = u;
      favoriteId = id;
    }
  }

  return (
    <div className="flex flex-col max-h-[88dvh] bg-[#2a2438] text-[#f6efe1]">
      {/* Header Banner */}
      <div className="px-5 py-4 bg-[#15121d] border-b border-[#e8b45a]/22">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src={ArtStore.getPortraitSrc(flagshipId)}
              alt={HERO_DB[flagshipId].name}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-full object-cover object-top border-2 border-[#e8b45a]/80 shadow-md shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#e9b45f]">Профиль командира</div>
              <h2 className="font-display text-2xl font-bold text-[#f6efe1] leading-tight truncate">
                {prog.stage > MAX_CAMPAIGN_STAGE ? 'Хранитель Пламени' : `Этап ${getStageLabel(prog.stage)}`}
              </h2>
              <div className="text-xs font-medium text-[#e2d6c2] tabular-nums mt-0.5">
                БМ {squadPower.toLocaleString('ru-RU')} · Башня: Ярус {prog.towerFloor ?? 1} · Призывов: {prog.totalSummons ?? 0}
              </div>
              {(() => {
                const sInfo = getSeasonInfo();
                const sStatus = getSeasonPassStatus(prog);
                const sRank = getSeasonRank(sStatus.season.gp);
                return (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                    <span
                      className="px-2 py-0.5 rounded-full border"
                      style={{ color: sRank.color, borderColor: `${sRank.color}88`, backgroundColor: `${sRank.color}1a` }}
                    >
                      {sRank.name} Пламени · {sStatus.season.gp} GP
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white/[0.05] border border-[#e8b45a]/25 text-[#e2d6c2]">
                      Сезон №{sInfo.number} · ур. {getSeasonLevel(sStatus.season.gp)}/{30}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white/[0.05] border border-[#e8b45a]/25 text-[#e2d6c2]">
                      Рекорд башни: Ярус {Math.max(prog.towerBest ?? 0, prog.towerFloor ?? 1)}
                    </span>
                    {(prog.titles || []).length > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-[#ff6f52]/12 border border-[#e8b45a]/40 text-[#e9b45f]">
                        🏆 {prog.titles!.slice(-1)[0]}
                      </span>
                    )}
                  </div>
                );
              })()}
              {(prog.titles || []).length > 1 && (
                <div className="mt-1 text-[10px] text-[#e2d6c2] leading-snug">
                  Титулы: {prog.titles!.join(' · ')}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="w-11 h-11 rounded-xl flex items-center justify-center bg-[#100e17]/80 hover:bg-[#221d2e] border border-[#e8b45a]/30 text-[#f6efe1] hover:text-[#ff7a58] shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Sub-tabs */}
        <div className="grid grid-cols-3 gap-2 mt-4">
          <button
            type="button"
            onClick={() => setTab('stats')}
            className={`min-w-[44px] min-h-[44px] rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'stats'
                ? 'bg-[#ff6f52] text-[#1a0f11]'
                : 'bg-white/[0.05] text-[#f6efe1] border border-[#e8b45a]/22 hover:bg-white/[0.09]'
            }`}
          >
            <Trophy className="w-3.5 h-3.5 shrink-0" /> Сводка
          </button>
          <button
            type="button"
            onClick={() => setTab('achievements')}
            className={`min-w-[44px] min-h-[44px] rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'achievements'
                ? 'bg-[#ff6f52] text-[#1a0f11]'
                : 'bg-white/[0.05] text-[#f6efe1] border border-[#e8b45a]/22 hover:bg-white/[0.09]'
            }`}
          >
            <Award className="w-3.5 h-3.5 shrink-0" />
            <span>Достижения</span>
            {claimableAch > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#2fc7ab] text-[#1a0f11] text-[10px] font-extrabold inline-flex items-center justify-center tabular-nums">
                {claimableAch}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`min-w-[44px] min-h-[44px] rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'history'
                ? 'bg-[#ff6f52] text-[#1a0f11]'
                : 'bg-white/[0.05] text-[#f6efe1] border border-[#e8b45a]/22 hover:bg-white/[0.09]'
            }`}
          >
            <History className="w-3.5 h-3.5 shrink-0" /> Бои ({history.length})
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="p-5 overflow-y-auto custom-scroll space-y-5">
        {tab === 'stats' && (
          <>
            {/* Key Metrics Grid — Hairline Divided */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-white/[0.04] border border-[#e8b45a]/22 p-3 text-center">
                <div className="text-xs text-[#e2d6c2]">Победы / Бои</div>
                <div className="font-display text-xl font-bold text-[#f6efe1] tabular-nums mt-0.5">
                  {stats.wins} / {stats.battles}
                </div>
                <div className="text-[11px] font-semibold text-[#8ff2da] tabular-nums">
                  Винрейт {winRate}%
                </div>
              </div>

              <div className="rounded-2xl bg-white/[0.04] border border-[#e8b45a]/22 p-3 text-center">
                <div className="text-xs text-[#e2d6c2]">Герои и звёзды</div>
                <div className="font-display text-xl font-bold text-[#f6efe1] tabular-nums mt-0.5">
                  {unlockedIds.length}/{PLAYABLE_IDS.length}
                </div>
                <div className="text-[11px] font-semibold text-[#e9b45f] tabular-nums inline-flex items-center justify-center gap-1">
                  <Star className="w-3 h-3 text-[#e9b45f] fill-[#e9b45f]" /> {totalStars} звёзд
                </div>
              </div>

              <div className="rounded-2xl bg-white/[0.04] border border-[#e8b45a]/22 p-3 text-center">
                <div className="text-xs text-[#e2d6c2]">Башня и Лорд</div>
                <div className="font-display text-xl font-bold text-[#e9b45f] tabular-nums mt-0.5">
                  Ярус {prog.towerFloor ?? 1}
                </div>
                <div className="text-[11px] font-medium text-[#e2d6c2] tabular-nums">
                  Лорд: {(prog.worldBossBest ?? 0).toLocaleString('ru-RU')}
                </div>
              </div>

              <div className="rounded-2xl bg-white/[0.04] border border-[#e8b45a]/22 p-3 text-center">
                <div className="text-xs text-[#e2d6c2]">Связки и Лига</div>
                <div className="font-display text-xl font-bold text-[#f6efe1] tabular-nums mt-0.5">
                  {stats.combosTriggered}
                </div>
                <div className="text-[11px] font-medium text-[#e2d6c2] tabular-nums">
                  Медали {medalsCount}/{TRIALS.length} · Лига {leagueWins}
                </div>
              </div>
            </div>

            {/* Favorite Hero Card */}
            <div className="rounded-2xl bg-white/[0.04] border border-[#e8b45a]/22 p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={ArtStore.getPortraitSrc(favoriteId)}
                  alt={HERO_DB[favoriteId].name}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-full object-cover object-top border-2 border-[#e8b45a]/75 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#e9b45f] flex items-center gap-1">
                    <Crown className="w-3.5 h-3.5" /> Главный боец отряда
                  </div>
                  <div className="font-display text-lg font-bold text-[#f6efe1] truncate">
                    {HERO_DB[favoriteId].name}
                  </div>
                  <div className="text-xs text-[#e2d6c2] tabular-nums">
                    Ур. {getEffectiveHeroLevel(prog, favoriteId)} · ★{prog.owned[favoriteId].stars}
                    {maxUses > 0 ? ` · Боёв: ${maxUses}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenHeroStudio(favoriteId)}
                className="min-w-[44px] min-h-[44px] px-3.5 rounded-2xl btn-teal text-xs font-bold shrink-0"
              >
                Открыть
              </button>
            </div>

            {/* Combo Encyclopedia Progress */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-[#e9b45f] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> Книга связок ультимейтов
                </div>
                <span className="text-xs font-semibold text-[#e2d6c2] tabular-nums">
                  {COMBO_PAIRS.length} комбинаций
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {COMBO_PAIRS.map((pair) => (
                  <div
                    key={pair.name}
                    className="rounded-2xl bg-white/[0.035] border border-[#e8b45a]/22 p-2.5 flex items-center gap-2.5"
                  >
                    <div className="flex -space-x-2 shrink-0">
                      <img
                        src={ArtStore.getPortraitSrc(pair.from)}
                        alt={HERO_DB[pair.from].name}
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-full object-cover object-top border border-[#e8b45a]/60"
                      />
                      <img
                        src={ArtStore.getPortraitSrc(pair.to)}
                        alt={HERO_DB[pair.to].name}
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-full object-cover object-top border border-[#e8b45a]/60"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#f6efe1] truncate">{pair.name}</div>
                      <div className="text-[11px] text-[#e2d6c2] truncate">
                        {HERO_DB[pair.from].name} → {HERO_DB[pair.to].name}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {tab === 'achievements' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold text-[#e2d6c2]">
              <span>Долгие вехи командира</span>
              <span className="tabular-nums">
                Выполнено {claimedSet.size} / {ACHIEVEMENT_DEFS.length}
              </span>
            </div>

            {ACHIEVEMENT_DEFS.map((ach) => {
              const pr = ach.getProgress(prog);
              const val = Math.min(pr.target, pr.current);
              const pct = Math.round((val / Math.max(1, pr.target)) * 100);
              const done = val >= pr.target;
              const claimed = claimedSet.has(ach.id);

              return (
                <div
                  key={ach.id}
                  className={`rounded-2xl p-3.5 border transition-colors ${
                    claimed
                      ? 'bg-white/[0.02] border-[#e8b45a]/20 opacity-65'
                      : done
                        ? 'bg-[#2a2438] border-[#e8b45a]/55'
                        : 'bg-white/[0.04] border-[#e8b45a]/22'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="font-bold text-sm text-[#f6efe1]">{ach.title}</div>
                      <div className="text-xs text-[#e2d6c2]">{ach.desc}</div>
                      <div className="flex flex-wrap items-center gap-3 text-xs font-bold tabular-nums pt-1">
                        <span className="text-[#e9b45f] inline-flex items-center gap-1">
                          <Coins className="w-3.5 h-3.5 text-[#e9b45f]" /> +{ach.gold}
                        </span>
                        <span className="text-[#7fe6d2] inline-flex items-center gap-1">
                          <Gem className="w-3.5 h-3.5 text-[#4fd3bc]" /> +{ach.diamonds}
                        </span>
                        <span className="text-[#c5a8ff] inline-flex items-center gap-1">
                          <ScrollText className="w-3.5 h-3.5 text-[#a988f5]" /> +{ach.scrolls}
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0 flex flex-col items-end gap-1.5">
                      <span className="text-xs font-semibold text-[#e2d6c2] tabular-nums">
                        {val.toLocaleString('ru-RU')} / {pr.target.toLocaleString('ru-RU')}
                      </span>
                      {claimed ? (
                        <span className="min-h-[32px] px-2.5 rounded-xl bg-white/[0.06] text-[#e2d6c2] text-xs font-bold inline-flex items-center gap-1">
                          <Check className="w-3.5 h-3.5 text-[#5fe3c8]" /> Взято
                        </span>
                      ) : done ? (
                        <button
                          type="button"
                          onClick={() => onClaimAchievement(ach.id)}
                          className="min-w-[44px] min-h-[44px] px-3.5 rounded-xl btn-gold text-xs font-extrabold"
                        >
                          Забрать
                        </button>
                      ) : (
                        <span className="text-xs font-semibold text-[#e2d6c2] tabular-nums">
                          {pct}%
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-2.5 h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full transition-[width] duration-300 ${
                        done ? 'bg-gradient-to-r from-[#2fc7ab] to-[#8ff2da]' : 'bg-[#7fe6d2]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'history' &&
          (history.length === 0 ? (
            <div className="rounded-2xl bg-white/[0.03] border border-[#e8b45a]/22 p-8 text-center space-y-2">
              <Swords className="w-8 h-8 text-[#e9b45f] mx-auto opacity-70" />
              <div className="font-display text-lg font-bold text-[#f6efe1]">Лента боёв пока пуста</div>
              <p className="text-xs text-[#e2d6c2] leading-relaxed">
                Проведи бой в кампании, Башне Зари, Мировом Лорде или лиге — и результат с MVP
                сохранится здесь.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {history.map((entry, idx) => (
                <div
                  key={`${entry.ts}-${idx}`}
                  className="rounded-2xl bg-white/[0.04] border border-[#e8b45a]/22 p-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {entry.mvpId ? (
                      <img
                        src={ArtStore.getPortraitSrc(entry.mvpId)}
                        alt={entry.mvpName || 'MVP'}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover object-top border border-[#e8b45a]/70 shrink-0"
                      />
                    ) : (
                      <span className="w-10 h-10 rounded-full bg-white/[0.08] text-[#e9b45f] flex items-center justify-center shrink-0">
                        <Swords className="w-4 h-4" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-xs font-extrabold ${
                            entry.win ? 'text-[#8ff2da]' : 'text-[#ff8f7c]'
                          }`}
                        >
                          {entry.mode === 'boss' ? 'Замер' : entry.win ? 'Победа' : 'Поражение'}
                        </span>
                        <span className="text-xs font-medium text-[#e9b45f]">
                          {MODE_LABELS[entry.mode]} · {entry.title}
                        </span>
                      </div>
                      <div className="text-xs text-[#e2d6c2] tabular-nums mt-0.5">
                        {entry.mvpName ? `MVP: ${entry.mvpName} · ` : ''}
                        Урон: {entry.totalDmg.toLocaleString('ru-RU')}
                        {entry.combos > 0 ? ` · Связок: ${entry.combos}` : ''}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-[#b9ac97] tabular-nums shrink-0">
                    {new Date(entry.ts).toLocaleTimeString('ru-RU', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          ))}
      </div>
    </div>
  );
};
