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
it('每個部門色上的文字，深淺色對比都至少 4.5:1', () => {
  const L = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
  };
  const all = [...departmentColors(Array.from({ length: 8 }, (_, i) => person(`p${i}`, { department: `部門${i}`, createdAt: i }))).values()].flatMap((c) => [c.light, c.dark]);
  const low = all.filter((c) => Math.max(L(c), L(textOn(c))) / Math.min(L(c), L(textOn(c))) < 4.5);
  expect(low).toEqual([]);
});
