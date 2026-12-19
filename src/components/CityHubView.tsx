import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  ChevronRight,
  Clock,
  Gift,
  Hammer,
  MessageCircle,
  ShoppingBag,
  Sparkles,
  Star,
  Swords,
  Zap,
} from 'lucide-react';
import { ArtStore } from '../game/art';
import { SFX } from '../game/audio';
import {
  HERO_DB,
  HERO_GREETINGS,
  MAX_CAMPAIGN_STAGE,
  MAX_ITEM_TIER,
  MLBB_ITEMS,
  PLAYABLE_IDS,
  TRIALS,
  formatCash,
  getActiveSquadIds,
  getAfkRewards,
  getClaimableAchievementCount,
  getDailyMarket,
  getFreeSummonRemainingMs,
  getItemUpgradeCost,
  getResonanceLevel,
  getStageLabel,
  getStageName,
  getUnlockedHeroIds,
  isHeroUnlocked,
} from '../game/data';
import type { GameProgress, HubScreen, PlayableHeroId } from '../game/types';
import type { ActiveModal } from './GameModals';

interface CityHubViewProps {
  prog: GameProgress;
  artVersion: number;
  onGoScreen: (screen: HubScreen) => void;
  onOpenModal: (modal: ActiveModal) => void;
  onToggleResonance: () => void;
  onSelectFlagship: (heroId: PlayableHeroId) => void;
}

interface CityLandmark {
  id: string;
  name: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
  badge?: number;
  dot?: boolean;
  pill?: string;
  pillTone?: 'timer' | 'ready' | 'info';
  title?: string;
  onClick: () => void;
}

const AFK_CAP_SEC = 12 * 3600;

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatAfkDuration(sec: number): string {
  const capped = Math.min(AFK_CAP_SEC, Math.max(0, sec));
  const h = Math.floor(capped / 3600);
  const m = Math.floor((capped % 3600) / 60);
  return `${h} ч ${String(m).padStart(2, '0')} мин`;
}

