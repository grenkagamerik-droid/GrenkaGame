// 5.5 Свайп вниз закрывает модалки: чистые правила (Node, без DOM).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SWIPE_HEADER_ZONE,
  SWIPE_MAX_OFFSET,
  swipeIsVertical,
  swipeOffset,
  swipeShouldClose,
  swipeStartInHeader,
} from '../src/game/swipe.ts';

test('свайп начинается только в шапке панели', () => {
  assert.equal(swipeStartInHeader(0), true);
  assert.equal(swipeStartInHeader(40), true);
  assert.equal(swipeStartInHeader(SWIPE_HEADER_ZONE), true);
  assert.equal(swipeStartInHeader(SWIPE_HEADER_ZONE + 1), false);
  assert.equal(swipeStartInHeader(-5), false);
  assert.equal(swipeStartInHeader(Number.NaN), false);
});

test('горизонтальный скролл и тап не считаются вертикальным свайпом', () => {
  assert.equal(swipeIsVertical(0, 2), false); // слишком мало
  assert.equal(swipeIsVertical(80, 30), false); // больше вбок
  assert.equal(swipeIsVertical(-20, 40), true); // вниз, даже с уводом влево
  assert.equal(swipeIsVertical(-40, 40), false); // равный увод вбок — не наш жест
  assert.equal(swipeIsVertical(2, 30), true);
  assert.equal(swipeIsVertical(0, -30), false); // вверх не закрывает
});

test('закрытие: порог 88 px или быстрый рывок от 36 px', () => {
  assert.equal(swipeShouldClose(87, 2000), false);
  assert.equal(swipeShouldClose(88, 2000), true);
  assert.equal(swipeShouldClose(120, 0), true);
  assert.equal(swipeShouldClose(40, 60), true); // 0.67 px/мс — рывок
  assert.equal(swipeShouldClose(30, 10), false); // 3 px/мс, но короче минимума 36 px
  assert.equal(swipeShouldClose(40, 500), false); // 0.08 px/мс — медленно
  assert.equal(swipeShouldClose(70, 185), true); // 0.38 px/мс — короткий быстрый свайп
  assert.equal(swipeShouldClose(-50, 10), false);
  assert.equal(swipeShouldClose(Number.NaN, 100), false);
});

test('смещение панели: только вниз и с потолком', () => {
  assert.equal(swipeOffset(-30), 0);
  assert.equal(swipeOffset(50), 50);
  assert.equal(swipeOffset(500), SWIPE_MAX_OFFSET);
  assert.equal(swipeOffset(Number.NaN), 0);
});
