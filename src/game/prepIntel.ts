// V11: разведданные экрана подготовки боя.
// Чистые помощники без React: превью наград, статус связок отряда,
// тактическая сводка (приказы, фокус, активное заклинание/план) и досье героя.
import {
  ARTIFACTS,
  BATTLE_SPELLS,
  COMBO_PAIRS,
  HERO_DB,
  HERO_TACTICS,
  LABYRINTH_RELIC_MAP,
  TACTICAL_PLANS,
  WORLD_BOSS_PHASES,
  WORLD_BOSS_PHASE_DMG,
  WORLD_BOSS_TIERS,
  getDifficultyFirstClearReward,
  getEliteRewards,
  getFactionTowerFloorDef,
  getLabyrinthRoomDef,
  getStageDifficultyRewards,
  getStageRewards,
  getTowerFloorDef,
} from './data.ts';
import type {
  BattleSpellId,
  GameProgress,
  PlayableHeroId,
  PreBattleContext,
  UnitId,
} from './types.ts';

const fmtNum = (n: number): string => Math.round(n).toLocaleString('ru-RU');

export type PrepRewardKind = 'gold' | 'diamonds' | 'scrolls' | 'shards' | 'chest' | 'info';

export interface PrepReward {
  kind: PrepRewardKind;
  label: string;
  value: string;
  note?: string;
  /** Награда доступна только за первую победу (показываем бейдж). */
  firstClear?: boolean;
}

/**
 * Превью наград за победу — те же правила, что в buildBattleResult (bloodBridge)
 * и App.handleBattleEnd. Ничего не начисляет и не мутирует прогресс.
 */
