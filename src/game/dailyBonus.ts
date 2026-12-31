// Ежедневный бонус входа (день 4): цикл 7 дней, серия сбрасывается после
// пропуска дня. Чистые функции — состояние живёт в сейве (prog.dailyBonus).
import type { GameProgress } from './types';

export const DAILY_BONUS_CAP = 7;

export interface DailyBonusView {
  /** Можно ли забрать сегодня. */
  canClaim: boolean;
  /** День цикла (1..7), если заберём сейчас; 0 — сегодня уже забрано. */
  day: number;
  /** Серия подряд (после сегодняшнего Claims; 0 — если сегодня уже забрано). */
  streak: number;
  gold: number;
  diamonds: number;
}

/** Календарный день по UTC — ключ серии (смена дня в 00:00 UTC). */
export function dayKeyUTC(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** Награда за день цикла: золото линейно, алмазы на 3-й и 7-й день. */
export function dailyBonusReward(day: number): { gold: number; diamonds: number } {
  const n = Math.floor(day) || 1;
  const d = n < 1 ? 1 : ((n - 1) % DAILY_BONUS_CAP) + 1;
  return { gold: 400 + d * 200, diamonds: d === 3 || d === 7 ? 40 + d * 10 : 0 };
}

/** Снимок бонуса на момент now (детерминирован по Date.now() снаружи). */
export function getDailyBonus(prog: GameProgress, now: number): DailyBonusView {
  const db = prog.dailyBonus;
  const last = db && typeof db.lastClaimDay === 'string' ? db.lastClaimDay : '';
  const streak = db && Number.isFinite(db.streak) && db.streak > 0 ? Math.floor(db.streak) : 0;
  const canClaim = last !== dayKeyUTC(now);
  if (!canClaim) return { canClaim: false, day: 0, streak, gold: 0, diamonds: 0 };
  const cont = last === dayKeyUTC(now - 86_400_000);
  const nextStreak = cont ? streak + 1 : 1;
  const day = ((nextStreak - 1) % DAILY_BONUS_CAP) + 1;
  const r = dailyBonusReward(day);
  return { canClaim: true, day, streak: nextStreak, gold: r.gold, diamonds: r.diamonds };
}

/** Чистое применение: новый прогресс с наградой и обновлённой серией. */
export function applyDailyBonus(prog: GameProgress, now: number): GameProgress {
  const view = getDailyBonus(prog, now);
  if (!view.canClaim) return prog;
  return {
    ...prog,
    gold: prog.gold + view.gold,
    diamonds: prog.diamonds + view.diamonds,
    dailyBonus: { lastClaimDay: dayKeyUTC(now), streak: view.streak },
  };
}

/** Нормализация поля сейва: мусор → undefined (старый сейв без поля). */
export function normalizeDailyBonus(
  v: unknown
): { lastClaimDay: string; streak: number } | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const last =
    typeof o.lastClaimDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.lastClaimDay)
      ? o.lastClaimDay
      : '';
  const streak =
    typeof o.streak === 'number' && Number.isFinite(o.streak)
      ? Math.max(0, Math.min(9999, Math.floor(o.streak)))
      : 0;
  return { lastClaimDay: last, streak };
}