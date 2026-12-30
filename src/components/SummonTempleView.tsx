import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Coins,
  Compass,
  Crown,
  Eye,
  Gem,
  Lock,
  ScrollText,
  Sparkles,
  Star,
} from 'lucide-react';
import { ArtStore } from '../game/art';
import { SFX } from '../game/audio';
import {
  FACTIONS,
  HERO_DB,
  HERO_GREETINGS,
  LEGEND_HERO_IDS,
  PLAYABLE_IDS,
  SACRED_PITY_MAX,
  SUMMON_PITY_MAX,
  getFreeSummonRemainingMs,
  getUnlockedHeroIds,
  isHeroUnlocked,
} from '../game/data';
import type {
  FactionId,
  GameProgress,
  PlayableHeroId,
  SummonBannerMode,
  SummonPullResult,
} from '../game/types';

interface SummonTempleViewProps {
  prog: GameProgress;
  fullPage?: boolean;
  onSelectWish: (heroId: PlayableHeroId) => void;
  onSelectFaction: (faction: FactionId) => void;
  onOpenHeroStudio?: (heroId: PlayableHeroId) => void;
  onTestHero?: (heroId: PlayableHeroId) => void;
  onExecuteSummon: (
    count: 1 | 5,
    mode: SummonBannerMode,
    useFree: boolean
  ) => SummonPullResult[] | null;
}

const FACTION_KEYS: FactionId[] = ['light', 'tech', 'nature', 'dark'];

const BANNER_INFO: Record<
  SummonBannerMode,
  { title: string; shortTitle: string; subtitle: string; oddsNote: string }
> = {
  ember: {
    title: 'Зов Пламени',
    shortTitle: 'Пламя',
    subtitle: `Все ${PLAYABLE_IDS.length} героев, включая SSR-легенд`,
    oddsNote: 'Шанс мгновенно открыть нового SSR-героя · каждые 10 призывов — Мифический гарант (+2★)',
  },
  faction: {
    title: 'Алтарь Стихий',
    shortTitle: 'Стихии',
    subtitle: '70% шанс героя выбранной фракции',
    oddsNote: 'Быстрый сбор фракционных синергий и звёзд для нужной стихии отряда',
  },
  wish: {
    title: 'Список желаний',
    shortTitle: 'Желание',
    subtitle: 'Повышенный шанс · 100% на 10-м гаранте',
    oddsNote: 'Выбери любого героя — на 10-м призыве придёт именно он (открытие или +2★)',
  },
  sacred: {
    title: 'Священная Клятва',
    shortTitle: 'Клятва UR',
    subtitle: 'Охота за Порядком (Эвира), Хаосом (Мальтеон) и SSR',
    oddsNote: '2× шанс UR/SSR-легенд · гарантированный герой Порядка/Хаоса каждые 8 призывов',
  },
};