export function buildPrepRewards(prog: GameProgress, context: PreBattleContext): PrepReward[] {
  const rewards: PrepReward[] = [];
  const pushGold = (gold: number, note?: string) =>
    rewards.push({ kind: 'gold', label: 'Золото', value: fmtNum(gold), note });
  const pushDiamonds = (diamonds: number, note?: string) => {
    if (diamonds > 0) rewards.push({ kind: 'diamonds', label: 'Алмазы', value: fmtNum(diamonds), note });
  };
  const pushScrolls = (scrolls: number, note?: string) => {
    if (scrolls > 0) rewards.push({ kind: 'scrolls', label: 'Свитки', value: `×${scrolls}`, note });
  };
  const pushShards = (heroId: PlayableHeroId, count: number, note?: string) => {
    if (count > 0) {
      rewards.push({
        kind: 'shards',
        label: 'Осколки',
        value: `+${count} · ${HERO_DB[heroId].name}`,
        note,
        firstClear: true,
      });
    }
  };

  if (context.mode === 'campaign') {
    const st = Math.min(24, Math.max(1, context.stageNum ?? prog.stage));
    const d = context.difficulty;
    if (d) {
      const rw = getStageDifficultyRewards(st, d);
      pushGold(rw.gold, `множитель сложности`);
      pushDiamonds(rw.diamonds);
      if (st % 4 === 0) pushScrolls(1, 'босс-этап');
      const cleared = d === 'night' ? prog.nightCleared ?? [] : prog.hardCleared ?? [];
      if (!cleared.includes(st)) {
        const first = getDifficultyFirstClearReward(st, d);
        rewards.push({
          kind: 'diamonds',
          label: 'Алмазы',
          value: `+${fmtNum(first.diamonds)}`,
          note: 'первая победа на сложности',
          firstClear: true,
        });
        pushShards(first.heroId, first.shards, 'первая победа на сложности');
      }
    } else {
      const rw = getStageRewards(st);
      pushGold(rw.goldReward);
      pushDiamonds(rw.diamondReward);
      if (st % 4 === 0) pushScrolls(2, 'босс-этап');
    }
    return rewards;
  }

  if (context.mode === 'elite') {
    const st = Math.min(24, Math.max(1, context.stageNum ?? prog.stage));
    const firstClear = !(prog.eliteCleared ?? []).includes(st);
    const rw = getEliteRewards(st, firstClear);
    pushGold(rw.gold, firstClear ? '×2 за первое прохождение' : 'повторная победа');
    pushDiamonds(rw.diamonds, firstClear ? 'первое прохождение' : undefined);
    if (firstClear) pushShards(rw.shardHeroId, rw.shards, 'первое прохождение');
    return rewards;
  }

  if (context.mode === 'tower') {
    const def = getTowerFloorDef(context.towerFloor ?? prog.towerFloor ?? 1);
    pushGold(def.goldReward);
    pushDiamonds(def.diamondReward);
    pushScrolls(def.scrollReward);
    rewards.push({
      kind: 'info',
      label: 'Модификатор',
      value: def.modTitle,
      note: def.modDesc,
    });
    return rewards;
  }

  if (context.mode === 'faction_tower' && context.factionTowerFaction) {
    const def = getFactionTowerFloorDef(
      context.factionTowerFaction,
      context.factionTowerFloor ?? 1
    );
    pushGold(def.goldReward);
    pushDiamonds(def.diamondReward);
    pushScrolls(def.scrollReward);
    if (def.shardReward) pushShards(def.shardReward.heroId, def.shardReward.count, 'награда этажа');
    return rewards;
  }

  if (context.mode === 'labyrinth') {
    const lab = prog.labyrinth;
    const branch = lab?.branch ?? 'standard';
    const def = getLabyrinthRoomDef(context.labyrinthRoom ?? lab?.room ?? 1, prog, branch);
    pushGold(def.goldReward, branch === 'elite' && !def.isBoss ? 'элитный путь +45%' : undefined);
    pushDiamonds(def.diamondReward);
    pushScrolls(def.scrollReward);
    const relics = lab?.relics ?? [];
    if (relics.length > 0) {
      const names = relics.map((id) => LABYRINTH_RELIC_MAP[id]?.name ?? id).join(', ');
      rewards.push({
        kind: 'info',
        label: 'Реликвии',
        value: `×${relics.length}`,
        note: names,
      });
    }
    const merc = lab?.mercenaryId;
    if (merc && !prog.squad.includes(merc)) {
      rewards.push({
        kind: 'info',
        label: 'Наёмник',
        value: HERO_DB[merc]?.name ?? merc,
        note: 'усиливает отряд в Лабиринте',
      });
    }
    const hp = lab?.allyHpPct ?? {};
    const wounded = Object.entries(hp).filter(([, v]) => typeof v === 'number' && v < 0.6).length;
    if (wounded > 0) {
      rewards.push({
        kind: 'info',
        label: 'Раненые',
        value: `${wounded}`,
        note: 'переносится ОЗ между залами',
      });
    }
    return rewards;
  }

  // Мировой Лорд: 45 секунд, награда за урон + сундуки порогов.
  const best = prog.worldBossBest ?? 0;
  const nextTier = WORLD_BOSS_TIERS.find(
    (t) => best < t.threshold && t.tier > (prog.worldBossClaimedTier ?? 0)
  );
  rewards.push({
    kind: 'gold',
    label: 'Золото за урон',
    value: 'до 2 500',
    note: '350 + урон/85',
  });
  rewards.push({
    kind: 'diamonds',
    label: 'Алмазы за урон',
    value: 'до 220',
    note: '45 + урон/1800',
  });
  rewards.push({
    kind: 'chest',
    label: 'Сундуки за урон',
    value: WORLD_BOSS_TIERS.map((t) => `${Math.round(t.threshold / 1000)}к`).join(' → '),
    note: nextTier
      ? `Следующий: ${nextTier.name} (${fmtNum(nextTier.threshold)})${best > 0 ? ` · рекорд ${fmtNum(best)}` : ''}`
      : `Все пороги взяты${best > 0 ? ` · рекорд ${fmtNum(best)}` : ''}`,
  });
  rewards.push({
    kind: 'info',
    label: 'Фазы Лорда',
    value: WORLD_BOSS_PHASE_DMG.map((v) => `${Math.round(v / 1000)}к`).join(' / '),
    note: WORLD_BOSS_PHASES.slice(1).map((p) => p.name).join(' → '),
  });
  return rewards;
}

