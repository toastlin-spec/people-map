import { expect, it } from 'vitest';
import { byId, person, task } from '../test/factory';
import { calendarUrl, dueCount, openCounts, overdueDays, sortTasks } from './tasks';

const T = '2026-12-24';
it('逾期排最前，其次依期限，沒有期限的最後', () => {
  const list = [task('無期限', '', null), task('明天', '', '2026-12-25'), task('逾期', '', '2026-12-22'), task('今天', '', T)];
  expect(sortTasks(list).map((t) => t.id)).toEqual(['逾期', '今天', '明天', '無期限']);
  expect(list[0].id).toBe('無期限');
});
it('同一天依建立先後', () => {
  expect(sortTasks([task('後', '', T, 'byMe', { createdAt: 9 }), task('先', '', T, 'byMe', { createdAt: 2 })]).map((t) => t.id)).toEqual(['先', '後']);
});
it('逾期天數；今天到期和已完成都不算逾期', () => {
  expect(overdueDays(task('a', '', '2026-12-22'), T)).toBe(2);
  expect(overdueDays(task('a', '', T), T)).toBe(0);
  expect(overdueDays(task('a', '', null), T)).toBe(0);
  expect(overdueDays(task('a', '', '2026-12-22', 'byMe', { doneAt: 1 }), T)).toBe(0);
});
it('未完成數包含兩個方向，以及合併過來的人', () => {
  const ppl = byId(person('ming'), person('unk', { deletedAt: 1, mergedInto: 'ming' }));
  const list = [task('1', '', null), task('2', '', null, 'toMe', { personId: 'unk' }), task('3', '', null, 'byMe', { doneAt: 1 }), task('4', '', null, 'byMe', { deletedAt: 1 }), task('5', '', null, 'byMe', { personId: 'li' })];
  expect([...openCounts(list, ppl)]).toEqual([['ming', 2], ['li', 1]]);
});
it('日曆連結帶入內容、對象與全天日期', () => {
  const u = calendarUrl(task('a', '報價單 A&B', '2026-12-31'), '阿明');
  expect(u).toContain('dates=20261231/20270101');
  const q = new URL(u).searchParams;
  expect([q.get('action'), q.get('text'), q.get('details')]).toEqual(['TEMPLATE', '報價單 A&B', '我交辦給阿明']);
  expect(new URL(calendarUrl(task('a', 'x', T, 'toMe'), '阿明')).searchParams.get('details')).toBe('我要做，和阿明有關');
});
it('到期件數：今天和逾期，兩個方向都算；未來、沒期限、完成、刪除的不算', () => {
  const list = [task('1', '', T), task('2', '', '2026-12-01', 'toMe'), task('3', '', '2026-12-25'), task('4', '', null), task('5', '', T, 'byMe', { doneAt: 1 }), task('6', '', T, 'byMe', { deletedAt: 1 })];
  expect(dueCount(list, T)).toEqual({ today: 1, late: 1 });
});
