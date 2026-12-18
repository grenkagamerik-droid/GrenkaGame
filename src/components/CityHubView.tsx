import React, { useMemo, useState } from 'react';
import {
  Award,
  Hammer,
  MessageCircle,
  ShoppingBag,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react';
import { ArtStore } from '../game/art';
import { SFX } from '../game/audio';
import {
  HERO_DB,
  HERO_GREETINGS,
  PLAYABLE_IDS,
  TRIALS,
  getActiveSquadIds,
  getClaimableAchievementCount,
  getFreeSummonRemainingMs,
  getResonanceLevel,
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
  posClass: string;
  onClick: () => void;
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

  const freeSummonReady = getFreeSummonRemainingMs(prog) === 0;
  const scrolls = prog.scrolls ?? 0;
  const claimableAch = getClaimableAchievementCount(prog);
  const medalsEarned = (prog.medals || [false, false, false]).filter(Boolean).length;
  const resonanceLevel = getResonanceLevel(prog);
  const resonanceOn = prog.resonanceEnabled !== false;
  const totalForged = Object.values(prog.itemTiers || {}).reduce((s, v) => s + (v || 0), 0);

  const landmarks = useMemo<CityLandmark[]>(
    () => [
      {
        id: 'summon',
        name: 'Храм Призыва',
        sub: freeSummonReady ? 'Бесплатный свиток!' : `Свитков: ${scrolls}`,
        icon: Sparkles,
        accent: '#c084fc',
        dot: freeSummonReady || scrolls > 0,
        posClass: 'md:left-[50%] md:top-[28%]',
        onClick: () => onGoScreen('summon'),
      },
      {
        id: 'market',
        name: 'Рынок Зари',
        sub: 'Осколки и свитки дня',
        icon: ShoppingBag,
        accent: '#f3ca72',
        posClass: 'md:left-[26%] md:top-[36%]',
        onClick: () => onOpenModal({ type: 'supplies', tab: 'shop' }),
      },
      {
        id: 'forge',
        name: 'Кузница Реликвий',
        sub: `Заточка артефактов (+${totalForged})`,
        icon: Hammer,
        accent: '#38bdf8',
        posClass: 'md:left-[67%] md:top-[38%]',
        onClick: () => onGoScreen('forge'),
      },
      {
        id: 'hall',
        name: 'Зал Славы',
        sub: claimableAch > 0 ? `Наград: ${claimableAch}` : 'Достижения и трофеи',
        icon: Award,
        accent: '#f59e0b',
        badge: claimableAch,
        posClass: 'md:left-[20%] md:top-[58%]',
        onClick: () => onOpenModal({ type: 'profile' }),
      },
      {
        id: 'sanctuary',
        name: 'Святилище',
        sub: `Резонанс Ур.${resonanceLevel} · ${resonanceOn ? 'ВКЛ' : 'ВЫКЛ'}`,
        icon: Zap,
        accent: '#34d399',
        posClass: 'md:left-[47%] md:top-[62%]',
        onClick: onToggleResonance,
      },
      {
        id: 'training',
        name: 'Полигон',
        sub: `Медали: ${medalsEarned}/${TRIALS.length}`,
        icon: Swords,
        accent: '#fb923c',
        posClass: 'md:left-[69%] md:top-[64%]',
        onClick: () => onOpenModal({ type: 'modes' }),
      },
    ],
    [
      freeSummonReady,
      scrolls,
      totalForged,
      claimableAch,
      resonanceLevel,
      resonanceOn,
      medalsEarned,
      onGoScreen,
      onOpenModal,
      onToggleResonance,
    ]
  );

  return (
    <section className="relative w-full h-full flex-1 flex flex-col justify-between overflow-hidden bg-[#07111a] animate-screen-in">
      {/* FULL-BLEED CITADEL CITY PANORAMA */}
      {cityBg ? (
        <img
          src={cityBg}
          alt="Город Цитадели Рассвета"
          referrerPolicy="no-referrer"
          className={`absolute inset-0 w-full h-full object-cover ${!prog.lite ? 'animate-drift' : ''}`}
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-[#193b52] via-[#0c2030] to-[#061018]" />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#06111c]/75 via-[#071724]/25 to-[#061019]/88" />

      {/* TOP TITLE STRIP */}
      <div className="relative z-10 w-full max-w-[1200px] mx-auto pl-4 pr-[58px] sm:pl-6 sm:pr-[82px] lg:px-8 pt-16 sm:pt-[70px] flex items-center justify-between">
        <div>
          <div className="text-[11px] font-bold text-[#f3ca72] uppercase tracking-wider">
            Город · Цитадель Рассвета
          </div>
          <p className="text-xs text-[#cde3f0] mt-0.5">
            Выбери здание, чтобы призвать героев, заточить артефакты или открыть лавку
          </p>
        </div>
      </div>

      {/* INTERACTIVE CITY LANDMARKS (ORGANIC ON DESKTOP, CLEAN 2-COL GRID ON PORTRAIT MOBILE) */}
      <div className="relative z-10 flex-1 w-full max-w-[1160px] mx-auto px-3.5 sm:pl-6 sm:pr-[82px] md:px-6 flex items-center justify-center">
        {/* Mobile Portrait Grid (< md) */}
        <div className="md:hidden grid grid-cols-2 gap-2.5 w-full my-auto py-3">
          {landmarks.map((lm) => {
            const Icon = lm.icon;
            return (
              <button
                key={lm.id}
                type="button"
                onClick={() => {
                  SFX.play('click');
                  lm.onClick();
                }}
                className="relative rounded-2xl bg-[#081928]/86 hover:bg-[#102b42] border border-white/15 backdrop-blur-md p-3 text-left flex items-center gap-2.5 shadow-xl active:scale-[0.98] transition-all"
              >
                <span
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/15"
                  style={{ backgroundColor: `${lm.accent}22`, color: lm.accent }}
                >
                  <Icon className="w-5 h-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold text-[#f6fbfe] leading-tight line-clamp-2">{lm.name}</div>
                  <div className="text-[10px] text-[#9ec0d4] leading-tight line-clamp-2 mt-0.5">{lm.sub}</div>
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

        {/* Desktop / Landscape Diegetic Building Nameplates (md+) */}
        <div className="hidden md:block relative w-full h-full min-h-[360px]">
          {landmarks.map((lm) => {
            const Icon = lm.icon;
            return (
              <button
                key={lm.id}
                type="button"
                onClick={() => {
                  SFX.play('click');
                  lm.onClick();
                }}
                className={`group absolute -translate-x-1/2 -translate-y-1/2 ${lm.posClass} flex flex-col items-center gap-1.5 transition-transform hover:scale-105 active:scale-95`}
              >
                <span
                  className="relative w-12 h-12 rounded-2xl bg-[#091c2d]/90 border-2 flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.55)] backdrop-blur-md group-hover:brightness-110 transition-all"
                  style={{ borderColor: `${lm.accent}aa`, color: lm.accent }}
                >
                  <Icon className="w-6 h-6" />
                  {(lm.dot || (lm.badge ?? 0) > 0) && (
                    <span className="absolute -top-2 -right-2 min-w-[20px] h-[20px] px-1 rounded-full bg-rose-600 border-2 border-[#fff2d6] text-white text-[10px] font-black flex items-center justify-center shadow">
                      {lm.badge && lm.badge > 0 ? lm.badge : '!'}
                    </span>
                  )}
                </span>

                {/* Classic MLA translucent horizontal nameplate */}
                <div className="px-4 py-1 rounded-lg bg-gradient-to-r from-[#071522]/40 via-[#081a2b]/92 to-[#071522]/40 border-y border-white/15 backdrop-blur-sm text-center shadow-lg">
                  <div className="font-display text-sm font-bold text-[#fff8ea] whitespace-nowrap drop-shadow">
                    {lm.name}
                  </div>
                  <div className="text-[11px] font-medium text-[#a9cce0] whitespace-nowrap">
                    {lm.sub}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* BOTTOM-LEFT QUIET ADVISOR WHISPER BOX (MLA CHAT BOX POSITION) */}
      <div className="relative z-10 w-full max-w-[1200px] mx-auto px-3.5 sm:px-6 lg:px-8 pb-3 sm:pb-4 flex items-end justify-between gap-3">
        <div className="w-full sm:max-w-[380px] rounded-xl bg-[#071421]/84 border border-white/12 px-3 py-2 backdrop-blur-md shadow-lg">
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
                <span className="text-[#88acc0] font-normal">· Советник</span>
              </div>
              <p className="text-xs text-[#dcecf5] leading-snug line-clamp-2">«{currentQuote}»</p>
            </button>
          </div>

          {pickerOpen && (
            <div className="mt-2 pt-2 border-t border-white/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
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