export const CityHubView: React.FC<CityHubViewProps> = ({
  prog,
  artVersion,
  onGoScreen,
  onOpenModal,
  onToggleResonance,
  onSelectFlagship,
}) => {
  void artVersion;

  const [quoteIdx, setQuoteIdx] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [nowTs, setNowTs] = useState(() => Date.now());

  // Живые таймеры: бесплатный призыв + накопление AFK-добычи.
  useEffect(() => {
    const id = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const cityBg = ArtStore.bundle.scenes[0] || ArtStore.bundle.scenes[3];
  const activeSquadIds = getActiveSquadIds(prog);
  const unlockedHeroes = getUnlockedHeroIds(prog);
  const flagshipId: PlayableHeroId =
    prog.flagshipHero && PLAYABLE_IDS.includes(prog.flagshipHero) && isHeroUnlocked(prog, prog.flagshipHero)
      ? prog.flagshipHero
      : activeSquadIds[0] || 'tigreal';
  const flagshipHero = HERO_DB[flagshipId];
  const quotes = HERO_GREETINGS[flagshipId];
  const currentQuote = quotes[quoteIdx % quotes.length];

  const freeSummonMs = useMemo(() => getFreeSummonRemainingMs(prog), [prog, nowTs]);
  const freeSummonReady = freeSummonMs === 0;
  const freeSummonTimer = formatCountdown(freeSummonMs);
  const scrolls = prog.scrolls ?? 0;
  const claimableAch = getClaimableAchievementCount(prog);
  const medalsEarned = (prog.medals || [false, false, false]).filter(Boolean).length;
  const resonanceLevel = getResonanceLevel(prog);
  const resonanceOn = prog.resonanceEnabled !== false;
  const totalForged = Object.values(prog.itemTiers || {}).reduce((s, v) => s + (v || 0), 0);

  // AFK-добыча: накопленное + скорость в час (через тот же расчёт, что и сундук).
  const afk = getAfkRewards(prog);
  const afkPerHour = getAfkRewards({ ...prog, lastAfk: Date.now() - 3600_000 });
  const afkPct = Math.min(100, (afk.sec / AFK_CAP_SEC) * 100);
  const afkAtCap = afk.sec >= AFK_CAP_SEC;

  // Лавка дня: есть ли доступный к покупке лот (видно по prog).
  const market = getDailyMarket(prog);
  const marketHasOffer = market.offers.some(
    (o) =>
      !market.purchasedIds.includes(o.id) &&
      (o.currency === 'gold' ? prog.gold >= o.price : prog.diamonds >= o.price)
  );

  // Кузница: есть ли заточка, которую можно оплатить прямо сейчас.
  const forgeReady = MLBB_ITEMS.some((item) => {
    const tier = prog.itemTiers?.[item.id] ?? 0;
    return tier < MAX_ITEM_TIER && prog.gold >= getItemUpgradeCost(tier);
  });

  // Герои, которых уже можно собрать из осколков.
  const craftableHeroes = PLAYABLE_IDS.filter(
    (id) => !isHeroUnlocked(prog, id) && (prog.owned[id]?.shards ?? 0) >= (HERO_DB[id].unlockShards ?? 30)
  );

  const recommendation = (() => {
    if (afk.gold > 0 || afk.dia > 0) {
      return {
        title: 'Забрать AFK-добычу',
        sub: `+${formatCash(afk.gold)} зол.${afk.dia > 0 ? ` · +${formatCash(afk.dia)} алм.` : ''} уже накоплено`,
        cta: 'Забрать',
        icon: Gift,
        accent: '#f3ca72',
        onClick: () => onOpenModal({ type: 'supplies', tab: 'afk' }),
      };
    }
    if (freeSummonReady) {
      return {
        title: 'Бесплатный призыв готов',
        sub: 'Бесплатный свиток ждёт — забери его первым делом',
        cta: 'Призвать',
        icon: Sparkles,
        accent: '#c084fc',
        onClick: () => onGoScreen('summon'),
      };
    }
    if (craftableHeroes.length > 0) {
      const heroId = craftableHeroes[0];
      const need = HERO_DB[heroId].unlockShards ?? 30;
      const have = prog.owned[heroId]?.shards ?? 0;
      return {
        title: 'Собрать героя из осколков',
        sub: `${HERO_DB[heroId].name}: ${have}/${need} осколков${
          craftableHeroes.length > 1 ? ` · ещё ${craftableHeroes.length - 1}` : ''
        }`,
        cta: 'Собрать',
        icon: Star,
        accent: '#fbbf24',
        onClick: () => onGoScreen('heroes'),
      };
    }
    if (prog.stage <= MAX_CAMPAIGN_STAGE) {
      return {
        title: `Продолжить кампанию · ${getStageLabel(prog.stage)}`,
        sub: getStageName(prog.stage),
        cta: 'К карте',
        icon: Swords,
        accent: '#7dd3fc',
        onClick: () => onGoScreen('map'),
      };
    }
    return {
      title: 'Все главы пройдены',
      sub: 'Проверь отряд в Испытаниях Пригорода',
      cta: 'Открыть',
      icon: Award,
      accent: '#f59e0b',
      onClick: () => onGoScreen('arena'),
    };
  })();

  const landmarks = useMemo<CityLandmark[]>(
    () => [
      {
        id: 'summon',
        name: 'Храм Призыва',
        sub: freeSummonReady ? 'Бесплатный свиток!' : `Свитков: ${scrolls}`,
        icon: Sparkles,
        accent: '#c084fc',
        dot: freeSummonReady || scrolls > 0,
        pill: freeSummonReady ? 'Готово ✓' : freeSummonTimer,
        pillTone: freeSummonReady ? 'ready' : 'timer',
        title: freeSummonReady ? 'Бесплатный призыв готов' : `Бесплатный призыв через ${freeSummonTimer}`,
        onClick: () => onGoScreen('summon'),
      },
      {
        id: 'market',
        name: 'Рынок Зари',
        sub: 'Осколки и свитки дня',
        icon: ShoppingBag,
        accent: '#f3ca72',
        pill: marketHasOffer ? 'Есть лоты' : undefined,
        pillTone: 'info',
        title: 'Походная Лавка дня',
        onClick: () => onOpenModal({ type: 'supplies', tab: 'shop' }),
      },
      {
        id: 'forge',
        name: 'Кузница Реликвий',
        sub: `Заточка артефактов (+${totalForged})`,
        icon: Hammer,
        accent: '#38bdf8',
        pill: forgeReady ? 'Готово ✓' : undefined,
        pillTone: 'ready',
        title: forgeReady ? 'Есть заточка по карману' : 'Кузница Реликвий',
        onClick: () => onGoScreen('forge'),
      },
      {
        id: 'hall',
        name: 'Зал Славы',
        sub: claimableAch > 0 ? `Наград: ${claimableAch}` : 'Достижения и трофеи',
        icon: Award,
        accent: '#f59e0b',
        badge: claimableAch,
        onClick: () => onOpenModal({ type: 'profile' }),
      },
      {
        id: 'sanctuary',
        name: 'Святилище',
        sub: `Резонанс Ур.${resonanceLevel} · ${resonanceOn ? 'ВКЛ' : 'ВЫКЛ'}`,
        icon: Zap,
        accent: '#34d399',
        onClick: onToggleResonance,
      },
      {
        id: 'training',
        name: 'Полигон',
        sub: `Медали: ${medalsEarned}/${TRIALS.length}`,
        icon: Swords,
        accent: '#fb923c',
        onClick: () => onOpenModal({ type: 'modes' }),
      },
    ],
    [
      freeSummonReady,
      freeSummonTimer,
      scrolls,
      totalForged,
      claimableAch,
      resonanceLevel,
      resonanceOn,
      medalsEarned,
      marketHasOffer,
      forgeReady,
      onGoScreen,
      onOpenModal,
      onToggleResonance,
    ]
  );

  const RecIcon = recommendation.icon;

  return (
    <section className="relative w-full h-full flex-1 flex flex-col justify-between overflow-hidden bg-[#1e0832] animate-screen-in">
      {/* FULL-BLEED CITADEL CITY PANORAMA */}
      {cityBg ? (
        <img
          src={cityBg}
          alt="Город Цитадели Рассвета"
          referrerPolicy="no-referrer"
          className={`absolute inset-0 w-full h-full object-cover ${!prog.lite ? 'animate-drift' : ''}`}
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-[#2b3960] via-[#1e1e3e] to-[#1f0934]" />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#1f0934]/75 via-[#191532]/25 to-[#1f0934]/88" />

      {/* TOP TITLE STRIP */}
      <div className="relative z-10 w-full max-w-[920px] mx-auto pl-4 pr-[58px] sm:pl-6 sm:pr-[82px] lg:px-6 pt-16 sm:pt-[70px] flex items-center justify-between">
        <div>
          <div className="text-[11px] font-bold text-[#f3ca72] uppercase tracking-wider">
            Город · Цитадель Рассвета
          </div>
          <p className="text-xs text-[#e3e7fa] mt-0.5">
            Выбери здание, чтобы призвать героев, заточить артефакты или открыть лавку
          </p>
        </div>
      </div>

      {/* CENTERED CONTENT: RECOMMENDATION + AFK INCOME + 2/3-COL LANDMARK GRID */}
      <div className="relative z-10 flex-1 min-h-0 w-full max-w-[920px] mx-auto px-3.5 sm:px-6 lg:px-6 overflow-y-auto custom-scroll">
        <div className="min-h-full flex flex-col justify-center gap-2.5 py-2">
          {/* RECOMMENDED ACTION BANNER */}
          <button
            type="button"
            onClick={() => {
              SFX.play('click');
              recommendation.onClick();
            }}
            className="w-full text-left rounded-2xl bg-[#2c1354]/90 hover:bg-[#412482] border border-[#f3ca72]/45 backdrop-blur-md px-3 py-2.5 sm:px-4 sm:py-3 flex items-center gap-3 shadow-xl active:scale-[0.99] transition-all min-h-[58px]"
          >
            <span
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0 border border-[#b08aff]/28"
              style={{ backgroundColor: `${recommendation.accent}22`, color: recommendation.accent }}
            >
              <RecIcon className="w-5 h-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[10px] font-bold text-[#f3ca72] uppercase tracking-wider">
                Рекомендуемое действие
              </span>
              <span className="block text-xs sm:text-sm font-bold text-[#f6fbfe] leading-snug">
                {recommendation.title}
              </span>
              <span className="block text-[10px] sm:text-[11px] text-[#cfbaf4] leading-snug">
                {recommendation.sub}
              </span>
            </span>
            <span className="shrink-0 inline-flex items-center gap-1 px-2.5 h-8 rounded-2xl bg-[#f3ca72]/15 border border-[#f3ca72]/40 text-[11px] font-bold text-[#ffe6a0] whitespace-nowrap">
              {recommendation.cta}
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </button>

          {/* COMPACT AFK INCOME CARD */}
          <button
            type="button"
            onClick={() => {
              SFX.play('click');
              onOpenModal({ type: 'supplies', tab: 'afk' });
            }}
            title="Открыть AFK-сундук"
            className="w-full text-left rounded-2xl bg-[#2c1354]/88 hover:bg-[#412482] border border-[#b08aff]/24 backdrop-blur-md px-3 py-2.5 sm:px-4 flex flex-col gap-1.5 shadow-lg active:scale-[0.99] transition-all min-h-[64px]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-[#f3ca72]/15 border border-[#f3ca72]/35 text-[#f3ca72] flex items-center justify-center shrink-0">
                  <Gift className="w-4 h-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[11px] sm:text-xs font-bold text-[#f6fbfe] leading-tight">
                    AFK-добыча
                  </span>
                  <span className="block text-[10px] sm:text-[11px] text-[#cfbaf4] leading-tight tabular-nums">
                    +{formatCash(afkPerHour.gold)} зол./ч
                    {afkPerHour.dia > 0 ? ` · +${formatCash(afkPerHour.dia)} алм./ч` : ''}
                  </span>
                </span>
              </span>
              <span className="shrink-0 text-right leading-tight">
                <span className="block text-[11px] sm:text-xs font-extrabold text-[#ffe6a0] tabular-nums whitespace-nowrap">
                  {formatCash(afk.gold)} зол.
                </span>
                <span className="block text-[10px] text-sky-200 tabular-nums whitespace-nowrap">
                  {formatCash(afk.dia)} алм.
                </span>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#f3ca72] to-[#fde68a]"
                  style={{ width: `${afkPct}%` }}
                />
              </div>
              <span className="text-[10px] text-[#cfbaf4] tabular-nums whitespace-nowrap">
                {afkAtCap ? 'Кап 12 ч ✓' : `${formatAfkDuration(afk.sec)} / 12 ч`}
              </span>
            </div>
          </button>

          {/* LANDMARK GRID: 2 COLS NARROW, 3 COLS WIDE */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 w-full">
            {landmarks.map((lm) => {
              const Icon = lm.icon;
              return (
                <button
                  key={lm.id}
                  type="button"
                  title={lm.title || lm.name}
                  onClick={() => {
                    SFX.play('click');
                    lm.onClick();
                  }}
                  className="relative rounded-2xl bg-[#2c1354]/88 hover:bg-[#412482] border border-[#b08aff]/28 backdrop-blur-md p-3 text-left flex items-center gap-2.5 shadow-xl active:scale-[0.98] transition-all min-h-[64px]"
                >
                  <span
                    className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border border-[#b08aff]/28"
                    style={{ backgroundColor: `${lm.accent}22`, color: lm.accent }}
                  >
                    <Icon className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] sm:text-xs font-bold text-[#f6fbfe] leading-tight break-words">
                      {lm.name}
                    </div>
                    <div className="text-[10px] sm:text-[11px] text-[#cfbaf4] leading-tight mt-0.5 break-words">
                      {lm.sub}
                    </div>
                    {lm.pill && (
                      <span
                        className={`mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold leading-none tabular-nums whitespace-nowrap ${
                          lm.pillTone === 'ready'
                            ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                            : lm.pillTone === 'timer'
                              ? 'bg-[#240d3e]/80 border-[#b08aff]/28 text-[#e3e7fa]'
                              : 'bg-[#f3ca72]/12 border-[#f3ca72]/35 text-[#ffe6a0]'
                        }`}
                      >
                        {lm.pillTone === 'timer' && <Clock className="w-2.5 h-2.5 shrink-0" />}
                        {lm.pillTone === 'ready' && <Check className="w-2.5 h-2.5 shrink-0" />}
                        {lm.pill}
                      </span>
                    )}
                  </div>
                  {(lm.dot || (lm.badge ?? 0) > 0) && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 border border-[#ffe6e6] text-white text-[10px] font-extrabold flex items-center justify-center shadow">
                      {lm.badge && lm.badge > 0 ? lm.badge : '!'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* BOTTOM-LEFT QUIET ADVISOR WHISPER BOX (MLA CHAT BOX POSITION) */}
      <div className="relative z-10 w-full max-w-[920px] mx-auto px-3.5 sm:px-6 lg:px-6 pb-3 sm:pb-4 flex items-end justify-between gap-3">
        <div className="w-full sm:max-w-[380px] rounded-2xl bg-[#19122f]/84 border border-[#b08aff]/24 px-3 py-2 backdrop-blur-md shadow-lg">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                SFX.play('click');
                setPickerOpen((v) => !v);
              }}
              className="shrink-0 rounded-full ring-2 ring-[#f3ca72]/75 hover:scale-105 transition-transform"
              title="Сменить советника"
            >
              <img
                src={ArtStore.getPortraitSrc(flagshipId)}
                alt={flagshipHero.name}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover object-top"
              />
            </button>
            <button
              type="button"
              onClick={() => {
                SFX.play('click');
                setQuoteIdx((i) => i + 1);
              }}
              className="min-w-0 flex-1 text-left"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#f3ca72]">
                <MessageCircle className="w-3 h-3" />
                <span>{flagshipHero.name}</span>
                <span className="text-[#9eb0ca] font-normal">· Советник</span>
              </div>
              <p className="text-xs text-[#e5e3fb] leading-snug line-clamp-2">«{currentQuote}»</p>
            </button>
          </div>

          {pickerOpen && (
            <div className="mt-2 pt-2 border-t border-[#b08aff]/22 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {unlockedHeroes.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    SFX.play('click');
                    onSelectFlagship(id);
                    setQuoteIdx(0);
                    setPickerOpen(false);
                  }}
                  title={HERO_DB[id].name}
                  className={`p-0.5 rounded-full shrink-0 ${
                    id === flagshipId ? 'ring-2 ring-[#f3ca72]' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <img
                    src={ArtStore.getPortraitSrc(id)}
                    alt={HERO_DB[id].name}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full object-cover object-top"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
