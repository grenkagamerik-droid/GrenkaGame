import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  Coins,
  Compass,
  Crown,
  Flame,
  Gem,
  Gift,
  Heart,
  RotateCcw,
  ScrollText,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import { ArtStore } from '../game/art';
import { SFX } from '../game/audio';
import {
  FACTIONS,
  FACTION_TOWER_MAX_FLOOR,
  FACTION_TOWER_META,
  HERO_DB,
  LABYRINTH_MAX_ROOMS,
  LABYRINTH_RELIC_MAP,
  RIVALS,
  STANDARD_FACTIONS,
  TOWER_MAX_FLOOR,
  WORLD_BOSS_TIERS,
  createDefaultLabyrinthRun,
  getActiveSquadIds,
  getClaimedWorldBossTiers,
  getDailyBlessing,
  getFactionTowerEligibleIds,
  getFactionTowerFloor,
  getFactionTowerFloorDef,
  getLabyrinthCurseReward,
  getLabyrinthMercenaryPool,
  getLabyrinthMerchantOffer,
  getLabyrinthRoomDef,
  LABYRINTH_CAMPFIRE_HEAL_PCT,
  LABYRINTH_CURSE_HP_PENALTY,
  getLeagueBook,
  getLeagueSeason,
  getLeagueSeasonOpponent,
  getLeagueTier,
  isLeagueChestReady,
  isLeagueChestClaimed,
  LEAGUE_CHEST_DIAMONDS,
  LEAGUE_CHEST_SCROLLS,
  LEAGUE_PLAYOFF_MIN_WINS,
  LEAGUE_TOURS,
  getSquadPower,
  getTowerFloorDef,
  getTowerFloorPower,
  getWorldBossClaimSummary,
} from '../game/data';
import type { GameProgress, LabyrinthRelicId, PlayableHeroId, StandardFactionId } from '../game/types';

export type ChallengesTab = 'labyrinth' | 'tower' | 'faction' | 'boss' | 'league';

interface ArenaLeagueViewProps {
  prog: GameProgress;
  selectedRival: number;
  initialTab?: ChallengesTab;
  onSelectRival: (idx: number) => void;
  onChallenge: (idx: number) => void;
  onOpenCup: () => void;
  onOpenWeekly: () => void;
  onOpenJournal: () => void;
  onStartTower: (floor: number) => void;
  onStartFactionTower: (faction: StandardFactionId, floor: number) => void;
  onStartWorldBoss: () => void;
  onClaimBossChest: (tier: number) => void;
  /** 4.4: забрать сундук лиги (все 10 туров сезона отыграны). */
  onClaimLeagueChest: () => void;
  onStartLabyrinthRoom: (room: number) => void;
  onPickLabyrinthRelic: (relicId: LabyrinthRelicId) => void;
  onSelectLabyrinthBranch: (branch: 'standard' | 'elite') => void;
  onHireLabyrinthMercenary: (heroId: PlayableHeroId) => void;
  onLabyrinthCampHeal: () => void;
  onLabyrinthEvent: (action: 'rest' | 'buy_relic' | 'buy_heal' | 'accept_curse' | 'skip') => void;
  onResetLabyrinth: () => void;
}

