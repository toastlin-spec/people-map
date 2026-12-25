import { expect, it } from 'vitest';
import { addDays, formatDay, formatMoment, formatStamp, today, toLocalInput, weekday } from './dates';

it('半夜和清晨都使用當地日期', () => {
  expect(today(new Date(2026, 11, 24, 0, 30))).toBe('2026-12-24');
  expect(today(new Date(2026, 11, 24, 7, 59))).toBe('2026-12-24');
  expect(today(new Date(2026, 11, 24, 23, 59))).toBe('2026-12-24');
});
it('加減日期會跨月、跨年、過閏日', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  expect(addDays('2026-12-24', -24)).toBe('2026-11-30');
});
it('weekday 以週日為 0', () => expect(weekday('2026-12-24')).toBe(4));
it('同一年只顯示月日，不同年才加年份', () => {
  expect(formatDay('2026-12-30', '2026-12-24')).toBe('12/30（三）');
  expect(formatDay('2027-01-05', '2026-12-24')).toBe('2027/1/5（二）');
});
it('時間點：今天顯示「今天」，其他顯示日期', () => {
  expect(formatMoment(new Date(2026, 11, 24, 14, 32).getTime(), '2026-12-24')).toBe('今天 12/24（四）14:32');
  expect(formatMoment(new Date(2026, 11, 21, 9, 5).getTime(), '2026-12-24')).toBe('12/21（一）09:05');
});
it('時間欄位使用當地時間，來回轉換不變', () => {
  const at = new Date(2026, 11, 24, 7, 5).getTime();
  expect(toLocalInput(at)).toBe('2026-12-24T07:05');
  expect(new Date(toLocalInput(at)).getTime()).toBe(at);
});
it('版本時間一律寫出年份，不因今天是哪天而改變', () => {
  expect(formatStamp(new Date(2026, 0, 5, 9, 3))).toBe('2026/1/5 09:03');
});
