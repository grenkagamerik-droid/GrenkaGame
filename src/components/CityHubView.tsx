import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  ChevronRight,
  Clock,
  Gift,
  Trophy,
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
import { HubObjectMap } from './HubObjectMap';
import {
  HERO_DB,
  HERO_GREETINGS,
  MAX_CAMPAIGN_STAGE,
  MAX_ITEM_TIER,
  ARTIFACTS,
  PLAYABLE_IDS,
  TRIALS,
  DAILY_BONUS_LABELS,
  formatCash,
  getActiveSquadIds,
  getAfkRewards,
  getClaimableAchievementCount,
  getClaimableSeasonCounts,
  getDailyBonusMode,
  getDailyMarket,
  getFreeSummonRemainingMs,
  getSeasonInfo,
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
  const seasonClaimable = getClaimableSeasonCounts(prog).total;
  const seasonInfo = getSeasonInfo();
  const dailyBonusMode = getDailyBonusMode();
  const activeSquadIds = getActiveSquadIds(prog);
  const unlockedHeroes = getUnlockedHeroIds(prog);
  const flagshipId: PlayableHeroId =
    prog.flagshipHero && PLAYABLE_IDS.includes(prog.flagshipHero) && isHeroUnlocked(prog, prog.flagshipHero)
      ? prog.flagshipHero
      : activeSquadIds[0] || 'bramor';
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
  const forgeReady = ARTIFACTS.some((item) => {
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
        kind: 'afk' as const,
        title: 'Забрать AFK-добычу',
        sub: `+${formatCash(afk.gold)} зол.${afk.dia > 0 ? ` · +${formatCash(afk.dia)} алм.` : ''} уже накоплено`,
        cta: 'Забрать',
        icon: Gift,
        accent: '#e9b45f',
        onClick: () => onOpenModal({ type: 'supplies', tab: 'afk' }),
      };
    }
    if (freeSummonReady) {
      return {
        title: 'Бесплатный призыв готов',
        sub: 'Бесплатный свиток ждёт — забери его первым делом',
        cta: 'Призвать',
        icon: Sparkles,
        accent: '#e9b45f',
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
        accent: '#f8d9a8',
        onClick: () => onGoScreen('heroes'),
      };
    }
    if (prog.stage <= MAX_CAMPAIGN_STAGE) {
      return {
        title: `Продолжить кампанию · ${getStageLabel(prog.stage)}`,
        sub: getStageName(prog.stage),
        cta: 'К карте',
        icon: Swords,
        accent: '#d6fbf3',
        onClick: () => onGoScreen('map'),
      };
    }
    return {
      title: 'Все главы пройдены',
      sub: 'Проверь отряд в Испытаниях Пригорода',
      cta: 'Открыть',
      icon: Award,
      accent: '#e9b45f',
      onClick: () => onGoScreen('arena'),
    };
  })();

