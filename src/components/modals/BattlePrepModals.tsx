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
import { SummonTempleView } from '../SummonTempleView';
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
import type { GameModalsProps } from './types';

type Props = GameModalsProps & {
  practiceStage: number; setPracticeStage: (n: number) => void;
};

export const BattlePrepModals: React.FC<Props> = ({ modal, prog, onClose, onSetModal, onSelectPlan, onPickFork, onClaimAfk, onSelectWish, onSelectFaction, onSummon, onExchangeDiamonds, onBuyMarketOffer, onRefreshMarket, onStartTraining, onStartLegendBoss, onStartLeagueMatch, onBeginCupMatch, onOpenHeroStudio, onTestHero, practiceStage, setPracticeStage }) => {
  if (!modal) return null;
  return (
    <>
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
                      {/* U7/L2: AFK-кап 12 ч — игрок видит, что добыча уперлась в потолок */}
                      {afk.sec >= AFK_CAP_SEC ? (
                        <div className="text-[11px] font-bold text-[var(--brass-soft)] mt-1">
                          Кап 12 ч — добыча полная, забирай!
                        </div>
                      ) : (
                        afk.sec === 0 && (
                          <div className="text-[11px] text-[var(--paper-2)] mt-1">
                            Добыча копится, пока ты в пути · кап 12 ч
                          </div>
                        )
                      )}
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

    </>
  );
};
