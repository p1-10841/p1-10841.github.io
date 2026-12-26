import { test } from 'node:test';
import assert from 'node:assert/strict';
import { place } from '../src/lib/place.js';

// Misure della carta in global.css: alta almeno 128 pixel, margini di 9 sopra e sotto.
const lowest = 128;
const margin = 9;

test('le carte dello stesso lato non si sovrappongono, anche se tutte sono basse', () => {
  const ids = Array.from({ length: 2000 }, (_, i) => `magi-openai/notizia-${i}`);
  const bottoms = { true: -Infinity, false: -Infinity };
  let row = 0;
  for (const [i, { right, down, up }] of place(ids).entries()) {
    const top = row - up + margin + down;
    assert.ok(top >= bottoms[right], `${ids[i]}: copre di ${bottoms[right] - top} pixel la carta sopra`);
    bottoms[right] = top + lowest;
    row = bottoms[right] + margin;
  }
});

test('le carte stanno su due lati, mai tre di fila sullo stesso', () => {
  const ids = Array.from({ length: 200 }, (_, i) => `cyber-news/n-${i}`);
  const sides = place(ids).map(({ right }) => right);
  assert.equal(new Set(sides).size, 2);
  assert.ok(sides.every((side, i) => i < 2 || side !== sides[i - 1] || side !== sides[i - 2]));
});
