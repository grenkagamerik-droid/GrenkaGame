// 5.1 Онбординг: тексты шагов, нормализация флага в сейве и выбор шага под контекст.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultProgress, normalizeProgress } from '../src/game/data.ts';
import {
  TUTORIAL_TIPS,
  TUTORIAL_TOTAL,
  getTutorialStepForView,
  nextTutorialStep,
} from '../src/game/tutorial.ts';

test('4 подсказки: карта → бой → герои → призыв, тексты непустые и уникальные', () => {
  assert.equal(TUTORIAL_TIPS.length, 4);
  assert.equal(TUTORIAL_TOTAL, 4);
  assert.deepEqual(TUTORIAL_TIPS.map((t) => t.icon), ['map', 'swords', 'hero', 'sparkles']);
  assert.equal(new Set(TUTORIAL_TIPS.map((t) => t.title)).size, 4);
  for (const t of TUTORIAL_TIPS) {
    assert.ok(t.title.length >= 2 && t.title.length <= 24, t.title);
    assert.ok(t.text.length >= 60 && t.text.length <= 180, `${t.title}: ${t.text.length} симв.`);
    assert.ok(t.cta.length > 0);
  }
  assert.equal(TUTORIAL_TIPS[3].cta, 'Готово', 'на последнем шаге кнопка «Готово»');
});

test('сейв: новый игрок начинает с шага 0, старый сейв с прогрессом — обучение пройдено', () => {
  assert.equal(createDefaultProgress().tutorialStep, 0);
  assert.equal(normalizeProgress({}).tutorialStep, 0);
  assert.equal(normalizeProgress({ stage: 1 }).tutorialStep, 0);
  assert.equal(normalizeProgress({ stage: 7 }).tutorialStep, 4);
});

test('сейв: tutorialStep зажимается в 0..4 и чинится от мусора', () => {
  assert.equal(normalizeProgress({ tutorialStep: 2 }).tutorialStep, 2);
  assert.equal(normalizeProgress({ tutorialStep: 4 }).tutorialStep, 4);
  assert.equal(normalizeProgress({ tutorialStep: 99 }).tutorialStep, 4);
  assert.equal(normalizeProgress({ tutorialStep: -5 }).tutorialStep, 0);
  assert.equal(normalizeProgress({ tutorialStep: 'abc' as unknown as number }).tutorialStep, 0);
  assert.equal(normalizeProgress({ tutorialStep: 2.9 }).tutorialStep, 2);
});

test('выбор шага под контекст: на хабе — любой активный, в бою — только шаг про бой', () => {
  assert.equal(getTutorialStepForView(0, 'hub', false), 0);
  assert.equal(getTutorialStepForView(2, 'hub', false), 2);
  assert.equal(getTutorialStepForView(3, 'hub', false), 3);
  assert.equal(getTutorialStepForView(4, 'hub', false), null, 'обучение пройдено');
  assert.equal(getTutorialStepForView(0, 'battle', false), null, 'на карте о бое не напоминаем');
  assert.equal(getTutorialStepForView(1, 'battle', false), 1);
  assert.equal(getTutorialStepForView(2, 'battle', false), null);
  assert.equal(getTutorialStepForView(1, 'hub', false), 1, 'шаг про бой виден и до старта');
  assert.equal(getTutorialStepForView(1, 'prep', false), null, 'подготовка не перекрывается');
  assert.equal(getTutorialStepForView(1, 'hub', true), null, 'модалка важнее подсказки');
});

test('nextTutorialStep: 0→1→2→3→4 и на 4 останавливается', () => {
  let s = 0;
  const seen: number[] = [s];
  for (let i = 0; i < 5; i += 1) {
    s = nextTutorialStep(s);
    seen.push(s);
  }
  assert.deepEqual(seen, [0, 1, 2, 3, 4, 4]);
  assert.equal(nextTutorialStep(-3), 1);
});
