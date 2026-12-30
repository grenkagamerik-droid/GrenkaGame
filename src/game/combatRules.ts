// Чистые боевые правила без DOM/Canvas — импортируются движком, UI и тестами Node.
// Здесь только математика: контр-система фракций, тип урона, MDEF и константы механик
// новых героев (kaede / morveyn / erida / torn / kaine).
import type { FactionId } from './types.ts';

/** Бонус урона при превосходстве фракции атакующего над фракцией цели. */
export const COUNTER_BONUS = 1.3;

/** Кто кого превосходит: Стихии > Техно > Свет > Тьма > Стихии; Порядок ↔ Хаос. */
const BEATS: Record<FactionId, readonly FactionId[]> = {
  nature: ['tech'],
  tech: ['light'],
  light: ['dark'],
  dark: ['nature'],
  order: ['chaos'],
  chaos: ['order'],
};

/** Превосходит ли фракция `a` фракцию `b`. */
export function factionBeats(a: FactionId, b: FactionId): boolean {
  return BEATS[a]?.includes(b) ?? false;
}

/**
 * Множитель контр-фракции.
 * - Гибрид-защитник (faction2 задан) бонуса контр не получает — как Hybrid: всегда 1.
 * - Гибрид-атакующий использует любую свою фракцию с превосходством.
 * - Порядок ↔ Хаос взаимны ×1.3.
 */
export function counterMult(
  att: { faction: FactionId; faction2?: FactionId },
  def: { faction: FactionId; faction2?: FactionId }
): number {
  if (!att?.faction || !def?.faction) return 1;
  if (def.faction2) return 1;
  if (factionBeats(att.faction, def.faction)) return COUNTER_BONUS;
  if (att.faction2 && factionBeats(att.faction2, def.faction)) return COUNTER_BONUS;
  return 1;
}

/** Тип урона: явное поле dmgType, иначе Маг/Поддержка → magic, остальные → phys. */
export function resolveDmgType(cfg: { dmgType?: 'phys' | 'magic'; role: string }): 'phys' | 'magic' {
  if (cfg.dmgType === 'phys' || cfg.dmgType === 'magic') return cfg.dmgType;
  const role = (cfg.role || '').toLowerCase();
  if (role.includes('маг') || role.includes('поддерж') || role === 'mage' || role === 'support') {
    return 'magic';
  }
  return 'phys';
}

/** Доля MDEF от DEF по умолчанию (85%) — единый источник для формулы и текста правил. */
export const DEFAULT_MDEF_RATIO = 0.85;

/** Магическая защита по умолчанию — 85% от физической. */
export function defaultMdef(def: number): number {
  return Math.round(def * DEFAULT_MDEF_RATIO);
}

// ── Kaede: кровотечение ──────────────────────────────────────────────────────
/** Доля АТК Каэдэ в уроне кровотечения за 1 стак в секунду. */
export const KAEDE_BLEED_PCT = 0.35;
/** Длительность кровотечения, с. */
export const KAEDE_BLEED_DUR = 4;
/** Максимум стаков кровотечения. */
export const KAEDE_BLEED_MAX_STACKS = 2;
/** Доля maxHp, которую Каэдэ лечится, если кровотечение добивает цель. */
export const KAEDE_BLEED_HEAL_PCT = 0.15;

// ── Morveyn: казнь ───────────────────────────────────────────────────────────
/** Порог ОЗ цели для пассивной казни (доля maxHp). */
export const MORVEYN_EXEC_THRESHOLD = 0.25;
/** Добавочный урон пассивной казни (+60%). */
export const MORVEYN_EXEC_BONUS = 0.6;
/** Порог ОЗ для усиления ульты «Жатва». */
export const MORVEYN_ULT_LOW_THRESHOLD = 0.3;
/** Добавочный урон ульты по малоиммущим целям (+50%). */
export const MORVEYN_ULT_LOW_BONUS = 0.5;
/** Энергия, возвращаемая за убийство ультой. */
export const MORVEYN_KILL_ENERGY = 30;

// ── Selesta: метка ───────────────────────────────────────────────────────────
/** Уязвимость цели под меткой (+18% получаемого урона). */
export const SELESTA_MARK_VULN = 0.18;
/** Длительность метки, с. */
export const SELESTA_MARK_DUR = 4;
/** Сколько стаков метки нужно для оглушения. */
export const SELESTA_MARK_STACKS_STUN = 3;
/** Длительность оглушения от третьей метки, с. */
export const SELESTA_STUN_DUR = 0.8;

// ── Torn: кора и регенерация ─────────────────────────────────────────────────
/** Порог ОЗ для снижения урона пассивкой. */
export const TORN_CORA_THRESHOLD = 0.5;
/** Снижение получаемого урона, пока ОЗ выше порога (−18%). */
export const TORN_CORA_DR = 0.18;
/** Доля maxHp, восстанавливаемая регенерацией за тик. */
export const TORN_REGEN_PCT = 0.06;
/** Перезарядка регенерации, с. */
export const TORN_REGEN_CD = 3;

// ── Veil: метка цели ─────────────────────────────────────────────────────────
/** Добавочный урон по помеченной цели (+25%). */
export const VEIL_MARK_BONUS = 0.25;
/** Темп боя: интервал автоатак умножается на этот коэффициент (быстрее на 15%). */
export const TEMPO_ATK = 0.85;
/** Фактический интервал между автоатаками юнита, сек. */
export function effectiveAtkInt(base: number): number {
  return base * TEMPO_ATK;
}
/** Лимит времени обычного боя кампании, сек. Цель — разборки за 25–45 с. */
export const BATTLE_TIME_LIMIT = 60;
/** Быстрая победа для третьей звезды: бой уложился в этот лимит, сек. */
export const BATTLE_STAR_TIME = 35;