export const ArenaLeagueView: React.FC<ArenaLeagueViewProps> = ({
  prog,
  selectedRival,
  initialTab = 'labyrinth',
  onSelectRival,
  onChallenge,
  onOpenCup,
  onOpenWeekly,
  onOpenJournal,
  onStartTower,
  onStartFactionTower,
  onStartWorldBoss,
  onClaimBossChest,
  onClaimLeagueChest,
  onStartLabyrinthRoom,
  onPickLabyrinthRelic,
  onSelectLabyrinthBranch,
  onHireLabyrinthMercenary,
  onLabyrinthCampHeal,
  onLabyrinthEvent,
  onResetLabyrinth,
}) => {
  const [tab, setTab] = useState<ChallengesTab>(initialTab);
  const tabRailRef = useRef<HTMLDivElement | null>(null);
  // 7.2: на телефоне пять вкладок не влезают в 390px — активная («Лига ИИ» при входе
  // из Арены) должна оказаться в зоне видимости, иначе непонятно, где ты находишься.
  useEffect(() => {
    const rail = tabRailRef.current;
    const el = rail?.querySelector<HTMLElement>('[data-tab-active="true"]');
    if (!rail || !el) return;
    const rr = rail.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    if (er.left < rr.left) rail.scrollLeft -= rr.left - er.left + 8;
    else if (er.right > rr.right) rail.scrollLeft += er.right - rr.right + 8;
  }, [tab]);
  const [mercDrawerOpen, setMercDrawerOpen] = useState(false);

  const dailyBlessing = getDailyBlessing();

  // Labyrinth derived state
  const lab = prog.labyrinth || createDefaultLabyrinthRun();
  const labRoom = Math.min(LABYRINTH_MAX_ROOMS, Math.max(1, lab.room));
  const labBranch = lab.branch ?? 'standard';
  const labRoomDef = getLabyrinthRoomDef(labRoom, prog, labBranch);
  const baseLabSquadIds = getActiveSquadIds(prog);
  const labSquadIds =
    lab.mercenaryId && !baseLabSquadIds.includes(lab.mercenaryId)
      ? [...baseLabSquadIds.slice(0, Math.max(0, baseLabSquadIds.length - 1)), lab.mercenaryId]
      : baseLabSquadIds;
  const labMercPool = lab.mercenaryPool?.length ? lab.mercenaryPool : getLabyrinthMercenaryPool(prog);
  const hasPendingRelics = lab.pendingChoices.length > 0;
  const labEventDone = (lab.eventsDone ?? []).includes(labRoom);
  const labEvent = labRoomDef.event;
  const labEventPending = labEvent !== null && !labEventDone && !lab.completed;
  const merchantOffer = getLabyrinthMerchantOffer(lab);
  const curseRelic = getLabyrinthCurseReward(lab);
  const anySquadDamaged = labSquadIds.some((id) => (lab.allyHpPct[id] ?? 1) < 0.99);

  const totalFactionFloors = STANDARD_FACTIONS.reduce(
    (s, f) => s + Math.min(FACTION_TOWER_MAX_FLOOR, Math.max(0, getFactionTowerFloor(prog, f) - 1)),
    0
  );

  // Tower derived state (бесконечная башня: после 40-го яруса прогресс не капится)
  const rawTowerFloor = Math.max(1, prog.towerFloor ?? 1);
  const currentFloor = rawTowerFloor;
  const towerCompleted = false;
  const towerInfinite = currentFloor > TOWER_MAX_FLOOR;
  const floorDef = getTowerFloorDef(currentFloor);
  const floorPower = getTowerFloorPower(currentFloor, prog.format);
  const squadPower = getSquadPower(prog);
  const towerRatio = floorPower > 0 ? squadPower / floorPower : 1.5;
  const towerScene = ArtStore.bundle.scenes[floorDef.chapterSceneIdx];

  const previewStart = Math.max(1, currentFloor - 4);
  const previewFloors = Array.from({ length: 5 }, (_, idx) => previewStart + idx);

  // World Boss derived state
  const bossBest = prog.worldBossBest ?? 0;
  // Взятые сундуки: считаем реально полученные, а не max tier.
  const bossClaimedTiers = getClaimedWorldBossTiers(prog);
  const claimableBossCount = WORLD_BOSS_TIERS.filter(
    (t) => getWorldBossClaimSummary(prog, t.tier) !== null
  ).length;

  // League derived state
  const rival = RIVALS[selectedRival];
  const book = getLeagueBook(prog);
  const pastMatch = book.log.find((x) => x.id === selectedRival);
  const leagueSeason = getLeagueSeason(prog);
  const leagueTier = getLeagueTier(book.order);
  const seasonOpponent = getLeagueSeasonOpponent(prog);
  const seasonStatusLabel =
    leagueSeason.status === 'active'
      ? `Тур ${Math.min(leagueSeason.tour + 1, LEAGUE_TOURS)}/${LEAGUE_TOURS}`
      : leagueSeason.status === 'playoff'
        ? 'Плей-офф за повышение'
        : leagueSeason.status === 'promoted'
          ? `Повышение · ${getLeagueTier(book.order).name}`
          : leagueSeason.status === 'champion'
            ? 'Гранд-чемпион Арены'
            : 'Сезон завершён';
  const sceneIdx = [1, 2, 0][selectedRival % 3] ?? 0;
  const sceneUrl = ArtStore.bundle.scenes[sceneIdx];
  const leaderId = rival.ids[0];

  return (
    <div className="space-y-5 animate-screen-in">
      {/* CLEAN 5-MODE SEGMENTED SWITCHER: одна строка с горизонтальным скроллом на мобиле, липкая под шапкой */}
      <div ref={tabRailRef} className="sticky top-[62px] z-20 flex sm:grid sm:grid-cols-5 gap-1.5 p-1.5 rounded-2xl bg-[#1f0f3d]/95 sm:bg-white/[0.04] border border-[#b08aff]/22 backdrop-blur-md overflow-x-auto no-scrollbar">
        {(
          [
            ['labyrinth', 'Лабиринт', Compass, hasPendingRelics ? '!' : lab.completed ? `${LABYRINTH_MAX_ROOMS}/${LABYRINTH_MAX_ROOMS}` : `${labRoom}/${LABYRINTH_MAX_ROOMS}`],
            ['tower', 'Башня Зари', Sparkles, currentFloor > TOWER_MAX_FLOOR ? `${currentFloor} · ∞` : `${currentFloor}/${TOWER_MAX_FLOOR}`],
            ['faction', 'Башни фракций', Crown, `${totalFactionFloors}/${FACTION_TOWER_MAX_FLOOR * 4}`],
            ['boss', 'Мировой Лорд', Flame, claimableBossCount > 0 ? `+${claimableBossCount}` : '45 с'],
            ['league', 'Лига ИИ', Trophy, 'Равный'],
          ] as const
        ).map(([key, label, Icon, meta]) => {
          const active = tab === key;
          const highlightMeta =
            (key === 'labyrinth' && hasPendingRelics) || (key === 'boss' && claimableBossCount > 0);
          return (
            <button
              key={key}
              type="button"
              data-tab-active={active ? 'true' : 'false'}
              onClick={() => {
                SFX.play('click');
                setTab(key);
              }}
              className={`min-w-[44px] shrink-0 min-h-[44px] px-2.5 rounded-2xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#46288e] text-[#fff2cf] shadow-sm'
                  : 'text-[#bfade8] hover:text-white'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#f3ca72]' : 'opacity-75'}`} />
              <span>{label}</span>
              <span
                className={`text-xs tabular-nums ${
                  highlightMeta
                    ? 'px-1.5 py-0.5 rounded-full bg-[#f0be54] text-[#2b1502] font-bold text-[10px]'
                    : 'hidden xl:inline text-[#92a3bd]'
                }`}
              >
                {meta}
              </span>
            </button>
          );
        })}
      </div>

      {/* DAILY FACTION BLESSING STRIP */}
      {tab !== 'league' && (
        <div className="rounded-2xl bg-white/[0.035] border border-[#b08aff]/22 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: dailyBlessing.color }}
            />
            <span className="font-bold text-[#f3ca72]">Благословение дня:</span>
            <span className="text-white font-semibold">{dailyBlessing.name} (+ Эвира, гибриды)</span>
          </div>
          <span className="text-[#cfbaf4]">{dailyBlessing.bonusText}</span>
        </div>
      )}

      {/* TAB 0: LABYRINTH OF EMBERS */}
      {tab === 'labyrinth' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left: 7-Room Trail, Relics & Streamlined Camp/Mercenary Bar */}
          <div className="lg:col-span-7 surface-panel rounded-2xl p-5 flex flex-col justify-between gap-5">
            {/* Header + 7-Room Trail */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-[#7dd3fc]">
                    Подземелье · Забегов пройдено: {lab.clears}
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#fff5dc] mt-0.5">
                    Лабиринт Зари {lab.completed ? '· Пройден' : `· Зал ${labRoom}/${LABYRINTH_MAX_ROOMS}`}
                  </h2>
                </div>

                {/* Compact Progressive-Disclosure Actions (Camp Heal + Mercenary Toggle) */}
                {!lab.completed && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={lab.healsLeft <= 0 || !anySquadDamaged}
                      onClick={onLabyrinthCampHeal}
                      className="min-w-[44px] min-h-[44px] px-3 rounded-2xl btn-emerald disabled:opacity-35 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                      title="Восстановить 50% ОЗ всем героям (1 раз за забег)"
                    >
                      <Heart className="w-3.5 h-3.5" /> +50% ОЗ ({lab.healsLeft})
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        SFX.play('click');
                        setMercDrawerOpen((v) => !v);
                      }}
                      className={`min-w-[44px] min-h-[44px] px-3 rounded-2xl text-xs font-semibold border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                        lab.mercenaryId
                          ? 'bg-[#2a3960] border-[#f0c05a]/65 text-[#ffefc9]'
                          : mercDrawerOpen
                            ? 'bg-[#f0be54] border-[#fff0bd] text-[#2b1502]'
                            : 'bg-white/[0.05] border-[#b08aff]/24 text-[#d7ebf5] hover:bg-white/[0.1]'
                      }`}
                    >
                      <Crown className="w-3.5 h-3.5" />
                      <span>{lab.mercenaryId ? HERO_DB[lab.mercenaryId].name : 'Наёмник'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Progressive Mercenary Picker Drawer (Only visible when opened!) */}
              {mercDrawerOpen && !lab.completed && (
                <div className="rounded-2xl bg-[#1c1734] border border-[#f0c05a]/45 p-3.5 space-y-2.5 animate-screen-in">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#f3ca72]">
                      {lab.mercenaryId
                        ? `Наёмник в строю: ${HERO_DB[lab.mercenaryId].name} (★4)`
                        : 'Выбери бесплатную легенду на этот забег'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setMercDrawerOpen(false)}
                      className="min-w-[44px] min-h-[44px] text-[#bfade8] hover:text-white"
                    >
                      Скрыть
                    </button>
                  </div>
                  {!lab.mercenaryId && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {labMercPool.map((mid) => {
                        const mh = HERO_DB[mid];
                        return (
                          <button
                            key={mid}
                            type="button"
                            onClick={() => {
                              onHireLabyrinthMercenary(mid);
                              setMercDrawerOpen(false);
                            }}
                            className="min-w-[44px] min-h-[44px] rounded-2xl p-2.5 bg-white/[0.04] hover:bg-[#2b3b64] border border-[#b08aff]/22 text-left flex items-center gap-2.5 transition-colors"
                          >
                            <img
                              src={ArtStore.getPortraitSrc(mid)}
                              alt={mh.name}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-xl object-cover object-top border border-[#f0c05a] shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">{mh.name}</div>
                              <div className="text-[11px] text-[#f3ca72]">{mh.tier} · Нанять</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* 7-Room Clean Stepper */}
              <div className="grid grid-cols-7 gap-2">
                {Array.from({ length: LABYRINTH_MAX_ROOMS }, (_, i) => {
                  const rNum = i + 1;
                  const done = lab.completed || rNum < labRoom;
                  const active = !lab.completed && rNum === labRoom;
                  const isBossR = rNum === 4 || rNum === 7;
                  return (
                    <div
                      key={rNum}
                      className={`rounded-2xl py-2.5 px-1 text-center border transition-all ${
                        active
                          ? 'bg-[#f0be54] text-[#2b1502] border-[#fff0bd] shadow-md'
                          : done
                            ? 'bg-[#144a3a] text-emerald-100 border-emerald-400/40'
                            : isBossR
                              ? 'bg-[#3e1754] text-[#f4d4ff] border-purple-400/40'
                              : 'bg-white/[0.04] text-[#ccb7f2] border-[#b08aff]/20'
                      }`}
                    >
                      <div className="text-sm font-bold tabular-nums">
                        {done ? '✓' : isBossR ? '👑' : rNum}
                      </div>
                      <div className="text-[10px] font-medium opacity-85 truncate mt-0.5">
                        {isBossR ? 'Босс' : `Зал ${rNum}`}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* PENDING 1-OF-3 RELIC CHOICE OR ACTIVE RELICS */}
            {hasPendingRelics ? (
              <div className="rounded-2xl bg-[#250d40] border border-[#f2c864]/75 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <span className="font-bold text-[#f4cb6e] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" /> Выбери 1 из 3 реликвий
                  </span>
                  <span className="text-xs text-[#bfade8]">На весь забег</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {lab.pendingChoices.map((rid) => {
                    const rel = LABYRINTH_RELIC_MAP[rid];
                    if (!rel) return null;
                    return (
                      <button
                        key={rid}
                        type="button"
                        onClick={() => onPickLabyrinthRelic(rid)}
                        className="min-w-[44px] min-h-[44px] rounded-2xl p-3.5 bg-[#24294c] hover:bg-[#2b3962] border border-[#b08aff]/24 hover:border-[#f2c864] text-left flex flex-col justify-between gap-2.5 transition-all hover:-translate-y-0.5"
                      >
                        <div>
                          <div className="text-2xl leading-none">{rel.icon}</div>
                          <div className="font-display text-base font-bold text-[#ffefc9] mt-2">
                            {rel.name}
                          </div>
                          <div className="text-xs text-[#b5c5de] mt-1 leading-snug">{rel.desc}</div>
                        </div>
                        <span className="text-xs font-bold text-[#f3ca72]">Выбрать →</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 pt-2 border-t border-[#b08aff]/20">
                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <span className="font-semibold text-[#f3ca72]">
                    Собранные реликвии ({lab.relics.length})
                  </span>
                  <span className="text-xs text-[#baa8e2]">Действуют до конца забега</span>
                </div>
                {lab.relics.length === 0 ? (
                  <p className="text-xs sm:text-sm text-[#bfade8]">
                    Победи в первом зале, чтобы получить выбор из 3 реликвий Лабиринта.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {lab.relics.map((rid) => {
                      const rel = LABYRINTH_RELIC_MAP[rid];
                      if (!rel) return null;
                      return (
                        <div
                          key={rid}
                          className="rounded-2xl bg-white/[0.04] border border-[#b08aff]/20 p-2.5 flex items-center gap-2.5"
                        >
                          <span className="text-lg shrink-0">{rel.icon}</span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">{rel.name}</div>
                            <div className="text-[11px] text-[#bfade8] truncate">{rel.desc}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Clean Squad Vitality Strip */}
            <div className="pt-4 border-t border-[#b08aff]/20 space-y-2.5">
              <div className="text-xs font-medium text-[#ccb7f2]">
                Здоровье отряда переносится между залами
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {labSquadIds.map((id) => {
                  const pct = Math.round((lab.allyHpPct[id] ?? 1) * 100);
                  const isMerc = lab.mercenaryId === id;
                  return (
                    <div
                      key={id}
                      className={`rounded-2xl border p-2 flex items-center gap-2 ${
                        isMerc
                          ? 'bg-[#293258] border-[#f3ca72]/60'
                          : 'bg-white/[0.04] border-[#b08aff]/20'
                      }`}
                    >
                      <img
                        src={ArtStore.getPortraitSrc(id)}
                        alt={HERO_DB[id].name}
                        referrerPolicy="no-referrer"
                        className={`w-9 h-9 rounded-xl object-cover object-top shrink-0 ${
                          pct <= 0 ? 'grayscale opacity-45' : ''
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-white truncate flex items-center gap-1">
                          <span className="truncate">{HERO_DB[id].name}</span>
                          {isMerc && (
                            <span className="text-[9px] font-extrabold text-[#f3ca72] shrink-0">★Н</span>
                          )}
                        </div>
                        <div className="text-[11px] tabular-nums text-[#b5c5de]">{pct}%</div>
                        <div className="h-1 bg-white/10 rounded-full overflow-hidden mt-1">
                          <div
                            className={`h-full ${pct <= 30 ? 'bg-rose-400' : 'bg-emerald-400'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Current Room Briefing, Route Choice & Launch */}
          <div className="lg:col-span-5 surface-panel rounded-2xl p-5 flex flex-col justify-between gap-5">
            <div className="space-y-5">
              <div>
                <div className="text-xs font-semibold text-[#f3ca72]">
                  {lab.completed
                    ? 'Забег завершён'
                    : labRoomDef.isBoss
                      ? `Босс Лабиринта · Зал ${labRoom}/${LABYRINTH_MAX_ROOMS}`
                      : `Зал ${labRoom} из ${LABYRINTH_MAX_ROOMS}`}
                </div>
                <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#fff6e0] mt-1">
                  {lab.completed ? 'Сокровищница пройдена' : labRoomDef.title}
                </h3>
                <p className="text-xs sm:text-sm text-[#cfbaf4] mt-1.5 leading-relaxed">
                  {lab.completed
                    ? 'Все 7 залов позади. Сбрось забег, чтобы снова собрать реликвии, алмазы и свитки.'
                    : 'После победы выбери 1 из 3 реликвий. В 7-м зале ждёт Страж и +2 свитка призыва.'}
                </p>
              </div>

              {!lab.completed && (
                <>
                  {/* Лабиринт 2.0: комната-событие */}
                  {labEventPending && (
                    <div className="rounded-2xl bg-[#1c1734] border border-[#f0c05a]/55 p-3.5 space-y-2.5">
                      <div className="text-xs font-bold text-[#f3ca72]">
                        {labEvent === 'campfire'
                          ? `🔥 Костёр странников · Зал ${labRoom}`
                          : labEvent === 'merchant'
                            ? `💰 Странствующий торговец · Зал ${labRoom}`
                            : `☠️ Алтарь проклятия · Зал ${labRoom}`}
                      </div>
                      {labEvent === 'campfire' && (
                        <>
                          <p className="text-xs text-[#cfbaf4]">
                            Отряд может отдохнуть у огня: +{Math.round(LABYRINTH_CAMPFIRE_HEAL_PCT * 100)}% ОЗ всем героям.
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => onLabyrinthEvent('rest')}
                              className="min-h-[44px] px-3 rounded-2xl btn-emerald text-xs font-bold"
                            >
                              Отдохнуть (+{Math.round(LABYRINTH_CAMPFIRE_HEAL_PCT * 100)}% ОЗ)
                            </button>
                            <button
                              type="button"
                              onClick={() => onLabyrinthEvent('skip')}
                              className="min-h-[44px] px-3 rounded-2xl bg-white/[0.05] text-[#cfbaf4] text-xs font-semibold"
                            >
                              Пройти мимо
                            </button>
                          </div>
                        </>
                      )}
                      {labEvent === 'merchant' && (
                        <>
                          <p className="text-xs text-[#cfbaf4]">
                            Обмен золота на реликвию или лечение. Золото: {prog.gold.toLocaleString('ru')}.
                          </p>
                          <div className="space-y-2">
                            {merchantOffer.relicId && (
                              <button
                                type="button"
                                disabled={prog.gold < merchantOffer.relicPrice}
                                onClick={() => onLabyrinthEvent('buy_relic')}
                                className="w-full min-h-[44px] px-3 rounded-2xl btn-gold disabled:opacity-40 text-xs font-bold text-left"
                              >
                                {LABYRINTH_RELIC_MAP[merchantOffer.relicId].icon}{' '}
                                {LABYRINTH_RELIC_MAP[merchantOffer.relicId].name} — {merchantOffer.relicPrice} золота
                                <span className="block text-[11px] font-normal opacity-85">
                                  {LABYRINTH_RELIC_MAP[merchantOffer.relicId].desc}
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={prog.gold < merchantOffer.healPrice}
                              onClick={() => onLabyrinthEvent('buy_heal')}
                              className="w-full min-h-[44px] px-3 rounded-2xl btn-emerald disabled:opacity-40 text-xs font-bold"
                            >
                              Лечение отряда +{Math.round(merchantOffer.healPct * 100)}% ОЗ — {merchantOffer.healPrice} золота
                            </button>
                            <button
                              type="button"
                              onClick={() => onLabyrinthEvent('skip')}
                              className="w-full min-h-[44px] px-3 rounded-2xl bg-white/[0.05] text-[#cfbaf4] text-xs font-semibold"
                            >
                              Уйти без покупок
                            </button>
                          </div>
                        </>
                      )}
                      {labEvent === 'curse' && (
                        <>
                          <p className="text-xs text-[#cfbaf4]">
                            Алтарь даёт сильную реликвию, но отряд теряет{' '}
                            {Math.round(LABYRINTH_CURSE_HP_PENALTY * 100)}% ОЗ.
                          </p>
                          <div className="space-y-2">
                            {curseRelic && (
                              <button
                                type="button"
                                onClick={() => onLabyrinthEvent('accept_curse')}
                                className="w-full min-h-[44px] px-3 rounded-2xl bg-[#4a1436] border border-[#f0c05a]/60 text-xs font-bold text-[#ffefc9] text-left"
                              >
                                {LABYRINTH_RELIC_MAP[curseRelic].icon} {LABYRINTH_RELIC_MAP[curseRelic].name} — принять проклятие (−
                                {Math.round(LABYRINTH_CURSE_HP_PENALTY * 100)}% ОЗ)
                                <span className="block text-[11px] font-normal opacity-85">
                                  {LABYRINTH_RELIC_MAP[curseRelic].desc}
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onLabyrinthEvent('skip')}
                              className="w-full min-h-[44px] px-3 rounded-2xl bg-white/[0.05] text-[#cfbaf4] text-xs font-semibold"
                            >
                              Отказаться
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Route Selector for Non-Boss Rooms */}
                  {!labRoomDef.isBoss && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[#ccb7f2]">Маршрут зала</div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => onSelectLabyrinthBranch('standard')}
                          className={`min-w-[44px] min-h-[44px] p-3 rounded-2xl border text-left transition-colors ${
                            labBranch === 'standard'
                              ? 'bg-[#46288e] text-white border-[#f0c05a]/75'
                              : 'bg-white/[0.03] text-[#bbc9e2] border-[#b08aff]/20 hover:bg-white/[0.07]'
                          }`}
                        >
                          <div className="text-xs sm:text-sm font-bold">Обычный путь</div>
                          <div className="text-xs text-[#c4b2ea] mt-0.5">Бережёт здоровье отряда</div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectLabyrinthBranch('elite')}
                          className={`min-w-[44px] min-h-[44px] p-3 rounded-2xl border text-left transition-colors ${
                            labBranch === 'elite'
                              ? 'bg-[#3d1a38] text-white border-[#f4c95d]'
                              : 'bg-white/[0.03] text-[#bbc9e2] border-[#b08aff]/20 hover:bg-white/[0.07]'
                          }`}
                        >
                          <div className="text-xs sm:text-sm font-bold flex items-center gap-1.5">
                            <Flame className="w-4 h-4 text-amber-300" /> Элитный путь
                          </div>
                          <div className="text-xs text-amber-200/90 mt-0.5">+1 ур. врагов · +45% + свиток</div>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Enemies Row */}
                  <div className="space-y-2 pt-3 border-t border-[#b08aff]/20">
                    <div className="text-xs font-semibold text-[#ccb7f2] tabular-nums">
                      Противники · Ур. ~{labRoomDef.enemyLevel}
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {(labRoomDef.isBoss ? labRoomDef.enemies : labRoomDef.enemies.slice(0, prog.format)).map(
                        (eid, idx) => (
                          <div key={`${eid}-${idx}`} className="flex items-center gap-2">
                            <img
                              src={ArtStore.getPortraitSrc(eid)}
                              alt={HERO_DB[eid].name}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-full object-cover object-top border border-rose-400/75"
                            />
                            <span className="text-xs sm:text-sm font-medium text-[#e4f2f8]">
                              {HERO_DB[eid].name}
                            </span>
                          </div>
                        )
                      )}
                    </div>
                  </div>

                  {/* Clean Unboxed Reward Summary */}
                  <div className="pt-3 border-t border-[#b08aff]/20 flex items-center justify-between text-sm font-bold tabular-nums">
                    <span className="text-xs font-medium text-[#ccb7f2]">Награда</span>
                    <div className="flex items-center gap-4">
                      <span className="text-[#f3ca72] inline-flex items-center gap-1">
                        <Coins className="w-4 h-4" /> +{labRoomDef.goldReward}
                      </span>
                      <span className="text-[#7dd3fc] inline-flex items-center gap-1">
                        <Gem className="w-4 h-4" /> +{labRoomDef.diamondReward}
                      </span>
                      <span className="text-[#eeb8ff] inline-flex items-center gap-1">
                        <ScrollText className="w-4 h-4" /> +{labRoomDef.scrollReward}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="sticky bottom-0 z-20 -mx-1 px-1 pt-3 pb-1 bg-gradient-to-t from-[#150b2c] via-[#150b2c]/92 to-transparent">
              <div className="space-y-2.5">
              {lab.completed ? (
                  <button
                    type="button"
                    onClick={onResetLabyrinth}
                    className="min-w-[44px] w-full min-h-[52px] rounded-2xl btn-gold font-display text-xl font-bold flex items-center justify-center gap-2"
                  >
                    <RotateCcw className="w-5 h-5" /> Начать новый забег
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={hasPendingRelics || labEventPending}
                      onClick={() => onStartLabyrinthRoom(labRoom)}
                      className="min-w-[44px] w-full min-h-[52px] rounded-2xl btn-gold disabled:opacity-40 font-display text-xl font-bold flex items-center justify-center gap-2"
                    >
                      <Swords className="w-5 h-5" />
                      {hasPendingRelics
                        ? 'Выбери реликвию слева'
                        : labEventPending
                          ? 'Реши судьбу зала (событие)'
                          : `Штурм зала ${labRoom}/${LABYRINTH_MAX_ROOMS}`}
                    </button>
                    <button
                      type="button"
                      onClick={onResetLabyrinth}
                      className="min-w-[44px] w-full min-h-[44px] rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] text-[#cfbaf4] hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Начать забег заново
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: TOWER OF EMBERS (40 FLOORS) */}
      {tab === 'tower' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-7 relative min-h-[280px] lg:min-h-[440px] rounded-2xl bg-[#2b134e] overflow-hidden border border-[#b08aff]/24 shadow-xl flex flex-col justify-between">
            {towerScene ? (
              <img
                src={towerScene}
                alt={floorDef.title}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-[#412482] to-[#1a112b]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#1f0934]/95 via-[#191430]/45 to-[#1f0934]/70" />

            <div className="relative z-10 p-5 flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#f3ca72]">Бесконечное восхождение</div>
                <div className="font-display text-2xl font-bold text-white mt-0.5">
                  Башня Зари · Ярус {currentFloor}{towerInfinite ? ' · ∞' : ''}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {previewFloors.map((f) => {
                  const isBossF = f % 5 === 0;
                  const done = f < (prog.towerFloor ?? 1);
                  const active = f === currentFloor && !towerCompleted;
                  return (
                    <span
                      key={f}
                      className={`w-9 h-9 rounded-2xl flex items-center justify-center text-xs font-bold tabular-nums border ${
                        active
                          ? 'bg-[#f0be54] text-[#2b1502] border-[#fff0bd]'
                          : done
                            ? 'bg-[#144a3a]/90 text-emerald-100 border-emerald-400/40'
                            : isBossF
                              ? 'bg-[#401659]/90 text-[#f4d4ff] border-purple-400/50'
                              : 'bg-[#1b1835]/85 text-[#cfbaf4] border-[#b08aff]/28'
                      }`}
                    >
                      {done ? '✓' : isBossF ? '👑' : f}
                    </span>
                  );
                })}
              </div>
            </div>

            <div className="relative z-10 p-5 space-y-4">
              <div className="flex items-center gap-3.5 flex-wrap">
                {(floorDef.isBoss ? floorDef.enemies : floorDef.enemies.slice(0, prog.format)).map(
                  (id, i) => (
                    <div key={`${id}-${i}`} className="flex flex-col items-center gap-1.5">
                      <img
                        src={ArtStore.getPortraitSrc(id)}
                        alt={HERO_DB[id].name}
                        referrerPolicy="no-referrer"
                        className={`rounded-full object-cover object-top border-2 shadow-lg ${
                          HERO_DB[id].isBoss
                            ? 'w-16 h-16 border-[#f4c95d] ring-2 ring-rose-500/75'
                            : 'w-13 h-13 border-rose-300/80'
                        }`}
                      />
                      <span className="text-xs font-semibold text-[#eef6fa]">{HERO_DB[id].name}</span>
                    </div>
                  )
                )}
              </div>

              <div className="pt-3 border-t border-[#b08aff]/24 text-xs sm:text-sm text-[#e3e6f8]">
                <strong className="text-[#f3ca72]">Модификатор:</strong> {floorDef.modTitle} — {floorDef.modDesc}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 surface-panel rounded-2xl p-5 flex flex-col justify-between gap-5">
            <div className="space-y-5">
              <div>
                <div className="text-xs font-semibold text-[#f3ca72]">
                  {floorDef.isBoss
                    ? 'Босс-ярус · Каждые 5 этажей'
                    : towerInfinite
                      ? `Бесконечная башня · Ярус ${currentFloor} · ∞`
                      : `Этаж ${currentFloor} из ${TOWER_MAX_FLOOR}`}
                </div>
                <h2 className="font-display text-3xl font-bold text-[#fff6e0] mt-1">
                  {floorDef.title}
                </h2>
                <p className="text-xs sm:text-sm text-[#cfbaf4] mt-1.5 leading-relaxed">
                  Каждый пройденный ярус навсегда ускоряет доход AFK-сундука и приносит свитки призыва.
                </p>
              </div>

              <div className="py-3.5 border-y border-[#b08aff]/22 flex items-center justify-between text-sm font-semibold tabular-nums">
                <span className="text-emerald-300">Твоя БМ: {squadPower.toLocaleString('ru-RU')}</span>
                <span
                  className={
                    towerRatio >= 1.05
                      ? 'text-[#7dd3fc]'
                      : towerRatio >= 0.85
                        ? 'text-amber-300'
                        : 'text-rose-300'
                  }
                >
                  Ярус: {floorPower.toLocaleString('ru-RU')}
                </span>
              </div>

              <div className="flex items-center justify-between text-sm font-bold tabular-nums">
                <span className="text-xs font-medium text-[#ccb7f2]">Награда</span>
                <div className="flex items-center gap-4">
                  <span className="text-[#f3ca72] inline-flex items-center gap-1">
                    <Coins className="w-4 h-4" /> +{floorDef.goldReward}
                  </span>
                  <span className="text-[#7dd3fc] inline-flex items-center gap-1">
                    <Gem className="w-4 h-4" /> +{floorDef.diamondReward}
                  </span>
                  <span className="text-[#eeb8ff] inline-flex items-center gap-1">
                    <ScrollText className="w-4 h-4" /> +{floorDef.scrollReward}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onStartTower(currentFloor)}
              className="min-w-[44px] sticky bottom-0 z-20 shadow-[0_-10px_24px_rgba(10,4,26,0.85)] w-full min-h-[54px] rounded-2xl btn-gold font-display text-xl font-bold tracking-wide flex items-center justify-center gap-2"
            >
              <Swords className="w-5 h-5" />
              {towerInfinite ? `В бесконечную башню → Ярус ${currentFloor}` : `Штурм яруса ${currentFloor}`}
            </button>
          </div>
        </div>
      )}

      {/* TAB 1B: 4 FACTION TOWERS (ELEMENTAL TOWERS) */}
      {tab === 'faction' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {STANDARD_FACTIONS.map((faction) => {
            const meta = FACTION_TOWER_META[faction];
            const fInfo = FACTIONS[faction];
            const rawFloor = getFactionTowerFloor(prog, faction);
            const completed = rawFloor > FACTION_TOWER_MAX_FLOOR;
            const curFloor = Math.min(FACTION_TOWER_MAX_FLOOR, rawFloor);
            const fDef = getFactionTowerFloorDef(faction, curFloor);
            const eligible = getFactionTowerEligibleIds(prog, faction);
            const isBlessed = dailyBlessing.faction === faction;
            const nextShardFloor = Math.min(
              FACTION_TOWER_MAX_FLOOR,
              curFloor % 3 === 0 ? curFloor : curFloor + (3 - (curFloor % 3))
            );

            return (
              <div
                key={faction}
                className={`surface-panel rounded-2xl p-5 flex flex-col justify-between gap-4 border ${
                  isBlessed ? 'border-[#f3ca72]/65' : 'border-[#b08aff]/22'
                }`}
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-semibold">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: meta.accent }}
                        />
                        <span style={{ color: meta.accent }}>{fInfo.name}</span>
                        {isBlessed && (
                          <span className="text-[#f3ca72] font-bold">· ✦ Дар дня +15%</span>
                        )}
                      </div>
                      <h3 className="font-display text-2xl font-bold text-[#fff6e0] mt-0.5">
                        {meta.title}
                      </h3>
                      <div className="text-xs text-[#c4b2ea] mt-0.5">{meta.subtitle}</div>
                    </div>

                    <div className="text-right tabular-nums shrink-0">
                      <div className="text-xs text-[#c4b2ea]">Этаж</div>
                      <div className="font-display text-xl font-bold text-[#f3ca72]">
                        {completed ? `${FACTION_TOWER_MAX_FLOOR}/${FACTION_TOWER_MAX_FLOOR}` : `${curFloor}/${FACTION_TOWER_MAX_FLOOR}`}
                      </div>
                    </div>
                  </div>

                  {/* Floor Progress Bar */}
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full transition-[width] duration-300"
                      style={{
                        width: `${Math.round(((rawFloor - 1) / FACTION_TOWER_MAX_FLOOR) * 100)}%`,
                        backgroundColor: meta.accent,
                      }}
                    />
                  </div>

                  {/* Eligible Heroes Strip */}
                  <div className="space-y-1.5">
                    <div className="text-xs text-[#c4b2ea]">
                      Доступные бойцы ({eligible.length}):
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {eligible.map((id) => (
                        <img
                          key={id}
                          src={ArtStore.getPortraitSrc(id)}
                          alt={HERO_DB[id].name}
                          title={HERO_DB[id].name}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full object-cover object-top border border-[#f3ca72]/60"
                        />
                      ))}
                    </div>
                  </div>

                  {/* Reward Row */}
                  <div className="pt-2.5 border-t border-[#b08aff]/22 flex flex-wrap items-center justify-between gap-2 text-xs font-bold tabular-nums">
                    <div className="flex items-center gap-3">
                      <span className="text-[#f3ca72] inline-flex items-center gap-1">
                        <Coins className="w-3.5 h-3.5" /> +{fDef.goldReward}
                      </span>
                      <span className="text-[#7dd3fc] inline-flex items-center gap-1">
                        <Gem className="w-3.5 h-3.5" /> +{fDef.diamondReward}
                      </span>
                      {fDef.scrollReward > 0 && (
                        <span className="text-[#eeb8ff] inline-flex items-center gap-1">
                          <ScrollText className="w-3.5 h-3.5" /> +{fDef.scrollReward}
                        </span>
                      )}
                    </div>
                    <span className="text-emerald-300">
                      {fDef.shardReward
                        ? `+${fDef.shardReward.count} оск. ${HERO_DB[fDef.shardReward.heroId].name}`
                        : `Осколки ${HERO_DB[meta.featuredLegend].name} на эт. ${nextShardFloor}`}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={eligible.length === 0}
                  onClick={() => onStartFactionTower(faction, curFloor)}
                  className="min-w-[44px] sticky bottom-0 z-20 shadow-[0_-10px_24px_rgba(10,4,26,0.85)] w-full min-h-[46px] rounded-2xl btn-gold disabled:opacity-40 font-display text-lg font-bold flex items-center justify-center gap-2"
                >
                  <Swords className="w-4 h-4" />
                  {completed ? `Повторить этаж ${FACTION_TOWER_MAX_FLOOR}` : `Штурм этажа ${curFloor}`}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: WORLD LORD 45-SECOND DPS TRIAL */}
      {tab === 'boss' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-6 relative min-h-[280px] lg:min-h-[440px] rounded-2xl bg-[#221637] overflow-hidden border border-[#b08aff]/24 shadow-xl flex flex-col justify-between">
            {ArtStore.bundle.scenes[2] ? (
              <img
                src={ArtStore.bundle.scenes[2]}
                alt="Мировой Лорд"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-[#351b4b] to-[#1c0f2d]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#180d26]/96 via-[#1d1434]/45 to-[#1a102d]/70" />

            <div className="relative z-10 p-5 flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#f3ca72]">Испытание урона · 45 секунд</div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
                  Древний Мировой Лорд
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-[#cfbaf4]">Твой рекорд</div>
                <div className="font-display text-2xl font-bold text-[#f4cb6e] tabular-nums">
                  {bossBest.toLocaleString('ru-RU')}
                </div>
              </div>
            </div>

            <div className="relative z-10 p-5 flex items-end justify-between gap-4">
              <div className="space-y-2 max-w-[320px]">
                <p className="text-sm text-[#dbeaf2] leading-relaxed">
                  Лорд бессмертен: нанеси максимум урона за 45 секунд, чтобы открыть 4 сундука с алмазами и свитками.
                </p>
                <div className="text-xs font-semibold text-[#f3ca72]">
                  Совет: Эвира, Мирель, Талия, Люмен и Позолоченный Скипетр.
                </div>
              </div>

              <img
                src={ArtStore.getPortraitSrc('guardian')}
                alt="Мировой Лорд"
                referrerPolicy="no-referrer"
                className="w-24 h-24 sm:w-28 sm:h-28 rounded-full object-cover border-3 border-[#f4c95d] shadow-2xl shrink-0"
              />
            </div>
          </div>

          <div className="lg:col-span-6 surface-panel rounded-2xl p-5 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-baseline justify-between pb-3 border-b border-[#b08aff]/22">
                <h2 className="font-display text-2xl font-bold text-[#fff6e0]">Сундуки за урон</h2>
                <span className="text-xs font-semibold text-[#f3ca72] tabular-nums">
                  Получено {bossClaimedTiers.length} / {WORLD_BOSS_TIERS.length}
                </span>
              </div>

              <div className="divide-y divide-white/8">
                {WORLD_BOSS_TIERS.map((tierDef) => {
                  const reached = bossBest >= tierDef.threshold;
                  const claimed = bossClaimedTiers.includes(tierDef.tier);
                  const pct = Math.min(100, Math.round((bossBest / tierDef.threshold) * 100));
                  return (
                    <div key={tierDef.tier} className={`py-3 first:pt-0 last:pb-0 ${claimed ? 'opacity-55' : ''}`}>
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white flex items-center gap-2">
                            <Gift className="w-4 h-4 text-[#f3ca72] shrink-0" />
                            <span>{tierDef.name}</span>
                            <span className="text-xs text-[#a4b4ce] tabular-nums">
                              ({tierDef.threshold.toLocaleString('ru-RU')})
                            </span>
                          </div>
                          <div className="flex items-center gap-3.5 text-xs font-semibold tabular-nums mt-1">
                            <span className="text-[#f3ca72] inline-flex items-center gap-1">
                              <Coins className="w-3.5 h-3.5" /> +{tierDef.gold}
                            </span>
                            <span className="text-[#7dd3fc] inline-flex items-center gap-1">
                              <Gem className="w-3.5 h-3.5" /> +{tierDef.diamonds}
                            </span>
                            <span className="text-[#eeb8ff] inline-flex items-center gap-1">
                              <ScrollText className="w-3.5 h-3.5" /> +{tierDef.scrolls}
                            </span>
                          </div>
                        </div>

                        {claimed ? (
                          <span className="text-xs font-semibold text-[#baa8e2] inline-flex items-center gap-1 shrink-0">
                            <Check className="w-4 h-4" /> Взят
                          </span>
                        ) : reached ? (
                          <button
                            type="button"
                            onClick={() => onClaimBossChest(tierDef.tier)}
                            className="min-w-[44px] min-h-[44px] px-4 rounded-2xl btn-gold text-xs font-bold shrink-0"
                          >
                            Забрать
                          </button>
                        ) : (
                          <span className="text-xs font-semibold text-[#a4b4ce] tabular-nums shrink-0">
                            {pct}%
                          </span>
                        )}
                      </div>

                      <div className="mt-2 h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={`h-full transition-[width] duration-300 ${
                            reached ? 'bg-gradient-to-r from-[#22946f] to-[#4ad4a2]' : 'bg-[#38bdf8]/75'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={onStartWorldBoss}
              className="min-w-[44px] sticky bottom-0 z-20 shadow-[0_-10px_24px_rgba(10,4,26,0.85)] w-full min-h-[54px] rounded-2xl btn-gold font-display text-xl font-bold tracking-wide flex items-center justify-center gap-2"
            >
              <Crown className="w-5 h-5" /> Выйти на Лорда (45 с)
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: AI ARENA LEAGUE */}
      {tab === 'league' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-7 relative min-h-[260px] lg:min-h-[440px] rounded-2xl bg-[#2b134e] overflow-hidden border border-[#b08aff]/24 shadow-xl">
            {sceneUrl ? (
              <img
                src={sceneUrl}
                alt={rival.style}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#412482] to-[#1a112b]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#1f0934]/92 via-transparent to-[#1f0934]/35" />

            <div className="absolute right-6 bottom-12 w-28 h-28 sm:w-36 sm:h-36">
              <img
                src={ArtStore.getPortraitSrc(leaderId)}
                alt={HERO_DB[leaderId].name}
                referrerPolicy="no-referrer"
                className="w-full h-full rounded-full object-cover object-top border-3 border-[#f4c95d] shadow-2xl"
              />
            </div>

            <div className="absolute left-5 bottom-5">
              <div className="text-xs font-semibold text-[#f3ca72]">Соперник Лиги ИИ</div>
              <div className="font-display text-2xl font-bold text-white">{rival.style}</div>
            </div>
          </div>

          <div className="lg:col-span-5 surface-panel rounded-2xl p-5 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="grid grid-cols-4 sm:grid-cols-7 lg:grid-cols-4 gap-1 p-1 rounded-2xl bg-white/[0.04] border border-[#b08aff]/20">
                {RIVALS.map((r, i) => (
                  <button
                    key={r.name}
                    type="button"
                    onClick={() => onSelectRival(i)}
                    className={`min-w-[44px] min-h-[44px] rounded-xl text-xs font-semibold transition-colors ${
                      i === selectedRival
                        ? 'bg-[#2c3c65] text-[#fff2cf]'
                        : 'text-[#a4b5cf] hover:text-white'
                    }`}
                  >
                    {r.name}
                  </button>
                ))}
              </div>

              <div>
                <div className="text-xs font-semibold text-[#f3ca72]">
                  Равные условия · Ур. 3 без предметов
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#fff6e0] mt-1">
                  {rival.name}{' '}
                  <span className="font-display italic text-base font-normal text-[#cfbaf4]">
                    «{pastMatch ? rival.again : rival.line}»
                  </span>
                </h2>
              </div>

              <p className="text-sm text-[#dee3f6] leading-relaxed">{rival.weak}</p>

              <div className="rounded-2xl bg-[#1f0f3d]/70 border border-[#b08aff]/25 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#f3ca72]">
                    <Trophy className="w-4 h-4 shrink-0" />
                    Сезон лиги · {leagueTier.name}
                  </div>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/[0.06] text-[#cfbaf4]">
                    {seasonStatusLabel}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#f4c95d] to-[#b08aff] transition-all"
                    style={{ width: `${Math.round((leagueSeason.tour / LEAGUE_TOURS) * 100)}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-[#a4b5cf]">
                  <span className="whitespace-nowrap">
                    Туры: {leagueSeason.tour}/{LEAGUE_TOURS} · побед {leagueSeason.wins} · поражений {leagueSeason.losses}
                  </span>
                  <span className="whitespace-nowrap">Плей-офф с {LEAGUE_PLAYOFF_MIN_WINS} побед</span>
                </div>
                {seasonOpponent !== null && leagueSeason.status === 'active' && (
                  <button
                    type="button"
                    onClick={() => onChallenge(seasonOpponent)}
                    className="w-full min-h-[44px] rounded-xl btn-teal text-xs font-semibold flex items-center justify-center gap-2"
                  >
                    <Swords className="w-4 h-4 shrink-0" />
                    Тур {leagueSeason.tour + 1}: {RIVALS[seasonOpponent].name}
                  </button>
                )}
                {seasonOpponent !== null && leagueSeason.status === 'playoff' && (
                  <button
                    type="button"
                    onClick={() => onChallenge(seasonOpponent)}
                    className="w-full min-h-[44px] rounded-xl btn-gold text-xs font-bold flex items-center justify-center gap-2"
                  >
                    <Crown className="w-4 h-4 shrink-0" />
                    Плей-офф: {RIVALS[seasonOpponent].name} · за титул «{leagueTier.title}»
                  </button>
                )}
                {isLeagueChestReady(prog) && (
                  <button
                    type="button"
                    onClick={() => onClaimLeagueChest()}
                    className="w-full min-h-[44px] rounded-xl btn-gold text-xs font-extrabold flex items-center justify-center gap-2 tabular-nums animate-pulse"
                  >
                    <Gift className="w-4 h-4 shrink-0" />
                    Сундук лиги: +{LEAGUE_CHEST_DIAMONDS} алм. · +{LEAGUE_CHEST_SCROLLS} свит.
                  </button>
                )}
                {isLeagueChestClaimed(prog, leagueSeason.seasonKey) && (
                  <div className="text-[11px] font-bold text-emerald-300">Сундук лиги получен ✓</div>
                )}
                {(leagueSeason.status === 'promoted' ||
                  leagueSeason.status === 'champion' ||
                  leagueSeason.status === 'finished') && (
                  <div className="text-[11px] text-[#cfbaf4]">
                    {leagueSeason.titleEarned
                      ? `Титул: ${leagueSeason.titleEarned}`
                      : 'Новый сезон лиги начнётся с новой недели сезона.'}
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-3 border-t border-[#b08aff]/20">
                <div className="text-xs text-[#a4b5cf]">Известный авангард соперника</div>
                <div className="flex items-center gap-3 flex-wrap">
                  {rival.ids.slice(0, 2).map((id) => (
                    <div key={id} className="flex items-center gap-2 text-xs sm:text-sm font-medium text-white">
                      <img
                        src={ArtStore.getPortraitSrc(id)}
                        alt={HERO_DB[id].name}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover object-top border border-[#e6be6c]/75"
                      />
                      <span>{HERO_DB[id].name}</span>
                    </div>
                  ))}
                  <span className="text-xs text-[#92a2bd]">+ скрытые герои</span>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => onChallenge(selectedRival)}
                className="min-w-[44px] sticky bottom-0 z-20 shadow-[0_-10px_24px_rgba(10,4,26,0.85)] w-full min-h-[52px] rounded-2xl btn-gold font-display text-xl font-bold tracking-wide flex items-center justify-center gap-2"
              >
                <Swords className="w-5 h-5" />
                {pastMatch ? 'Взять реванш' : 'Вызвать на бой'}
              </button>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={onOpenCup}
                  className="min-w-[44px] min-h-[44px] px-2 rounded-2xl btn-teal text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Trophy className="w-3.5 h-3.5 text-[#f3ca72] shrink-0" /> Кубок
                </button>
                <button
                  type="button"
                  onClick={onOpenWeekly}
                  className="min-w-[44px] min-h-[44px] px-2 rounded-2xl btn-teal text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Calendar className="w-3.5 h-3.5 text-[#7dd3fc] shrink-0" /> Неделя
                </button>
                <button
                  type="button"
                  onClick={onOpenJournal}
                  className="min-w-[44px] min-h-[44px] px-2 rounded-2xl btn-teal text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <BookOpen className="w-3.5 h-3.5 text-emerald-300 shrink-0" /> Журнал
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