/** Позиции зданий-объектов в % сцены: [мобиле, sm+]. */
const CITY_POS: Record<string, { mobile: [number, number]; desktop: [number, number] }> = {
  summon: { mobile: [26, 11], desktop: [18, 20] },
  forge: { mobile: [74, 11], desktop: [44, 14] },
  market: { mobile: [84, 38], desktop: [74, 20] },
  season: { mobile: [50, 37], desktop: [58, 32] },
  training: { mobile: [16, 40], desktop: [78, 46] },
  hall: { mobile: [20, 66], desktop: [16, 62] },
  sanctuary: { mobile: [50, 72], desktop: [46, 66] },
};

  const landmarks = useMemo<CityLandmark[]>(
    () => [
      {
        id: 'season',
        name: 'Трибуна Сезона',
        sub: seasonClaimable > 0 ? `Наград: ${seasonClaimable}` : `Сезон · ${seasonInfo.number} · день ${seasonInfo.day}/28`,
        icon: Trophy,
        accent: '#e9b45f',
        dot: seasonClaimable > 0,
        badge: seasonClaimable || undefined,
        pill: seasonClaimable > 0 ? 'Готово ✓' : `${seasonInfo.daysLeft} дн.`,
        pillTone: seasonClaimable > 0 ? 'ready' : 'timer',
        title: seasonClaimable > 0 ? 'Сезон Пламени: есть награды' : 'Трибуна Сезона Пламени',
        onClick: () => onOpenModal({ type: 'season' }),
      },
      {
        id: 'summon',
        name: 'Храм Призыва',
        sub: freeSummonReady ? 'Бесплатный свиток!' : `Свитков: ${scrolls}`,
        icon: Sparkles,
        accent: '#e9b45f',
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
        accent: '#e9b45f',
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
        accent: '#d6fbf3',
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
        accent: '#e9b45f',
        badge: claimableAch,
        onClick: () => onOpenModal({ type: 'profile' }),
      },
      {
        id: 'sanctuary',
        name: 'Святилище',
        sub: `Резонанс Ур.${resonanceLevel} · ${resonanceOn ? 'ВКЛ' : 'ВЫКЛ'}`,
        icon: Zap,
        accent: '#8ff2da',
        onClick: onToggleResonance,
      },
      {
        id: 'training',
        name: 'Полигон',
        sub: `Медали: ${medalsEarned}/${TRIALS.length}`,
        icon: Swords,
        accent: '#f8d9a8',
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
      seasonClaimable,
      seasonInfo.number,
      seasonInfo.day,
      seasonInfo.daysLeft,
      onGoScreen,
      onOpenModal,
      onToggleResonance,
    ]
  );

  const RecIcon = recommendation.icon;

  return (
    <section className="relative w-full h-full flex-1 flex flex-col justify-between overflow-hidden bg-[var(--ink-900)] animate-screen-in">
      {/* FULL-BLEED CITADEL CITY PANORAMA */}
      {cityBg ? (
        <img
          src={cityBg}
          alt="Город Цитадели Астреи"
          referrerPolicy="no-referrer"
          className={`absolute inset-0 w-full h-full object-cover ${!prog.lite ? 'animate-drift' : ''}`}
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-[var(--ink-400)] via-[var(--ink-800)] to-[var(--ink-900)]" />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[var(--ink-900)]/75 via-[var(--ink-900)]/25 to-[var(--ink-900)]/88" />

      {/* TOP TITLE STRIP */}
      <div className="relative z-10 w-full max-w-[920px] mx-auto pl-4 pr-[76px] sm:pl-6 sm:pr-[98px] lg:pl-6 lg:pr-[98px] pt-16 sm:pt-[70px] flex items-center justify-between">
        <div>
          <div className="text-[11px] font-bold text-[var(--brass-soft)] uppercase tracking-wider">
            Город · Цитадель Астреи
          </div>
          <p className="text-xs text-[var(--paper)] mt-0.5">
            Выбери здание, чтобы призвать героев, заточить артефакты или открыть лавку
          </p>
        </div>
      </div>

      {/* «ДЕНЬ РЕЖИМА ×2» ПЛАШКА */}
      <div className="relative z-10 w-full max-w-[920px] mx-auto px-3.5 sm:px-6 lg:px-6 -mt-1">
        <div className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-1.5 rounded-2xl bg-[var(--ink-700)]/90 border border-[var(--brass)]/45 backdrop-blur-md text-[11px] sm:text-xs text-[var(--brass-light)] shadow-lg">
          <Trophy className="w-3.5 h-3.5 text-[var(--brass-soft)] shrink-0" />
          <span className="font-bold">
            Сезон №{seasonInfo.number} · день {seasonInfo.day}/28 · ×2 сегодня: {DAILY_BONUS_LABELS[dailyBonusMode]}
          </span>
        </div>
      </div>

      {/* CENTERED CONTENT: RECOMMENDATION + AFK INCOME + 2/3-COL LANDMARK GRID */}
      <div className="relative z-10 flex-1 min-h-0 w-full max-w-[920px] mx-auto px-3.5 sm:px-6 lg:px-6 overflow-y-auto custom-scroll">
        <div className="min-h-full flex flex-col justify-center gap-2.5 py-2">
          {/* RECOMMENDED ACTION: for AFK a thin hint, since the card below has the same action */}
          {recommendation.kind === 'afk' ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-[var(--ink-600)]/80 border border-[var(--brass)]/30 backdrop-blur-md text-[11px] text-[var(--brass-light)]">
              <Gift className="w-3.5 h-3.5 text-[var(--brass-soft)] shrink-0" />
              <span className="min-w-0 leading-snug">
                <span className="font-bold">AFK-добыча ждёт</span> — забери в карточке ниже.
              </span>
            </div>
          ) : (
          <button
            type="button"
            onClick={() => {
              SFX.play('click');
              recommendation.onClick();
            }}
            className="min-w-[44px] w-full text-left rounded-2xl bg-[var(--ink-600)]/90 hover:bg-[var(--ink-400)] border border-[var(--brass)]/45 backdrop-blur-md px-3 py-2.5 sm:px-4 sm:py-3 flex items-center gap-3 shadow-xl active:scale-[0.99] transition-all min-h-[58px]"
          >
            <span
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0 border border-[var(--brass)]/28"
              style={{ backgroundColor: `${recommendation.accent}22`, color: recommendation.accent }}
            >
              <RecIcon className="w-5 h-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[10px] font-bold text-[var(--brass-soft)] uppercase tracking-wider">
                Рекомендуемое действие
              </span>
              <span className="block text-xs sm:text-sm font-bold text-[var(--paper)] leading-snug">
                {recommendation.title}
              </span>
              <span className="block text-[10px] sm:text-[11px] text-[var(--paper)] leading-snug">
                {recommendation.sub}
              </span>
            </span>
            <span className="shrink-0 inline-flex items-center gap-1 px-2.5 h-8 rounded-2xl bg-[var(--cinnabar-2)]/15 border border-[var(--brass)]/40 text-[11px] font-bold text-[var(--brass-light)] whitespace-nowrap">
              {recommendation.cta}
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </button>
          )}

          {/* COMPACT AFK INCOME CARD */}
          <button
            type="button"
            onClick={() => {
              SFX.play('click');
              onOpenModal({ type: 'supplies', tab: 'afk' });
            }}
            title="Открыть AFK-сундук"
            className="min-w-[44px] w-full text-left rounded-2xl bg-[var(--ink-600)]/88 hover:bg-[var(--ink-400)] border border-[var(--brass)]/24 backdrop-blur-md px-3 py-2.5 sm:px-4 flex flex-col gap-1.5 shadow-lg active:scale-[0.99] transition-all min-h-[64px]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-[var(--cinnabar-2)]/15 border border-[var(--brass)]/35 text-[var(--brass-soft)] flex items-center justify-center shrink-0">
                  <Gift className="w-4 h-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[11px] sm:text-xs font-bold text-[var(--paper)] leading-tight">
                    AFK-добыча
                  </span>
                  <span className="block text-[10px] sm:text-[11px] text-[var(--paper)] leading-tight tabular-nums">
                    +{formatCash(afkPerHour.gold)} зол./ч
                    {afkPerHour.dia > 0 ? ` · +${formatCash(afkPerHour.dia)} алм./ч` : ''}
                  </span>
                </span>
              </span>
              <span className="shrink-0 text-right leading-tight">
                <span className="block text-[11px] sm:text-xs font-extrabold text-[var(--brass-light)] tabular-nums whitespace-nowrap">
                  {formatCash(afk.gold)} зол.
                </span>
                <span className="block text-[10px] text-[var(--jade-7)] tabular-nums whitespace-nowrap">
                  {formatCash(afk.dia)} алм.
                </span>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[var(--cinnabar-2)] to-[var(--cinnabar-4)]"
                  style={{ width: `${afkPct}%` }}
                />
              </div>
              <span className="text-[10px] text-[var(--paper)] tabular-nums whitespace-nowrap">
                {afkAtCap ? 'Кап 12 ч ✓' : `${formatAfkDuration(afk.sec)} / 12 ч`}
              </span>
            </div>
          </button>

          {/* ЗДАНИЯ-ОБЪЕКТЫ НА СЦЕНЕ: клик по объекту открывает его */}
          <HubObjectMap
            objects={landmarks.map((lm) => ({
              key: lm.id,
              name: lm.name,
              sub: lm.sub,
              icon: lm.icon,
              accent: lm.accent,
              pos: CITY_POS[lm.id] || { mobile: [50, 50], desktop: [50, 50] },
              alert: Boolean(lm.dot),
              badgeCount: lm.badge,
              pill: lm.pill,
              pillTone: lm.pillTone,
              glow: Boolean(lm.dot) || lm.pillTone === 'ready',
              onClick: () => {
                SFX.play('click');
                lm.onClick();
              },
            }))}
            trailColor="#e9b45f"
          />
        </div>
      </div>

      {/* BOTTOM-LEFT QUIET ADVISOR WHISPER BOX (CHAT BOX POSITION) */}
      <div className="relative z-10 w-full max-w-[920px] mx-auto px-3.5 sm:px-6 lg:px-6 pb-3 sm:pb-4 flex items-end justify-between gap-3">
        <div className="w-full sm:max-w-[380px] rounded-2xl bg-[var(--ink-900)]/84 border border-[var(--brass)]/24 px-3 py-2 backdrop-blur-md shadow-lg">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                SFX.play('click');
                setPickerOpen((v) => !v);
              }}
              className="min-w-[44px] min-h-[44px] shrink-0 rounded-full ring-2 ring-[var(--cinnabar-2)]/75 hover:scale-105 transition-transform"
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
              className="min-w-[44px] min-h-[44px] min-w-0 flex-1 text-left"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--brass-soft)]">
                <MessageCircle className="w-3 h-3" />
                <span>{flagshipHero.name}</span>
                <span className="text-[var(--paper-2)] font-normal">· Советник</span>
              </div>
              <p className="text-xs text-[var(--paper)] leading-snug line-clamp-2">«{currentQuote}»</p>
            </button>
          </div>

          {pickerOpen && (
            <div className="mt-2 pt-2 border-t border-[var(--brass)]/22 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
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
                  className={`min-w-[44px] min-h-[44px] p-0.5 rounded-full shrink-0 ${
                    id === flagshipId ? 'ring-2 ring-[var(--cinnabar-2)]' : 'opacity-70 hover:opacity-100'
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
