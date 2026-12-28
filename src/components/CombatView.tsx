import React, { useEffect, useRef, useState } from 'react';
import { Flame, LayoutGrid, Pause, Play, RefreshCw, RotateCcw, Shield, Sparkles, Swords, Zap } from 'lucide-react';
import { ArtStore } from '../game/art';
import {
  BATTLE_SPELLS,
  COMBO_PAIRS,
  FACTION_TOWER_META,
  HERO_DB,
  ITEM_GLYPHS,
  ITEM_MAP,
  LABYRINTH_MAX_ROOMS,
  LABYRINTH_RELIC_MAP,
  SPELL_MAP,
  TRIALS,
  WORLD_BOSS_TIERS,
  WORLD_BOSS_PHASES,
  getEffectiveSpeed,
  getChapterIndex,
  getLabyrinthRoomDef,
  getStageTip,
  getTowerFloorDef,
} from '../game/data';
import type { Arena3D } from '../game/arena3d';
import { BATTLE_TIME_LIMIT } from '../game/combatRules';
import { CombatEngine, type BattleStartConfig } from '../game/engine';
import UltCutIn from './UltCutIn';
import type { BattleResultData, BattleSpellId, CombatHudSnapshot, GameProgress } from '../game/types';
import { useSwipeClose } from '../hooks/useSwipeClose';

interface CombatViewProps {
  config: BattleStartConfig;
  prog: GameProgress;
  onToggleAuto: () => void;
  onToggleSpeed: () => void;
  onBattleEnd: (res: BattleResultData) => void;
  onRestartBattle: () => void;
  onRetreatToSquad: () => void;
  onEditFormation?: () => void;
  onToggleRenderMode?: () => void;
  /** 5.1: карточка обучения на шаге боя держит движок на паузе, пока игрок читает. */
  tutorialHold?: boolean;
}

function SpellIcon({ id }: { id: BattleSpellId }) {
  if (id === 'aegis') return <Shield className="w-5 h-5 text-sky-200" />;
  if (id === 'inspire') return <Zap className="w-5 h-5 text-amber-300" />;
  if (id === 'execute') return <Swords className="w-5 h-5 text-rose-300" />;
  return <Sparkles className="w-5 h-5 text-emerald-200" />;
}

