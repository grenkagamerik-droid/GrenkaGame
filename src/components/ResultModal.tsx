import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Crown,
  Lightbulb,
  ScrollText,
  ShieldCheck,
  Skull,
  Sparkles,
  Star,
  Trophy,
} from 'lucide-react';
import { ArtStore } from '../game/art';
import { analyzeBattle, REPORT_AWARD_LABELS } from '../game/battleReport';
import type { ChallengesTab } from './ArenaLeagueView';
import {
  FACTION_TOWER_MAX_FLOOR,
  FACTION_TOWER_META,
  HERO_DB,
  LABYRINTH_MAX_ROOMS,
  LEGEND_BOSSES,
  MAX_CAMPAIGN_STAGE,
  PLAYABLE_IDS,
  TRIALS,
  WORLDS,
  getBattleAdvice,
  getCampfireQuote,
  getChapterIndex,
  getStageLabel,
  getStageName,
} from '../game/data';
import { BATTLE_STAR_TIME } from '../game/combatRules';
import type {
  BattleResultData,
  GameProgress,
  HubScreen,
  PlayableHeroId,
  StandardFactionId,
} from '../game/types';

/**
 * ResultModal — экран исхода боя (выделен из GameModals.tsx, долг 3.4,
 * блок 3 суток-2). Включает лиговый вариант, разбор боя, статистику
 * союзников, авто-поход (3-секундный отсчёт) и sticky-футер действий.
 * Визуал и поведение перенесены дословно, без изменения разметки.
 */
export interface ResultModalProps {
  result: BattleResultData;
  prog: GameProgress;
  onGoScreen: (screen: HubScreen) => void;
  /** Открыть модалку кубка лиги. */
  onOpenCup: () => void;
  /** Открыть модалку улучшения героя с возвратом на результат. */
  onOpenUpgrade: (heroId: PlayableHeroId) => void;
  onOpenDraft: (rivalIdx: number, kind: 'duel' | 'cup' | 'week') => void;
  onToggleAutoPush: () => void;
  onOpenPrepFromResult: (res: BattleResultData) => void;
  onReplayBattle?: () => void;
  onOpenChallengesTab: (tab: ChallengesTab) => void;
  onStartWorldBoss: () => void;
  onStartFactionTower: (faction: StandardFactionId, floor: number) => void;
  onStartTower: (floor: number) => void;
  onStartLegendBoss?: (idx: number) => void;
  onNextCampaignBattle: () => void;
  onStartTraining: (stageNum: number, trialIdx: number) => void;
  onTestHero: (heroId: PlayableHeroId) => void;
}

function isAutoPushMode(r: BattleResultData): boolean {
  return (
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
      (!r.towerFloor && !r.factionTower && r.stage < MAX_CAMPAIGN_STAGE))
  );
}

export const ResultModal: React.FC<ResultModalProps> = ({
  result,
  prog,
  onGoScreen,
  onOpenCup,
  onOpenUpgrade,
  onOpenDraft,
  onToggleAutoPush,
  onOpenPrepFromResult,
  onReplayBattle,
  onOpenChallengesTab,
  onStartWorldBoss,
  onStartFactionTower,
  onStartTower,
  onStartLegendBoss,
  onNextCampaignBattle,
  onStartTraining,
  onTestHero,
}) => {
  const [resultUpgradeHero, setResultUpgradeHero] = useState<PlayableHeroId>(() => {
    const first = (result.allies ?? []).find((a) =>
      PLAYABLE_IDS.includes(a.id as PlayableHeroId)
    );
    return (first?.id as PlayableHeroId | undefined) ?? 'bramor';
  });
  const [resultStatMode, setResultStatMode] = useState<'dmg' | 'tank' | 'heal'>('dmg');
  const [autoPushCountdown, setAutoPushCountdown] = useState<number | null>(() =>
    prog.autoPush && result.win && isAutoPushMode(result) ? 3 : null
  );
  // Колбэки следующего боя держим в ref: их пересоздание в App не должно
  // перезапускать секундный таймер Auto-Push.
  const autoPushCbRef = useRef({ onNextCampaignBattle, onStartTower, onStartFactionTower });
  autoPushCbRef.current = { onNextCampaignBattle, onStartTower, onStartFactionTower };

  // Сброс локального выбора при смене результата (новый бой / возврат из улучшения).
  useEffect(() => {
    setResultStatMode('dmg');
    const firstPlayable = (result.allies ?? []).find((a) =>
      PLAYABLE_IDS.includes(a.id as PlayableHeroId)
    );
    if (firstPlayable) setResultUpgradeHero(firstPlayable.id as PlayableHeroId);
  }, [result]);

  // Auto-Push: 3-секундный отсчёт для побед Кампании, Башни и Башни Фракций.
  useEffect(() => {
    if (prog.autoPush && result.win && isAutoPushMode(result)) {
      setAutoPushCountdown(3);
    } else {
      setAutoPushCountdown(null);
    }
  }, [result, prog.autoPush]);

  useEffect(() => {
    if (autoPushCountdown === null) return;
    if (autoPushCountdown <= 0) {
      const r = result;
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
    const id = window.setTimeout(
      () => setAutoPushCountdown((c) => (c !== null ? c - 1 : null)),
      1000
    );
    return () => window.clearTimeout(id);
  }, [autoPushCountdown, result]);

          const r = result;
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
                      if (isCup) onOpenCup();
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
                      onOpenUpgrade(resultUpgradeHero);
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
};