export const SummonTempleView: React.FC<SummonTempleViewProps> = ({
  prog,
  fullPage = false,
  onSelectWish,
  onSelectFaction,
  onOpenHeroStudio,
  onTestHero,
  onExecuteSummon,
}) => {
  const [banner, setBanner] = useState<SummonBannerMode>('sacred');
  const [phase, setPhase] = useState<'idle' | 'charging' | 'reveal'>('idle');
  const [pulls, setPulls] = useState<SummonPullResult[]>([]);
  const [revealed, setRevealed] = useState<boolean[]>([]);
  const [nowTick, setNowTick] = useState(0);
  const summonTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(
    () => () => {
      if (summonTimerRef.current !== null) {
        window.clearTimeout(summonTimerRef.current);
        summonTimerRef.current = null;
      }
    },
    []
  );

  void nowTick;
  const freeMs = getFreeSummonRemainingMs(prog);
  const freeReady = freeMs === 0;
  const freeSec = Math.ceil(freeMs / 1000);
  const freeTimerLabel = `${String(Math.floor(freeSec / 60)).padStart(2, '0')}:${String(
    freeSec % 60
  ).padStart(2, '0')}`;

  const isSacred = banner === 'sacred';
  const pity = isSacred ? prog.sacredPity ?? 0 : prog.summonPity ?? 0;
  const pityMax = isSacred ? SACRED_PITY_MAX : SUMMON_PITY_MAX;
  const pityLeft = Math.max(1, pityMax - pity);
  const wishHeroId: PlayableHeroId = prog.summonWish || 'aevira';
  const targetFaction: FactionId = prog.summonFaction || 'light';
  const scrolls = prog.scrolls ?? 0;
  const unlockedCount = getUnlockedHeroIds(prog).length;

  const cost1Dia = isSacred ? 400 : 300;
  const cost5Dia = isSacred ? 1800 : 1350;
  const canPull1 = scrolls >= 1 || prog.diamonds >= cost1Dia;
  const canPull5 = scrolls >= 5 || prog.diamonds >= cost5Dia;

  const startSummonCeremony = (count: 1 | 5, useFree: boolean) => {
    const results = onExecuteSummon(count, banner, useFree);
    if (!results) return;

    setPulls(results);
    setRevealed(results.map(() => false));

    if (prog.lite) {
      setPhase('reveal');
      if (results.length === 1) setRevealed([true]);
      return;
    }

    SFX.play('ult');
    setPhase('charging');
    if (summonTimerRef.current !== null) window.clearTimeout(summonTimerRef.current);
    summonTimerRef.current = window.setTimeout(() => {
      summonTimerRef.current = null;
      setPhase('reveal');
      if (results.length === 1) {
        setRevealed([true]);
        SFX.play(results[0].isNewUnlock || results[0].rarity !== 'standard' ? 'victory' : 'click');
      }
    }, 540);
  };

  const revealCard = (index: number) => {
    if (revealed[index]) return;
    const item = pulls[index];
    SFX.play(item.isNewUnlock || item.rarity !== 'standard' ? 'victory' : 'click');
    setRevealed((prev) => prev.map((v, i) => (i === index ? true : v)));
  };

  const revealAllCards = () => {
    const hasSpecial = pulls.some((p) => p.isNewUnlock || p.rarity !== 'standard');
    SFX.play(hasSpecial ? 'victory' : 'click');
    setRevealed(pulls.map(() => true));
  };

  const allRevealed = pulls.length > 0 && revealed.every(Boolean);
  const hasHighRarity = pulls.some((p) => p.isNewUnlock || p.rarity === 'mythic' || p.rarity === 'radiant');
  const featuredHero =
    (pulls.length === 1 && revealed[0] ? pulls[0] : null) ||
    pulls.find((p, i) => revealed[i] && p.isNewUnlock) ||
    pulls.find((p, i) => revealed[i] && p.rarity !== 'standard') ||
    null;

  return (
    <div
      className={
        fullPage
          ? 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start animate-screen-in'
          : 'space-y-4 animate-screen-in'
      }
    >
      {/* 1. Four Altar Tabs (Side Panel on Full Page, Segmented Row in Modal) */}
      <div className={fullPage ? 'lg:col-span-4 space-y-3' : 'grid grid-cols-4 gap-1.5'}>
        {fullPage && (
          <div className="surface-panel rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-[var(--brass)]/22">
              <h1 className="font-display text-2xl font-bold text-[var(--paper)]">Храм Призыва</h1>
              <span className="text-xs font-semibold text-[var(--brass-soft)] tabular-nums">
                {unlockedCount} / {PLAYABLE_IDS.length}
              </span>
            </div>

            {/* Мобильный переключатель 4 алтарей — одна строка (как в модалке призыва) */}
            <div className="grid grid-cols-4 gap-1.5 lg:hidden">
              {(['sacred', 'wish', 'ember', 'faction'] as const).map((m) => {
                const active = banner === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      SFX.play('click');
                      setBanner(m);
                    }}
                    className={`min-w-[44px] min-h-[48px] px-1.5 py-1.5 rounded-2xl text-[11px] leading-tight font-semibold text-center border transition-colors ${
                      active
                        ? 'bg-gradient-to-b from-[var(--ink-400)] to-[var(--ink-500)] text-[var(--paper)] border-[var(--brass)]/80'
                        : 'bg-white/[0.04] text-[var(--paper-2)] border-[var(--brass)]/22 hover:text-white'
                    }`}
                  >
                    {BANNER_INFO[m].title}
                  </button>
                );
              })}
            </div>

            <div className="hidden lg:block space-y-2">
              {(['sacred', 'wish', 'ember', 'faction'] as const).map((m) => {
                const active = banner === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      SFX.play('click');
                      setBanner(m);
                    }}
                    className={`min-w-[44px] min-h-[44px] w-full p-3.5 rounded-2xl text-left border transition-colors ${
                      active
                        ? m === 'sacred'
                          ? 'bg-gradient-to-r from-[var(--ink-500)] to-[var(--ink-500)] text-[var(--paper)] border-[var(--brass)]/80'
                          : 'bg-[var(--ink-400)] text-[var(--paper)] border-[var(--brass)]/70'
                        : 'bg-white/[0.03] text-[var(--paper)] border-[var(--brass)]/20 hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="text-sm font-bold">{BANNER_INFO[m].title}</div>
                    <div className={`text-xs mt-0.5 ${active ? 'text-[var(--paper)]' : 'text-[var(--paper-2)]'}`}>
                      {BANNER_INFO[m].subtitle}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-[var(--brass)]/22 flex items-center justify-between text-xs sm:text-sm font-semibold text-[var(--paper)] tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <ScrollText className="w-4 h-4 text-[var(--brass-soft)]" /> Свитки: {scrolls}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Gem className="w-4 h-4 text-[var(--jade-pale)]" /> {prog.diamonds.toLocaleString('ru-RU')}
              </span>
            </div>
          </div>
        )}

        {!fullPage &&
          (['sacred', 'wish', 'ember', 'faction'] as const).map((m) => {
            const active = banner === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  SFX.play('click');
                  setBanner(m);
                }}
                className={`min-w-[44px] min-h-[45px] px-2 rounded-2xl text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-[var(--ink-400)] text-[var(--paper)] border-[var(--brass)]/75'
                    : 'bg-white/[0.04] text-[var(--paper-2)] border-[var(--brass)]/22 hover:text-white'
                }`}
              >
                {BANNER_INFO[m].shortTitle}
              </button>
            );
          })}
      </div>

      {/* 2. Atmospheric Temple Stage + Summon Buttons */}
      <div className={fullPage ? 'lg:col-span-8 space-y-4' : 'space-y-4'}>
        <div
          className={`relative rounded-2xl border p-5 sm:p-6 text-white overflow-hidden transition-colors shadow-xl ${
            isSacred
              ? 'bg-gradient-to-b from-[var(--ink-800)] via-[var(--ink-700)] to-[var(--ink-900)] border-[var(--brass)]/60'
              : 'bg-gradient-to-b from-[var(--ink-700)] via-[var(--ink-500)] to-[var(--ink-900)] border-white/14'
          }`}
        >
          {/* Top Altar Header + Pity bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--brass)]/22">
            <div>
              <div className="font-display text-2xl font-bold text-[var(--paper)] leading-tight">
                {BANNER_INFO[banner].title}
              </div>
              <div className="text-xs sm:text-sm text-[var(--paper-2)] mt-0.5">
                {BANNER_INFO[banner].subtitle}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs font-semibold text-[var(--brass-soft)] tabular-nums flex items-center justify-end gap-1.5">
                <Crown className="w-4 h-4" />
                {isSacred ? `Гарант UR/SSR через ${pityLeft}` : `До Мифика: ${pityLeft}`}
              </div>
              <div className="w-36 h-1.5 rounded-full bg-white/10 mt-1.5 overflow-hidden ml-auto">
                <div
                  className="h-full bg-gradient-to-r from-[var(--cinnabar-2)] to-[var(--cinnabar-4)] transition-[width] duration-300"
                  style={{ width: `${(pity / pityMax) * 100}%` }}
                />
              </div>
            </div>
          </div>

          {/* Sacred Oath Featured Legend Strip */}
          {banner === 'sacred' && (
            <div className="mt-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-[var(--paper)]">
                <span>Легенды алтаря (Порядок, Хаос и редкие SSR)</span>
                <span className="font-semibold text-[var(--brass-soft)] tabular-nums">
                  Открыто {unlockedCount}/{PLAYABLE_IDS.length}
                </span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {LEGEND_HERO_IDS.map((id) => {
                  const unlocked = isHeroUnlocked(prog, id);
                  const h = HERO_DB[id];
                  const shards = prog.owned[id]?.shards ?? 0;
                  const req = h.unlockShards ?? 30;
                  return (
                    <div
                      key={id}
                      className={`p-2 rounded-2xl border flex flex-col items-center text-center ${
                        h.tier === 'UR'
                          ? 'bg-[var(--ink-600)]/80 border-[var(--brass)]/55'
                          : 'bg-white/[0.04] border-[var(--brass)]/22'
                      }`}
                    >
                      <div className="relative">
                        <img
                          src={ArtStore.getPortraitSrc(id)}
                          alt={h.name}
                          referrerPolicy="no-referrer"
                          className={`w-11 h-11 rounded-full object-cover object-top border-2 ${
                            h.tier === 'UR' ? 'border-[var(--brass)]' : 'border-[var(--jade-8)]'
                          } ${unlocked ? '' : 'opacity-80'}`}
                        />
                        {!unlocked && (
                          <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[var(--ink-900)] border border-[var(--brass)] flex items-center justify-center">
                            <Lock className="w-2.5 h-2.5 text-[var(--brass-light)]" />
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-white max-w-full leading-tight break-words mt-1.5">
                        {h.name}
                      </div>
                      <div className="text-[11px] font-semibold text-[var(--brass-soft)] tabular-nums">
                        {unlocked ? `★${prog.owned[id].stars}` : `${shards}/${req}`}
                      </div>
                      {onTestHero && (
                        <button
                          type="button"
                          onClick={() => {
                            SFX.play('click');
                            onTestHero(id);
                          }}
                          className="min-w-[44px] mt-1.5 min-h-[44px] w-full py-1 rounded-xl bg-white/10 hover:bg-[var(--cinnabar-2)] hover:text-[var(--ink-maroon)] text-[11px] font-bold text-[var(--paper)] transition-colors"
                          title={`Испытать ${h.name} в пробном бою`}
                        >
                          Тест
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Faction Selector */}
          {banner === 'faction' && (
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
              {FACTION_KEYS.map((f) => {
                const active = targetFaction === f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => {
                      SFX.play('click');
                      onSelectFaction(f);
                    }}
                    className={`min-w-[44px] min-h-[44px] p-2.5 rounded-2xl text-left border transition-colors ${
                      active
                        ? 'bg-[var(--cinnabar-2)] text-[var(--ink-maroon)] border-[var(--brass)]'
                        : 'bg-white/[0.04] text-[var(--paper)] border-[var(--brass)]/22 hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="text-xs font-bold">{FACTIONS[f].name}</div>
                    <div className={`text-[11px] mt-0.5 ${active ? 'text-[var(--ink-maroon)]' : 'text-[var(--paper-2)]'}`}>
                      {FACTIONS[f].bonus}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Wish List Selector */}
          {banner === 'wish' && (
            <div className="mt-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--paper)]">
                <span>Избранный герой (100% на 10-м гаранте)</span>
                <div className="flex items-center gap-2.5">
                  <span className="font-semibold text-[var(--brass-soft)]">
                    {HERO_DB[wishHeroId].name} ·{' '}
                    {isHeroUnlocked(prog, wishHeroId) ? `★${prog.owned[wishHeroId].stars}` : 'Не открыт'}
                  </span>
                  {onTestHero && (
                    <button
                      type="button"
                      onClick={() => {
                        SFX.play('click');
                        onTestHero(wishHeroId);
                      }}
                      className="min-w-[44px] min-h-[44px] px-2.5 py-1 rounded-xl btn-gold text-xs font-bold"
                    >
                      Тест в бою
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                {PLAYABLE_IDS.map((id) => {
                  const active = id === wishHeroId;
                  const unlocked = isHeroUnlocked(prog, id);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        SFX.play('click');
                        onSelectWish(id);
                      }}
                      title={HERO_DB[id].name}
                      className={`min-w-[44px] min-h-[44px] p-1.5 rounded-2xl flex flex-col items-center border transition-colors ${
                        active
                          ? 'bg-[var(--ink-300)] border-[var(--brass)]'
                          : 'bg-white/[0.03] border-[var(--brass)]/20 hover:bg-white/[0.08]'
                      }`}
                    >
                      <div className="relative">
                        <img
                          src={ArtStore.getPortraitSrc(id)}
                          alt={HERO_DB[id].name}
                          referrerPolicy="no-referrer"
                          className={`w-9 h-9 rounded-full object-cover object-top border border-[var(--brass-5)]/70 ${
                            unlocked ? '' : 'opacity-70'
                          }`}
                        />
                        {!unlocked && (
                          <Lock className="w-3 h-3 text-[var(--brass-soft)] absolute -bottom-0.5 -right-0.5 bg-[var(--ink-800)] rounded-full p-0.5" />
                        )}
                      </div>
                      <span className="text-[10px] font-semibold text-[var(--paper)] max-w-full leading-tight break-words mt-1">
                        {HERO_DB[id].name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Ceremony Stage */}
          <div className="mt-5 min-h-[180px] flex flex-col items-center justify-center">
            {phase === 'idle' && (
              <div className="text-center space-y-3 py-3">
                <div className="relative mx-auto w-24 h-24 rounded-full border-2 border-[var(--brass)]/80 bg-[var(--ink-800)] flex items-center justify-center shadow-[0_0_32px_rgba(232,188,92,0.28)]">
                  {banner === 'wish' ? (
                    <img
                      src={ArtStore.getPortraitSrc(wishHeroId)}
                      alt={HERO_DB[wishHeroId].name}
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 rounded-full object-cover object-top"
                    />
                  ) : banner === 'sacred' ? (
                    <img
                      src={ArtStore.getPortraitSrc('aevira')}
                      alt="Эвира"
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 rounded-full object-cover object-top"
                    />
                  ) : (
                    <Compass className="w-10 h-10 text-[var(--brass-soft)]" />
                  )}
                </div>
                <p className="text-xs sm:text-sm text-[var(--paper)] max-w-[440px] leading-relaxed">
                  {BANNER_INFO[banner].oddsNote}
                </p>
                <div className="flex items-center justify-center gap-4 text-xs font-semibold text-[var(--paper-2)] tabular-nums">
                  <span>Свитков: {scrolls}</span>
                  <span className="text-white/25">·</span>
                  <span>Всего призывов: {prog.totalSummons ?? 0}</span>
                </div>
              </div>
            )}

            {phase === 'charging' && (
              <div className="flex flex-col items-center justify-center py-6 gap-3">
                <div
                  className={`w-20 h-20 rounded-full border-4 flex items-center justify-center animate-summon-charge ${
                    hasHighRarity
                      ? 'border-[var(--brass)] bg-[var(--cinnabar-4)]/25 shadow-[0_0_40px_rgba(255,211,92,0.9)]'
                      : 'border-[var(--jade-8)] bg-[var(--jade-soft)]/20 shadow-[0_0_28px_rgba(103,216,247,0.65)]'
                  }`}
                >
                  <Sparkles className="w-9 h-9 text-white" />
                </div>
                <div className="font-display text-lg font-bold text-[var(--brass-light)]">
                  {hasHighRarity ? 'Сияние легендарной печати!' : 'Призыв героя из Астреи...'}
                </div>
              </div>
            )}

            {phase === 'reveal' && (
              <div className="w-full space-y-3.5">
                {!allRevealed && pulls.length > 1 && (
                  <div className="flex items-center justify-between text-xs sm:text-sm">
                    <span className="text-[var(--paper)]">Нажми на печати, чтобы открыть героев</span>
                    <button
                      type="button"
                      onClick={revealAllCards}
                      className="min-w-[44px] min-h-[44px] px-3.5 py-1.5 rounded-2xl btn-gold text-xs font-bold flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" /> Открыть все
                    </button>
                  </div>
                )}

                <div
                  className={`grid gap-2.5 ${
                    pulls.length === 1 ? 'grid-cols-1 max-w-[230px] mx-auto' : 'grid-cols-2 sm:grid-cols-5'
                  }`}
                >
                  {pulls.map((item, idx) => {
                    const isOpen = revealed[idx];
                    const hero = HERO_DB[item.id];
                    const isUR = item.tier === 'UR';
                    const isMythic = item.rarity === 'mythic' || item.isNewUnlock;
                    const isRadiant = item.rarity === 'radiant' || item.tier === 'SSR';

                    if (!isOpen) {
                      return (
                        <button
                          key={`${item.id}-${idx}`}
                          type="button"
                          onClick={() => revealCard(idx)}
                          className={`min-w-[44px] min-h-[136px] p-2.5 rounded-2xl border-2 flex flex-col items-center justify-center gap-2 transition-transform hover:-translate-y-1 active:scale-95 ${
                            isUR || isMythic
                              ? 'bg-gradient-to-b from-[var(--cinnabar-7)] to-[var(--ink-coal)] border-[var(--brass)] shadow-[0_0_20px_rgba(255,218,107,0.65)]'
                              : isRadiant
                                ? 'bg-gradient-to-b from-[var(--ink-500)] to-[var(--ink-800)] border-[var(--paper-2)]'
                                : 'bg-gradient-to-b from-[var(--ink-400)] to-[var(--ink-800)] border-[var(--jade-8)]/70'
                          }`}
                        >
                          <Sparkles
                            className={`w-6 h-6 ${
                              isUR || isMythic
                                ? 'text-[var(--brass-light)]'
                                : isRadiant
                                  ? 'text-[var(--paper)]'
                                  : 'text-[var(--jade-pale)]'
                            }`}
                          />
                          <span className="text-xs font-bold text-[var(--paper)]">
                            {item.isNewUnlock ? 'Новый!' : isUR ? 'UR!' : isMythic ? 'Мифик!' : isRadiant ? 'SSR' : 'Открыть'}
                          </span>
                        </button>
                      );
                    }

                    return (
                      <div
                        key={`${item.id}-${idx}`}
                        className={`p-2.5 rounded-2xl border-2 flex flex-col items-center text-center animate-card-reveal ${
                          isUR
                            ? 'bg-gradient-to-b from-[var(--ink-400)] to-[var(--ink-800)] border-[var(--brass)]'
                            : isMythic
                              ? 'bg-gradient-to-b from-[var(--ink-ember)] to-[var(--ink-coal)] border-[var(--brass)]'
                              : isRadiant
                                ? 'bg-gradient-to-b from-[var(--ink-600)] to-[var(--ink-900)] border-[var(--paper-2)]'
                                : 'bg-[var(--ink-500)] border-[var(--brass)]/32'
                        }`}
                      >
                        <div className="text-[10px] font-bold mb-1.5 text-[var(--brass-soft)]">
                          {item.isNewUnlock ? 'Новый герой' : `${item.tier} · ${FACTIONS[hero.faction].name}`}
                        </div>
                        <img
                          src={ArtStore.getPortraitSrc(item.id)}
                          alt={hero.name}
                          referrerPolicy="no-referrer"
                          className="w-14 h-14 rounded-full object-cover object-top border-2 border-[var(--brass)]"
                        />
                        <div className="text-xs font-bold text-white truncate max-w-full mt-1.5">
                          {hero.name}
                        </div>
                        {item.isNewUnlock ? (
                          <div className="text-xs font-bold text-[var(--jade-3)] mt-0.5">
                            Открыт · ★{item.starsAfter}
                          </div>
                        ) : item.shardsGained > 0 ? (
                          <div className="text-xs font-bold text-[var(--jade-3)] tabular-nums mt-0.5">
                            +{item.shardsGained} оск.
                          </div>
                        ) : (
                          <div className="text-xs font-bold text-[var(--brass-light)] tabular-nums flex items-center gap-0.5 mt-0.5">
                            <Star className="w-3 h-3 fill-[var(--brass-light)]" />
                            {item.starsGained > 0 ? `+${item.starsGained} (★${item.starsAfter})` : 'МАКС'}
                          </div>
                        )}
                        {item.bonusGold > 0 && (
                          <div className="text-[11px] font-semibold text-[var(--jade-3)] tabular-nums mt-0.5 flex items-center gap-0.5">
                            <Coins className="w-3 h-3" /> +{item.bonusGold}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {featuredHero && (
                  <div className="rounded-2xl bg-white/[0.05] border border-[var(--brass)]/22 px-4 py-2.5 text-xs sm:text-sm text-[var(--paper)] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="font-bold text-[var(--brass-soft)]">{HERO_DB[featuredHero.id].name}:</span>{' '}
                      «{HERO_GREETINGS[featuredHero.id][0]}»
                    </div>
                    {onOpenHeroStudio && isHeroUnlocked(prog, featuredHero.id) && (
                      <button
                        type="button"
                        onClick={() => onOpenHeroStudio(featuredHero.id)}
                        className="min-w-[44px] min-h-[44px] px-3 py-1.5 rounded-xl btn-gold text-xs font-bold shrink-0 inline-flex items-center gap-1"
                      >
                        К герою <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 3. Summon Action Buttons — на мобиле закреплены у нижнего края скролла */}
        <div className="sticky bottom-0 z-30 -mx-1 px-1 pt-3 pb-2 bg-gradient-to-t from-[var(--ink-900)] via-[var(--ink-900)]/95 to-transparent sm:static sm:p-0 sm:bg-none">
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <button
              type="button"
              disabled={!freeReady || phase === 'charging'}
              onClick={() => startSummonCeremony(1, true)}
              className={`min-w-[44px] min-h-[56px] px-1.5 sm:px-4 rounded-2xl flex flex-col items-center justify-center ${
                freeReady
                  ? 'btn-emerald'
                  : 'bg-white/[0.04] border border-[var(--brass)]/22 text-[var(--muted)] cursor-not-allowed'
              }`}
            >
              <span className="text-[13px] sm:text-sm font-bold leading-tight text-center">
                {freeReady ? 'Бесплатный' : 'Копится сила'}
              </span>
              <span className="text-[11px] sm:text-xs tabular-nums opacity-90 leading-tight text-center">
                {freeReady ? '0 алм.' : `Через ${freeTimerLabel}`}
              </span>
            </button>

            <button
              type="button"
              disabled={phase === 'charging' || !canPull1}
              onClick={() => startSummonCeremony(1, false)}
              className="min-w-[44px] min-h-[56px] px-1.5 sm:px-4 rounded-2xl btn-teal disabled:opacity-40 flex flex-col items-center justify-center"
            >
              <span className="text-[13px] sm:text-sm font-bold leading-tight text-center">Призыв ×1</span>
              <span className="text-[11px] sm:text-xs text-[var(--jade-pale)] tabular-nums inline-flex items-center gap-1 leading-tight">
                {scrolls >= 1 ? (
                  <>
                    <ScrollText className="w-3.5 h-3.5 text-[var(--brass-soft)]" /> 1 свиток
                  </>
                ) : (
                  <>
                    <Gem className="w-3.5 h-3.5" /> {cost1Dia} алм.
                  </>
                )}
              </span>
            </button>

            <button
              type="button"
              disabled={phase === 'charging' || !canPull5}
              onClick={() => startSummonCeremony(5, false)}
              className="min-w-[44px] min-h-[56px] px-1.5 sm:px-4 rounded-2xl btn-gold disabled:opacity-40 flex flex-col items-center justify-center"
            >
              <span className="text-[13px] sm:text-sm font-extrabold leading-tight text-center">Призыв ×5</span>
              <span className="text-[11px] sm:text-xs font-bold tabular-nums inline-flex items-center gap-1 leading-tight">
                {scrolls >= 5 ? (
                  <>
                    <ScrollText className="w-3.5 h-3.5" /> −10% · 5 св.
                  </>
                ) : (
                  <>
                    <Gem className="w-3.5 h-3.5" /> −10% · {cost5Dia.toLocaleString('ru-RU')}
                  </>
                )}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