export const CombatView: React.FC<CombatViewProps> = ({
  config,
  prog,
  onToggleAuto,
  onToggleSpeed,
  onBattleEnd,
  onRestartBattle,
  onRetreatToSquad,
  onEditFormation,
  onToggleRenderMode,
  tutorialHold = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvas3dRef = useRef<HTMLCanvasElement | null>(null);
  const arenaRef = useRef<Arena3D | null>(null);
  // 3D-слой — основа боя: персонажи — полноценные 3D-фигурки с анимациями.
  // Бой всегда сбоку (2.5D); сохранённое значение battleView больше не учитывается.
  const viewMode = 'side' as 'side' | 'top';
  const use3d = true;
  const cancelZoneRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CombatEngine | null>(null);
  const [hud, setHud] = useState<CombatHudSnapshot | null>(null);
  const [paused, setPaused] = useState(false);
  // 5.5: пауза закрывается свайпом вниз за шапку (как и остальные модалки)
  const pauseSwipe = useSwipeClose(() => setPaused(false), { enabled: paused });
  // Заставка «VS» в начале боя (скрывается через ~1.2 с; в lite-режиме не показывается).
  const [intro, setIntro] = useState(true);
  // 1.3: баннер «ПОБЕДА»/«ПОРАЖЕНИЕ» — 0.8 с поверх боя до модалки результата.
  const [endBanner, setEndBanner] = useState<'win' | 'lose' | null>(null);
  const endTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new CombatEngine(
      canvas,
      (snap) => setHud(snap),
      (res) => {
        setEndBanner(res.win ? 'win' : 'lose');
        if (endTimerRef.current !== null) window.clearTimeout(endTimerRef.current);
        endTimerRef.current = window.setTimeout(() => {
          endTimerRef.current = null;
          setEndBanner(null);
          onBattleEnd(res);
        }, 800);
      }
    );
    engineRef.current = engine;
    // QA-хвост: скрипты проверяют боевое состояние (фокус цели, тап-пик 3D).
    if (typeof window !== 'undefined') (window as unknown as { __combatEngine?: unknown }).__combatEngine = engine;
    engine.start(config);

    const onResize = () => engine.resize();
    const onPointerMove = (e: PointerEvent) => {
      if (!engine.aim.active) return;
      const rect = cancelZoneRef.current?.getBoundingClientRect() ?? null;
      engine.updateCardAim(e.clientX, e.clientY, rect);
    };
    const onPointerUp = () => {
      if (engine.aim.active) engine.endCardAim(false);
    };
    const onPointerCancel = () => {
      if (engine.aim.active) engine.endCardAim(true);
    };
    const onVisibility = () => {
      if (document.hidden && !engine.paused) {
        engine.setPaused(true);
        setPaused(true);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space' || e.key === 'Escape') {
        e.preventDefault();
        const next = !engine.paused;
        engine.setPaused(next);
        setPaused(next);
        return;
      }
      if (engine.paused) return;
      if (e.code === 'KeyQ') engine.castBattleSpell();
      if (e.code === 'KeyR') engine.castAllReadyUlts();
      if (e.code === 'KeyA') onToggleAuto();
      if (e.code === 'KeyS') onToggleSpeed();
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx <= 4) engine.triggerUltByIndex(idx);
    };

    window.addEventListener('resize', onResize);
    // Панель боя меняет высоту (появляются карты, тултипы) — следим за
    // размером контейнера, а не только окна: иначе буфер canvas остаётся
    // старым, и картинка растягивается/смещается относительно HUD.
    const ro = new ResizeObserver(() => {
      engine.resize();
      const c3 = canvas3dRef.current;
      if (c3 && arenaRef.current) arenaRef.current.resize(c3.clientWidth, c3.clientHeight);
    });
    ro.observe(canvas);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      if (endTimerRef.current !== null) {
        window.clearTimeout(endTimerRef.current);
        endTimerRef.current = null;
      }
      engine.setFrameSink(null);
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('keydown', onKeyDown);
      engine.stop();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  // 5.1: первая карточка обучения в бою не даёт таймеру идти, пока её читают.
  // Пауза «тихая»: оверлей паузы не показываем, только замораживаем движок.
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (tutorialHold) {
      engine.setPaused(true);
    } else if (!paused) {
      engine.setPaused(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tutorialHold]);

  // --- 3D-слой: читает состояние движка каждый кадр, ничего не меняет в симуляции ---
  // Отдельный эффект с зависимостью от use3d: переключатель 2D/3D размонтирует и
  // монтирует <canvas>, а движок при этом остаётся тем же (его эффект висит только
  // на [config]). Раньше арена создавалась в эффекте движка, поэтому после возврата
  // 2D→3D новый canvas оставался с дефолтными 300×150 и без привязанной сцены —
  // 3D-слой пропадал до конца боя.
  useEffect(() => {
    const engine = engineRef.current;
    const c3d = canvas3dRef.current;
    if (!use3d || !engine || !c3d || engine.isLite()) return;
    // three.js + arena3d весят ~650 КБ и нужны только в 3D-виде: грузим их
    // динамически, чтобы по умолчанию (2.5D) бой стартовал без этой загрузки.
    let cancelled = false;
    let arena: Arena3D | null = null;
    const chapter = getChapterIndex(prog.stage);
    const art = () => ({
      arenaTexture: ArtStore.getArenaImage(chapter),
      chapter,
      view: viewMode,
      getSprite: (id: string) => ArtStore.getUnitSprite(id as never),
      getPortrait: (id: string) => ArtStore.getUnitPortraitImage(id as never),
    });
    void import('../game/arena3d').then(({ Arena3D: Arena3DImpl }) => {
      if (cancelled) return;
      arena = Arena3DImpl.create(c3d, art());
      // QA-хвост: скрипты снимают экранные рамки фигур (раскладка бокового боя).
      if (typeof window !== 'undefined') (window as unknown as { __arena3d?: unknown }).__arena3d = arena;
      if (!arena) {
        c3d.classList.add('hidden');
        return;
      }
      arenaRef.current = arena;
      arena.resize(c3d.clientWidth, c3d.clientHeight);
      engine.setFrameSink((state, dt) => arena?.render(state, dt, art()));
    });
    return () => {
      cancelled = true;
      engine.setFrameSink(null);
      arena?.dispose();
      arenaRef.current = null;
    };
  }, [use3d, viewMode, config]);

  // Заставка «VS»: один раз на бой (при рестарте config новый — эффект повторяется).
  useEffect(() => {
    if (prog.lite) {
      setIntro(false);
      return;
    }
    setIntro(true);
    const t = setTimeout(() => setIntro(false), 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  useEffect(() => {
    engineRef.current?.setAutoUlt(Boolean(prog.auto));
  }, [prog.auto]);

  const effectiveSpeed = getEffectiveSpeed(prog);

  useEffect(() => {
    engineRef.current?.setSpeed(effectiveSpeed);
  }, [effectiveSpeed]);

  const pauseTip = config.trialHeroId
    ? `Пробный бой за легенду ${HERO_DB[config.trialHeroId].name}: ${HERO_DB[config.trialHeroId].passiveDesc || HERO_DB[config.trialHeroId].ultName}`
    : config.worldBoss
      ? 'За 45 секунд нанеси максимум урона Мировому Лорду — каждый порог открывает сундук наград!'
      : config.labyrinthRoom
        ? `Лабиринт · Зал ${config.labyrinthRoom}/${LABYRINTH_MAX_ROOMS} (${getLabyrinthRoomDef(config.labyrinthRoom, config.prog, config.labyrinthBranch).title}). Здоровье героев сохраняется между залами — береги щиты и лечение!`
        : config.factionTower
          ? `${FACTION_TOWER_META[config.factionTower.faction].title} · Этаж ${config.factionTower.floor}. ${FACTION_TOWER_META[config.factionTower.faction].subtitle}.`
          : config.towerFloor
            ? `Башня Зари · Ярус ${config.towerFloor}: ${getTowerFloorDef(config.towerFloor).modDesc}`
            : config.leagueMatch
              ? `Слабость соперника (${config.leagueMatch.name}): ${config.leagueMatch.weak}`
              : config.trial >= 0
                ? TRIALS[config.trial].goal
                : getStageTip(config.training ? config.practice : config.prog.stage);

  const togglePause = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const next = !engine.paused;
    engine.setPaused(next);
    setPaused(next);
  };

  const sec = Math.ceil(hud?.timer ?? BATTLE_TIME_LIMIT);
  const timeStr = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  const activeSpell = SPELL_MAP[prog.activeSpell] || BATTLE_SPELLS[0];
  const cdRatio = hud ? hud.spellCd / (hud.spellMaxCd || activeSpell.cd) : 0;
  const readyUltCount = (hud?.cards || []).filter((c) => c.ready).length;
  // Ступень пробуждения героя (0..3) для бейджа на карточке в бою.
  const awakenedOf = (id: string): number => {
    const own = (prog.owned as Record<string, { awakened?: number } | undefined>)[id];
    const n = Math.floor(Number(own?.awakened ?? 0));
    return Number.isFinite(n) && n > 0 ? Math.min(3, n) : 0;
  };

  // Compute gold combo link connector bar coordinates between cards
  let linkBarStyle: React.CSSProperties | null = null;
  if (hud?.linkPair && hud.cards.length > 1) {
    const ids = hud.cards.map((c) => c.id);
    const i = ids.indexOf(hud.linkPair[0] as typeof ids[number]);
    const j = ids.indexOf(hud.linkPair[1] as typeof ids[number]);
    if (i >= 0 && j >= 0) {
      const leftPct = ((Math.min(i, j) + 0.5) / ids.length) * 100;
      const widthPct = (Math.abs(i - j) / ids.length) * 100;
      linkBarStyle = { left: `${leftPct}%`, width: `${widthPct}%` };
    }
  }

  return (
    // z-40: шапка и нижняя навигация оболочки тоже z-30 и идут позже в DOM,
    // поэтому при равном z они перекрывали бой (кнопки 3D/пауза были за
    // ресурсной плашкой). Модалки — z-50, тост — z-70, порядок сохранён.
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#210b36] select-none overflow-hidden">
      <div className="relative flex w-full h-full max-w-[1060px] lg:py-4 lg:px-6 lg:gap-6 items-stretch justify-center">
        {/* Main 2.5D Arena Viewport */}
        <div className="relative flex flex-col w-full max-w-[540px] h-full lg:rounded-2xl overflow-hidden bg-[#281047] lg:border lg:border-[#c9a86b]/35 shadow-2xl">
          {/* Canvas Layer: 2D всегда под низом, 3D — прозрачный слой сверху.
              Оба лежат в одном flex-1 контейнере (min-h-0 обязателен: canvas —
              replaced-элемент, и без него min-height:auto не даёт сжать его,
              нижняя панель боя уезжала за экран). Раньше 3D-canvas был absolute
              inset top-0 bottom-0 и был выше 2D-canvas на высоту панели, из-за
              чего сцены 2D и 3D не совпадали по вертикали. */}
          <div className="relative w-full flex-1 min-h-0">
            <canvas
              ref={canvasRef}
              onPointerDown={(e) => engineRef.current?.handleCanvasPointerDown(e.clientX, e.clientY)}
              className="absolute inset-0 w-full h-full block touch-none cursor-crosshair"
            />
            {use3d && (
              <canvas
                ref={canvas3dRef}
                onPointerDown={(e) => {
                  const uid = arenaRef.current?.pickUnit(e.clientX, e.clientY) ?? null;
                  if (uid) engineRef.current?.handleUnitTap(uid);
                  else engineRef.current?.handleCanvasPointerDown(e.clientX, e.clientY);
                }}
                className="absolute inset-0 w-full h-full block touch-none cursor-crosshair pointer-events-auto"
                style={{ background: 'transparent' }}
              />
            )}
            {/* Полноэкранная ульт-катсцена: портрет + название скилла + вспышка */}
            {hud?.ultCutIn && !hud.comboBanner && !prog.lite && (
              <UltCutIn key={hud.ultCutIn.seq} cutIn={hud.ultCutIn} />
            )}
            {/* Баннер события боя («ПЕРВАЯ КРОВЬ»): DOM-оверлей по hud.announce —
                3D-слой canvas баннер не рисует, а 2D-путь движка отключён. */}
            {hud?.announce && (
              <div className="pointer-events-none absolute inset-x-0 top-[24%] z-20 flex justify-center">
                {(() => {
                  const k = hud.announce.k;
                  const inK = Math.min(1, ((1 - k) * 1.7) / 0.18);
                  const scale = 0.82 + 0.18 * inK + 0.06 * Math.sin(inK * Math.PI);
                  return (
                    <span
                      className="text-[34px] font-black tracking-wide"
                      style={{
                        opacity: Math.min(1, k * 2.2),
                        transform: `scale(${scale})`,
                        background: 'linear-gradient(#fde047, #f97316)',
                        WebkitBackgroundClip: 'text',
                        backgroundClip: 'text',
                        WebkitTextFillColor: 'transparent',
                        filter:
                          'drop-shadow(0 2px 0 #160b2e) drop-shadow(2px 0 0 #160b2e) drop-shadow(-2px 0 0 #160b2e) drop-shadow(0 -2px 0 #160b2e) drop-shadow(0 6px 16px rgba(249,115,22,0.55))',
                      }}
                    >
                      {hud.announce.text}
                    </span>
                  );
                })()}
              </div>
            )}
          </div>

          {/* Заставка «VS»: составы обеих сторон выезжают навстречу друг другу.
              pointer-events-none — не перехватывает клики по HUD под собой. */}
          {intro && !prog.lite && (
            <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden flex items-center justify-center">
              <div className="absolute inset-0 bg-[#160e28]/55" />
              <div className="relative flex items-center justify-between w-full px-2.5 gap-2">
                <div className="flex flex-col gap-1.5 items-start animate-vs-left">
                  {(hud?.cards || []).slice(0, 5).map((c) => (
                    <div key={c.uid} className="flex items-center gap-2">
                      <img
                        src={ArtStore.getPortraitSrc(c.id)}
                        alt={c.name}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl object-cover object-top border-2 border-sky-300/90 shadow-[0_0_14px_rgba(56,189,248,0.6)]"
                      />
                      <span className="text-[11px] font-bold text-[#e4f6ff] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] max-w-[74px] leading-tight">
                        {c.name}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="flex flex-col items-center leading-none shrink-0 animate-vs-pop">
                  <span className="font-display text-5xl font-black text-white drop-shadow-[0_0_20px_rgba(253,224,71,0.95)] [text-shadow:0_3px_0_#7c2d12,0_0_26px_rgba(253,224,71,0.85)]">
                    VS
                  </span>
                  <span className="mt-1.5 text-[10px] font-bold text-[#ffe6a6] tracking-[0.18em] uppercase max-w-[132px] text-center drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                    {hud?.stageTitle || 'Бой'}
                  </span>
                </div>
                <div className="flex flex-col gap-1.5 items-end animate-vs-right">
                  {(hud?.enemyLineup || []).slice(0, 5).map((e, i) => (
                    <div key={`${e.id}_${i}`} className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-[#ffe1e6] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] max-w-[74px] leading-tight text-right">
                        {e.name}
                      </span>
                      <img
                        src={ArtStore.getPortraitSrc(e.id)}
                        alt={e.name}
                        referrerPolicy="no-referrer"
                        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl object-cover object-top border-2 object-[50%_20%] ${
                          e.isBoss
                            ? 'border-[#f4c95d] shadow-[0_0_16px_rgba(244,201,93,0.75)]'
                            : 'border-rose-400/90 shadow-[0_0_14px_rgba(251,113,133,0.55)]'
                        }`}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Кинематографический акцент ульты: вспышка цвета героя + «письма»-полосы 0.62 с. */}
          {!prog.lite && hud?.ultCutIn && (
            <div
              key={`cine_${hud.ultCutIn.seq}`}
              className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
            >
              <div
                className="ult-cine-flash absolute inset-0"
                style={{
                  background: `radial-gradient(circle at 50% 48%, ${hud.ultCutIn.accent}66, transparent 62%)`,
                }}
              />
              <div className="ult-cine-bar absolute left-0 right-0 top-0" />
              <div className="ult-cine-bar-b absolute left-0 right-0 bottom-0" />
            </div>
          )}

          {/* 1.3: баннер исхода боя — 0.8 с, поверх сцены, клики не перехватывает. */}
          {endBanner && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center overflow-hidden">
              <div className="battle-end-banner absolute inset-0" />
              <div
                className={`battle-end-title ${endBanner === 'win' ? 'battle-end-win' : 'battle-end-lose'}`}
              >
                {endBanner === 'win' ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ'}
              </div>
            </div>
          )}

          {/* Top Compact HUD */}
          <div className="pointer-events-none absolute top-0 left-0 right-0 z-20 px-3 pt-[max(10px,env(safe-area-inset-top))] flex flex-col gap-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="w-10 shrink-0" />

              {/* Center Stage / Crystals / Timer Bar */}
              <div className="rounded-2xl bg-[#2b134e]/92 border border-[#f3ca72]/55 px-4 py-1.5 flex flex-col items-center shadow-lg min-w-[200px] backdrop-blur-sm">
                <span className="text-[11px] font-bold text-[#f7d894] tracking-wide">
                  {hud?.stageTitle || 'Бой'}
                </span>
                <div className="flex items-center gap-2.5 mt-0.5">
                  <div className="flex items-center gap-1">
                    {(hud?.allyCrystals || []).map((alive, idx) => (
                      <span
                        key={idx}
                        className={`w-2 h-2.5 rotate-45 transition-opacity ${
                          alive ? 'bg-sky-300 shadow-[0_0_6px_#38bdf8]' : 'bg-slate-600 opacity-30'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-sm font-extrabold text-white tabular-nums min-w-[44px] text-center">
                    {timeStr}
                  </span>
                  <span className="text-[11px] font-black tabular-nums">
                    <span className="text-sky-300">{hud?.allyKills ?? 0}</span>
                    <span className="mx-0.5 text-slate-500">:</span>
                    <span className="text-rose-300">{hud?.enemyKills ?? 0}</span>
                  </span>
                  <div className="flex items-center gap-1">
                    {(hud?.enemyCrystals || []).map((alive, idx) => (
                      <span
                        key={idx}
                        className={`w-2 h-2.5 rotate-45 transition-opacity ${
                          alive ? 'bg-rose-400 shadow-[0_0_6px_#fb7185]' : 'bg-slate-600 opacity-30'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Pause Button */}
              <button
                type="button"
                onClick={togglePause}
                aria-label="Пауза"
                className="pointer-events-auto w-11 h-11 rounded-2xl flex items-center justify-center bg-[#1f2041]/92 border border-[#f3ca72]/65 text-[#fff3cf] hover:bg-[#293760] active:scale-95 transition-all shrink-0"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>

            {/* World Boss Live DPS & Chest Meter */}
            {config.worldBoss && hud && (
              (() => {
                const dmg = hud.worldBossDmg ?? 0;
                const clearedChests = WORLD_BOSS_TIERS.filter((t) => dmg >= t.threshold).length;
                const nextTier = WORLD_BOSS_TIERS.find((t) => dmg < t.threshold) || WORLD_BOSS_TIERS[WORLD_BOSS_TIERS.length - 1];
                const prevDmg = clearedChests > 0 ? WORLD_BOSS_TIERS[clearedChests - 1].threshold : 0;
                const pct =
                  clearedChests >= WORLD_BOSS_TIERS.length
                    ? 100
                    : Math.min(100, Math.round(((dmg - prevDmg) / Math.max(1, nextTier.threshold - prevDmg)) * 100));
                return (
                  <div className="mx-auto w-full max-w-[340px] rounded-2xl bg-[#280e34]/95 border border-[#f5c851]/75 px-3 py-1.5 shadow-lg">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-[#ffe28a] tabular-nums">
                        Урон: {dmg.toLocaleString('ru-RU')}
                      </span>
                      <span className="text-emerald-300 tabular-nums">
                        Сундуки: {clearedChests}/{WORLD_BOSS_TIERS.length}
                      </span>
                    </div>
                    {/* Фаза мирового босса (3.3): 1/4 Натиск → 2/4 Призыв → 3/4 Щит → 4/4 Ярость. */}
                    {(() => {
                      const ph = hud.worldBossPhase ?? 0;
                      const meta = WORLD_BOSS_PHASES[Math.max(0, Math.min(WORLD_BOSS_PHASES.length - 1, ph))];
                      return (
                        <div
                          className="w-full rounded-lg bg-[#3a1030]/80 border border-[#fb7185]/40 px-2 py-0.5 text-[10px] font-bold text-rose-100 flex items-center justify-between gap-1 overflow-hidden"
                          title={meta?.effect}
                        >
                          <span className="truncate">Фаза {ph + 1}/4 · {meta?.name}</span>
                          <span className="text-[#f3ca72] truncate">{meta?.effect}</span>
                        </div>
                      );
                    })()}
                    <div className="w-full h-2 rounded-full bg-[#090712] mt-1 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-amber-500 via-yellow-300 to-emerald-400 transition-[width] duration-150"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] text-[#e1c1ec] mt-0.5 tabular-nums">
                      <span>
                        {clearedChests >= WORLD_BOSS_TIERS.length
                          ? 'Все сундуки открыты!'
                          : `Цель: ${nextTier.name} (${nextTier.threshold.toLocaleString('ru-RU')})`}
                      </span>
                      <span>+{nextTier.diamonds} 💎</span>
                    </div>
                  </div>
                );
              })()
            )}

            {/* Boss HP & Rage Bar */}
            {hud?.boss && !config.worldBoss && (
              <div className="mx-auto w-full max-w-[340px] rounded-2xl bg-[#1e1c3c]/95 border border-[#f3ca72]/65 px-3 py-1.5 shadow-lg">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="font-display text-[#ffe49e] tracking-wide">{hud.boss.name}</span>
                  <span
                    className={`tabular-nums ${
                      hud.boss.casting ? 'text-amber-300 animate-pulse' : 'text-sky-200'
                    }`}
                  >
                    {hud.boss.castLabel}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#1a142b] mt-1 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-rose-700 to-rose-400 transition-[width] duration-100"
                    style={{ width: `${hud.boss.hpPct}%` }}
                  />
                </div>
                <div className="w-full h-1 rounded-full bg-[#1a142b] mt-1 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-600 to-amber-300 transition-[width] duration-100"
                    style={{ width: `${hud.boss.ragePct}%` }}
                  />
                </div>
              </div>
            )}

            {/* Daily Blessing & Labyrinth Relics Strip */}
            {(hud?.dailyBlessingLabel || (hud?.labyrinthRelics && hud.labyrinthRelics.length > 0)) && (
              <div className="mx-auto flex flex-wrap items-center justify-center gap-1.5">
                {hud?.dailyBlessingLabel && (
                  <div className="rounded-xl bg-[#1f2041]/92 border border-[#f3ca72]/45 px-2.5 py-0.5 text-[11px] font-semibold text-[#f7da92] shadow">
                    {hud.dailyBlessingLabel}
                  </div>
                )}
                {hud?.labyrinthRelics && hud.labyrinthRelics.length > 0 && (
                  <div className="rounded-xl flex items-center gap-1.5 bg-[#1f2041]/92 border border-[#7dd3fc]/45 px-2.5 py-0.5 text-[11px] font-bold text-sky-100 shadow">
                    <span className="text-[#ffe28a]">Реликвии:</span>
                    <div className="flex items-center gap-1">
                      {hud.labyrinthRelics.map((rid) => (
                        <span key={rid} title={LABYRINTH_RELIC_MAP[rid]?.desc}>
                          {LABYRINTH_RELIC_MAP[rid]?.icon || '✦'}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tactical Signal Banner */}
            {hud?.signalText && !(hud.ultCutIn && !hud.signalWarn) && (
              <div
                className={`mx-auto max-w-[95%] rounded-xl px-3 py-1 text-xs font-semibold text-center transition-colors shadow ${
                  hud.signalWarn
                    ? 'bg-[#a63426] text-white border border-[#ffbe85]'
                    : 'bg-[#1e1f3e]/92 text-[#f1efff] border border-[#b08aff]/28'
                }`}
              >
                {hud.signalText}
              </div>
            )}

            {/* Golden Ultimate Combo Cut-In Ribbon */}
            {hud?.comboBanner && (
              <div
                key={hud.comboBanner.seq}
                className={`mx-auto mt-1 rounded-2xl flex items-center gap-2.5 px-3.5 py-1.5 bg-gradient-to-r from-[#2c1905]/95 via-[#5c350a]/95 to-[#2c1905]/95 border border-[#ffdb78] shadow-[0_6px_22px_rgba(255,205,72,0.45)] ${
                  !prog.lite ? 'animate-combo-cutin' : ''
                }`}
              >
                <img
                  src={ArtStore.getPortraitSrc(hud.comboBanner.from)}
                  alt={HERO_DB[hud.comboBanner.from].name}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border-2 border-[#ffe28a] shrink-0"
                />
                <div className="text-center leading-tight">
                  <div className="text-[10px] font-extrabold uppercase tracking-widest text-[#ffe28a]">
                    Связка ульт
                  </div>
                  <div className="font-display text-sm font-bold text-white whitespace-nowrap">
                    {hud.comboBanner.name}
                  </div>
                </div>
                <img
                  src={ArtStore.getPortraitSrc(hud.comboBanner.to)}
                  alt={HERO_DB[hud.comboBanner.to].name}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border-2 border-[#ffe28a] shrink-0"
                />
              </div>
            )}

            {/* Single-Hero Ultimate Cut-In Portrait Banner */}
            {!prog.lite && hud?.ultCutIn && !hud.comboBanner && (
              <div
                key={hud.ultCutIn.seq}
                className="mx-auto mt-1 rounded-2xl flex items-center gap-2.5 pr-4 pl-1.5 py-1 bg-gradient-to-r from-[#1f203e]/95 via-[#2a3d60]/95 to-[#1f203e]/90 border-l-4 border border-[#ffe08a]/80 shadow-[0_8px_24px_rgba(0,0,0,0.55)] animate-combo-cutin"
                style={{ borderLeftColor: hud.ultCutIn.accent }}
              >
                <img
                  src={ArtStore.getPortraitSrc(hud.ultCutIn.id)}
                  alt={hud.ultCutIn.name}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-xl object-cover object-top border border-[#ffe28a] shrink-0"
                />
                <div className="leading-tight">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#ffe28a]">
                    Ультимейт · {hud.ultCutIn.name}
                  </div>
                  <div className="font-display text-sm font-bold text-white whitespace-nowrap">
                    {hud.ultCutIn.ultName}
                  </div>
                </div>
                {hud.ultCutIn.perfect && (
                  <div className="ml-1 shrink-0 rounded-lg bg-[#ffe08a] px-2 py-1 text-[9px] font-black uppercase leading-none tracking-wider text-[#3b1d00] shadow-[0_0_14px_rgba(255,224,138,0.85)]">
                    Идеально
                    <br />
                    +30%
                  </div>
                )}
              </div>
            )}
          </div>
          {/* Kill Feed + Minimap overlay */}
          <div className="pointer-events-none absolute inset-0 z-20">
            {/* Kill Feed — недавние убийства (MOBA-читаемость). */}
            {hud?.killFeed && hud.killFeed.length > 0 && (
              <div className="absolute top-[150px] right-3 z-30 flex flex-col gap-1.5 max-h-[60vh] overflow-hidden">
                {hud.killFeed.map((e, i) => {
                  const fade = Math.max(0, 1 - e.age / 4);
                  return (
                    <div
                      key={i}
                      className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#1a0d2e]/95 border border-[#f3ca72]/35 backdrop-blur-sm shadow-lg transform transition-all"
                      style={{
                        opacity: fade,
                        transform: `translateX(${20 * (1 - fade)}px)`,
                      }}
                    >
                      <span className="text-[10px] font-bold text-slate-300">{e.killer}</span>
                      <span className="text-[10px] text-rose-400">→</span>
                      <span className={`text-[10px] font-bold ${e.killerAlly ? 'text-emerald-300' : 'text-rose-300'}`}>
                        {e.victim}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {/* Миникарта 200×200 — позиции юнитов по сторонам поля боя. */}
            {hud?.minimap && (
              <div className="absolute bottom-[80px] right-3 z-30">
                <div className="relative w-48 h-48 rounded-full border-2 border-[#f3ca72]/45 bg-[#0a081a]/90 backdrop-blur-sm shadow-2xl overflow-hidden">
                  {/* Границы поля: 3 линии за горизонт (верх — враг, низ — aliados) */}
                  <div className="absolute inset-0 border border-[#2a1a4e]/50" />
                  <div className="absolute top-0 left-0 right-0 h-0.5 bg-[#fb7185]/30" />
                  <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#38bdf8]/30" />
                  {/* Юниты */}
                  {hud.minimap.map((u, i) => {
                    const cx = 50 + (u.nx - 0.5) * 88;
                    const cy = 50 + (u.ny - 0.5) * 88;
                    const inBounds = cx >= 0 && cx <= 100 && cy >= 0 && cy <= 100;
                    if (!inBounds) return null;
                    const color = u.team === 'ally' ? '#38bdf8' : '#fb7185';
                    const glow = u.ult ? `shadow-[0_0_8px_${color}]` : '';
                    return (
                      <div
                        key={i}
                        className={`absolute w-2 h-2 rounded-full ${glow}`}
                        style={{
                          left: `${cx}%`,
                          top: `${cy}%`,
                          backgroundColor: color,
                          opacity: u.alive ? 1 : 0.25,
                          transform: 'translate(-50%, -50%)',
                        }}
                      />
                    );
                  })}
                </div>
                <div className="mt-1 flex justify-between text-[9px] text-[#c4b2ea]">
                  <span className="flex items-center gap-0.5">
                    <span className="w-1 h-1 rounded-full bg-[#38bdf8]" /> А
                  </span>
                  <span className="flex items-center gap-0.5">
                    <span className="w-1 h-1 rounded-full bg-[#fb7185]" /> В
                  </span>
                </div>
              </div>
            )}
          </div>
          <div className="relative z-20 bg-[#2e1554] border-t border-[#f3ca72]/45 px-2.5 pt-2 pb-[max(10px,env(safe-area-inset-bottom))]">
          {/* Cancel Aim Zone */}
          {hud?.aimActive && (
            <div
              ref={cancelZoneRef}
              className={`absolute bottom-full mb-2 left-1/2 -translate-x-1/2 z-30 rounded-2xl px-5 py-2 text-xs font-bold border-2 transition-transform ${
                hud.cancelHot
                  ? 'bg-rose-600 border-rose-200 text-white scale-110 shadow-[0_0_24px_rgba(225,29,72,0.85)]'
                  : 'bg-rose-800/95 border-rose-300 text-rose-50 shadow-lg'
              }`}
            >
              ✕ Отмена навыка
            </div>
          )}

            {/* Row 1: Auto / Speed / Ult-All / Battle Spell */}
            <div className="flex items-center justify-between gap-1.5 mb-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleAuto}
                  className={`min-w-[44px] px-2.5 sm:px-3 min-h-[44px] rounded-2xl text-xs font-bold whitespace-nowrap ${
                    prog.auto ? 'btn-gold' : 'btn-teal'
                  }`}
                >
                  Авто: {prog.auto ? 'Вкл' : 'Выкл'}
                </button>
                <button
                  type="button"
                  onClick={onToggleSpeed}
                  className={`min-w-[44px] px-2.5 sm:px-3 min-h-[44px] rounded-2xl text-xs font-bold tabular-nums whitespace-nowrap ${
                    effectiveSpeed > 1 ? 'btn-gold' : 'btn-teal'
                  }`}
                  title="Переключить скорость: 1x / 2x / 3x (клавиша S)"
                >
                  {effectiveSpeed}x
                </button>
                <button
                  type="button"
                  disabled={readyUltCount === 0}
                  onClick={() => engineRef.current?.castAllReadyUlts()}
                  className={`min-w-[44px] px-2.5 sm:px-3 min-h-[44px] rounded-2xl text-xs font-bold tabular-nums whitespace-nowrap flex items-center gap-1 transition-all disabled:opacity-35 ${
                    readyUltCount >= 2
                      ? 'btn-gold shadow-[0_0_12px_rgba(243,202,114,0.45)]'
                      : readyUltCount === 1
                        ? 'btn-emerald'
                        : 'bg-white/[0.06] border border-[#b08aff]/22 text-[#c4b2ea]'
                  }`}
                  title="Активировать все готовые ультимейты в порядке связок (клавиша R)"
                >
                  <Flame className="w-3.5 h-3.5 shrink-0" />
                  <span>Ульта{readyUltCount > 0 ? ` (${readyUltCount})` : ''}</span>
                </button>
              </div>

              {/* Battle Spell Medallion */}
              <button
                type="button"
                onClick={() => engineRef.current?.castBattleSpell()}
                disabled={(hud?.spellCd ?? 0) > 0}
                className="min-w-[44px] min-h-[44px] rounded-2xl flex items-center gap-2 pr-2.5 pl-1 py-0.5 bg-[#273458] border border-[#f3ca72]/55 hover:bg-[#2d446c] disabled:opacity-65 transition-colors shrink-0"
                title={activeSpell.desc}
              >
                <span className="relative w-9 h-9 rounded-full bg-[#1d1d3b] flex items-center justify-center">
                  <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 40 40">
                    <circle
                      cx="20"
                      cy="20"
                      r="17"
                      fill="none"
                      stroke="rgba(255,244,204,0.22)"
                      strokeWidth="2.5"
                    />
                    <circle
                      cx="20"
                      cy="20"
                      r="17"
                      fill="none"
                      stroke="#ffe08c"
                      strokeWidth="2.5"
                      strokeDasharray="106.8"
                      strokeDashoffset={cdRatio * 106.8}
                    />
                  </svg>
                  <SpellIcon id={activeSpell.id} />
                </span>
                <span className="flex flex-col items-start leading-tight">
                  <span className="text-[11px] font-bold text-[#ffebc0] whitespace-nowrap">
                    {activeSpell.name}
                  </span>
                  <span className="text-[11px] font-semibold text-sky-200 tabular-nums">
                    {(hud?.spellCd ?? 0) > 0 ? `${Math.ceil(hud!.spellCd)} с` : 'Готов'}
                  </span>
                </span>
              </button>
            </div>

            {/* Row 2: Hero Cards + Combo Link Bar */}
            <div className="relative flex justify-center gap-1.5">
              {linkBarStyle && (
                <div
                  style={linkBarStyle}
                  className="pointer-events-none absolute -top-2 h-2 border-t-[3px] border-x-[3px] border-[#ffd35c] rounded-t-md z-20"
                >
                  <span className="absolute left-1/2 -top-3 -translate-x-1/2 text-[11px] text-[#fff2b3]">
                    ◆
                  </span>
                </div>
              )}

              {(hud?.cards || []).map((card, idx) => {
                const hpPct = Math.max(0, Math.round((card.hp / card.maxHp) * 100));
                const shieldPct = Math.min(100, card.shieldPct ?? 0);
                const isJustCast = hud?.lastCastUid === card.uid;
                const itemGlyph = card.itemId ? ITEM_GLYPHS[card.itemId] : null;
                return (
                  <button
                    key={card.uid}
                    type="button"
                    onPointerDown={(e) => {
                      if (!card.ready) return;
                      e.preventDefault();
                      engineRef.current?.beginCardAim(card.uid);
                    }}
                    className={`min-w-[44px] min-h-[44px] relative flex-1 min-w-0 max-w-[104px] h-[98px] sm:h-[112px] rounded-2xl p-[2px] text-left transition-transform touch-none ${
                      !card.alive ? 'opacity-45 grayscale' : ''
                    } ${
                      card.linked
                        ? 'bg-[#ffd048] -translate-y-1 shadow-[0_0_16px_rgba(255,208,72,0.75)]'
                        : card.ready
                          ? 'bg-[#ffdb78] -translate-y-1 animate-ult-glow'
                          : 'bg-[#53637a]'
                    }`}
                  >
                    <div className="relative w-full h-full rounded-[10px] overflow-hidden bg-[#281046]">
                      <img
                        src={ArtStore.getPortraitSrc(card.id)}
                        alt={card.name}
                        referrerPolicy="no-referrer"
                        key={isJustCast ? `${card.uid}-${hud?.lastCastSeq}` : card.uid}
                        className={`w-full h-[78%] object-cover object-top ${
                          isJustCast && !prog.lite ? 'animate-unit-hop' : ''
                        }`}
                      />

                      {/* Hotkey index hint on desktop */}
                      <span className="hidden lg:inline-block absolute top-1 left-1 rounded bg-[#1a1732]/85 text-[#ffe8ad] text-[10px] font-bold px-1 tabular-nums">
                        {idx + 1}
                      </span>

                      {/* Compact artifact & status badges */}
                      {!card.linked && (
                        <div className="absolute top-1 right-1 flex flex-col items-end gap-0.5 pointer-events-none">
                          {itemGlyph && card.itemId && (
                            <span
                              title={`${ITEM_MAP[card.itemId]?.name ?? ''} · ${itemGlyph.short}`}
                              className="px-1 py-0.5 rounded bg-[#1a1732]/85 border border-[#b08aff]/28 text-[9px] leading-none"
                            >
                              {itemGlyph.icon}
                            </span>
                          )}
                          {card.blessed && (
                            <span
                              title="Благословение дня: +15% АТК и Энергии"
                              className="px-1 rounded bg-[#f3ca72]/90 text-[#281604] text-[9px] font-extrabold leading-tight"
                            >
                              ✦
                            </span>
                          )}
                          {awakenedOf(card.id) > 0 && (
                            <span
                              title={`Пробуждение ${awakenedOf(card.id)}/3: +${awakenedOf(card.id) * 8}% параметров, урон ульты +${awakenedOf(card.id) * 6}%`}
                              className="px-1 rounded bg-gradient-to-r from-[#f59e0b] to-[#fde047] text-[#2b1602] text-[9px] font-extrabold leading-tight"
                            >
                              ✦{awakenedOf(card.id)}
                            </span>
                          )}
                          {(card.immortalTimer ?? 0) > 0 && (
                            <span className="px-1 rounded bg-purple-600/95 text-white text-[9px] font-extrabold animate-pulse leading-tight">
                              ☩
                            </span>
                          )}
                        </div>
                      )}

                      {card.linked && (
                        <div className="absolute top-0 inset-x-0 bg-[#ffe9a0] text-[#5e2a00] text-[10px] font-extrabold text-center pt-0.5 tracking-wide">
                          <span>СВЯЗКА</span>
                          <div className="w-full h-1 bg-[#7a3c06]/30 mt-0.5">
                            <div
                              className="h-full bg-[#b54800] transition-[width] duration-75"
                              style={{ width: `${Math.round((hud?.linkTimerRatio ?? 1) * 100)}%` }}
                            />
                          </div>
                        </div>
                      )}

                      <div className="absolute inset-x-0 bottom-0 px-1 pb-1 pt-3 bg-gradient-to-t from-[#1a1734] via-[#1a1734]/92 to-transparent">
                        <div className="text-[11px] font-bold text-white text-center truncate">
                          {card.name}
                        </div>
                        <div
                          className={`text-[10px] font-bold text-center tabular-nums leading-tight ${
                            card.ready ? 'text-[#ffe685]' : 'text-[#b7e8d8]'
                          }`}
                        >
                          {!card.alive
                            ? 'Выбыл'
                            : `${hpPct}% ${card.ready ? '◆' : card.stunned || card.poly ? '✕' : card.hasImmortality ? '✦' : ''}`}
                        </div>
                        <div className="relative w-full h-1 rounded-full bg-[#18112a] mt-0.5 overflow-hidden">
                          <div
                            className="h-full bg-[#5bd9a5]"
                            style={{ width: `${(card.hp / card.maxHp) * 100}%` }}
                          />
                          {shieldPct > 0 && (
                            <div
                              className="absolute inset-y-0 left-0 bg-sky-300/90"
                              style={{ width: `${shieldPct}%` }}
                            />
                          )}
                        </div>
                        <div className="w-full h-1 rounded-full bg-[#18112a] mt-0.5 overflow-hidden">
                          <div
                            className="h-full bg-[#f5c851]"
                            style={{ width: `${Math.min(100, card.energy)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dark Sapphire & Brushed Gold Pause Overlay */}
          {paused && (
            <div role="dialog" aria-modal="true" aria-label="Пауза" className="absolute inset-0 z-40 bg-[#1b0526]/84 backdrop-blur-sm flex items-center justify-center p-4">
              <div
                {...pauseSwipe.swipeHandlers}
                style={pauseSwipe.swipeStyle}
                className="w-full max-w-[340px] rounded-2xl bg-[#30175e] text-[#f0eeff] border border-[#f3ca72]/45 p-5 flex flex-col gap-3.5 shadow-2xl animate-screen-in"
              >
                <div className="text-center">
                  <div className="text-xs font-semibold text-[#f3ca72]">
                    {hud?.stageTitle || 'Бой'}
                  </div>
                  <h2 className="font-display text-2xl font-bold text-[#fbfaff] mt-0.5">Пауза</h2>
                </div>

                <div className="rounded-2xl bg-white/[0.04] border border-[#b08aff]/22 p-3.5 text-xs text-[#dfcaf9] leading-relaxed">
                  <div className="font-bold text-[#f3ca72] mb-1">Тактика этапа</div>
                  <p>{pauseTip}</p>
                </div>

                <button
                  type="button"
                  onClick={togglePause}
                  className="min-w-[44px] min-h-[46px] rounded-2xl btn-gold font-bold flex items-center justify-center gap-2 text-sm"
                >
                  <Play className="w-4 h-4" /> Продолжить
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      engineRef.current?.stop();
                      setPaused(false);
                      onRestartBattle();
                    }}
                    className="min-w-[44px] min-h-[44px] rounded-2xl btn-emerald text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Переиграть
                  </button>
                  {onEditFormation && !config.leagueMatch && !config.trialHeroId && !config.training ? (
                    <button
                      type="button"
                      onClick={() => {
                        engineRef.current?.stop();
                        setPaused(false);
                        onEditFormation();
                      }}
                      className="min-w-[44px] min-h-[44px] rounded-2xl btn-teal text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" /> К строю
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        engineRef.current?.stop();
                        onRetreatToSquad();
                      }}
                      className="min-w-[44px] min-h-[44px] rounded-2xl btn-teal text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Выйти
                    </button>
                  )}
                </div>
                {onEditFormation && !config.leagueMatch && !config.trialHeroId && !config.training && (
                  <button
                    type="button"
                    onClick={() => {
                      engineRef.current?.stop();
                      onRetreatToSquad();
                    }}
                    className="min-w-[44px] min-h-[44px] rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-[#b08aff]/22 text-[#cfbaf4] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Выйти в штаб
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Desktop Tactical Reference Sidebar */}
        <aside className="hidden lg:flex flex-col w-[310px] bg-[#2b134e] border border-[#f3ca72]/25 rounded-2xl p-5 text-[#e6f1f4] gap-4 shrink-0 overflow-hidden">
          <div>
            <div className="text-xs font-semibold text-[#f3ca72]">Управление боем</div>
            <h3 className="font-display text-xl font-bold text-[#fff3d6] mt-0.5">Памятка командира</h3>
          </div>

          <div className="space-y-2 text-xs sm:text-sm text-[#dde0ed] border-y border-[#b08aff]/22 py-3.5 shrink-0">
            <div className="flex justify-between gap-3">
              <span>Ультимейты героев</span>
              <span className="font-mono text-xs text-[#ffe39c]">1 — 5 / Тап</span>
            </div>
            <div className="flex justify-between gap-3">
              <span>Ульта всех готовых</span>
              <span className="font-mono text-xs text-[#ffe39c]">R</span>
            </div>
            <div className="flex justify-between gap-3">
              <span>Прицеливание ульты</span>
              <span className="text-xs text-[#ffe39c]">Потяни карту</span>
            </div>
            <div className="flex justify-between gap-3">
              <span>Фокус врага</span>
              <span className="text-xs text-[#ffe39c]">Клик по врагу</span>
            </div>
            <div className="flex justify-between gap-3">
              <span>Заклинание · {activeSpell.name}</span>
              <span className="font-mono text-xs text-[#ffe39c]">Q</span>
            </div>
            <div className="flex justify-between gap-3">
              <span>Авто / Скорость / Пауза</span>
              <span className="font-mono text-xs text-[#ffe39c]">A · S · Space</span>
            </div>
          </div>

          <div className="flex flex-col min-h-0 flex-1 space-y-2.5">
            <div className="text-xs font-semibold text-[#f3ca72] shrink-0">
              Связки ульт (окно 3,2 с)
            </div>
            <div className="space-y-2 max-h-[250px] overflow-y-auto custom-scroll pr-1">
              {[...COMBO_PAIRS]
                .sort((a, b) => {
                  const aAct =
                    hud?.cards.some((c) => c.id === a.from) && hud?.cards.some((c) => c.id === a.to)
                      ? 0
                      : 1;
                  const bAct =
                    hud?.cards.some((c) => c.id === b.from) && hud?.cards.some((c) => c.id === b.to)
                      ? 0
                      : 1;
                  return aAct - bAct;
                })
                .map((pair) => {
                  const hasFrom = hud?.cards.some((c) => c.id === pair.from);
                  const hasTo = hud?.cards.some((c) => c.id === pair.to);
                  const activeInSquad = hasFrom && hasTo;
                  return (
                    <div
                      key={pair.name}
                      className={`rounded-2xl p-2.5 border text-xs leading-relaxed ${
                        activeInSquad
                          ? 'bg-[#28365d] border-[#f3ca72]/65 text-white'
                          : 'bg-white/[0.03] border-[#b08aff]/20 text-[#c4b2ea]'
                      }`}
                    >
                      <div className="font-bold text-[#ffdf94] mb-0.5 flex items-center justify-between gap-1">
                        <span>
                          {HERO_DB[pair.from].name} → {HERO_DB[pair.to].name}
                        </span>
                        {activeInSquad && (
                          <span className="text-[10px] text-emerald-300 font-extrabold">В строю</span>
                        )}
                      </div>
                      <div className="text-[11px] font-semibold text-white/90">{pair.name}</div>
                      <p className="text-[11px] opacity-85 mt-0.5">{pair.desc}</p>
                    </div>
                  );
                })}
            </div>
          </div>

          {hud?.labyrinthRelics && hud.labyrinthRelics.length > 0 && (
            <div className="space-y-2 border-t border-[#b08aff]/22 pt-3 shrink-0">
              <div className="text-xs font-semibold text-sky-300">
                Реликвии Лабиринта ({hud.labyrinthRelics.length})
              </div>
              <div className="space-y-1.5 max-h-[140px] overflow-y-auto custom-scroll pr-1">
                {hud.labyrinthRelics.map((rid) => {
                  const r = LABYRINTH_RELIC_MAP[rid];
                  if (!r) return null;
                  return (
                    <div
                      key={rid}
                      className="rounded-xl px-2.5 py-1.5 bg-[#1c1734] border border-sky-400/25 text-[11px] flex items-center gap-2"
                    >
                      <span className="text-sm">{r.icon}</span>
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">{r.name}</div>
                        <div className="text-sky-200/80 truncate">{r.desc}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
