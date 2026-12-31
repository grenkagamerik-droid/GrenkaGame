import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowLeft,
  ArrowUpCircle,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Crown,
  Flame,
  Gem,
  Hammer,
  Heart,
  Lock,
  Plus,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Star,
  Swords,
  User,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { ArtStore } from '../game/art';
import { SFX } from '../game/audio';
import {
  AWAKEN_MAX,
  AWAKEN_STAT_PER_TIER,
  AWAKEN_ULT_PER_TIER,
  COMBO_PAIRS,
  EMBLEM_DEFS,
  EMBLEM_MAP,
  FACTIONS,
  GALLERY_REWARD_DIAMONDS,
  HERO_DB,
  HERO_TACTICS,
  ITEM_GLYPHS,
  ITEM_MAP,
  MAX_EMBLEM_LEVEL,
  MAX_SOUL_VESSEL,
  ARTIFACTS,
  NEW_HERO_IDS,
  PLAYABLE_IDS,
  RECOMMENDED_ITEMS,
  getAwakenCheck,
  getAwakenedTier,
  getEffectiveHeroLevel,
  getEmblemLevel,
  getEmblemUpgradeCost,
  getHeroEffectiveStatsAtLevel,
  getHeroEmblemBonuses,
  getHeroFactions,
  getHeroPower,
  getHeroResetRefund,
  getHeroRoleId,
  getHeroStat,
  getItemTier,
  getResonanceLevel,
  getSoulVesselCost,
  getUnlockedHeroIds,
  isHeroUnlocked,
} from '../game/data';
import { factionBeats, resolveDmgType } from '../game/combatRules';
import type { FactionId, GameProgress, HeroRoleId, ItemId, PlayableHeroId } from '../game/types';

export interface HeroStudioViewProps {
  prog: GameProgress;
  selectedHeroId: PlayableHeroId;
  viewMode: 'list' | 'detail';
  onViewModeChange: (mode: 'list' | 'detail') => void;
  onSelectHero: (id: PlayableHeroId) => void;
  onQuickLevelUp: (id: PlayableHeroId, steps: 1 | 5) => boolean;
  onResetHeroLevel: (id: PlayableHeroId) => void;
  onUnlockHeroFromShards: (id: PlayableHeroId) => void;
  onUnlockAllCraftable: () => void;
  onUpgradeSoulVessel: (id: PlayableHeroId) => void;
  onAwakenHero: (id: PlayableHeroId) => void;
  onClaimGalleryReward: (id: PlayableHeroId) => void;
  onClaimAllGalleryRewards: () => void;
  onUpgradeEmblem: (roleId: HeroRoleId) => void;
  onToggleResonance: () => void;
  onAutoEquipSquad: () => void;
  onToggleSquad: (id: PlayableHeroId) => void;
  onPromoteHero: (id: PlayableHeroId) => void;
  onEquipItem: (id: PlayableHeroId, item: ItemId | null) => void;
  onSelectFlagship: (id: PlayableHeroId) => void;
  onOpenSummon: () => void;
  onOpenForge: () => void;
  onOpenSquadBoard: () => void;
}

type FactionRailKey = 'all' | FactionId;
type DetailTab = 'hero' | 'skills' | 'artifacts' | 'power';
type RosterSortKey = 'power' | 'level' | 'stars';
type RosterQuickFilter = 'all' | 'squad' | 'upgradable';

const HERO_STAR_SHARD_COST = 20;

/** Герои свежей волны: на карточке и в деталях показываем чип «Новинка». */
const NEW_HERO_SET = new Set<PlayableHeroId>(NEW_HERO_IDS);

/** Неброский чип-метка «Новинка» (не кнопка, в потоке карточки/заголовка). */
function NewHeroBadge({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 rounded-md bg-gradient-to-r from-[var(--cinnabar-2)] to-[var(--cinnabar-4)] text-[var(--ink-maroon)] text-[10px] font-black leading-none whitespace-nowrap shadow-sm shrink-0 ${className}`}
    >
      Новинка
    </span>
  );
}

const ROLE_FILTERS: { key: string; label: string }[] = [
  { key: 'all', label: 'Все' },
  { key: 'Танк', label: 'Танк' },
  { key: 'Боец', label: 'Боец' },
  { key: 'Маг', label: 'Маг' },
  { key: 'Стрелок', label: 'Стрелок' },
  { key: 'Убийца', label: 'Убийца' },
  { key: 'Поддержка', label: 'Поддержка' },
];

const FACTION_RAIL: { key: FactionRailKey; label: string; short: string; color: string }[] = [
  { key: 'all', label: 'Все', short: 'ALL', color: '#d6fbf3' },
  { key: 'light', label: 'Свет', short: 'Свет', color: '#e9b45f' },
  { key: 'tech', label: 'Техно', short: 'Техно', color: '#d6fbf3' },
  { key: 'nature', label: 'Стихии', short: 'Стих.', color: '#8ff2da' },
  { key: 'dark', label: 'Тьма', short: 'Тьма', color: '#e9b45f' },
  { key: 'order', label: 'Порядок', short: 'Поряд.', color: '#f8d9a8' },
  { key: 'chaos', label: 'Хаос', short: 'Хаос', color: '#ffd0c4' },
];

function computeUpgradeCost(startLevel: number, steps: number): number {
  let total = 0;
  for (let i = 0; i < steps; i++) {
    total += (startLevel + i) * 180;
  }
  return total;
}

function getTierCardFrame(tier: 'SR' | 'SSR' | 'UR', unlocked: boolean): string {
  if (!unlocked) return 'from-[var(--ink-400)] via-[var(--ink-600)] to-[var(--ink-500)]';
  if (tier === 'UR') return 'from-[var(--cinnabar-2)] via-[var(--cinnabar-2)] to-[var(--cinnabar-2)]';
  if (tier === 'SSR') return 'from-[var(--cinnabar-5)] via-[var(--cinnabar-2)] to-[var(--cinnabar-5)]';
  return 'from-[var(--jade-soft)] via-[var(--jade-soft)] to-[var(--paper-dim)]';
}

const ALL_FACTION_IDS: FactionId[] = ['light', 'tech', 'nature', 'dark', 'order', 'chaos'];

const FACTION_SHORT = Object.fromEntries(
  FACTION_RAIL.filter((f) => f.key !== 'all').map((f) => [f.key, f.short])
) as Record<FactionId, string>;

/** Подпись фракций: «Хаос» или «Хаос + Тьма». */
function heroFactionLabel(id: PlayableHeroId, short = false): string {
  return getHeroFactions(id)
    .map((f) => (short ? FACTION_SHORT[f] : FACTIONS[f].name))
    .join(' + ');
}

/**
 * Строка контр-системы фракций: кого герой бьёт сильнее (+30%) и от кого получает +30%.
 * Гибрид-защитник бонуса контр не получает (см. counterMult), поэтому «без слабостей».
 */
function heroCounterHint(id: PlayableHeroId): string {
  const h = HERO_DB[id];
  const mine = getHeroFactions(id);
  const hybrid = mine.length > 1;
  const strong = ALL_FACTION_IDS.filter((f) => mine.some((m) => factionBeats(m, f))).map(
    (f) => FACTIONS[f].name
  );
  const weak = hybrid
    ? []
    : ALL_FACTION_IDS.filter((f) => factionBeats(f, h.faction)).map((f) => FACTIONS[f].name);
  const strongText = strong.length ? strong.join(', ') : '—';
  if (hybrid) {
    return `Сильнее против: ${strongText} (любая из фракций) · без слабостей`;
  }
  const weakText = weak.length ? weak.join(', ') : '—';
  return `Сильнее против: ${strongText} · Слабее против: ${weakText}`;
}

const DMG_BADGE_CLASS: Record<'phys' | 'magic', string> = {
  phys: 'bg-[var(--ink-wine-2)]/85 border-[var(--brass-3)]/45 text-[var(--brass-light)]',
  magic: 'bg-[var(--ink-500)]/85 border-[var(--jade-soft)]/45 text-[var(--jade-pale)]',
};

/** Компактный бейдж типа урона: «Физ» (оранжево-красный) / «Маг» (голубой). */
const DmgTypeBadge: React.FC<{
  cfg: { dmgType?: 'phys' | 'magic'; role: string };
  className?: string;
}> = ({ cfg, className = '' }) => {
  const dmg = resolveDmgType(cfg);
  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold leading-none whitespace-nowrap ${DMG_BADGE_CLASS[dmg]} ${className}`}
      title={dmg === 'magic' ? 'Магический урон' : 'Физический урон'}
    >
      {dmg === 'magic' ? <Wand2 className="w-2.5 h-2.5" /> : <Swords className="w-2.5 h-2.5" />}
      {dmg === 'magic' ? 'Маг' : 'Физ'}
    </span>
  );
};

/** 6.2: карточка героя вынесена в мемоизированный компонент — при фильтрах/поиске/вводе
 *  перерисовываются только изменившиеся карточки (пропсы — примитивы + стабильные колбэки). */
interface HeroCardProps {
  id: PlayableHeroId;
  isOpen: boolean;
  stars: number;
  lvl: number;
  curSh: number;
  shardTarget: number;
  shardPct: number;
  quickCost: number;
  canQuickLevel: boolean;
  resBoosted: boolean;
  inActiveMain: boolean;
  inReserve: boolean;
  readyToCraft: boolean;
  unclaimedDia: boolean;
  showAlert: boolean;
  galleryMode: boolean;
  onOpen: (id: PlayableHeroId) => void;
  onQuickLevel: (id: PlayableHeroId) => void;
  onClaimGallery: (id: PlayableHeroId) => void;
}

