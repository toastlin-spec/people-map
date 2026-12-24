import { expect, it } from 'vitest';
import { fitWithin } from './photos';

it.each([
  [4000, 3000, 1600, 1600, 1200],
  [3000, 4000, 1600, 1200, 1600],
  [800, 600, 1600, 800, 600],
  [10000, 3, 256, 256, 1],
])('fitWithin(%i, %i, %i) 是 %i×%i', (w, h, max, width, height) => expect(fitWithin(w, h, max)).toEqual({ width, height }));
