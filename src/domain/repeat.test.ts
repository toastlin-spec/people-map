import { expect, it } from 'vitest';
import { catchUp, nextDue, repeatOn, repeatText, type Repeat } from './repeat';

it.each<[string, Repeat, string, string]>([
  // 期限、重複、打勾那天 → 下一次
  ['2026-12-24', 'day', '2026-12-24', '2026-12-25'],
  ['2026-12-25', 'week', '2026-12-25', '2027-01-01'],
  ['2026-12-25', 'week', '2026-12-23', '2027-01-01'], // 提早完成
  ['2026-12-25', '2weeks', '2026-12-25', '2027-01-08'],
  ['2026-12-25', 'month-25', '2026-12-25', '2027-01-25'],
])('%s %s，%s 打勾 → %s', (due, r, today, next) => expect(nextDue(due, r, today)).toBe(next));

it.each<[string, Repeat, string, string]>([
  ['2026-12-01', 'day', '2026-12-24', '2026-12-24'],
  ['2026-12-04', 'week', '2026-12-24', '2026-12-25'],
  ['2026-12-04', 'week', '2026-12-25', '2026-12-25'], // 今天那次還沒做，不可跳過
  ['2026-12-04', '2weeks', '2026-12-24', '2027-01-01'],
  ['2026-08-10', 'month-10', '2026-12-24', '2027-01-10'],
])('隔很久才打勾，只排今天或之後最近的一次：%s %s，%s → %s', (due, r, today, next) => expect(nextDue(due, r, today)).toBe(next));

it('每月 31 號：短的月份用月底，之後回到 31 號', () => {
  const days = ['2027-01-31'];
  for (let i = 0; i < 4; i++) days.push(nextDue(days[i], 'month-31', days[i]));
  expect(days).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
  expect(nextDue('2028-01-30', 'month-30', '2028-01-30')).toBe('2028-02-29');
});

it('catchUp：還沒到的期限不變，過去的移到最近一次', () => {
  expect(catchUp('2026-12-25', 'week', '2026-12-24')).toBe('2026-12-25');
  expect(catchUp('2026-12-24', 'week', '2026-12-24')).toBe('2026-12-24');
  expect(catchUp('2026-12-04', 'week', '2026-12-24')).toBe('2026-12-25');
});

it('文字', () => {
  const at = (r: Repeat) => repeatText(r, '2026-12-25');
  expect([at('day'), at('week'), at('2weeks'), at('month-25'), at('month-31')]).toEqual(['每天', '每週五', '每兩週的週五', '每月 25 號', '每月底']);
});

it('改期限時，每月的日子跟著改；其他不變', () => {
  expect(repeatOn('month-25', '2027-01-08')).toBe('month-8');
  expect(repeatOn('month-31', '2027-02-28')).toBe('month-31'); // 本來就是月底
  expect(repeatOn('week', '2027-01-08')).toBe('week');
});
