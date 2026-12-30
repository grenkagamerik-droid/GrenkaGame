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
  getDailyBonusMode,
  getFactionTowerFloor,
  getSeasonInfo,
  DAILY_BONUS_LABELS,
} from '../game/data';
import type { GameProgress } from '../game/types';
import type { ChallengesTab } from './ArenaLeagueView';
import { HubObjectMap, type HubObjectDef } from './HubObjectMap';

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

/** Позиции объектов-достопримечательностей в % сцены: [мобиле, sm+]. */
const SUBURB_POS: Record<ChallengesTab, { mobile: [number, number]; desktop: [number, number] }> = {
  tower: { mobile: [26, 15], desktop: [22, 24] },
  league: { mobile: [74, 15], desktop: [74, 24] },
  faction: { mobile: [18, 45], desktop: [12, 60] },
  labyrinth: { mobile: [52, 45], desktop: [46, 50] },
  boss: { mobile: [78, 72], desktop: [80, 64] },
};

export const SuburbHubView: React.FC<SuburbHubViewProps> = ({
  prog,
  artVersion,
  onEnterMode,
}) => {
  void artVersion;

  const suburbBg = ArtStore.bundle.scenes[2] || ArtStore.bundle.scenes[1] || ArtStore.bundle.scenes[3];
  const dailyBlessing = getDailyBlessing();
  const dailyBonusMode = getDailyBonusMode();
  const seasonInfo = getSeasonInfo();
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
        sub: towerFloor > TOWER_MAX_FLOOR ? `Ярус ${towerFloor} · ∞` : `Ярус ${towerFloor} / ${TOWER_MAX_FLOOR}`,
        icon: Castle,
        accent: '#e9b45f',
        posClass: 'md:left-[47%] md:top-[29%]',
      },
      {
        tab: 'faction',
        name: 'Башни фракций',
        sub: `4 шпиля · Пройдено ${factionTotalFloors}/${FACTION_TOWER_MAX_FLOOR * 4}`,
        icon: Shield,
        accent: '#d6fbf3',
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
        accent: '#8ff2da',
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
        accent: '#ffd0c4',
        dot: hasBossChest,
        posClass: 'md:left-[68%] md:top-[61%]',
      },
      {
        tab: 'league',
        name: 'Арена · Лига ИИ',
        sub: 'Дуэли, Кубок и Вызов недели',
        icon: Swords,
        accent: '#e9b45f',
        posClass: 'md:left-[67%] md:top-[33%]',
      },
    ],
    [towerFloor, factionTotalFloors, lab, hasLabRelic, bossBest, hasBossChest]
  );

  const objects: HubObjectDef[] = landmarks.map((lm) => ({
    key: lm.tab,
    name: lm.name,
    sub: lm.sub,
    icon: lm.icon,
    accent: lm.accent,
    pos: SUBURB_POS[lm.tab] || { mobile: [50, 50], desktop: [50, 50] },
    alert: Boolean(lm.dot),
    glow: Boolean(lm.dot),
    onClick: () => {
      SFX.play('click');
      onEnterMode(lm.tab);
    },
  }));

  return (
    <section className="relative w-full h-full flex-1 flex flex-col justify-between overflow-hidden bg-[var(--ink-900)] animate-screen-in">
      {/* FULL-BLEED FLOATING PEAKS PANORAMA */}
      {suburbBg ? (
        <img
          src={suburbBg}
          alt="Пригород — Испытания"
          referrerPolicy="no-referrer"
          className={`absolute inset-0 w-full h-full object-cover ${!prog.lite ? 'animate-drift' : ''}`}
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-[var(--ink-600)] via-[var(--ink-800)] to-[var(--ink-900)]" />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[var(--ink-900)]/75 via-[var(--ink-800)]/30 to-[var(--ink-900)]/90" />

      {/* TOP TITLE STRIP */}
      <div className="relative z-10 w-full max-w-[1200px] mx-auto pl-4 pr-[76px] sm:pl-6 sm:pr-[98px] lg:pl-8 lg:pr-[98px] pt-16 sm:pt-[70px] flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-bold text-[var(--jade-pale)] uppercase tracking-wider drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
            Пригород · Земли Испытаний
          </div>
          <p className="text-xs text-[var(--paper)] mt-0.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            Штурмуй шпили, Лабиринт, Мирового Лорда и Арену ради свитков и осколков
          </p>
        </div>
      </div>

      {/* INTERACTIVE SUBURB LANDMARKS: объекты-острова на сцене */}
      <div className="relative z-10 flex-1 min-h-0 w-full max-w-[1060px] mx-auto px-3.5 sm:px-6 lg:px-8 overflow-y-auto custom-scroll flex">
        <HubObjectMap objects={objects} trailColor="#d6fbf3" className="my-auto py-2" />
      </div>

      {/* «ДЕНЬ РЕЖИМА ×2» ПЛАШКА */}
      <div className="relative z-10 w-full max-w-[1200px] mx-auto px-3.5 sm:px-6 lg:px-8 pb-1 flex justify-center sm:justify-start">
        <div className="inline-flex flex-wrap items-center gap-2 px-3.5 py-2 rounded-2xl bg-[var(--ink-900)]/86 border border-[var(--brass)]/45 backdrop-blur-md text-[11px] sm:text-xs text-[var(--brass-light)] shadow-lg">
          <Sparkles className="w-4 h-4 text-[var(--brass-soft)] shrink-0" />
          <span>
            <strong>Сезон №{seasonInfo.number} · день {seasonInfo.day}/28 · ×2 сегодня:</strong>{' '}
            <span className="text-white font-bold">{DAILY_BONUS_LABELS[dailyBonusMode]}</span>{' '}
            <span className="text-[var(--paper)]">— награды и GP режима удвоены</span>
          </span>
        </div>
      </div>

      {/* BOTTOM DAILY BLESSING BANNER */}
      <div className="relative z-10 w-full max-w-[1200px] mx-auto px-3.5 sm:px-6 lg:px-8 pb-3 sm:pb-4 flex justify-center sm:justify-start">
        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[var(--ink-900)]/86 border border-[var(--brass)]/35 backdrop-blur-md text-xs text-[var(--brass-light)] shadow-lg">
          <Sparkles className="w-4 h-4 text-[var(--brass-soft)] shrink-0" />
          <span>
            <strong>Благословение дня · {dailyBlessing.name} (+ Эвира, гибриды):</strong>{' '}
            <span className="text-[var(--paper)]">{dailyBlessing.bonusText}</span>
          </span>
        </div>
      </div>
    </section>
  );
};
