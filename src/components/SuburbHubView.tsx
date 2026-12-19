import React, { useMemo } from 'react';
import {
  Castle,
  Compass,
  Flame,
  Shield,
  Sparkles,
  Swords,
} from 'lucide-react';
import { ArtStore } from '../game/art';
import { SFX } from '../game/audio';
import {
  FACTION_TOWER_MAX_FLOOR,
  LABYRINTH_MAX_ROOMS,
  STANDARD_FACTIONS,
  TOWER_MAX_FLOOR,
  WORLD_BOSS_TIERS,
  createDefaultLabyrinthRun,
  getDailyBlessing,
  getFactionTowerFloor,
} from '../game/data';
import type { GameProgress } from '../game/types';
import type { ChallengesTab } from './ArenaLeagueView';

interface SuburbHubViewProps {
  prog: GameProgress;
  artVersion: number;
  onEnterMode: (tab: ChallengesTab) => void;
}

interface SuburbLandmark {
  tab: ChallengesTab;
  name: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
  dot?: boolean;
  posClass: string;
}

export const SuburbHubView: React.FC<SuburbHubViewProps> = ({
  prog,
  artVersion,
  onEnterMode,
}) => {
  void artVersion;

  const suburbBg = ArtStore.bundle.scenes[2] || ArtStore.bundle.scenes[1] || ArtStore.bundle.scenes[3];
  const dailyBlessing = getDailyBlessing();
  const lab = prog.labyrinth || createDefaultLabyrinthRun();
  const hasLabRelic = lab.pendingChoices.length > 0;
  const towerFloor = Math.min(TOWER_MAX_FLOOR, Math.max(1, prog.towerFloor ?? 1));
  const bossBest = prog.worldBossBest ?? 0;
  const bossClaimed = prog.worldBossClaimedTier ?? 0;
  const hasBossChest = WORLD_BOSS_TIERS.some((t) => bossBest >= t.threshold && bossClaimed < t.tier);
  const factionTotalFloors = STANDARD_FACTIONS.reduce(
    (s, f) => s + Math.min(FACTION_TOWER_MAX_FLOOR, Math.max(0, getFactionTowerFloor(prog, f) - 1)),
    0
  );

  const landmarks = useMemo<SuburbLandmark[]>(
    () => [
      {
        tab: 'tower',
        name: 'Башня Зари',
        sub: `Ярус ${towerFloor} / ${TOWER_MAX_FLOOR}`,
        icon: Castle,
        accent: '#f3ca72',
        posClass: 'md:left-[47%] md:top-[29%]',
      },
      {
        tab: 'faction',
        name: 'Башни фракций',
        sub: `4 шпиля · Пройдено ${factionTotalFloors}/${FACTION_TOWER_MAX_FLOOR * 4}`,
        icon: Shield,
        accent: '#38bdf8',
        posClass: 'md:left-[23%] md:top-[44%]',
      },
      {
        tab: 'labyrinth',
        name: 'Лабиринт Зари',
        sub: lab.completed
          ? 'Забег пройден!'
          : hasLabRelic
            ? 'Выбери реликвию!'
            : `Зал ${lab.room}/${LABYRINTH_MAX_ROOMS} · Реликвий: ${lab.relics.length}`,
        icon: Compass,
        accent: '#34d399',
        dot: hasLabRelic,
        posClass: 'md:left-[46%] md:top-[58%]',
      },
      {
        tab: 'boss',
        name: 'Мировой Лорд',
        sub:
          bossBest > 0
            ? `Рекорд: ${bossBest.toLocaleString('ru-RU')}`
            : 'Испытание на урон · 45 с',
        icon: Flame,
        accent: '#fb7185',
        dot: hasBossChest,
        posClass: 'md:left-[68%] md:top-[61%]',
      },
      {
        tab: 'league',
        name: 'Арена · Лига ИИ',
        sub: 'Дуэли, Кубок и Вызов недели',
        icon: Swords,
        accent: '#c084fc',
        posClass: 'md:left-[67%] md:top-[33%]',
      },
    ],
    [towerFloor, factionTotalFloors, lab, hasLabRelic, bossBest, hasBossChest]
  );

  return (
    <section className="relative w-full h-full flex-1 flex flex-col justify-between overflow-hidden bg-[#1e0832] animate-screen-in">
      {/* FULL-BLEED FLOATING PEAKS PANORAMA */}
      {suburbBg ? (
        <img
          src={suburbBg}
          alt="Пригород — Испытания"
          referrerPolicy="no-referrer"
          className={`absolute inset-0 w-full h-full object-cover ${!prog.lite ? 'animate-drift' : ''}`}
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-[#2d2757] via-[#1e183c] to-[#1f0934]" />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#1f0934]/75 via-[#1a1337]/30 to-[#1f0934]/90" />

      {/* TOP TITLE STRIP */}
      <div className="relative z-10 w-full max-w-[1200px] mx-auto pl-4 pr-[58px] sm:pl-6 sm:pr-[82px] lg:px-8 pt-16 sm:pt-[70px] flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-bold text-[#7dd3fc] uppercase tracking-wider">
            Пригород · Земли Испытаний
          </div>
          <p className="text-xs text-[#e3e7fa] mt-0.5">
            Штурмуй шпили, Лабиринт, Мирового Лорда и Арену ради свитков и осколков
          </p>
        </div>
      </div>

      {/* INTERACTIVE SUBURB LANDMARKS */}
      <div className="relative z-10 flex-1 w-full max-w-[1160px] mx-auto px-3.5 sm:pl-6 sm:pr-[82px] md:px-6 flex items-center justify-center">
        {/* Mobile Portrait Layout (< md) */}
        <div className="md:hidden grid grid-cols-1 gap-2.5 w-full max-w-[420px] my-auto py-3">
          {landmarks.map((lm) => {
            const Icon = lm.icon;
            return (
              <button
                key={lm.tab}
                type="button"
                onClick={() => {
                  SFX.play('click');
                  onEnterMode(lm.tab);
                }}
                className="relative rounded-2xl bg-[#1b1637]/88 hover:bg-[#232850] border border-[#b08aff]/28 backdrop-blur-md px-4 py-3 text-left flex items-center gap-3.5 shadow-xl active:scale-[0.98] transition-all"
              >
                <span
                  className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border border-[#b08aff]/28"
                  style={{ backgroundColor: `${lm.accent}24`, color: lm.accent }}
                >
                  <Icon className="w-5 h-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-base font-bold text-[#f6fbfe] leading-tight">
                    {lm.name}
                  </div>
                  <div className="text-xs text-[#cfbaf4] truncate mt-0.5">{lm.sub}</div>
                </div>
                {lm.dot && (
                  <span className="w-5 h-5 rounded-full bg-rose-600 border border-[#fff2d6] text-white text-[10px] font-black flex items-center justify-center shadow shrink-0">
                    !
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Desktop / Landscape Floating Island Plaques (md+) */}
        <div className="hidden md:block relative w-full h-full min-h-[360px]">
          {landmarks.map((lm) => {
            const Icon = lm.icon;
            return (
              <button
                key={lm.tab}
                type="button"
                onClick={() => {
                  SFX.play('click');
                  onEnterMode(lm.tab);
                }}
                className={`group absolute -translate-x-1/2 -translate-y-1/2 ${lm.posClass} flex flex-col items-center gap-1.5 transition-transform hover:scale-105 active:scale-95`}
              >
                <span
                  className="relative w-12 h-12 rounded-2xl bg-[#1b183c]/90 border-2 flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.55)] backdrop-blur-md"
                  style={{ borderColor: `${lm.accent}aa`, color: lm.accent }}
                >
                  <Icon className="w-6 h-6" />
                  {lm.dot && (
                    <span className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-rose-600 border-2 border-[#fff2d6] text-white text-[10px] font-black flex items-center justify-center shadow">
                      !
                    </span>
                  )}
                </span>

                <div className="px-4 py-1 rounded-xl bg-gradient-to-r from-[#240d3e]/40 via-[#1a1839]/92 to-[#240d3e]/40 border-y border-[#b08aff]/28 backdrop-blur-sm text-center shadow-lg">
                  <div className="font-display text-sm font-bold text-[#fff8ea] whitespace-nowrap drop-shadow">
                    {lm.name}
                  </div>
                  <div className="text-[11px] font-medium text-[#bfd0ea] whitespace-nowrap">
                    {lm.sub}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* BOTTOM DAILY BLESSING BANNER */}
      <div className="relative z-10 w-full max-w-[1200px] mx-auto px-3.5 sm:px-6 lg:px-8 pb-3 sm:pb-4 flex justify-center sm:justify-start">
        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[#191332]/86 border border-[#f3ca72]/35 backdrop-blur-md text-xs text-[#ffe8b0] shadow-lg">
          <Sparkles className="w-4 h-4 text-[#f3ca72] shrink-0" />
          <span>
            <strong>Благословение дня · {dailyBlessing.name} (+ Люнокс, гибриды):</strong>{' '}
            <span className="text-[#e3e7fa]">{dailyBlessing.bonusText}</span>
          </span>
        </div>
      </div>
    </section>
  );
};
