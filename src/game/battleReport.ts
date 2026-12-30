// V12: разбор боя для экрана результата.
// Чистый модуль без DOM/React: оценки бойцов, награды-медали, факты,
// вердикт, причины поражения и советы. Ничего не начисляет и не мутирует.
import { BATTLE_STAR_TIME } from './combatRules.ts';
import type { BattleResultData, UnitId } from './types.ts';

export type ReportGrade = 'S' | 'A' | 'B' | 'C' | 'D';
export type HeroGrade = 'S' | 'A' | 'B' | 'C';
export type ReportAwardId = 'mvp' | 'shield' | 'healer' | 'killer' | 'lastStand';

export interface HeroReport {
  id: UnitId;
  name: string;
  dmgDealt: number;
  dmgTaken: number;
  healDone: number;
  kills: number;
  /** Доли вклада в команду (0..1). */
  dmgShare: number;
  healShare: number;
  tankShare: number;
  /** Взвешенный вклад для MVP и оценки бойца. */
  contribution: number;
  grade: HeroGrade;
  awards: ReportAwardId[];
  alive?: boolean;
  hpPct?: number;
  /** Текстовая сводка для карточки бойца. */
  summary: string;
}

export interface ReportAward {
  id: ReportAwardId;
  label: string;
  heroId: UnitId;
  heroName: string;
  value: string;
}

export interface ReportFact {
  id: string;
  label: string;
  value: string;
}

export interface ReportMoment {
  id: string;
  label: string;
  value: string;
  tone?: 'good' | 'bad';
}

export interface BattleReport {
  grade: ReportGrade;
  gradeLabel: string;
  rating: number;
  verdict: string;
  facts: ReportFact[];
  heroes: HeroReport[];
  mvpId: UnitId | null;
  awards: ReportAward[];
  reasons: string[];
  tips: string[];
  moments: ReportMoment[];
  totalDmg: number;
  totalHeal: number;
  totalTaken: number;
  totalKills: number;
  enemyDmg: number;
  enemiesKilled: number;
  enemiesTotal: number;
  stars: number | null;
  elapsedSec: number;
  allyDeaths: number;
  maxComboChain: number;
}

const fmt = (n: number): string => Math.round(n).toLocaleString('ru-RU');

export const REPORT_AWARD_LABELS: Record<ReportAwardId, string> = {
  mvp: 'MVP боя',
  shield: 'Щит отряда',
  healer: 'Лекарь отряда',
  killer: 'Убийца',
  lastStand: 'Последний оплот',
};

const GRADE_LABELS: Record<ReportGrade, string> = {
  S: 'Безупречно',
  A: 'Отлично',
  B: 'Хорошо',
  C: 'Удовлетворительно',
  D: 'Есть над чем поработать',
};

/** Множитель «Созвучия» для цепочки 0..3 (V09): 1 → ×1.0, 2 → ×1.12, 3 → ×1.24. */
export function resonanceMultiplier(chain: number): number {
  const c = Math.max(0, Math.min(3, Math.round(chain || 0)));
  if (c <= 1) return 1;
  return 1 + 0.12 * (c - 1);
}

function heroGrade(contribution: number, maxContribution: number): HeroGrade {
  if (maxContribution <= 0) return 'C';
  const ratio = contribution / maxContribution;
  if (ratio >= 0.85) return 'S';
  if (ratio >= 0.6) return 'A';
  if (ratio >= 0.35) return 'B';
  return 'C';
}

function overallGrade(rating: number): ReportGrade {
  if (rating >= 92) return 'S';
  if (rating >= 78) return 'A';
  if (rating >= 62) return 'B';
  if (rating >= 45) return 'C';
  return 'D';
}

