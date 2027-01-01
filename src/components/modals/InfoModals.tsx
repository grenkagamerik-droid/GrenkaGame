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
import { EmptyState } from '../EmptyState';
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
} from '../../game/combatRules';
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

type Props = GameModalsProps;

export const InfoModals: React.FC<Props> = ({ modal, prog, onClose }) => {
  if (!modal) return null;
  return (
    <>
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
                /* U7/E5: журнал дуэлей пуст — единый EmptyState */
                <EmptyState
                  icon={<Swords className="w-5 h-5" />}
                  title="Журнал дуэлей пуст"
                  hint="Здесь появятся результаты дуэлей и кубковых встреч."
                />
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

    </>
  );
};
