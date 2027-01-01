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

type Props = GameModalsProps;

export const HeroModals: React.FC<Props> = ({ modal, prog, onClose, onSetModal, onUpgradeHero, onToggleSquad, onPromoteHero, onEquipItem, onUpgradeItemTier, onApplyPreset, onSaveSlot, onLoadSlot, onSelectSpell }) => {
  if (!modal) return null;
  return (
    <>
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

    </>
  );
};
