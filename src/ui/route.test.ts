import { expect, it } from 'vitest';
import { parseRoute } from './route';

it.each([
  ['', { name: 'map' }],
  ['#abc', { name: 'map' }],
  ['#new-person', { name: 'new-person' }],
  ['#record', { name: 'record' }],
  ['#record-1a-2b', { name: 'record', id: '1a-2b' }],
  ['#talk-ming', { name: 'talk', id: 'ming' }],
  ['#person-me', { name: 'person', id: 'me' }],
  ['#person-', { name: 'map' }],
])('%s', (hash, route) => expect(parseRoute(hash)).toEqual(route));
