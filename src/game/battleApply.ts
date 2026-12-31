// Чистое применение результата боя к прогрессу (сутки №3, блок 1, шаг 1b).
// Вынесено из App.tsx без изменения поведения: та же логика наград/звёзд/сезона,
// тот же мутационный контракт (res.starBonus проставляется, как и раньше).
// Побочные эффекты UI возвращаются описаниями, а не вызовами.
import { battleStarKey, battleStarsReward } from './combatRules';
import {
  applyHeroShards,
  applyLeagueSeasonResult,
  createDefaultLabyrinthRun,
  FACTION_TOWER_META,
  FACTION_TOWER_MAX_FLOOR,
  getAccountStats,
  getChapterIndex,
  getDailyQuests,
  getFactionTowerFloor,
  getLeagueBook,
  getStageLabel,
  getStageName,
  getWeekNumber,
  getWeeklyTrialHero,
  HERO_DB,
  LABYRINTH_MAX_ROOMS,
  LEGEND_BOSSES,
  PLAYABLE_IDS,
  RIVALS,
  rollRelicChoices,
  simulateQuickAiMatch,
  TRIALS,
  WEEKLY_TRIAL_REWARD,
} from './data';
import { addSeasonGp, applySeasonMissionProgress, getBaseGpForEvent, getTowerRecordReward } from './season';
import type { BattleHistoryEntry, BattleResultData, GameProgress, PlayableHeroId } from './types';

/** Описание побочных эффектов применения результата (App выполняет их сам). */
export interface BattleApplyEffects {
  /** Переключить вкладку «Испытания» (лабиринт/фракционные башни). */
  challengesTab?: 'labyrinth' | 'faction';
  /** Обновить просматриваемую главу карты (после повышения этапа кампании). */
  viewChapter?: number;
  /** Тосты для показа игроку (в исходном порядке). */
  toasts: string[];
}

export interface BattleApplyOutcome {
  prog: GameProgress;
  autoBackupLabel: string | null;
  effects: BattleApplyEffects;
}

/** MVP и запись истории боя (без побочных эффектов). */
export function buildBattleHistoryEntry(res: BattleResultData): BattleHistoryEntry {
  const sortedAllies = [...res.allies].sort(
    (a, b) => b.dmgDealt + b.healDone - (a.dmgDealt + a.healDone)
  );
  const mvp = sortedAllies[0];
  const totalDmg = res.worldBoss
    ? res.bossDamageDealt ?? res.allies.reduce((s, a) => s + a.dmgDealt, 0)
    : res.allies.reduce((s, a) => s + a.dmgDealt, 0);

  const mode: BattleHistoryEntry['mode'] = res.worldBoss
    ? 'boss'
    : res.labyrinthRoom
      ? 'labyrinth'
      : res.factionTower
        ? 'faction_tower'
        : res.towerFloor
          ? 'tower'
          : res.leagueMatch
            ? 'league'
            : res.trial >= 0
              ? 'trial'
              : res.training
                ? 'training'
                : res.eliteStage
                  ? 'elite'
                  : res.legendBoss !== undefined
                    ? 'elite'
                    : 'campaign';

  const title = res.worldBoss
    ? 'Мировой Лорд'
    : res.labyrinthRoom
      ? `Лабиринт · Зал ${res.labyrinthRoom}/${LABYRINTH_MAX_ROOMS}`
      : res.factionTower
        ? `${FACTION_TOWER_META[res.factionTower.faction].title} · Эт. ${res.factionTower.floor}`
        : res.towerFloor
          ? `Ярус ${res.towerFloor}`
          : res.leagueMatch
            ? res.leagueMatch.name
            : res.trial >= 0
              ? TRIALS[res.trial].name
              : res.legendBoss !== undefined
                ? `Легенда · ${LEGEND_BOSSES[res.legendBoss].name}`
                : res.eliteStage
                  ? `Элита · ${getStageLabel(res.stage)} · ${getStageName(res.stage)}`
                  : res.difficulty
                    ? `${res.difficulty === 'night' ? 'Кошмар' : 'Героик'} · ${getStageLabel(res.stage)} · ${getStageName(res.stage)}`
                    : `${getStageLabel(res.stage)} · ${getStageName(res.stage)}`;

  return {
    ts: Date.now(),
    title,
    mode,
    win: res.win,
    mvpId: mvp?.id,
    mvpName: mvp?.name,
    totalDmg,
    combos: res.events.combo,
  };
}

