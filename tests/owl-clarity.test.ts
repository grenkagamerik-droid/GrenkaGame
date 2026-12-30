import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeEnemyThreats, createDefaultProgress, getBattleAdvice } from '../src/game/data.ts';
import { OWL_AOE_ALONE, OWL_AOE_LINKED } from '../src/game/combatRules.ts';

test('owl: тексты честно описывают AoE ×5,8 со спутниками и ×2,2 без них', () => {
  assert.equal(OWL_AOE_LINKED, 5.8);
  assert.equal(OWL_AOE_ALONE, 2.2);
  const threats = analyzeEnemyThreats(['owl']);
  const line = threats.find((t) => t.includes('Совы')) || '';
  assert.match(line, /5,8/);
  assert.match(line, /2,2/);
  assert.doesNotMatch(line, /Щит/i);

  const prog = createDefaultProgress();
  const advice = getBattleAdvice(
    {
      win: false,
      training: false,
      stage: 12,
      trial: -1,
      allies: ['bramor', 'mirel', 'kairo', 'aurel', 'vespera'],
      timerLeft: 20,
      events: { protected: 1 },
    } as never,
    prog
  );
  assert.match(advice, /5,8/);
  assert.match(advice, /2,2/);
  assert.doesNotMatch(advice, /поглотила/);
});