export type PrepComboState = 'ready' | 'partial' | 'locked';

export interface PrepCombo {
  from: PlayableHeroId;
  to: PlayableHeroId;
  name: string;
  desc: string;
  state: PrepComboState;
  /** Кого не хватает (пусто у готовой связки). */
  missing: PlayableHeroId[];
  /** Позиции инициатора и напарника в отряде (-1, если не в отряде). */
  fromPos: number;
  toPos: number;
}

export interface PrepComboSummary {
  count: number;
  total: number;
  all: PrepCombo[];
  /** Готовые, затем «почти готовые», затем остальные; внутри групп — канонический порядок. */
  sorted: PrepCombo[];
}

/** Статус всех 8 канонических связок для текущего состава отряда. */
export function buildPrepCombos(squadIds: PlayableHeroId[]): PrepComboSummary {
  const all: PrepCombo[] = COMBO_PAIRS.map((c) => {
    const fromPos = squadIds.indexOf(c.from);
    const toPos = squadIds.indexOf(c.to);
    const hasFrom = fromPos >= 0;
    const hasTo = toPos >= 0;
    const missing: PlayableHeroId[] = [];
    if (!hasFrom) missing.push(c.from);
    if (!hasTo) missing.push(c.to);
    const state: PrepComboState =
      hasFrom && hasTo ? 'ready' : hasFrom || hasTo ? 'partial' : 'locked';
    return {
      from: c.from,
      to: c.to,
      name: c.name,
      desc: c.desc,
      state,
      missing,
      fromPos,
      toPos,
    };
  });
  const rank = (s: PrepComboState) => (s === 'ready' ? 0 : s === 'partial' ? 1 : 2);
  const sorted = all
    .map((c, i) => ({ c, i }))
    .sort((a, b) => rank(a.c.state) - rank(b.c.state) || a.i - b.i)
    .map((x) => x.c);
  return {
    count: all.filter((c) => c.state === 'ready').length,
    total: all.length,
    all,
    sorted,
  };
}

export interface PrepOrderInfo {
  mode: 0 | 1 | 2;
  name: string;
  key: string;
  desc: string;
}

/** Точные эффекты приказов из Blood (V08): цифры совпадают с sim.blood. */
export const PREP_ORDERS: PrepOrderInfo[] = [
  { mode: 0, name: 'Вольный', key: 'R', desc: 'Обычная скорость и урон — базовый бой.' },
  {
    mode: 1,
    name: 'Строй',
    key: 'R',
    desc: '−10% входящего урона по своим, −14% скорости отряда.',
  },
  {
    mode: 2,
    name: 'Натиск',
    key: 'R',
    desc: '+12% урона и +10% скорости отряда, +6% входящего урона по своим.',
  },
];

export interface PrepFocusAdvice {
  id: UnitId;
  name: string;
  reason: string;
}

/** Рекомендация цели фокуса по ролям врага (приоритет: лекарь → поддержка → хрупкий тыл). */
export function getPrepFocusAdvice(enemies: UnitId[]): PrepFocusAdvice | null {
  if (enemies.length === 0) return null;
  const priority = (id: UnitId): { score: number; reason: string } => {
    const h = HERO_DB[id];
    if (!h) return { score: 0, reason: 'Цель по умолчанию' };
    if (h.healer || h.role === 'Поддержка') {
      return { score: 5, reason: 'Лекарь/поддержка — убери первым, чтобы враг не отхиливался' };
    }
    if (h.role === 'Маг' || h.role === 'Стрелок') {
      return { score: 4, reason: 'Хрупкий дальний бой — фокус снимает основной урон врага' };
    }
    if (h.isBoss) {
      return { score: 3, reason: 'Босс — держи фокус, чтобы быстрее пройти фазы' };
    }
    if (h.assassin) {
      return { score: 2, reason: 'Убийца прыгает в тыл — сфокусируй до его рывка' };
    }
    return { score: 1, reason: 'Цель по умолчанию' };
  };
  let bestId = enemies[0];
  let best = priority(bestId);
  for (const id of enemies.slice(1)) {
    const p = priority(id);
    if (p.score > best.score) {
      bestId = id;
      best = p;
    }
  }
  return { id: bestId, name: HERO_DB[bestId]?.name ?? bestId, reason: best.reason };
}