/**
 * Применяет результат боя к прогрессу. `res.starBonus` мутируется, как и в
 * исходном App.tsx (результат-модалка показывает бонус звёзд).
 */
export function applyBattleResultPure(
  prev: GameProgress,
  res: BattleResultData,
  historyEntry: BattleHistoryEntry
): BattleApplyOutcome {
  const effects: BattleApplyEffects = { toasts: [] };
  let autoBackupLabel: string | null = null;
  const totalDmg = historyEntry.totalDmg;
  const next: GameProgress = { ...prev };

  // Update Account Stats & Battle History
  const prevStats = getAccountStats(prev);
  const heroUsage = { ...prevStats.heroUsage };
  res.allies.forEach((u) => {
    if (PLAYABLE_IDS.includes(u.id as PlayableHeroId)) {
      const hid = u.id as PlayableHeroId;
      heroUsage[hid] = (heroUsage[hid] || 0) + 1;
    }
  });
  next.stats = {
    ...prevStats,
    battles: prevStats.battles + 1,
    wins: prevStats.wins + (res.win ? 1 : 0),
    combosTriggered: prevStats.combosTriggered + res.events.combo,
    bossInterrupts: prevStats.bossInterrupts + res.interrupts,
    heroUsage,
  };
  next.history = [historyEntry, ...(prev.history || [])].slice(0, 20);

  // Рекорд звёзд этапа (кампания/сложности/элита): храним только лучший результат.
  if (res.win && res.stars !== undefined && res.stars > 0) {
    const starKey = battleStarKey(res);
    const prevStars = prev.battleStars ?? {};
    const bestBefore = prevStars[starKey] ?? 0;
    if (bestBefore < res.stars) {
      next.battleStars = { ...prevStars, [starKey]: res.stars };
    }
    const starBonus = battleStarsReward(bestBefore, res.stars);
    if (starBonus > 0) {
      next.gold += starBonus;
      res.starBonus = starBonus;
    }
  }

  // Update Daily Quests
  const q = { ...getDailyQuests(prev) };
  if (res.win || res.worldBoss) q.battlesWon += 1;
  if (res.events.combo > 0) q.upgradesOrCombos += res.events.combo;
  next.quests = q;

  // Сложность кампании (героическая/кошмарная): свои списки пройденных этапов + GP.
  if (res.difficulty) {
    if (res.win) {
      const stNum = res.stage;
      const listKey = res.difficulty === 'night' ? 'nightCleared' : 'hardCleared';
      const cleared = prev[listKey] ?? [];
      const firstClear = !cleared.includes(stNum);
      next.gold += res.goldEarned;
      next.diamonds += res.diamondsEarned;
      if (res.shardsEarned) {
        const applied = applyHeroShards(next.owned, res.shardsEarned.heroId, res.shardsEarned.count);
        next.owned = applied.nextOwned;
        if (applied.unlockedNow) autoBackupLabel = `Открыт герой: ${HERO_DB[res.shardsEarned.heroId].name}`;
      }
      if (firstClear) {
        next[listKey] = [...cleared, stNum].sort((a, b) => a - b);
        if (!autoBackupLabel && res.difficulty === 'night') {
          autoBackupLabel = `Кошмарный этап ${getStageLabel(stNum)} пройден`;
        }
      }
      const gp = getBaseGpForEvent('campaign', { stage: stNum, difficulty: res.difficulty });
      let s = addSeasonGp(next, gp, 'campaign').prog;
      s = { ...s, season: applySeasonMissionProgress(s.season, 'hard_clear', 1) };
      next.season = s.season;
    }
    return { prog: next, autoBackupLabel, effects };
  }

  // Босс-легенда (3.4): золото за каждую победу; алмазы, свиток, осколки и титул — за первое прохождение.
  if (res.legendBoss !== undefined) {
    const def = LEGEND_BOSSES[res.legendBoss];
    if (res.win && def) {
      const cleared = prev.legendCleared ?? [];
      const firstClear = !cleared.includes(res.legendBoss);
      next.gold += res.goldEarned;
      next.diamonds += res.diamondsEarned;
      if (res.scrollsEarned) next.scrolls = (prev.scrolls ?? 0) + res.scrollsEarned;
      if (res.shardsEarned) {
        const applied = applyHeroShards(next.owned, res.shardsEarned.heroId, res.shardsEarned.count);
        next.owned = applied.nextOwned;
        next.gold += applied.bonusGold;
        if (applied.unlockedNow) autoBackupLabel = `Открыт герой: ${HERO_DB[res.shardsEarned.heroId].name}`;
      }
      if (firstClear) {
        next.legendCleared = [...cleared, res.legendBoss].sort((a, b) => a - b);
        next.titles = Array.from(new Set([...(next.titles || []), def.title]));
        if (!autoBackupLabel) autoBackupLabel = `Титул получен: ${def.title}`;
      }
    }
    return { prog: next, autoBackupLabel, effects };
  }

  // Elite Campaign Stage: награды только за победу; первое прохождение отмечает этап.
  if (res.eliteStage) {
    if (res.win) {
      const eliteStageNum = res.eliteStage;
      const cleared = prev.eliteCleared ?? [];
      const firstClear = !cleared.includes(eliteStageNum);
      next.gold += res.goldEarned;
      next.diamonds += res.diamondsEarned;
      if (res.shardsEarned) {
        const applied = applyHeroShards(
          next.owned,
          res.shardsEarned.heroId,
          res.shardsEarned.count
        );
        next.owned = applied.nextOwned;
        next.gold += applied.bonusGold;
        if (applied.unlockedNow) {
          autoBackupLabel = `Открыт герой: ${HERO_DB[res.shardsEarned.heroId].name}`;
        }
      }
      if (firstClear) {
        next.eliteCleared = [...cleared, eliteStageNum].sort((a, b) => a - b);
        if (!autoBackupLabel) {
          autoBackupLabel = `Элитный этап ${getStageLabel(eliteStageNum)} пройден`;
        }
      }
      // Сезон: GP за элиту + прогресс миссии «элитные этапы».
      let s = addSeasonGp(next, getBaseGpForEvent('elite', { stage: eliteStageNum }), 'elite').prog;
      s = { ...s, season: applySeasonMissionProgress(s.season, 'elite_clear', 1) };
      next.season = s.season;
    }
    return { prog: next, autoBackupLabel, effects };
  }

  // World Boss Rewards & Best Record
  if (res.worldBoss) {
    const dmg = res.bossDamageDealt ?? totalDmg;
    next.gold += res.goldEarned;
    next.diamonds += res.diamondsEarned;
    const newBest = dmg > (prev.worldBossBest ?? 0);
    if (newBest) {
      next.worldBossBest = dmg;
      autoBackupLabel = `Рекорд Мирового Лорда: ${dmg.toLocaleString('ru-RU')}`;
    }
    // Сезон: GP за рекорд урона (новый порог / новый максимум).
    if (newBest) {
      let s = addSeasonGp(next, getBaseGpForEvent('world_boss'), 'world_boss').prog;
      s = { ...s, season: applySeasonMissionProgress(s.season, 'world_boss_thresh', 1) };
      next.season = s.season;
    }
    return { prog: next, autoBackupLabel, effects };
  }

  // Roguelike Labyrinth of Ember Progression
  if (res.labyrinthRoom) {
    const prevLab = prev.labyrinth || createDefaultLabyrinthRun();
    const nextHpPct: Partial<Record<PlayableHeroId, number>> = {
      ...prevLab.allyHpPct,
      ...(res.survivingHpPct || {}),
    };
    if (res.win) {
      next.gold += res.goldEarned;
      next.diamonds += res.diamondsEarned;
      next.scrolls = (prev.scrolls ?? 0) + (res.scrollsEarned ?? 0);
      // Сезон: GP за зал + бонус за закрытый забег.
      const runComplete = res.labyrinthRoom >= LABYRINTH_MAX_ROOMS;
      let s = addSeasonGp(next, getBaseGpForEvent('labyrinth') + (runComplete ? 15 : 0), 'labyrinth').prog;
      s = { ...s, season: applySeasonMissionProgress(s.season, 'labyrinth_run', runComplete ? 1 : 0) };
      next.season = s.season;
      if (prevLab.relics.includes('moon_blessing')) {
        (Object.keys(nextHpPct) as PlayableHeroId[]).forEach((hid) => {
          const v = nextHpPct[hid];
          if (v !== undefined && v > 0) {
            nextHpPct[hid] = Math.min(1, v + 0.18);
          }
        });
      }
      if (res.labyrinthRoom >= LABYRINTH_MAX_ROOMS) {
        const clears = prevLab.clears + 1;
        next.labyrinth = {
          ...prevLab,
          room: LABYRINTH_MAX_ROOMS,
          completed: true,
          clears,
          pendingChoices: [],
          allyHpPct: nextHpPct,
          branch: 'standard',
        };
        autoBackupLabel = `Пройден Лабиринт Зари (забег #${clears})`;
      } else {
        next.labyrinth = {
          ...prevLab,
          room: res.labyrinthRoom + 1,
          pendingChoices: rollRelicChoices(prevLab.relics, prevLab.branch === 'elite'),
          allyHpPct: nextHpPct,
          branch: 'standard',
        };
      }
    } else {
      next.labyrinth = {
        ...prevLab,
        allyHpPct: nextHpPct,
      };
    }
    effects.challengesTab = 'labyrinth';
    return { prog: next, autoBackupLabel, effects };
  }

  // Faction Tower Progression
  if (res.factionTower) {
    const { faction, floor } = res.factionTower;
    if (res.win) {
      next.gold += res.goldEarned;
      next.diamonds += res.diamondsEarned;
      next.scrolls = (prev.scrolls ?? 0) + (res.scrollsEarned ?? 0);
      if (res.shardsEarned) {
        const applied = applyHeroShards(
          next.owned,
          res.shardsEarned.heroId,
          res.shardsEarned.count
        );
        next.owned = applied.nextOwned;
        next.gold += applied.bonusGold;
        if (applied.unlockedNow) {
          autoBackupLabel = `Открыт герой: ${HERO_DB[res.shardsEarned.heroId].name}`;
        }
      }
      const curFloor = getFactionTowerFloor(prev, faction);
      if (curFloor === floor && floor <= FACTION_TOWER_MAX_FLOOR) {
        next.factionTowers = { ...(prev.factionTowers || {}), [faction]: floor + 1 };
        if (floor % 5 === 0) {
          autoBackupLabel = `${FACTION_TOWER_META[faction].title} · Страж #${floor}`;
        }
      }
      let s = addSeasonGp(next, getBaseGpForEvent('faction_tower', { floor }), 'faction_tower').prog;
      s = { ...s, season: applySeasonMissionProgress(s.season, 'faction_floor', 1) };
      next.season = s.season;
    }
    effects.challengesTab = 'faction';
    return { prog: next, autoBackupLabel, effects };
  }

  // Tower of Ember Progression (бесконечная после 40-го яруса)
  if (res.towerFloor) {
    if (res.win) {
      next.gold += res.goldEarned;
      next.diamonds += res.diamondsEarned;
      next.scrolls = (prev.scrolls ?? 0) + (res.scrollsEarned ?? 0);
      const advanced = (prev.towerFloor ?? 1) === res.towerFloor;
      if (advanced) {
        next.towerFloor = res.towerFloor + 1;
        if (res.towerFloor % 5 === 0) {
          autoBackupLabel = `Пройден босс Башни · Ярус ${res.towerFloor}`;
        }
      }
      // Сезон: GP за ярус + прогресс миссий восхождения.
      let s = addSeasonGp(next, getBaseGpForEvent('tower', { floor: res.towerFloor }), 'tower').prog;
      s = { ...s, season: applySeasonMissionProgress(s.season, 'tower_floors', 1) };
      next.season = s.season;
      // Рекорд высоты (бесконечная башня): награда за каждый новый рекорд.
      if (res.towerFloor > (prev.towerBest ?? 0)) {
        next.towerBest = res.towerFloor;
        const rec = getTowerRecordReward(res.towerFloor);
        next.gold += rec.gold;
        const curShards = next.owned[rec.heroId]?.shards ?? 0;
        next.owned = { ...next.owned, [rec.heroId]: { ...next.owned[rec.heroId], shards: curShards + rec.shards } };
        if (!autoBackupLabel) autoBackupLabel = `Новый рекорд Башни: Ярус ${res.towerFloor}`;
      }
    }
    return { prog: next, autoBackupLabel, effects };
  }

  // League Match Post-Processing
  if (res.leagueMatch) {
    const m = res.leagueMatch;
    const e = [...m.events].reverse().find((x) => x.key) || m.events[m.events.length - 1];
    const logText = `${m.change.split(' · ')[0]} · ${
      m.kind === 'cup' ? 'Кубок' : m.kind === 'week' ? 'Неделя' : 'Дуэль'
    } · ${res.win ? 'победа' : 'поражение'} · ${e?.s || 'Время вышло'}`;

    const b = getLeagueBook(prev);
    b.log.unshift({ id: m.i, win: res.win, text: logText });
    b.log = b.log.slice(0, 24);
    if (res.win) {
      const award = m.kind === 'week' ? getWeekNumber() : m.i;
      if (!b.wins.includes(award)) b.wins = [award, ...b.wins].slice(0, 12);
    }
    if (m.kind === 'cup') {
      const opponents = b.rounds.slice(1);
      if (!res.win) opponents.unshift(m.i);
      if (res.win && !opponents.length) {
        if (!b.wins.includes(8)) b.wins = [8, ...b.wins].slice(0, 12);
        m.champion = true;
        autoBackupLabel = 'Победа в Кубке Лиги';
      }
      let advancing = opponents;
      do {
        const roundNext: number[] = [];
        for (let k = 0; k < advancing.length; k += 2) {
          const x = advancing[k];
          const y = advancing[k + 1];
          if (y === undefined) {
            roundNext.push(x);
            continue;
          }
          const victor = simulateQuickAiMatch(x, y);
          const loser = victor === x ? y : x;
          b.log.unshift({
            id: victor,
            win: true,
            text: `Кубок · ИИ побеждает ${RIVALS[loser].name} · быстрый расчёт`,
          });
          b.log = b.log.slice(0, 24);
          roundNext.push(victor);
        }
        advancing = roundNext;
      } while (!res.win && advancing.length > 1);
      b.rounds = res.win ? advancing : [];
      if (!res.win && advancing.length > 0) {
        m.winner = RIVALS[advancing[0]].name;
      }
    }
    next.league = b;
    // Сезон лиги: 10 туров + плей-офф между дивизионами.
    const leagueSeason = applyLeagueSeasonResult(next, m.i, res.win);
    next.league = leagueSeason.league;
    if (leagueSeason.title) {
      next.titles = Array.from(new Set([...(next.titles || []), leagueSeason.title]));
    }
    if (leagueSeason.reward) {
      next.gold += leagueSeason.reward.gold;
      next.diamonds += leagueSeason.reward.diamonds;
    }
    if (leagueSeason.event) {
      effects.toasts.push(leagueSeason.event);
      if (leagueSeason.title) autoBackupLabel = leagueSeason.event;
    }
    // Сезон: GP за победу в лиге (кубок даёт +20).
    if (res.win) {
      const isCupWin = m.kind === 'cup' && Boolean(m.champion);
      let s = addSeasonGp(next, isCupWin ? getBaseGpForEvent('league_cup') : getBaseGpForEvent('league'), isCupWin ? 'league_cup' : 'league').prog;
      s = { ...s, season: applySeasonMissionProgress(s.season, 'league_battles', 1) };
      next.season = s.season;
    }
    return { prog: next, autoBackupLabel, effects };
  }

  // Campaign / Trial Post-Processing
  if (res.win && !res.training && !res.eliteStage && prev.stage === res.stage) {
    next.gold += res.goldEarned;
    next.diamonds += res.diamondsEarned;
    if (res.stage % 4 === 0) {
      next.scrolls = (prev.scrolls ?? 0) + (res.scrollsEarned ?? 0);
      autoBackupLabel = `Победа над боссом ${getStageLabel(res.stage)}`;
    }
    // Сезон: GP за победу в кампании + прогресс миссий.
    let s = addSeasonGp(next, getBaseGpForEvent('campaign', { stage: res.stage }), 'campaign').prog;
    s = { ...s, season: applySeasonMissionProgress(s.season, 'campaign_tower_wins', 1) };
    next.season = s.season;
    next.stage = prev.stage + 1;
    effects.viewChapter = getChapterIndex(next.stage);
  }
  // Сезон: испытание (полигон/испытания) — GP за победу в испытании.
  if (res.trial >= 0 && res.win && !res.training) {
    const s = addSeasonGp(next, getBaseGpForEvent('trial'), 'trial').prog;
    next.season = s.season;
  }
  if (res.trial >= 0 && res.win) {
    const medals: [boolean, boolean, boolean] = prev.medals
      ? ([...prev.medals] as [boolean, boolean, boolean])
      : [false, false, false];
    const firstMedal = !medals[res.trial];
    medals[res.trial] = true;
    next.medals = medals;
    const weeklyHero = getWeeklyTrialHero();
    if (firstMedal && res.allies.some((a) => a.id === weeklyHero)) {
      next.gold += WEEKLY_TRIAL_REWARD.gold;
      next.diamonds += WEEKLY_TRIAL_REWARD.diamonds;
      effects.toasts.push(`Герой недели в испытании: +${WEEKLY_TRIAL_REWARD.gold} золота, +${WEEKLY_TRIAL_REWARD.diamonds} алмазов`);
    }
  }
  return { prog: next, autoBackupLabel, effects };
}