const HeroCard = React.memo(function HeroCard({
  id,
  isOpen,
  stars,
  lvl,
  curSh,
  shardTarget,
  shardPct,
  quickCost,
  canQuickLevel,
  resBoosted,
  inActiveMain,
  inReserve,
  readyToCraft,
  unclaimedDia,
  showAlert,
  galleryMode,
  onOpen,
  onQuickLevel,
  onClaimGallery,
}: HeroCardProps) {
  const h = HERO_DB[id];
  const frameGrad = getTierCardFrame(h.tier, isOpen);

  return (
      <div
        key={id}
        className={`group relative aspect-[3/4] rounded-2xl p-[2px] bg-gradient-to-b ${frameGrad} shadow-lg transition-transform hover:-translate-y-0.5`}
      >
        <button
          type="button"
          onClick={() => onOpen(id)}
          className="min-w-[44px] min-h-[44px] relative w-full h-full rounded-[14px] overflow-hidden bg-[var(--ink-900)] text-left block"
        >
          <img
            src={ArtStore.getPortraitSrc(id)}
            alt={h.name}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-105 ${
              !isOpen ? 'grayscale-[70%] opacity-65' : ''
            }`}
          />

          {/* Top-left: фракционные точки + роль с типом урона в одном чипе.
              Текстовый тир убран (U2): редкость кодирует рамка карточки. */}
          <div className="absolute top-1.5 left-1.5 flex flex-col items-start gap-1 pointer-events-none">
            <div
              className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[var(--ink-800)]/85 border border-[var(--brass)]/28 backdrop-blur-xs"
              title={`${heroFactionLabel(id)} · редкость ${h.tier}`}
              aria-label={`Фракции: ${heroFactionLabel(id)}. Редкость ${h.tier}`}
            >
              {getHeroFactions(id).map((f) => (
                <span
                  key={f}
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: FACTIONS[f].color }}
                />
              ))}
            </div>
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[var(--ink-800)]/85 border border-[var(--brass)]/28 backdrop-blur-xs text-[10px] font-bold leading-none text-[var(--paper)] whitespace-nowrap">
              {h.role}
              {(() => {
                const dmg = resolveDmgType(h);
                return dmg === 'magic' ? (
                  <Wand2 className="w-2.5 h-2.5 text-[var(--jade-3)]" aria-label="Магический урон" />
                ) : (
                  <Swords className="w-2.5 h-2.5 text-[var(--cinnabar-4)]" aria-label="Физический урон" />
                );
              })()}
            </span>
            {NEW_HERO_SET.has(id) && <NewHeroBadge />}
          </div>

          {/* Squad Indicator: иконка вместо текстового бейджа (U2). */}
          {(inActiveMain || inReserve) && (
            <span
              className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-lg flex items-center justify-center shadow ${
                inActiveMain
                  ? 'bg-[var(--cinnabar-2)] text-[var(--ink-maroon)]'
                  : 'bg-[var(--ink-500)] border border-[var(--jade-soft)]/45 text-[var(--jade-3)]'
              }`}
              title={inActiveMain ? 'В основном отряде' : 'В запасе отряда'}
              aria-label="В отряде"
            >
              <Shield className="w-3.5 h-3.5" fill={inActiveMain ? 'currentColor' : 'none'} />
            </span>
          )}

          {/* Locked Center Padlock */}
          {!isOpen && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <span className="w-9 h-9 rounded-full bg-[var(--ink-900)]/80 border border-[var(--brass)]/32 flex items-center justify-center text-[var(--paper)]">
                <Lock className="w-4 h-4" />
              </span>
            </div>
          )}

          {/* Bottom Dark Gradient Overlay with Stars, Green Level & Name */}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[var(--ink-950)] via-[var(--ink-900)]/92 to-transparent pt-8 pb-2 px-2">
            <div className="flex items-center justify-between gap-1">
              {isOpen ? (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-[var(--brass-soft)] tabular-nums">
                  <Star className="w-3 h-3 fill-[var(--brass-soft)] text-[var(--brass-soft)]" />
                  {stars}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--paper)]">
                  <Lock className="w-2.5 h-2.5" /> Осколки
                </span>
              )}

              {isOpen ? (
                <span
                  className={`text-xs font-black tabular-nums ${
                    resBoosted ? 'text-[var(--jade-3)]' : 'text-[var(--paper)]'
                  }`}
                >
                  Ур.{lvl}
                </span>
              ) : readyToCraft ? (
                <span className="text-[10px] font-black text-[var(--brass-soft)]">СОБРАТЬ</span>
              ) : null}
            </div>

            <div className="text-xs font-bold text-white truncate mt-0.5 leading-tight drop-shadow">
              {h.name}
            </div>

            {/* Shard progress to next star / unlock */}
            <div className="mt-1 flex items-center gap-1">
              <div className="flex-1 min-w-0 h-1 rounded-full bg-white/15 overflow-hidden">
                <div
                  className={`h-full ${
                    isOpen
                      ? 'bg-gradient-to-r from-[var(--jade-soft)] to-[var(--jade-soft)]'
                      : 'bg-gradient-to-r from-[var(--cinnabar-2)] to-[var(--cinnabar-4)]'
                  }`}
                  style={{ width: `${shardPct}%` }}
                />
              </div>
              <span className="text-[9px] font-bold leading-none text-[var(--paper)] tabular-nums shrink-0">
                {curSh}/{shardTarget}
              </span>
            </div>
          </div>
        </button>

        {/* Quick +1 Level Button */}
        {isOpen && (
          <button
            type="button"
            disabled={!canQuickLevel}
            onClick={(e) => {
              e.stopPropagation();
              if (!canQuickLevel) return;
              SFX.play('click');
              onQuickLevel(id);
            }}
            aria-label={`Повысить уровень ${h.name} на 1`}
            title={
              canQuickLevel
                ? `Повысить уровень на 1 (${quickCost.toLocaleString('ru-RU')} зол.)`
                : `Недостаточно золота (${quickCost.toLocaleString('ru-RU')})`
            }
            className={`min-w-[44px] absolute top-9 right-1.5 z-20 min-h-[44px] rounded-xl flex items-center justify-center border shadow transition-colors ${
              canQuickLevel
                ? 'bg-[var(--ink-500)]/92 hover:bg-[var(--ink-400)] border-[var(--jade-soft)]/50 text-[var(--paper)]'
                : 'bg-[var(--ink-800)]/80 border-[var(--brass)]/28 text-[var(--jade-6)] opacity-70 cursor-not-allowed'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Top-Right Red Exclamation Badge */}
        {showAlert && !inActiveMain && (
          <span className="pointer-events-none absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[var(--danger)] border border-white/70 text-white text-[11px] font-black flex items-center justify-center shadow-md z-10">
            !
          </span>
        )}

        {/* Quick Gallery +100 Diamonds Claim Pill */}
        {galleryMode && unclaimedDia && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClaimGallery(id);
            }}
            className="min-w-[44px] absolute bottom-11 left-1/2 -translate-x-1/2 z-20 min-h-[44px] px-2.5 py-1 rounded-full btn-gold text-[10px] font-black flex items-center gap-1 whitespace-nowrap shadow-xl tabular-nums"
          >
            <Gem className="w-3 h-3" /> +{GALLERY_REWARD_DIAMONDS}
          </button>
        )}
      </div>
  );
});

export const HeroStudioView: React.FC<HeroStudioViewProps> = ({
  prog,
  selectedHeroId,
  viewMode,
  onViewModeChange,
  onSelectHero,
  onQuickLevelUp,
  onResetHeroLevel,
  onUnlockHeroFromShards,
  onUnlockAllCraftable,
  onUpgradeSoulVessel,
  onAwakenHero,
  onClaimGalleryReward,
  onClaimAllGalleryRewards,
  onUpgradeEmblem,
  onToggleResonance,
  onAutoEquipSquad,
  onToggleSquad,
  onPromoteHero,
  onEquipItem,
  onSelectFlagship,
  onOpenSummon,
  onOpenForge,
  onOpenSquadBoard,
}) => {
  const [factionFilter, setFactionFilter] = useState<FactionRailKey>('all');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [quickFilter, setQuickFilter] = useState<RosterQuickFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [listMode, setListMode] = useState<'roster' | 'gallery'>('roster');
  const [sortBy, setSortBy] = useState<RosterSortKey>('power');
  const [detailTab, setDetailTab] = useState<DetailTab>('hero');
  const [confirmReset, setConfirmReset] = useState(false);
  const [levelBurst, setLevelBurst] = useState<{ hp: number; atk: number; seq: number } | null>(null);

  const holdTimeoutRef = useRef<number | null>(null);
  const holdIntervalRef = useRef<number | null>(null);
  const latestUpgradeRef = useRef<() => void>(() => {});
  const swipeStartXRef = useRef<number | null>(null);

  const unlockedIds = useMemo(() => getUnlockedHeroIds(prog), [prog]);
  const unlockedCount = unlockedIds.length;
  const resonanceLevel = getResonanceLevel(prog);
  const resonanceOn = prog.resonanceEnabled !== false;
  const galleryClaimedSet = useMemo(() => new Set(prog.galleryClaimed || []), [prog.galleryClaimed]);

  const unclaimedGalleryIds = useMemo(
    () => unlockedIds.filter((id) => !galleryClaimedSet.has(id)),
    [unlockedIds, galleryClaimedSet]
  );

  const craftableIds = useMemo(
    () =>
      PLAYABLE_IDS.filter(
        (id) => !isHeroUnlocked(prog, id) && (prog.owned[id].shards ?? 0) >= (HERO_DB[id].unlockShards ?? 30)
      ),
    [prog]
  );

  const filteredIds = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const base = PLAYABLE_IDS.filter((id) => {
      const h = HERO_DB[id];
      if (factionFilter !== 'all' && h.faction !== factionFilter && h.faction2 !== factionFilter) {
        return false;
      }
      if (roleFilter !== 'all' && h.role !== roleFilter) return false;
      if (query && !h.name.toLowerCase().includes(query)) return false;
      if (quickFilter === 'squad' && !prog.squad.includes(id)) return false;
      if (quickFilter === 'upgradable') {
        const own = prog.owned[id];
        if (isHeroUnlocked(prog, id)) {
          if (prog.gold < computeUpgradeCost(own.level, 1)) return false;
        } else if ((own.shards ?? 0) < (h.unlockShards ?? 30)) {
          return false;
        }
      }
      return true;
    });
    return [...base].sort((a, b) => {
      const aUnlocked = isHeroUnlocked(prog, a);
      const bUnlocked = isHeroUnlocked(prog, b);
      const aCraft = !aUnlocked && (prog.owned[a].shards ?? 0) >= (HERO_DB[a].unlockShards ?? 30);
      const bCraft = !bUnlocked && (prog.owned[b].shards ?? 0) >= (HERO_DB[b].unlockShards ?? 30);
      if (aCraft !== bCraft) return aCraft ? -1 : 1;
      if (aUnlocked !== bUnlocked) return aUnlocked ? -1 : 1;
      if (aUnlocked && bUnlocked) {
        if (listMode === 'gallery') {
          const aUnclaimed = !galleryClaimedSet.has(a);
          const bUnclaimed = !galleryClaimedSet.has(b);
          if (aUnclaimed !== bUnclaimed) return aUnclaimed ? -1 : 1;
        }
        if (sortBy === 'level') {
          const lvlDiff = getEffectiveHeroLevel(prog, b) - getEffectiveHeroLevel(prog, a);
          if (lvlDiff !== 0) return lvlDiff;
        } else if (sortBy === 'stars') {
          const starDiff = prog.owned[b].stars - prog.owned[a].stars;
          if (starDiff !== 0) return starDiff;
        } else {
          const aMain = prog.squad.indexOf(a);
          const bMain = prog.squad.indexOf(b);
          const aScore = aMain >= 0 && aMain < prog.format ? 2 : aMain >= 0 ? 1 : 0;
          const bScore = bMain >= 0 && bMain < prog.format ? 2 : bMain >= 0 ? 1 : 0;
          if (aScore !== bScore) return bScore - aScore;
        }
        return getHeroPower(prog, b) - getHeroPower(prog, a);
      }
      const aShards = prog.owned[a].shards ?? 0;
      const bShards = prog.owned[b].shards ?? 0;
      return bShards - aShards;
    });
  }, [factionFilter, roleFilter, quickFilter, searchQuery, listMode, sortBy, galleryClaimedSet, prog]);

  const activeId: PlayableHeroId = PLAYABLE_IDS.includes(selectedHeroId)
    ? selectedHeroId
    : filteredIds[0] || 'bramor';
  const hero = HERO_DB[activeId];
  const own = prog.owned[activeId];
  const unlocked = isHeroUnlocked(prog, activeId);
  const effLevel = getEffectiveHeroLevel(prog, activeId);
  const isResonated = unlocked && resonanceOn && effLevel > own.level;
  const soulVessel = own.soulVessel ?? 0;
  const svUnlocked = own.stars >= 3;
  const svCost = getSoulVesselCost(soulVessel);
  const canUpgradeSv = svUnlocked && soulVessel < MAX_SOUL_VESSEL && prog.gold >= svCost;
  const awCheck = getAwakenCheck(prog, activeId);
  const awakenedTier = getAwakenedTier(own);
  const canClaimGallery = unlocked && !galleryClaimedSet.has(activeId);

  const needShards = hero.unlockShards ?? 30;
  const currentShards = own.shards ?? 0;
  const canCraftShards = !unlocked && currentShards >= needShards;

  const sqIdx = prog.squad.indexOf(activeId);
  const inSquad = unlocked && sqIdx !== -1;
  const inMain = inSquad && sqIdx < prog.format;
  const isFlagship = (prog.flagshipHero || prog.squad[0]) === activeId;

  const cost1 = computeUpgradeCost(own.level, 1);
  const cost5 = computeUpgradeCost(own.level, 5);
  const canAfford1 = unlocked && prog.gold >= cost1;
  const canAfford5 = unlocked && prog.gold >= cost5;
  const refundGold = getHeroResetRefund(own.level);

  const curStats = getHeroEffectiveStatsAtLevel(prog, activeId, effLevel);
  const nextEffLevel = resonanceOn ? Math.max(own.level + 1, resonanceLevel) : own.level + 1;
  const nextStats = getHeroEffectiveStatsAtLevel(prog, activeId, nextEffLevel);
  const growsOnNext = nextEffLevel > effLevel;
  const power = getHeroPower(prog, activeId);

  const activeRoleId = getHeroRoleId(activeId);
  const activeEmblemDef = EMBLEM_MAP[activeRoleId];
  const activeEmblemLvl = getEmblemLevel(prog, activeRoleId);
  const activeEmbBonus = getHeroEmblemBonuses(prog, activeId);

  const equippedItem = unlocked && own.item ? ITEM_MAP[own.item] : null;
  const equippedItemGlyph = unlocked && own.item ? ITEM_GLYPHS[own.item] : null;
  const equippedItemTier = unlocked && own.item ? getItemTier(prog, own.item) : 0;
  const recommendedItemId: ItemId = RECOMMENDED_ITEMS[activeId]?.[0] || 'twilight_edge';

  const comboPair = COMBO_PAIRS.find((p) => p.from === activeId || p.to === activeId);
  const partnerId = comboPair
    ? ((comboPair.from === activeId ? comboPair.to : comboPair.from) as PlayableHeroId)
    : null;
  const partnerUnlocked = partnerId ? isHeroUnlocked(prog, partnerId) : false;
  const partnerInMain = partnerId ? prog.squad.slice(0, prog.format).includes(partnerId) : false;

  const stopHoldUpgrade = () => {
    if (holdTimeoutRef.current !== null) {
      window.clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (holdIntervalRef.current !== null) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
  };

  useEffect(() => {
    setConfirmReset(false);
    stopHoldUpgrade();
  }, [activeId, viewMode]);

  useEffect(() => () => stopHoldUpgrade(), []);

  const triggerUpgrade = (steps: 1 | 5) => {
    if (!unlocked) return;
    const afterLevel = resonanceOn ? Math.max(own.level + steps, resonanceLevel) : own.level + steps;
    const afterStats = getHeroEffectiveStatsAtLevel(prog, activeId, afterLevel);
    const ok = onQuickLevelUp(activeId, steps);
    if (ok) {
      setLevelBurst({
        hp: Math.max(0, afterStats.hp - curStats.hp),
        atk: Math.max(0, afterStats.atk - curStats.atk),
        seq: Date.now() + Math.random(),
      });
    } else {
      stopHoldUpgrade();
    }
  };

  latestUpgradeRef.current = () => triggerUpgrade(1);

  const startHoldUpgrade = () => {
    if (!canAfford1) return;
    triggerUpgrade(1);
    stopHoldUpgrade();
    holdTimeoutRef.current = window.setTimeout(() => {
      holdIntervalRef.current = window.setInterval(() => {
        latestUpgradeRef.current();
      }, 150);
    }, 340);
  };

  const stepHero = (delta: -1 | 1) => {
    const list = filteredIds.length > 0 ? filteredIds : PLAYABLE_IDS;
    const idx = list.indexOf(activeId);
    const nextIdx = (idx + delta + list.length) % list.length;
    SFX.play('click');
    onSelectHero(list[nextIdx]);
  };

  useEffect(() => {
    if (viewMode !== 'detail') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowLeft') stepHero(-1);
      if (e.key === 'ArrowRight') stepHero(1);
      if (e.key === 'Escape') onViewModeChange('list');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, activeId, filteredIds]);

  const openDetailForHero = (id: PlayableHeroId) => {
    SFX.play('click');
    onSelectHero(id);
    setDetailTab('hero');
    onViewModeChange('detail');
  };

  const handleCardOpen = useCallback(
    (id: PlayableHeroId) => {
      openDetailForHero(id);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onSelectHero, onViewModeChange]
  );
  const handleCardQuickLevel = useCallback(
    (id: PlayableHeroId) => {
      SFX.play('click');
      onQuickLevelUp(id, 1);
    },
    [onQuickLevelUp]
  );
  const handleCardClaimGallery = useCallback(
    (id: PlayableHeroId) => {
      onClaimGalleryReward(id);
    },
    [onClaimGalleryReward]
  );

  const handleQuickEquipHero = () => {
    if (!unlocked) return;
    if (own.item === recommendedItemId) {
      onAutoEquipSquad();
    } else {
      onEquipItem(activeId, recommendedItemId);
    }
  };

  // ============================================================
  // MODE A: HERO LIST / GALLERY GRID (Screenshot 2 Style)
  // ============================================================
  if (viewMode === 'list') {
    return (
      <div className="flex-1 flex flex-col min-h-full animate-screen-in">
        {/* Top Control Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-[var(--brass)]/22">
          {/* Left Quick Tools */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => {
                SFX.play('click');
                onOpenSquadBoard();
              }}
              className="min-w-[44px] min-h-[44px] px-3 rounded-2xl bg-[var(--ink-500)] hover:bg-[var(--ink-400)] border border-[var(--jade-4)]/35 text-[var(--paper)] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Users className="w-3.5 h-3.5 text-[var(--jade-pale)]" />
              Составы
            </button>

            <button
              type="button"
              onClick={onAutoEquipSquad}
              className="min-w-[44px] min-h-[44px] px-3 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-[var(--brass)]/22 text-[var(--paper)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Wand2 className="w-3.5 h-3.5 text-[var(--jade-pale)]" />
              Авто-экип
            </button>

            <button
              type="button"
              onClick={onToggleResonance}
              title="Святилище Резонанса: выравнивает открытых героев до уровня 5-го по силе бойца"
              className={`min-w-[44px] min-h-[44px] px-3 rounded-2xl text-xs font-semibold flex items-center gap-1.5 border whitespace-nowrap shrink-0 transition-colors ${
                resonanceOn
                  ? 'bg-[var(--ink-500)] border-[var(--jade-2)]/45 text-[var(--jade-3)]'
                  : 'bg-white/[0.04] border-[var(--brass)]/22 text-[var(--paper-2)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--brass-soft)]" />
              <span>Резонанс Ур.{resonanceLevel}</span>
            </button>

            {craftableIds.length > 0 && (
              <button
                type="button"
                onClick={onUnlockAllCraftable}
                className="min-w-[44px] relative min-h-[44px] px-3 rounded-2xl btn-gold text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Собрать ({craftableIds.length})
              </button>
            )}
          </div>

          {/* Переключатель Список/Галерея переехал в строку поиска (U2),
              счётчик открытых героев — в подпись сетки ниже. */}
        </div>

        {/* Панель фильтров (U2): поиск отдельной строкой, все фильтры и
            сортировка — в одном горизонтальном рельсе вместо 4 рядов и
            вертикального фракционного сайдбара. */}
        <div className="mt-3 rounded-2xl border border-[var(--brass)]/22 bg-[var(--ink-800)]/55 p-2 space-y-1.5">
          <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--jade-5)] pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск…"
              aria-label="Поиск героя по имени"
              className="w-full min-h-[42px] pl-9 pr-10 rounded-xl bg-[var(--ink-900)]/70 border border-[var(--brass)]/24 text-xs font-semibold text-[var(--paper)] placeholder:text-[var(--jade-6)] focus:outline-none focus:border-[var(--jade-4)]/55"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  SFX.play('click');
                  setSearchQuery('');
                }}
                aria-label="Очистить поиск"
                title="Очистить поиск"
                className="absolute right-1 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center rounded-xl text-[var(--paper-2)] hover:text-white hover:bg-white/[0.06] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-[var(--ink-900)]/70 border border-[var(--brass)]/20 shrink-0">
              <button
                type="button"
                onClick={() => {
                  SFX.play('click');
                  setListMode('roster');
                }}
                className={`min-w-[44px] min-h-[44px] px-3 rounded-lg text-xs font-bold transition-colors ${
                  listMode === 'roster'
                    ? 'bg-gradient-to-b from-[var(--jade-deep-2)] to-[var(--ink-400)] text-white shadow'
                    : 'text-[var(--paper-2)] hover:text-white'
                }`}
              >
                Список
              </button>
              <button
                type="button"
                onClick={() => {
                  SFX.play('click');
                  setListMode('gallery');
                }}
                className={`min-w-[44px] relative min-h-[44px] px-3 rounded-lg text-xs font-bold transition-colors ${
                  listMode === 'gallery'
                    ? 'bg-gradient-to-b from-[var(--jade-deep-2)] to-[var(--ink-400)] text-white shadow'
                    : 'text-[var(--paper-2)] hover:text-white'
                }`}
              >
                Галерея
                {unclaimedGalleryIds.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[var(--danger)] text-white text-[10px] font-black flex items-center justify-center shadow">
                    !
                  </span>
                )}
              </button>
            </div>
          </div>

          <div
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar"
            role="group"
            aria-label="Фильтры и сортировка героев"
          >
            {/* Быстрые фильтры */}
            {(
              [
                ['all', 'Все'],
                ['squad', 'В отряде'],
                ['upgradable', 'Усилить'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                title={key === 'upgradable' ? 'Можно усилить' : undefined}
                aria-pressed={quickFilter === key}
                onClick={() => {
                  SFX.play('click');
                  setQuickFilter(key);
                }}
                className={`min-w-[44px] min-h-[44px] shrink-0 px-3 rounded-xl text-[11px] font-bold whitespace-nowrap transition-colors ${
                  quickFilter === key
                    ? 'bg-[var(--cinnabar-2)] text-[var(--ink-maroon)] shadow'
                    : 'bg-[var(--ink-900)]/70 border border-[var(--brass)]/22 text-[var(--paper-2)] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}

            <span className="w-px h-6 shrink-0 bg-[var(--brass)]/20" aria-hidden />

            {/* Роли */}
            {ROLE_FILTERS.map((r) => {
              const active = roleFilter === r.key;
              return (
                <button
                  key={r.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    SFX.play('click');
                    setRoleFilter(r.key);
                  }}
                  className={`min-w-[44px] min-h-[44px] shrink-0 px-3 rounded-xl text-[11px] font-bold whitespace-nowrap border transition-colors ${
                    active
                      ? 'bg-[var(--ink-400)] border-[var(--jade-soft)]/45 text-[var(--paper)]'
                      : 'bg-[var(--ink-900)]/70 border-[var(--brass)]/22 text-[var(--paper-2)] hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  {r.label}
                </button>
              );
            })}

            <span className="w-px h-6 shrink-0 bg-[var(--brass)]/20" aria-hidden />

            {/* Сортировка */}
            <span className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-[var(--ink-900)]/70 border border-[var(--brass)]/20 shrink-0">
              <ArrowDownWideNarrow className="w-3.5 h-3.5 ml-1 text-[var(--jade-5)]" aria-hidden />
              {(
                [
                  ['power', 'БМ'],
                  ['level', 'Ур.'],
                  ['stars', '★'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={sortBy === key}
                  onClick={() => {
                    SFX.play('click');
                    setSortBy(key);
                  }}
                  className={`min-w-[44px] min-h-[44px] px-2 rounded-lg text-[11px] font-bold transition-colors ${
                    sortBy === key
                      ? 'bg-[var(--ink-400)] text-[var(--paper)]'
                      : 'text-[var(--paper-2)] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </span>

            <span className="w-px h-6 shrink-0 bg-[var(--brass)]/20" aria-hidden />

            {/* Фракции (горизонтальный рельс вместо сайдбара) */}
            {FACTION_RAIL.map((f) => {
              const active = factionFilter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={active}
                  title={f.label}
                  onClick={() => {
                    SFX.play('click');
                    setFactionFilter(f.key);
                  }}
                  className={`min-w-[44px] min-h-[44px] shrink-0 px-2.5 rounded-xl flex items-center justify-center gap-1.5 transition-all border ${
                    active
                      ? 'bg-gradient-to-b from-[var(--jade-deep-2)] to-[var(--jade-deep-2)] text-white border-[var(--jade-soft)]/45 shadow-[0_0_14px_rgba(56,189,248,0.25)]'
                      : 'bg-[var(--ink-900)]/70 border-[var(--brass)]/22 text-[var(--paper-2)] hover:bg-white/[0.06]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: f.color }}
                    aria-hidden
                  />
                  <span className="text-[10px] font-bold leading-none whitespace-nowrap">{f.short}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Gallery Claim-All Banner when in Gallery tab */}
        {listMode === 'gallery' && unclaimedGalleryIds.length > 0 && (
          <div className="mt-3 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[var(--ink-400)]/95 via-[var(--ink-500)]/95 to-[var(--ink-600)]/95 border border-[var(--brass)]/45 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm text-[var(--paper)]">
              <BookOpen className="w-4 h-4 text-[var(--brass-soft)] shrink-0" />
              <span>
                Открыто новых героев для Хроник: <strong>{unclaimedGalleryIds.length}</strong> · награда по{' '}
                {GALLERY_REWARD_DIAMONDS} алмазов
              </span>
            </div>
            <button
              type="button"
              onClick={onClaimAllGalleryRewards}
              className="min-w-[44px] min-h-[44px] px-3.5 rounded-xl btn-gold text-xs font-extrabold flex items-center gap-1.5 tabular-nums shrink-0"
            >
              <Gem className="w-3.5 h-3.5" /> Забрать все (+{unclaimedGalleryIds.length * GALLERY_REWARD_DIAMONDS})
            </button>
          </div>
        )}

        {/* Сетка карточек на всю ширину (фракционный сайдбар переехал
            в горизонтальный фильтр-рельс, U2). */}
        <div className="mt-3 grid grid-cols-2 min-[420px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3 pb-4">
            {filteredIds.length === 0 && (
              <div className="col-span-full rounded-2xl bg-[var(--ink-800)]/95 border border-[var(--brass)]/22 p-5 flex flex-col items-center gap-3 text-center">
                <Search className="w-5 h-5 text-[var(--jade-5)]" />
                <div className="text-xs font-semibold text-[var(--paper)]">
                  Герои не найдены. Измени поиск или сбрось фильтры.
                </div>
                <button
                  type="button"
                  onClick={() => {
                    SFX.play('click');
                    setFactionFilter('all');
                    setRoleFilter('all');
                    setQuickFilter('all');
                    setSearchQuery('');
                  }}
                  className="min-w-[44px] min-h-[44px] px-3 rounded-2xl bg-[var(--ink-500)] hover:bg-[var(--ink-400)] border border-[var(--jade-4)]/35 text-[var(--paper)] text-xs font-bold whitespace-nowrap"
                >
                  Сбросить фильтры
                </button>
              </div>
            )}
            {filteredIds.map((id) => {
              const h = HERO_DB[id];
              const o = prog.owned[id];
              const isOpen = isHeroUnlocked(prog, id);
              const lvl = getEffectiveHeroLevel(prog, id);
              const resBoosted = isOpen && resonanceOn && lvl > o.level;
              const sqPos = prog.squad.indexOf(id);
              const inActiveMain = isOpen && sqPos >= 0 && sqPos < prog.format;
              const reqSh = h.unlockShards ?? 30;
              const curSh = o.shards ?? 0;
              const readyToCraft = !isOpen && curSh >= reqSh;
              const unclaimedDia = isOpen && !galleryClaimedSet.has(id);
              const showAlert =
                listMode === 'gallery'
                  ? unclaimedDia
                  : readyToCraft || unclaimedDia;
              const shardTarget = isOpen ? HERO_STAR_SHARD_COST : reqSh;
              const shardPct = Math.min(100, Math.round((curSh / Math.max(1, shardTarget)) * 100));
              const quickCost = computeUpgradeCost(o.level, 1);
              const canQuickLevel = isOpen && prog.gold >= quickCost;
              const inReserve = isOpen && sqPos >= 0 && !inActiveMain;

              return (
                <HeroCard
                  key={id}
                  id={id}
                  isOpen={isOpen}
                  stars={o.stars}
                  lvl={lvl}
                  curSh={curSh}
                  shardTarget={shardTarget}
                  shardPct={shardPct}
                  quickCost={quickCost}
                  canQuickLevel={canQuickLevel}
                  resBoosted={resBoosted}
                  inActiveMain={inActiveMain}
                  inReserve={inReserve}
                  readyToCraft={readyToCraft}
                  unclaimedDia={unclaimedDia}
                  showAlert={showAlert}
                  galleryMode={listMode === 'gallery'}
                  onOpen={handleCardOpen}
                  onQuickLevel={handleCardQuickLevel}
                  onClaimGallery={handleCardClaimGallery}
                />
              );
            })}
        </div>
      </div>
    );
  }

  // ============================================================
  // MODE B: FULL-ART HERO INFO VIEW (Screenshot 1 Style)
  // ============================================================
  const svDiamonds = soulVessel >= 10 ? 3 : soulVessel >= 5 ? 2 : soulVessel >= 1 ? 1 : 0;

  return (
    <div
      className="flex-1 flex flex-col justify-between gap-3 sm:gap-4 min-h-full animate-screen-in"
      style={{
        background: `radial-gradient(circle at 46% 36%, ${hero.accent}22 0%, transparent 58%)`,
      }}
    >
      {/* Top Detail Bar: ← Инфо + Squad & Advisor actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--brass)]/22">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              SFX.play('click');
              onViewModeChange('list');
            }}
            className="min-w-[44px] min-h-[44px] px-3 rounded-2xl bg-[var(--ink-500)] hover:bg-[var(--ink-300)] border border-[var(--jade-soft)]/35 text-[var(--paper)] text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4 text-[var(--jade-pale)]" />
            Инфо
          </button>

          <div className="hidden sm:flex items-center gap-1.5 text-xs text-[var(--paper-2)] min-w-0">
            {getHeroFactions(activeId).map((f) => (
              <span
                key={f}
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: FACTIONS[f].color }}
              />
            ))}
            <span className="truncate">
              {heroFactionLabel(activeId)} · {hero.role}
            </span>
            <DmgTypeBadge cfg={hero} />
          </div>
        </div>

        {unlocked && (
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => onToggleSquad(activeId)}
              className={`min-w-[44px] min-h-[44px] px-3 rounded-2xl text-xs font-bold flex items-center gap-1.5 ${
                inMain ? 'btn-gold' : 'btn-teal'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              {inMain ? 'В основе' : inSquad ? 'В резерве' : 'В отряд'}
            </button>

            {inSquad && !inMain && (
              <button
                type="button"
                onClick={() => onPromoteHero(activeId)}
                className="min-w-[44px] min-h-[44px] px-3 rounded-2xl btn-emerald text-xs font-bold"
              >
                В основу
              </button>
            )}

            <button
              type="button"
              disabled={isFlagship}
              onClick={() => {
                SFX.play('click');
                onSelectFlagship(activeId);
              }}
              aria-label={isFlagship ? 'Советник' : 'В Город'}
              title={isFlagship ? 'Советник' : 'Сделать советником и вернуться в Город'}
              className={`min-w-[44px] min-h-[44px] px-2.5 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors shrink-0 ${
                isFlagship
                  ? 'bg-[var(--cinnabar-2)]/15 border-[var(--brass)]/45 text-[var(--brass-soft)] cursor-default'
                  : 'bg-white/[0.04] hover:bg-white/[0.1] border-[var(--brass)]/22 text-[var(--paper)] hover:text-white'
              }`}
            >
              <Crown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isFlagship ? 'Советник' : 'В Город'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Main 3-Zone Stage + Right Vertical Sidebar */}
      <div className="flex-1 flex flex-col lg:flex-row gap-3 sm:gap-3.5 items-stretch min-h-0">
        {/* Left + Center Main Canvas */}
        <div className="flex-1 min-w-0 flex flex-col justify-between gap-3 pb-2 lg:pb-0">
          {detailTab === 'hero' ? (
            /* HERO SPOTLIGHT STAGE (Screenshot 1 Layout) */
            <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 items-start md:items-center">
              {/* MOBILE-ONLY COMPACT HERO ROW: mini portrait + name/stars/level/БМ */}
              <div className="md:hidden col-span-full surface-panel rounded-2xl p-2.5 flex items-center gap-3">
                <img
                  src={ArtStore.getPortraitSrc(activeId)}
                  alt={hero.name}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-2xl object-cover object-top border-2 border-[var(--brass)]/80 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`font-display text-xs font-black tracking-wide ${
                        hero.tier === 'UR'
                          ? 'text-[var(--brass-soft)]'
                          : hero.tier === 'SSR'
                            ? 'text-[var(--cinnabar-mist-2)]'
                            : 'text-[var(--jade-pale)]'
                      }`}
                    >
                      {hero.tier}
                    </span>
                    <span className="font-display text-base font-bold text-[var(--paper)] leading-tight break-words">
                      {hero.name}
                    </span>
                    {NEW_HERO_SET.has(activeId) && <NewHeroBadge />}
                  </div>
                  <div className="flex items-center gap-0.5 mt-1 flex-wrap">
                    {Array.from({ length: 10 }, (_, idx) => (
                      <Star
                        key={idx}
                        className={`w-3 h-3 ${
                          idx < own.stars ? 'text-[var(--brass-soft)] fill-[var(--brass-soft)]' : 'text-white/15'
                        }`}
                      />
                    ))}
                    <span className="text-[10px] font-bold text-[var(--brass-soft)] ml-1 tabular-nums">
                      {own.stars}/10
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--paper-2)] tabular-nums mt-0.5">
                    {unlocked
                      ? `Ур. ${effLevel} · БМ ${power.toLocaleString('ru-RU')}`
                      : `Осколки ${currentShards}/${needShards}`}
                  </div>
                </div>
                <div className="flex flex-col gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => stepHero(-1)}
                    aria-label="Предыдущий герой"
                    className="min-h-[44px] min-w-[36px] w-11 h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-[var(--paper)] flex items-center justify-center"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepHero(1)}
                    aria-label="Следующий герой"
                    className="min-h-[44px] min-w-[36px] w-11 h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-[var(--paper)] flex items-center justify-center"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* LEFT STATS COLUMN (md: 4 cols) */}
              <div className="md:col-span-4 order-2 md:order-1 surface-panel rounded-2xl p-3 md:p-4 space-y-2 md:space-y-3">
                <div>
                  <div className="hidden md:flex items-center gap-2 flex-wrap">
                    <span
                      className={`font-display text-lg font-black tracking-wide ${
                        hero.tier === 'UR'
                          ? 'text-[var(--brass-soft)]'
                          : hero.tier === 'SSR'
                            ? 'text-[var(--cinnabar-mist-2)]'
                            : 'text-[var(--jade-pale)]'
                      }`}
                    >
                      {hero.tier}
                    </span>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-[var(--paper)] leading-tight break-words">
                      {hero.name}
                    </h2>
                    {NEW_HERO_SET.has(activeId) && <NewHeroBadge />}
                  </div>

                  {/* Stars Row */}
                  <div className="flex items-center gap-0.5 mt-0 md:mt-1.5 flex-wrap">
                    {Array.from({ length: 10 }, (_, idx) => (
                      <Star
                        key={idx}
                        className={`w-3.5 h-3.5 ${
                          idx < own.stars ? 'text-[var(--brass-soft)] fill-[var(--brass-soft)]' : 'text-white/15'
                        }`}
                      />
                    ))}
                    <span className="text-[11px] font-bold text-[var(--brass-soft)] ml-1 tabular-nums">
                      {own.stars}/10
                    </span>
                  </div>

                  {/* Faction(s) + damage type badges */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5 md:mt-2">
                    {getHeroFactions(activeId).map((f) => (
                      <span
                        key={f}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/[0.05] border border-[var(--brass)]/28 text-[10px] font-bold leading-none text-[var(--paper)] whitespace-nowrap"
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: FACTIONS[f].color }}
                        />
                        {FACTIONS[f].name}
                      </span>
                    ))}
                    <DmgTypeBadge cfg={hero} />
                  </div>
                </div>

                {/* Level & Big Golden Power */}
                <div className="pt-2 border-t border-[var(--brass)]/22">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--paper-2)]">
                      {unlocked ? (isResonated ? 'Ур. Резонанса' : 'Уровень') : 'Осколки'}
                    </span>
                    <span
                      className={`text-lg sm:text-xl font-black tabular-nums ${
                        !unlocked
                          ? 'text-[var(--brass-light)]'
                          : isResonated
                            ? 'text-[var(--jade-3)]'
                            : 'text-white'
                      }`}
                    >
                      {unlocked ? `Ур. ${effLevel}` : `${currentShards}/${needShards}`}
                    </span>
                  </div>

                  {unlocked && (
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--brass-soft)]">Боевая мощь</span>
                      <span className="text-xl sm:text-2xl font-black text-[var(--brass-soft)] tabular-nums drop-shadow">
                        {power.toLocaleString('ru-RU')}
                      </span>
                    </div>
                  )}
                </div>

                {/* Vertical Stat Lines (HP, ATK, DEF) */}
                <div className="pt-2 border-t border-[var(--brass)]/22 space-y-1.5 sm:space-y-2 tabular-nums">
                  <div className="flex items-center justify-between text-xs sm:text-sm">
                    <span className="flex items-center gap-2 text-[var(--paper)]">
                      <Heart className="w-4 h-4 text-[var(--jade-2)]" /> ОЗ
                    </span>
                    <span className="font-bold text-white">
                      {(unlocked
                        ? curStats.hp
                        : getHeroStat(activeId, 'hp', resonanceLevel, own.stars, own.soulVessel ?? 0, awakenedTier)
                      ).toLocaleString('ru-RU')}
                      {unlocked && growsOnNext && (
                        <span className="text-[var(--jade-2)] text-xs font-semibold ml-1.5">
                          +{(nextStats.hp - curStats.hp).toLocaleString('ru-RU')}
                        </span>
                      )}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs sm:text-sm">
                    <span className="flex items-center gap-2 text-[var(--paper)]">
                      <Swords className="w-4 h-4 text-[var(--brass-soft)]" /> АТК
                    </span>
                    <span className="font-bold text-white">
                      {(unlocked
                        ? curStats.atk
                        : getHeroStat(activeId, 'atk', resonanceLevel, own.stars, own.soulVessel ?? 0, awakenedTier)
                      ).toLocaleString('ru-RU')}
                      {unlocked && growsOnNext && (
                        <span className="text-[var(--jade-2)] text-xs font-semibold ml-1.5">
                          +{(nextStats.atk - curStats.atk).toLocaleString('ru-RU')}
                        </span>
                      )}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs sm:text-sm">
                    <span className="flex items-center gap-2 text-[var(--paper)]">
                      <Shield className="w-4 h-4 text-[var(--jade-4)]" /> ЗАЩ
                    </span>
                    <span className="font-bold text-white">
                      {(unlocked
                        ? curStats.def
                        : getHeroStat(activeId, 'def', resonanceLevel, own.stars, own.soulVessel ?? 0, awakenedTier)
                      ).toLocaleString('ru-RU')}
                      {unlocked && growsOnNext && (
                        <span className="text-[var(--jade-2)] text-xs font-semibold ml-1.5">
                          +{(nextStats.def - curStats.def).toLocaleString('ru-RU')}
                        </span>
                      )}
                    </span>
                  </div>
                </div>

                {/* Faction counter-system hint */}
                <div className="hidden sm:block pt-2 border-t border-[var(--brass)]/22 text-[11px] leading-snug text-[var(--paper)]">
                  {heroCounterHint(activeId)}
                </div>

                {/* Reset Level & Resonance Helper */}
                {unlocked && (
                  <div className="pt-2 border-t border-[var(--brass)]/22 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-[var(--paper-2)]">
                      {isResonated ? `Личный ур. ${own.level}` : heroFactionLabel(activeId)}
                    </span>

                    {own.level > 1 &&
                      (!confirmReset ? (
                        <button
                          type="button"
                          onClick={() => {
                            SFX.play('click');
                            setConfirmReset(true);
                          }}
                          className="min-w-[44px] min-h-[44px] px-2.5 py-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[var(--cinnabar-mist-2)] font-semibold inline-flex items-center gap-1 transition-colors"
                          title="Сбросить уровень до 1 и вернуть 100% золота"
                        >
                          <RotateCcw className="w-3 h-3" /> Сброс ур.
                        </button>
                      ) : (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onResetHeroLevel(activeId);
                              setConfirmReset(false);
                            }}
                            className="min-w-[44px] min-h-[44px] px-2.5 py-1 rounded-xl btn-gold text-[11px] font-bold tabular-nums"
                          >
                            +{refundGold.toLocaleString('ru-RU')} зол.?
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmReset(false)}
                            className="min-w-[44px] min-h-[44px] px-2 py-1 rounded-xl bg-white/10 text-white"
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* CENTER FULL-ART STAGE WITH FLANKING SLOTS (md: 8 cols) */}
              <div
                onPointerDown={(e) => {
                  swipeStartXRef.current = e.clientX;
                }}
                onPointerUp={(e) => {
                  if (swipeStartXRef.current === null) return;
                  const dx = e.clientX - swipeStartXRef.current;
                  swipeStartXRef.current = null;
                  if (Math.abs(dx) >= 45) stepHero(dx < 0 ? 1 : -1);
                }}
                className="hidden md:flex md:col-span-8 order-1 md:order-2 relative items-center justify-between gap-2 sm:gap-4 px-1 sm:px-3 py-2 select-none touch-pan-y"
              >
                {/* Left Flank Slots: Artifact + Role Emblem */}
                <div className="flex flex-col gap-3 z-10 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      SFX.play('click');
                      setDetailTab('artifacts');
                    }}
                    className={`min-w-[44px] min-h-[44px] w-[62px] h-[62px] sm:w-[74px] sm:h-[74px] rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 transition-transform hover:scale-105 shadow-xl ${
                      equippedItem
                        ? 'bg-gradient-to-b from-[var(--ink-300)] to-[var(--ink-700)] border-[var(--brass)]'
                        : 'bg-[var(--ink-800)]/85 border-dashed border-white/25 hover:border-[var(--jade-soft)]/60'
                    }`}
                    title={equippedItem ? `${equippedItem.name}: ${equippedItem.desc}` : 'Выбрать артефакт'}
                  >
                    {equippedItem && equippedItemGlyph ? (
                      <>
                        <span className="text-xl sm:text-2xl leading-none">{equippedItemGlyph.icon}</span>
                        <span className="text-[9px] sm:text-[10px] font-bold text-[var(--paper)] truncate max-w-[90%]">
                          {equippedItemTier > 0 ? `+${equippedItemTier}` : equippedItemGlyph.short}
                        </span>
                      </>
                    ) : (
                      <>
                        <Shield className="w-5 h-5 text-[var(--jade-5)]" />
                        <span className="text-[9px] font-semibold text-[var(--paper-2)]">Артефакт</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      SFX.play('click');
                      setDetailTab('power');
                    }}
                    className="min-w-[44px] min-h-[44px] w-[62px] h-[62px] sm:w-[74px] sm:h-[74px] rounded-2xl bg-gradient-to-b from-[var(--ink-400)] to-[var(--ink-800)] border-2 border-[var(--jade-4)]/55 flex flex-col items-center justify-center gap-0.5 transition-transform hover:scale-105 shadow-xl"
                    title={`Эмблема «${activeEmblemDef.title}» Ур. ${activeEmblemLvl}`}
                  >
                    <span className="text-xl sm:text-2xl leading-none">{activeEmblemDef.icon}</span>
                    <span className="text-[9px] sm:text-[10px] font-extrabold text-[var(--jade-pale)] tabular-nums">
                      Ур.{activeEmblemLvl}
                    </span>
                  </button>
                </div>

                {/* Center Hero Spotlight Portrait + Prev/Next Arrows */}
                <div className="relative flex-1 flex flex-col items-center justify-center min-w-0">
                  <button
                    type="button"
                    onClick={() => stepHero(-1)}
                    aria-label="Предыдущий герой"
                    className="absolute left-0 top-1/2 -translate-y-1/2 z-20 w-11 h-12 rounded-2xl bg-[var(--ink-900)]/70 hover:bg-[var(--ink-500)]/90 border border-[var(--brass)]/28 text-[var(--paper)] flex items-center justify-center transition-colors"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>

                  <div className="relative">
                    {levelBurst && (
                      <div
                        key={levelBurst.seq}
                        className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 z-30 whitespace-nowrap px-3 py-0.5 rounded-full bg-[var(--ink-600)] border border-[var(--brass)] text-xs font-bold text-[var(--jade-3)] shadow-lg animate-float-rise"
                      >
                        {levelBurst.hp > 0
                          ? `+${levelBurst.hp} ОЗ · +${levelBurst.atk} АТК`
                          : 'Уровень повышен'}
                      </div>
                    )}

                    <div
                      className={`w-[172px] h-[230px] sm:w-[216px] sm:h-[288px] rounded-[26px] p-[3px] shadow-[0_20px_50px_rgba(0,0,0,0.65)] bg-gradient-to-b ${getTierCardFrame(
                        hero.tier,
                        unlocked
                      )}`}
                    >
                      <div className="relative w-full h-full rounded-[23px] overflow-hidden bg-[var(--ink-900)]">
                        <img
                          key={levelBurst ? `${activeId}-${levelBurst.seq}` : activeId}
                          src={ArtStore.getPortraitSrc(activeId)}
                          alt={hero.name}
                          referrerPolicy="no-referrer"
                          className={`w-full h-full object-cover object-top ${
                            !unlocked ? 'grayscale-[65%]' : ''
                          } ${levelBurst && !prog.lite ? 'animate-level-flash' : ''}`}
                        />
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[var(--ink-900)]/90 to-transparent" />
                        <div className="absolute bottom-2.5 inset-x-0 text-center text-[11px] font-bold text-[var(--paper)] drop-shadow">
                          {hero.ultName}
                        </div>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => stepHero(1)}
                    aria-label="Следующий герой"
                    className="absolute right-0 top-1/2 -translate-y-1/2 z-20 w-11 h-12 rounded-2xl bg-[var(--ink-900)]/70 hover:bg-[var(--ink-500)]/90 border border-[var(--brass)]/28 text-[var(--paper)] flex items-center justify-center transition-colors"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>

                  {isResonated && (
                    <div className="mt-2 text-[11px] text-[var(--jade-3)] font-semibold text-center">
                      Усилен Святилищем Резонанса до Ур. {effLevel}
                    </div>
                  )}
                </div>

                {/* Right Flank Slots: Soul Vessel + Combo/Faction */}
                <div className="flex flex-col gap-3 z-10 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      SFX.play('click');
                      setDetailTab('power');
                    }}
                    className={`min-w-[44px] min-h-[44px] relative w-[62px] h-[62px] sm:w-[74px] sm:h-[74px] rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 transition-transform hover:scale-105 shadow-xl ${
                      svUnlocked
                        ? 'bg-gradient-to-b from-[var(--ink-ember)] to-[var(--ink-coal)] border-[var(--brass)]'
                        : 'bg-[var(--ink-800)]/85 border-[var(--brass)]/28 opacity-75'
                    }`}
                    title={`Сосуд Души · Ур. ${soulVessel}/${MAX_SOUL_VESSEL}`}
                  >
                    <Flame className={`w-5 h-5 sm:w-6 sm:h-6 ${svUnlocked ? 'text-[var(--brass-soft)]' : 'text-[var(--muted)]'}`} />
                    <span className="text-[9px] sm:text-[10px] font-black text-[var(--paper)] tabular-nums">
                      Ур.{soulVessel}
                    </span>
                    <span className="flex items-center gap-0.5">
                      {[0, 1, 2].map((d) => (
                        <span
                          key={d}
                          className={`w-1.5 h-1.5 rotate-45 ${
                            d < svDiamonds ? 'bg-[var(--cinnabar-3)]' : 'bg-white/20'
                          }`}
                        />
                      ))}
                    </span>
                    {(canUpgradeSv || canClaimGallery) && (
                      <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[var(--danger)] text-white text-[9px] font-black flex items-center justify-center">
                        !
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      SFX.play('click');
                      setDetailTab('skills');
                    }}
                    className="min-w-[44px] min-h-[44px] w-[62px] h-[62px] sm:w-[74px] sm:h-[74px] rounded-2xl bg-gradient-to-b from-[var(--ink-600)] to-[var(--ink-900)] border-2 border-[var(--brass)]/32 hover:border-[var(--brass)]/60 flex flex-col items-center justify-center gap-1 transition-transform hover:scale-105 shadow-xl overflow-hidden"
                    title={
                      comboPair
                        ? `Связка «${comboPair.name}»`
                        : `Навыки и фракция ${heroFactionLabel(activeId)}`
                    }
                  >
                    {partnerId ? (
                      <>
                        <img
                          src={ArtStore.getPortraitSrc(partnerId)}
                          alt={HERO_DB[partnerId].name}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full object-cover object-top border border-[var(--brass)]"
                        />
                        <span className="text-[9px] font-bold text-[var(--brass-soft)] truncate max-w-[90%]">
                          Связка
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="flex items-center gap-0.5">
                          {getHeroFactions(activeId).map((f) => (
                            <Sparkles
                              key={f}
                              className={getHeroFactions(activeId).length > 1 ? 'w-3.5 h-3.5' : 'w-5 h-5'}
                              style={{ color: FACTIONS[f].color }}
                            />
                          ))}
                        </span>
                        <span className="text-[9px] font-bold text-[var(--paper)] truncate max-w-[90%]">
                          {heroFactionLabel(activeId, true)}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* DETAILED INSPECTOR PANEL (Skills / Artifacts / Power) */
            <div className="flex-1 surface-panel rounded-2xl p-3 sm:p-5 space-y-3 sm:space-y-4 overflow-y-auto">
              {/* Compact Hero Header inside Inspector Tabs */}
              <div className="flex items-center justify-between gap-3 pb-2.5 sm:pb-3 border-b border-[var(--brass)]/22">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={ArtStore.getPortraitSrc(activeId)}
                    alt={hero.name}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-2xl object-cover object-top border border-[var(--brass)]/80 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <div className="font-display text-lg sm:text-xl font-bold text-[var(--paper)] break-words">
                        {hero.name}
                      </div>
                      {NEW_HERO_SET.has(activeId) && <NewHeroBadge />}
                    </div>
                    <div className="text-xs text-[var(--paper-2)] tabular-nums">
                      {unlocked ? `Ур. ${effLevel} · БМ ${power.toLocaleString('ru-RU')}` : `Осколки ${currentShards}/${needShards}`}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => stepHero(-1)}
                    aria-label="Предыдущий герой"
                    className="w-11 h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-[var(--paper)] flex items-center justify-center"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepHero(1)}
                    aria-label="Следующий герой"
                    className="w-11 h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-[var(--paper)] flex items-center justify-center"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {detailTab === 'skills' && (
                <div className="divide-y divide-white/8">
                  {hero.passiveName && (
                    <div className="pb-4">
                      <div className="text-xs font-bold text-[var(--jade-pale)]">
                        Пассивный навык · {hero.passiveName}
                      </div>
                      <p className="text-sm text-[var(--paper)] mt-1 leading-relaxed">{hero.passiveDesc}</p>
                    </div>
                  )}

                  <div className="py-4">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--brass-soft)]">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Ультимейт · {hero.ultName}</span>
                    </div>
                    <p className="text-sm text-[var(--paper)] mt-1 leading-relaxed">{HERO_TACTICS[activeId][0]}</p>
                    <p className="text-xs text-[var(--paper-2)] mt-1.5 leading-relaxed">
                      Совет: {HERO_TACTICS[activeId][1]}
                    </p>
                  </div>

                  <div className="pt-4">
                    {comboPair && partnerId ? (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => {
                              SFX.play('click');
                              onSelectHero(partnerId);
                            }}
                            className="min-w-[44px] min-h-[44px] shrink-0 rounded-full hover:scale-105 transition-transform"
                            title={`Перейти к ${HERO_DB[partnerId].name}`}
                          >
                            <img
                              src={ArtStore.getPortraitSrc(partnerId)}
                              alt={HERO_DB[partnerId].name}
                              referrerPolicy="no-referrer"
                              className="w-12 h-12 rounded-full object-cover object-top border border-[var(--brass)]"
                            />
                          </button>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-semibold text-[var(--brass-soft)]">
                              Связка «{comboPair.name}» · {HERO_DB[comboPair.from].name} →{' '}
                              {HERO_DB[comboPair.to].name}
                            </div>
                            <div className="text-xs text-[var(--paper-2)] leading-snug mt-0.5">{comboPair.desc}</div>
                          </div>
                        </div>

                        {partnerUnlocked && !partnerInMain && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!prog.squad.includes(partnerId)) onToggleSquad(partnerId);
                              else onPromoteHero(partnerId);
                            }}
                            className="min-w-[44px] min-h-[44px] px-3.5 rounded-2xl btn-gold text-xs font-bold shrink-0"
                          >
                            Взять {HERO_DB[partnerId].name}
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="text-xs sm:text-sm text-[var(--paper)] space-y-1">
                        {getHeroFactions(activeId).map((f, idx) => (
                          <div key={f}>
                            {idx === 0 ? 'Фракция' : 'Вторая фракция'}{' '}
                            <strong className="text-white">{FACTIONS[f].name}</strong>
                            {': '}
                            {FACTIONS[f].bonus}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {detailTab === 'artifacts' && (
                <div className="space-y-2.5 sm:space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[var(--paper-2)]">
                      {unlocked
                        ? 'Выбери артефакт (закалка общая из Кузницы)'
                        : 'Открой героя в Храме Призыва, чтобы надеть артефакт'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        SFX.play('click');
                        onOpenForge();
                      }}
                      className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl font-bold text-[var(--jade-pale)] hover:text-white inline-flex items-center gap-1"
                    >
                      <Hammer className="w-3.5 h-3.5" /> В Кузницу
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {ARTIFACTS.map((item) => {
                      const equipped = unlocked && own.item === item.id;
                      const tier = getItemTier(prog, item.id);
                      const glyph = ITEM_GLYPHS[item.id];
                      const isRec = RECOMMENDED_ITEMS[activeId]?.includes(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => onEquipItem(activeId, equipped ? null : item.id)}
                          className={`min-w-[44px] min-h-[44px] min-w-0 rounded-2xl px-3 py-2 text-left border transition-colors disabled:opacity-45 flex items-start justify-between gap-2 ${
                            equipped
                              ? 'bg-[var(--ink-400)] border-[var(--brass)]/85 text-white'
                              : 'bg-white/[0.03] border-[var(--brass)]/20 text-[var(--paper)] hover:bg-white/[0.07]'
                          }`}
                        >
                          <div className="flex items-start gap-2 min-w-0 flex-1">
                            <span className="text-base leading-none mt-0.5 shrink-0">{glyph.icon}</span>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs sm:text-sm font-semibold leading-tight flex items-center gap-1.5 flex-wrap">
                                <span className="break-words">{item.name}</span>
                                {tier > 0 && (
                                  <span className="text-xs font-bold text-[var(--brass-soft)] tabular-nums">+{tier}</span>
                                )}
                                {isRec && (
                                  <span className="text-[10px] font-bold text-[var(--jade-3)]">★ Рек.</span>
                                )}
                              </div>
                              <div className="text-[11px] text-[var(--paper-2)] mt-0.5 leading-snug break-words">
                                {item.desc}
                              </div>
                            </div>
                          </div>
                          {equipped && <Check className="w-4 h-4 text-[var(--brass-soft)] shrink-0 mt-0.5" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {detailTab === 'power' && (
                <div className="space-y-2.5 sm:space-y-3">
                  {/* Заголовок лестницы прокачки */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[var(--brass-light)]">
                      Лестница прокачки
                    </div>
                    <div className="flex flex-wrap items-center gap-1 text-[10px] font-bold tabular-nums text-[var(--paper-2)]">
                      <span className="px-1.5 py-0.5 rounded-full bg-white/[0.06] border border-[var(--brass)]/25">3★</span>
                      <span className="px-1.5 py-0.5 rounded-full bg-white/[0.06] border border-[var(--brass)]/25">Ур. {effLevel}</span>
                      <span className="px-1.5 py-0.5 rounded-full bg-[var(--cinnabar-4)]/15 border border-[var(--brass)]/40 text-[var(--brass-light)]">
                        Пробуждение {awakenedTier}/{AWAKEN_MAX}
                      </span>
                    </div>
                  </div>

                  {/* 1. Пробуждение */}
                  <div className="rounded-2xl border border-[var(--brass)]/22 bg-[var(--ink-600)]/60 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[var(--brass-soft)] flex items-center gap-1.5">
                          <span className="w-4 h-4 rounded-full bg-[var(--cinnabar-4)] text-[var(--ink-maroon)] text-[10px] font-black flex items-center justify-center shrink-0">1</span>
                          <Sparkles className="w-4 h-4 text-[var(--brass-3)] shrink-0" />
                          Пробуждение · {awakenedTier} / {AWAKEN_MAX}
                        </div>
                        <div className="text-[11px] text-[var(--paper)] mt-0.5 leading-snug tabular-nums">
                          {awakenedTier > 0
                            ? `Параметры +${Math.round(awakenedTier * AWAKEN_STAT_PER_TIER * 100)}% · урон ульты +${Math.round(awakenedTier * AWAKEN_ULT_PER_TIER * 100)}% · золотая аура`
                            : 'На 3★: за ступень +8% параметров, +6% урона ульты'}
                        </div>
                        {!awCheck.maxed && !awCheck.ok && (
                          <div className="text-[11px] text-[var(--brass-3)]/90 mt-0.5">{awCheck.reason}</div>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={!awCheck.ok}
                        onClick={() => onAwakenHero(activeId)}
                        className="min-w-[44px] min-h-[44px] px-3 rounded-2xl btn-gold disabled:opacity-40 text-xs font-bold flex items-center gap-1.5 tabular-nums shrink-0"
                      >
                        {awCheck.maxed ? (
                          'Максимум'
                        ) : (
                          <>
                            Пробудить · <Coins className="w-3.5 h-3.5" /> {awCheck.gold.toLocaleString('ru-RU')} · ✦{' '}
                            {awCheck.shards}
                          </>
                        )}
                      </button>
                    </div>
                    <div className="flex gap-1.5">
                      {Array.from({ length: AWAKEN_MAX }).map((_, i) => (
                        <div
                          key={i}
                          className={`h-1.5 flex-1 rounded-full overflow-hidden ${
                            i < awakenedTier
                              ? 'bg-gradient-to-r from-[var(--cinnabar-2)] to-[var(--cinnabar-4)]'
                              : 'bg-white/10'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {/* 2. Сосуд Души */}
                  <div className="rounded-2xl border border-[var(--brass)]/22 bg-[var(--ink-600)]/60 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[var(--brass-soft)] flex items-center gap-1.5">
                          <span className="w-4 h-4 rounded-full bg-[var(--cinnabar-4)] text-[var(--ink-maroon)] text-[10px] font-black flex items-center justify-center shrink-0">2</span>
                          <Flame className="w-4 h-4 text-[var(--brass-soft)] shrink-0" />
                          Сосуд Души · Ур. {soulVessel} / {MAX_SOUL_VESSEL}
                        </div>
                        <div className="text-[11px] text-[var(--paper)] mt-0.5 leading-snug tabular-nums">
                          {svUnlocked
                            ? `Параметры +${Math.round(soulVessel * 2.5)}% · урон ульты +${soulVessel * 2}%`
                            : 'Открывается на 3★ (копии — в Храме Призыва)'}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!canUpgradeSv}
                        onClick={() => onUpgradeSoulVessel(activeId)}
                        className="min-w-[44px] min-h-[44px] px-3 rounded-2xl btn-gold disabled:opacity-40 text-xs font-bold flex items-center gap-1.5 tabular-nums shrink-0"
                      >
                        {soulVessel >= MAX_SOUL_VESSEL ? (
                          'Максимум'
                        ) : !svUnlocked ? (
                          'Нужно 3★'
                        ) : (
                          <>
                            Усилить · <Coins className="w-3.5 h-3.5" /> {svCost.toLocaleString('ru-RU')}
                          </>
                        )}
                      </button>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[var(--cinnabar-2)] to-[var(--cinnabar-4)] transition-[width] duration-300"
                        style={{ width: `${Math.round((soulVessel / MAX_SOUL_VESSEL) * 100)}%` }}
                      />
                    </div>
                  </div>

                  {/* 3. Эмблема роли */}
                  <div className="rounded-2xl border border-[var(--brass)]/22 bg-[var(--ink-600)]/60 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[var(--brass-soft)] font-bold flex items-center gap-1.5 min-w-0">
                        <span className="w-4 h-4 rounded-full bg-[var(--cinnabar-4)] text-[var(--ink-maroon)] text-[10px] font-black flex items-center justify-center shrink-0">3</span>
                        <span className="break-words">
                          Эмблема роли: {hero.role} (Ур. {activeEmbBonus.level}/{MAX_EMBLEM_LEVEL})
                        </span>
                      </span>
                      <span className="text-[11px] text-[var(--paper)] tabular-nums">
                        +{Math.round((activeEmbBonus.hpMult - 1) * 100)}% ОЗ · +
                        {Math.round((activeEmbBonus.atkMult - 1) * 100)}% АТК · +
                        {Math.round((activeEmbBonus.defMult - 1) * 100)}% ЗАЩ
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {EMBLEM_DEFS.map((emb) => {
                        const lvl = getEmblemLevel(prog, emb.id);
                        const isMax = lvl >= MAX_EMBLEM_LEVEL;
                        const cost = getEmblemUpgradeCost(lvl);
                        const canAfford = !isMax && prog.gold >= cost;
                        const isCurrentRole = emb.id === activeRoleId;
                        return (
                          <div
                            key={emb.id}
                            className={`min-w-0 rounded-2xl border px-3 py-2 flex items-center justify-between gap-2 ${
                              isCurrentRole
                                ? 'bg-[var(--ink-400)]/90 border-[var(--brass)]/75'
                                : 'bg-white/[0.03] border-[var(--brass)]/20'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-base leading-none shrink-0">{emb.icon}</span>
                                <span className="text-xs font-semibold text-white break-words">{emb.title}</span>
                                <span className="text-xs font-bold text-[var(--brass-soft)] tabular-nums shrink-0">
                                  {lvl}/{MAX_EMBLEM_LEVEL}
                                </span>
                              </div>
                              <div className="text-[11px] text-[var(--paper-2)] leading-snug break-words">{emb.desc}</div>
                            </div>
                            <button
                              type="button"
                              disabled={!canAfford}
                              onClick={() => onUpgradeEmblem(emb.id)}
                              className={`min-h-[44px] min-w-[44px] px-2.5 rounded-xl text-xs font-bold tabular-nums shrink-0 ${
                                isMax
                                  ? 'bg-white/8 text-[var(--paper-2)] cursor-default'
                                  : 'btn-gold disabled:opacity-35'
                              }`}
                            >
                              {isMax ? 'МАКС' : `↑ ${cost}`}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* 4. Награда Галереи */}
                  {canClaimGallery && (
                    <div className="rounded-2xl border border-[var(--brass)]/22 bg-[var(--ink-600)]/60 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs sm:text-sm text-[var(--paper)] flex items-center gap-2 min-w-0">
                          <BookOpen className="w-4 h-4 text-[var(--brass-soft)] shrink-0" />
                          <span className="w-4 h-4 rounded-full bg-[var(--cinnabar-4)] text-[var(--ink-maroon)] text-[10px] font-black flex items-center justify-center shrink-0">4</span>
                          <span className="break-words">Награда Галереи за открытие {hero.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onClaimGalleryReward(activeId)}
                          className="min-w-[44px] min-h-[44px] px-3 rounded-xl btn-gold text-xs font-extrabold flex items-center gap-1.5 tabular-nums shrink-0"
                        >
                          <Gem className="w-3.5 h-3.5" /> +{GALLERY_REWARD_DIAMONDS}
                        </button>
                      </div>
                    </div>
                  )}

                </div>
              )}
            </div>
          )}

          {/* BOTTOM 3-BUTTON ACTION BAR (Screenshot 1 Style: Cyan — Gold (+1 / +5) — Cyan, mobile-friendly) */}
          <div className="sticky bottom-0 z-20 lg:static rounded-2xl p-3 border border-[var(--brass)]/30 bg-[var(--ink-800)]/95 backdrop-blur-md shadow-[0_14px_36px_rgba(11,10,17,0.55),inset_0_1px_0_rgba(255,255,255,0.09)] lg:bg-[var(--ink-800)]/95">
            {unlocked ? (
              <div className="grid grid-cols-12 gap-2 items-center">
                {/* Left Cyan Button: Quick Unequip / Forge */}
                <button
                  type="button"
                  onClick={() => {
                    if (own.item) {
                      onEquipItem(activeId, null);
                    } else {
                      SFX.play('click');
                      onOpenForge();
                    }
                  }}
                  className="min-w-[44px] order-2 sm:order-1 col-span-6 sm:col-span-3 min-h-[44px] sm:min-h-[46px] px-2.5 rounded-2xl bg-gradient-to-b from-[var(--jade-mid)] to-[var(--jade-deep-2)] hover:from-[var(--jade-mid)] hover:to-[var(--jade-deep-2)] border border-[var(--jade-soft)]/45 text-white text-xs sm:text-sm font-bold transition-colors leading-tight break-words"
                >
                  {own.item ? 'Быстро снять' : 'Кузница'}
                </button>

                {/* Center Gold CTA: Level Up +1 (holdable) & +5 (now visible on mobile too!) */}
                <div className="order-1 sm:order-2 col-span-12 sm:col-span-6 grid grid-cols-5 gap-1.5">
                  <button
                    type="button"
                    disabled={!canAfford1}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      startHoldUpgrade();
                    }}
                    onPointerUp={stopHoldUpgrade}
                    onPointerLeave={stopHoldUpgrade}
                    onPointerCancel={stopHoldUpgrade}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        triggerUpgrade(1);
                      }
                    }}
                    className="min-w-[44px] col-span-3 min-h-[46px] px-2.5 rounded-2xl btn-gold disabled:opacity-40 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 select-none leading-tight"
                    title="Нажми или удерживай для быстрой прокачки"
                  >
                    <ArrowUpCircle className="w-4 h-4 shrink-0" />
                    <span>Ур. +1</span>
                    <span className="tabular-nums text-[11px] font-black inline-flex items-center gap-0.5">
                      · <Coins className="w-3 h-3" /> {cost1.toLocaleString('ru-RU')}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!canAfford5}
                    onClick={() => triggerUpgrade(5)}
                    className="min-w-[44px] col-span-2 min-h-[46px] px-2 rounded-2xl btn-emerald disabled:opacity-35 font-bold text-xs flex flex-col items-center justify-center leading-tight tabular-nums"
                  >
                    <span>+5 ур.</span>
                    <span className="text-[10px] opacity-90">{cost5.toLocaleString('ru-RU')}</span>
                  </button>
                </div>

                {/* Right Cyan Button: Quick Equip Recommended Artifact */}
                <button
                  type="button"
                  onClick={handleQuickEquipHero}
                  className="min-w-[44px] order-3 col-span-6 sm:col-span-3 min-h-[44px] sm:min-h-[46px] px-2.5 rounded-2xl bg-gradient-to-b from-[var(--jade-mid)] to-[var(--jade-deep-2)] hover:from-[var(--jade-mid)] hover:to-[var(--jade-deep-2)] border border-[var(--jade-soft)]/45 text-white text-xs sm:text-sm font-bold transition-colors leading-tight break-words"
                >
                  Быстро надеть
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[var(--cinnabar-2)] to-[var(--cinnabar-4)]"
                    style={{ width: `${Math.min(100, Math.round((currentShards / needShards) * 100))}%` }}
                  />
                </div>
                {canCraftShards ? (
                  <button
                    type="button"
                    onClick={() => onUnlockHeroFromShards(activeId)}
                    className="min-w-[44px] w-full min-h-[46px] rounded-2xl btn-gold font-display text-lg font-bold flex items-center justify-center gap-2"
                  >
                    <Sparkles className="w-4 h-4" /> Собрать из осколков
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      SFX.play('click');
                      onOpenSummon();
                    }}
                    className="min-w-[44px] w-full min-h-[46px] rounded-2xl btn-gold font-display text-lg font-bold flex items-center justify-center gap-2"
                  >
                    <Sparkles className="w-4 h-4" /> Призвать в Храме ({currentShards}/{needShards})
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT VERTICAL TAB RAIL (Desktop: right rail; Mobile: sleek 4-tab bar) */}
        <aside className="order-first lg:order-none sticky top-[64px] sm:top-[70px] lg:static z-30 w-full lg:w-[88px] shrink-0 rounded-2xl bg-[var(--ink-800)]/95 backdrop-blur-md lg:bg-[var(--ink-800)]/95 border border-[var(--brass)]/22 p-1.5 grid grid-cols-4 lg:flex lg:flex-col gap-1.5">
          {(
            [
              ['hero', 'Обзор', User, false],
              ['power', 'Прокачка', Flame, canUpgradeSv || canClaimGallery],
              ['artifacts', 'Артефакт', Shield, false],
              ['skills', 'Навыки', Sparkles, false],
            ] as const
          ).map(([tabKey, label, Icon, alert]) => {
            const active = detailTab === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                onClick={() => {
                  SFX.play('click');
                  setDetailTab(tabKey);
                }}
                className={`min-w-[44px] relative min-h-[48px] lg:min-h-[68px] px-2 rounded-2xl flex flex-col items-center justify-center gap-1 transition-all ${
                  active
                    ? 'bg-gradient-to-b from-[var(--cinnabar-4)] via-[var(--cinnabar-4)] to-[var(--cinnabar-2)] text-[var(--ink-maroon)] border border-[var(--paper)]/70 shadow-[0_6px_16px_rgba(255,90,60,0.4)]'
                    : 'text-[var(--paper-2)] hover:bg-white/[0.06] hover:text-white border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                <span className="text-[10px] sm:text-[11px] font-bold leading-none">{label}</span>
                {alert && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--danger)] shadow" />
                )}
              </button>
            );
          })}
        </aside>
      </div>
    </div>
  );
};