/**
 * Звёзды боя (0..3): победа — 1★, без потерь союзников — +1★,
 * уложились в BATTLE_STAR_TIME — +1★. Поражение — 0★.
 */
export function battleStars(input: { win: boolean; allyDeaths: number; elapsedSec: number }): number {
  if (!input.win) return 0;
  let stars = 1;
  if (input.allyDeaths <= 0) stars++;
  if (input.elapsedSec <= BATTLE_STAR_TIME) stars++;
  return stars;
}

/** Награда GP за первое взятие 3★ на этапе кампании/сложности/элиты. */
export const BATTLE_STAR3_GP = 30;

/** GP за звёзды: начисляется один раз, когда рекорд этапа впервые доходит до 3★. */
export function battleStarsReward(prevBest: number, stars: number): number {
  return prevBest < 3 && stars >= 3 ? BATTLE_STAR3_GP : 0;
}

/** Ключ рекорда звёзд для этапа кампании/сложности/элиты. */
export function battleStarKey(r: {
  stage: number;
  eliteStage?: number;
  difficulty?: 'hard' | 'night';
}): string {
  const mode = r.eliteStage ? 'elite' : r.difficulty ?? 'campaign';
  return `${mode}:${r.stage}`;
}

/** Энергия Кейн за каждый удар по помеченной цели. */
export const VEIL_ENERGY_PER_HIT = 8;

// ── Сова: Полночная Мгла ─────────────────────────────────────────────────────
/** Множитель AoE-урона Совы, пока живы её не-боссовые спутники. */
export const OWL_AOE_LINKED = 5.8;
/** Множитель AoE-урона Совы, когда все спутники повержены. */
export const OWL_AOE_ALONE = 2.2;

// ── Идеальная ульта (общая для всех союзников) ──────────────────────────────
/** Бонус урона ультимейта в «идеальное окно» (+30%). */
export const PERFECT_ULT_BONUS = 0.3;
/** Порог ОЗ цели для «идеальной ульты» (доля maxHp). */
export const PERFECT_ULT_LOW_HP = 0.3;
/**
 * «Идеальная ульта»: цель добивается (ОЗ < 30%) или босс пойман в телеграфе
 * (окно прерывания). Возвращает true, если ульта должна получить +30% урона.
 */
export function isPerfectUltWindow(target: {
  hp: number;
  maxHp: number;
  isBoss?: boolean;
  casting?: boolean;
}): boolean {
  if (target.maxHp > 0 && target.hp / target.maxHp < PERFECT_ULT_LOW_HP) return true;
  return Boolean(target.isBoss && target.casting);
}


// ── Тап-прерывание замаха босса ─────────────────────────────────────────────
/** Оглушение босса после успешного тап-прерывания замаха, сек. */
export const BOSS_TAP_STUN = 2.4;
/** Радиус тапа по боссу в замахе, px (обычная цель — 48). */
export const BOSS_TAP_RADIUS = 68;

/** Боссы, чей замах можно сбить тапом (как станом): только Страж; волну/затмение снимают щитом. */
export function canTapInterrupt(target: { isBoss?: boolean; bossCasting?: number; alive?: boolean; id?: string }): boolean {
  if (!target.isBoss || target.alive === false || (target.bossCasting ?? 0) <= 0) return false;
  return target.id === 'guardian';
}

// ── 3D-паритет: вид снаряда, эмблема роли и пик по экранному прямоугольнику ──
/** Визуальный вид снаряда по роли стрелка (2D и 3D рисуют одинаково). */
export type ProjKind = 'arrow' | 'orb' | 'bolt';

/** Роль героя → вид снаряда: Стрелок — стрела, Маг/Поддержка — сфера, прочие — болт. */
export function projKindForRole(role: string): ProjKind {
  if (role === 'Стрелок') return 'arrow';
  if (role === 'Маг' || role === 'Поддержка') return 'orb';
  return 'bolt';
}

/** Эмблема роли над полосой здоровья: буква и цвет. */
export function roleBadge(role: string): { letter: string; color: string } {
  switch (role) {
    case 'Танк':
      return { letter: 'Т', color: '#60a5fa' };
    case 'Стрелок':
      return { letter: 'С', color: '#f59e0b' };
    case 'Убийца':
      return { letter: 'У', color: '#ef4444' };
    case 'Маг':
      return { letter: 'М', color: '#a78bfa' };
    case 'Поддержка':
      return { letter: 'П', color: '#34d399' };
    case 'Боец':
      return { letter: 'Б', color: '#fb923c' };
    case 'Босс':
      return { letter: '★', color: '#fbbf24' };
    default:
      return { letter: '?', color: '#94a3b8' };
  }
}

/** Экранный прямоугольник юнита для тап-пика в 3D. */
export interface PickBox {
  uid: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/**
 * uid юнита под точкой (x, y) среди экранных прямоугольников 3D-сцены.
 * Рамки юнитов часто перекрываются (перспектива), поэтому выбираем не
 * «верхнюю по площади», а ближайшую по центру: минимум (dx/halfW)² + (dy/halfH)².
 */
export function pickBoxAt<T extends PickBox>(boxes: T[], x: number, y: number): string | null {
  let best: T | null = null;
  let bestScore = Infinity;
  for (const b of boxes) {
    if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) continue;
    const hw = Math.max(1, (b.x1 - b.x0) / 2);
    const hh = Math.max(1, (b.y1 - b.y0) / 2);
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    const dx = (x - cx) / hw;
    const dy = (y - cy) / hh;
    const score = dx * dx + dy * dy;
    if (score < bestScore) {
      best = b;
      bestScore = score;
    }
  }
  return best ? best.uid : null;
}
