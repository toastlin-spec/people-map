import { expect, it } from 'vitest';
import { person } from '../test/factory';
import { departmentColors, textOn } from './colors';

it('依部門首次出現的順序配色，與輸入順序無關；沒有部門用灰色', () => {
  const a = person('a', { department: '採購部', createdAt: 1 });
  const b = person('b', { department: '研發部', createdAt: 2 });
  const c = person('c', { department: '採購部', createdAt: 3 });
  for (const list of [[a, b, c], [c, b, a]]) {
    const m = departmentColors(list);
    expect(m.get('採購部')).toEqual({ light: '#f08c00', dark: '#ffa94d' });
    expect(m.get('研發部')!.light).toBe('#1864d6');
    expect(m.get('')).toEqual({ light: '#7a8290', dark: '#7a8290' });
  }
});
it('超過 8 個部門時循環使用', () => {
  const m = departmentColors(Array.from({ length: 9 }, (_, i) => person(`p${i}`, { department: `部門${i}`, createdAt: i })));
  expect(m.get('部門8')).toEqual(m.get('部門0'));
});

it('部門色上的文字用對比較高的顏色', () => {
  expect(textOn('#f08c00')).toBe('#16181d');
  expect(textOn('#1864d6')).toBe('#ffffff');
  expect(textOn('#74a9ff')).toBe('#16181d');
});