export interface PrepBriefing {
  orders: PrepOrderInfo[];
  focus: PrepFocusAdvice | null;
  spell: { id: BattleSpellId; name: string; desc: string; cd: number };
  plan: { name: string; bonus: string };
  notes: string[];
}

/** Тактическая сводка для экрана подготовки. */
export function buildPrepBriefing(prog: GameProgress, context: PreBattleContext): PrepBriefing {
  const spellDef = BATTLE_SPELLS.find((s) => s.id === prog.activeSpell) ?? BATTLE_SPELLS[0];
  const planDef = TACTICAL_PLANS[Math.max(0, Math.min(TACTICAL_PLANS.length - 1, prog.plan ?? 0))];
  const notes: string[] = [];
  if (context.mode === 'boss') {
    notes.push(
      `Фазы по суммарному урону: ${WORLD_BOSS_PHASE_DMG.map((v) => `${fmtNum(v)}`).join(' / ')} — ${WORLD_BOSS_PHASES.slice(1)
        .map((p) => p.name.toLowerCase())
        .join(' → ')}.`
    );
  }
  if (context.mode === 'labyrinth') {
    const relics = prog.labyrinth?.relics ?? [];
    if (relics.length > 0) {
      notes.push(`Активные реликвии: ${relics.map((id) => LABYRINTH_RELIC_MAP[id]?.name ?? id).join(', ')}.`);
    } else {
      notes.push('Реликвии Лабиринта ещё не собраны — ищите их в залах и у торговца.');
    }
  }
  if (context.mode === 'tower') {
    const floor = context.towerFloor ?? prog.towerFloor ?? 1;
    const def = getTowerFloorDef(floor);
    notes.push(`Модификатор яруса «${def.modTitle}»: ${def.modDesc}`);
  }
  if (context.mode === 'faction_tower' && context.factionTowerFaction) {
    notes.push('В башне фракции доступны только герои этой фракции, Эвира (Порядок) и гибриды.');
  }
  if (context.mode === 'elite') {
    notes.push('Элитный этап: враги на 5 уровней выше, первая победа даёт усиленные награды и осколки.');
  }
  return {
    orders: PREP_ORDERS,
    focus: getPrepFocusAdvice(context.enemies),
    spell: { id: spellDef.id, name: spellDef.name, desc: spellDef.desc, cd: spellDef.cd },
    plan: { name: planDef.name, bonus: planDef.bonus },
    notes,
  };
}

export interface PrepHeroBrief {
  id: PlayableHeroId;
  name: string;
  role: string;
  tier: string;
  level: number;
  ultName: string;
  passiveName: string;
  passiveDesc: string;
  tactic: string;
  advice: string;
  itemName: string | null;
}

/** Досье героя для панели подготовки: ульта, пассивка, тактика и артефакт. */
export function getPrepHeroBrief(prog: GameProgress, id: PlayableHeroId): PrepHeroBrief | null {
  const h = HERO_DB[id];
  if (!h) return null;
  const owned = prog.owned[id];
  const item = owned?.item ? ARTIFACTS.find((a) => a.id === owned.item) : null;
  return {
    id,
    name: h.name,
    role: h.role,
    tier: h.tier,
    level: owned?.level ?? 1,
    ultName: h.ultName,
    passiveName: h.passiveName ?? 'Пассивное умение',
    passiveDesc: h.passiveDesc ?? '',
    tactic: HERO_TACTICS[id]?.[0] ?? '',
    advice: HERO_TACTICS[id]?.[1] ?? '',
    itemName: item?.name ?? null,
  };
}