/** Разбор боя по результату Blood. Безопасен для пустого состава и старых результатов. */
export function analyzeBattle(res: BattleResultData): BattleReport {
  const allies = res.allies ?? [];
  const enemies = res.enemies ?? [];
  const ev = res.events ?? ({} as BattleResultData['events']);

  const totalDmg = allies.reduce((s, u) => s + Math.max(0, u.dmgDealt || 0), 0);
  const totalHeal = allies.reduce((s, u) => s + Math.max(0, u.healDone || 0), 0);
  const totalTaken = allies.reduce((s, u) => s + Math.max(0, u.dmgTaken || 0), 0);
  const totalKills = allies.reduce((s, u) => s + Math.max(0, u.kills || 0), 0);
  const enemyDmg = enemies.reduce((s, u) => s + Math.max(0, u.dmgDealt || 0), 0);
  const enemiesTotal = enemies.length;
  const hasEnemyAlive = enemies.some((e) => typeof e.alive === 'boolean');
  const enemiesKilled = hasEnemyAlive
    ? enemies.filter((e) => e.alive === false).length
    : Math.min(totalKills, enemiesTotal);

  const elapsedSec = Math.max(0, Math.round(res.elapsedSec ?? 0));
  const allyDeaths = Math.max(0, Math.round(res.allyDeaths ?? 0));
  const maxComboChain = Math.max(0, Math.round(res.maxComboChain ?? 0));
  const stars = res.stars !== undefined ? Math.max(0, Math.min(3, Math.round(res.stars))) : null;
  const hpPctMap = res.allyHpPct ?? {};

  // Взвешенный вклад: урон, лечение, танкование и добивания.
  const killWeight = Math.max(150, totalDmg * 0.05);
  const scored = allies.map((u) => {
    const dmgDealt = Math.max(0, u.dmgDealt || 0);
    const dmgTaken = Math.max(0, u.dmgTaken || 0);
    const healDone = Math.max(0, u.healDone || 0);
    const kills = Math.max(0, u.kills || 0);
    const contribution = dmgDealt + healDone * 0.85 + dmgTaken * 0.35 + kills * killWeight;
    return { u, dmgDealt, dmgTaken, healDone, kills, contribution };
  });
  const maxContribution = scored.reduce((m, x) => Math.max(m, x.contribution), 0);

  // Медали: победитель по каждому вкладу (тай-брейк — порядок в списке).
  const bestBy = (pick: (x: (typeof scored)[number]) => number, min: number) => {
    let bestIdx = -1;
    let bestVal = min;
    scored.forEach((x, i) => {
      const v = pick(x);
      if (v > bestVal) {
        bestVal = v;
        bestIdx = i;
      }
    });
    return bestIdx >= 0 ? { idx: bestIdx, val: bestVal } : null;
  };

  const mvpPick = maxContribution > 0 ? bestBy((x) => x.contribution, 0) : null;
  const shieldPick = bestBy((x) => x.dmgTaken, 0);
  const healerPick = bestBy((x) => x.healDone, 0);
  const killerPick = bestBy((x) => x.kills, 0);

  // «Последний оплот»: поражение, в живых остался ровно один боец (нужна карта ОЗ).
  let lastStandIdx = -1;
  const hasHpMap = Object.keys(hpPctMap).length > 0;
  if (!res.win && scored.length >= 2 && hasHpMap) {
    const alive = scored.filter(
      ({ u }) => (hpPctMap[u.id as keyof typeof hpPctMap] ?? 0) > 0
    );
    if (alive.length === 1) lastStandIdx = scored.indexOf(alive[0]);
  }

  const awardOwner = new Map<ReportAwardId, number>();
  if (mvpPick) awardOwner.set('mvp', mvpPick.idx);
  if (shieldPick) awardOwner.set('shield', shieldPick.idx);
  if (healerPick) awardOwner.set('healer', healerPick.idx);
  if (killerPick) awardOwner.set('killer', killerPick.idx);
  if (lastStandIdx >= 0) awardOwner.set('lastStand', lastStandIdx);

  const heroes: HeroReport[] = scored.map((x, i) => {
    const awards: ReportAwardId[] = [];
    for (const [id, owner] of awardOwner) if (owner === i) awards.push(id);
    const hpPct = hpPctMap[x.u.id as keyof typeof hpPctMap];
    const alive = hpPct !== undefined ? hpPct > 0 : undefined;
    const parts: string[] = [];
    if (x.dmgDealt > 0) parts.push(`урон ${fmt(x.dmgDealt)}`);
    if (x.healDone > 0) parts.push(`лечение ${fmt(x.healDone)}`);
    if (x.dmgTaken > 0) parts.push(`принял ${fmt(x.dmgTaken)}`);
    if (x.kills > 0) parts.push(`добил ${x.kills}`);
    return {
      id: x.u.id,
      name: x.u.name,
      dmgDealt: x.dmgDealt,
      dmgTaken: x.dmgTaken,
      healDone: x.healDone,
      kills: x.kills,
      dmgShare: totalDmg > 0 ? x.dmgDealt / totalDmg : 0,
      healShare: totalHeal > 0 ? x.healDone / totalHeal : 0,
      tankShare: totalTaken > 0 ? x.dmgTaken / totalTaken : 0,
      contribution: x.contribution,
      grade: heroGrade(x.contribution, maxContribution),
      awards,
      alive,
      hpPct,
      summary: parts.length > 0 ? parts.join(' · ') : 'без активных действий',
    };
  });

  const awards: ReportAward[] = [];
  for (const [id, idx] of awardOwner) {
    const h = heroes[idx];
    let value = '';
    if (id === 'mvp') value = `${fmt(h.dmgDealt)} урона`;
    else if (id === 'shield') value = `принял ${fmt(h.dmgTaken)}`;
    else if (id === 'healer') value = `вылечил ${fmt(h.healDone)}`;
    else if (id === 'killer') value = `${h.kills} добив.`;
    else value = 'держался до конца';
    awards.push({ id, label: REPORT_AWARD_LABELS[id], heroId: h.id, heroName: h.name, value });
  }

  const mvpId = mvpPick ? heroes[mvpPick.idx]?.id ?? null : null;

  // Рейтинг и оценка боя.
  let rating: number;
  if (res.win) {
    const starScore = stars !== null ? stars * 10 : 20;
    const fastBonus = elapsedSec > 0 && elapsedSec <= BATTLE_STAR_TIME ? 5 : elapsedSec <= 45 ? 3 : 0;
    const chainBonus = maxComboChain >= 2 ? 5 : maxComboChain >= 1 ? 2 : 0;
    rating = 62 + starScore + (allyDeaths === 0 ? 5 : 0) + fastBonus + chainBonus;
  } else {
    const killShare = enemiesTotal > 0 ? enemiesKilled / enemiesTotal : 0;
    const bossProgress =
      res.bossPhaseReached !== undefined ? Math.min(1, res.bossPhaseReached / 3) * 15 : 0;
    rating =
      30 +
      killShare * 20 +
      bossProgress +
      (ev.combo > 0 ? 3 : 0) +
      (allyDeaths === 0 ? 5 : 0);
  }
  rating = Math.max(0, Math.min(100, Math.round(rating)));
  const grade = overallGrade(rating);

  // Факты боя.
  const facts: ReportFact[] = [
    { id: 'dmg', label: 'Урон отряда', value: fmt(totalDmg) },
  ];
  if (totalHeal > 0) facts.push({ id: 'heal', label: 'Лечение', value: fmt(totalHeal) });
  if (totalTaken > 0) facts.push({ id: 'taken', label: 'Получено урона', value: fmt(totalTaken) });
  if (enemiesTotal > 0) {
    facts.push({ id: 'kills', label: 'Повержено врагов', value: `${enemiesKilled} / ${enemiesTotal}` });
  }
  if (elapsedSec > 0) facts.push({ id: 'time', label: 'Время боя', value: `${elapsedSec} с` });
  if (maxComboChain > 1) {
    const pct = Math.round((resonanceMultiplier(maxComboChain) - 1) * 100);
    facts.push({ id: 'chain', label: 'Пик созвучия', value: `×${maxComboChain} (+${pct}%)` });
  }
  if (ev.combo > 0) facts.push({ id: 'combos', label: 'Связки ульт', value: fmt(ev.combo) });
  if (res.bossPhaseReached !== undefined) {
    facts.push({ id: 'phase', label: 'Фаза босса', value: `${res.bossPhaseReached + 1}` });
  }
  if ((res.score ?? 0) > 0) facts.push({ id: 'score', label: 'Очки Blood', value: fmt(res.score ?? 0) });

  // Ключевые моменты.
  const moments: ReportMoment[] = [];
  if (ev.combo > 0) moments.push({ id: 'combo', label: 'Связки ульт', value: `${ev.combo}`, tone: 'good' });
  if (maxComboChain > 1) {
    const pct = Math.round((resonanceMultiplier(maxComboChain) - 1) * 100);
    moments.push({ id: 'chain', label: 'Созвучие', value: `×${maxComboChain} · +${pct}%`, tone: 'good' });
  }
  if (res.interrupts > 0) {
    moments.push({ id: 'interrupts', label: 'Прервано кастов', value: `${res.interrupts}`, tone: 'good' });
  }
  if (ev.blocks > 0) moments.push({ id: 'blocks', label: 'Щит выдержал', value: `${ev.blocks}`, tone: 'good' });
  if (ev.slam > 0) moments.push({ id: 'slam', label: 'Пропущено кар', value: `${ev.slam}`, tone: 'bad' });
  if (ev.wave > 0) moments.push({ id: 'wave', label: 'Волна задела', value: `${ev.wave}`, tone: 'bad' });
  if (ev.volley > 0) moments.push({ id: 'volley', label: 'Залпы по флангу', value: `${ev.volley}`, tone: 'bad' });
  if (ev.jump > 0 && ev.rear > 0) {
    moments.push({ id: 'jump', label: 'Прыжки убийцы в тыл', value: `${ev.jump}`, tone: 'bad' });
  }

  // Пересказ хода боя и советы.
  const reasons: string[] = [];
  const tips: string[] = [];

  if (res.win) {
    if (stars === 3) {
      reasons.push('Победа без потерь и в быстром темпе — идеальный бой.');
    } else {
      if (allyDeaths > 0) {
        reasons.push(`Отряд потерял ${allyDeaths} бойцов — без потерь была бы ещё одна звезда.`);
      }
      if (elapsedSec > BATTLE_STAR_TIME) {
        reasons.push(
          `Бой занял ${elapsedSec} с при нормативе ${BATTLE_STAR_TIME} с — до третьей звезды не хватило ${elapsedSec - BATTLE_STAR_TIME} с.`
        );
      }
      if (stars === null) {
        reasons.push(
          `Победа за ${elapsedSec > 0 ? `${elapsedSec} с` : 'короткий бой'}${allyDeaths > 0 ? `, потери: ${allyDeaths}` : ', без потерь'}.`
        );
      }
    }
    if (maxComboChain > 1) {
      reasons.push(
        `Созвучие связок достигло ×${maxComboChain} (+${Math.round((resonanceMultiplier(maxComboChain) - 1) * 100)}%).`
      );
    }
    if (res.interrupts > 0) reasons.push(`Прервано кастов босса: ${res.interrupts}.`);
    if (totalHeal > 0) reasons.push(`Лечение отряда: ${fmt(totalHeal)}.`);

    if (stars !== null && stars < 3) {
      if (allyDeaths > 0) {
        tips.push('Для третьей звезды пройди без потерь: приказ «Строй» (R) и Эгида под каст босса.');
      }
      if (elapsedSec > BATTLE_STAR_TIME) {
        tips.push(
          `Уложись в ${BATTLE_STAR_TIME} с: приказ «Натиск» (R) и фокус (клик по врагу) на опасной цели.`
        );
      }
    } else if (stars === 3) {
      tips.push('Идеальный темп: попробуй ту же связку на героической сложности или в Башне Зари.');
    }
    if (maxComboChain >= 2) {
      tips.push('Созвучие сработало — сохраняй цепочку связок в следующих боях.');
    } else if (scored.length >= 2) {
      tips.push('Сыграй две связки ульт в окне 7 с — «Созвучие» усилит эффект до ×1.24.');
    }
    if (res.interrupts === 0 && res.bossPhaseReached !== undefined) {
      tips.push('Прерывай каст босса ультой с оглушением — это экономит отряду жизнь.');
    }
    if (tips.length === 0) {
      tips.push('Загляни в разбор бойцов: сильнейшего можно отправить в следующий бой первым.');
    }
  } else {
    if (res.timerLeft <= 0) {
      reasons.push('Время вышло: отряд не успел добить врага.');
    }
    if (allyDeaths > 0) {
      reasons.push(
        `Отряд потерял ${allyDeaths} бойцов${ev.first ? ` (первым выбыл ${ev.first})` : ''}.`
      );
    }
    if (res.bossPhaseReached !== undefined) {
      reasons.push(
        `Босс устоял на фазе ${res.bossPhaseReached + 1} — не хватило урона на следующий переход.`
      );
    }
    if (ev.slam > 0) reasons.push(`Кара босса прошла без защиты: ${ev.slam} раз.`);
    if (ev.wave > 0) reasons.push(`Волна задела героев: ${ev.wave} раз.`);
    if (ev.volley > 0) reasons.push(`Залп попал по флангу: ${ev.volley} раз.`);
    if (ev.jump > 0 && ev.rear > 0) reasons.push('Прыжок убийцы разбил тыл отряда.');
    if (enemiesTotal > 0) {
      reasons.push(`Повержено врагов: ${enemiesKilled} из ${enemiesTotal}.`);
    }
    if (enemyDmg > totalDmg && enemyDmg > 0) {
      reasons.push(`Враг нанёс ${fmt(enemyDmg)} урона против ${fmt(totalDmg)} у отряда.`);
    }
    if (reasons.length === 0) {
      reasons.push('Не хватило суммарного урона или выживаемости отряда.');
    }

    if (ev.slam > 0) {
      tips.push('Держи Эгиду или оглушение к касту босса — кара без защиты бьёт по всему отряду.');
    }
    if (ev.wave > 0) {
      tips.push('Разведи героев по разным линиям, чтобы волна не задевала группу.');
    }
    if (ev.volley > 0) {
      tips.push('Переставь хрупких героев из правой колонки в центр или влево.');
    }
    if (ev.jump > 0 && ev.rear > 0) {
      tips.push('Поставь танка в тыл — убийца прыгает туда первым.');
    }
    if (totalHeal === 0 && (allyDeaths > 0 || res.timerLeft > 0)) {
      tips.push('Добавь в отряд лекаря (Аурел, Мирель) или заклинание Эгиды.');
    }
    if (res.bossPhaseReached !== undefined) {
      tips.push('Активируй связки ульт и фокус на боссе: переход фазы требует залпа урона.');
    }
    if (maxComboChain < 2 && scored.length >= 2) {
      tips.push('Сыграй две связки ульт в окне 7 с — «Созвучие» усиливает эффект до ×1.24.');
    }
    if (allyDeaths > 0) {
      tips.push('Подними уровни и артефакты переднего ряда или включи приказ «Строй» (R).');
    }
    if (tips.length === 0) {
      tips.push('Подтяни уровни героев, собери синергии фракций и проверь разведку перед боем.');
    }
  }

  const verdict = res.win
    ? stars === 3
      ? 'Безупречная победа: отряд не потерял никого и уложился в норматив.'
      : allyDeaths > 0
        ? `Победа достигнута, но отряд потерял ${allyDeaths} бойцов — сохрани жизни для третьей звезды.`
        : elapsedSec > BATTLE_STAR_TIME
          ? `Победа есть, но темп низкий: бой занял ${elapsedSec} с при нормативе ${BATTLE_STAR_TIME} с.`
          : 'Уверенная победа: отряд справился с задачей.'
    : `Поражение: повержено ${enemiesKilled} из ${enemiesTotal || 0} врагов. Разберём, что усилить.`;

  return {
    grade,
    gradeLabel: GRADE_LABELS[grade],
    rating,
    verdict,
    facts,
    heroes,
    mvpId,
    awards,
    reasons: reasons.slice(0, 5),
    tips: tips.slice(0, 4),
    moments,
    totalDmg,
    totalHeal,
    totalTaken,
    totalKills,
    enemyDmg,
    enemiesKilled,
    enemiesTotal,
    stars,
    elapsedSec,
    allyDeaths,
    maxComboChain,
  };
}
