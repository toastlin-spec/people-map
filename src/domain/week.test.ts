import { expect, it } from 'vitest';
import { byId, me, person, record, task } from '../test/factory';
import { mondayOf, reviewWeek, weekReport } from './week';

const at = (month: number, day: number, hour = 10) => new Date(2026, month - 1, day, hour).getTime();
const T = '2026-12-25'; // 週五
const people = byId(me(), person('chen', { name: '陳柏宇', alias: '小陳' }), person('mei', { name: '林小美' }), person('old', { name: '美美', deletedAt: 1, mergedInto: 'mei' }), person('gone', { name: '小王', deletedAt: 1 }));
const tasks = [
  task('d1', '寄合約給林小美', '2026-12-22', 'toMe', { personId: 'mei', doneAt: at(12, 22) }),
  task('d2', '樣品', null, 'byMe', { personId: 'chen', doneAt: at(12, 21, 0) }), // 週一零點
  task('d3', '上週做完', null, 'byMe', { personId: 'chen', doneAt: at(12, 20, 23) }),
  task('d4', '刪掉的', null, 'byMe', { doneAt: at(12, 22), deletedAt: 1 }),
  task('o1', '測試報告', '2026-12-22', 'byMe', { personId: 'chen' }),
  task('o2', '交週報', T, 'toMe', { personId: 'gone' }),
  task('o3', '週日那件', '2026-12-27', 'byMe', { personId: 'chen' }),
  task('n1', '報價單', '2026-12-30', 'byMe', { personId: 'chen' }),
  task('n2', '再下週', '2027-01-04', 'byMe', { personId: 'chen' }),
  task('x', '沒有期限', null, 'byMe', { personId: 'chen' }),
];
const records = [
  record('r1', ['chen', 'mei'], '很私人的聊天內容', { occurredAt: at(12, 21, 0) }), record('r2', ['old'], 'x', { occurredAt: at(12, 27, 23) }), record('r3', ['mei', 'old', 'me', 'gone'], 'x', { occurredAt: at(12, 24) }),
  record('r4', ['chen'], 'x', { occurredAt: at(12, 20, 23) }), record('r5', ['chen'], 'x', { occurredAt: at(12, 28, 0) }), record('r6', ['chen'], 'x', { occurredAt: at(12, 24), deletedAt: 1 }),
];
const data = { records, tasks, people };
const texts = (l: { content: string }[]) => l.map((t) => t.content);

it('週一是一週的開始，週日算同一週', () => {
  expect(['2026-12-21', T, '2026-12-27', '2026-12-28', '2027-01-01'].map(mondayOf)).toEqual(['2026-12-21', '2026-12-21', '2026-12-21', '2026-12-28', '2026-12-28']);
});

it('這一週：完成、還沒完成、下週到期、聊過的人', () => {
  const w = reviewWeek('2026-12-21', data, T);
  expect([w.from, w.to]).toEqual(['2026-12-21', '2026-12-27']);
  expect(w.done.map((d) => d.task.content)).toEqual(['樣品', '寄合約給林小美']);
  expect(texts(w.open)).toEqual(['測試報告', '交週報', '週日那件']);
  expect(texts(w.next)).toEqual(['報價單']);
  expect([w.late, w.noDue]).toEqual([1, 1]);
  expect(w.people).toEqual([{ id: 'mei', count: 3 }, { id: 'chen', count: 1 }]); // 合併過的人算同一位
});

it('以前的週顯示那週結束時的情況', () => {
  const past = { ...data, tasks: [
    task('a', '後來才完成', '2026-12-16', 'byMe', { doneAt: at(12, 22) }),
    task('b', '後來才新增', '2026-12-16', 'byMe', { createdAt: at(12, 22) }),
    task('c', '週日到期', '2026-12-20', 'byMe'),
  ] };
  const w = reviewWeek('2026-12-14', past, T);
  expect([texts(w.open), w.done, w.late]).toEqual([['後來才完成', '週日到期'], [], 1]);
});

it('同一件重複的事只列一次，加上次數', () => {
  const daily = [21, 22, 23].map((d) => task(`t@${d}`, '寄日報', `2026-12-${d}`, 'toMe', { personId: 'chen', doneAt: at(12, d) }));
  const w = reviewWeek('2026-12-21', { ...data, tasks: daily }, T);
  expect(w.done).toMatchObject([{ count: 3, task: { content: '寄日報' } }]);
  expect(weekReport(w, people, T)).toContain('- 寄日報（陳柏宇），3 次');
});

it('週報只有完成、未完成和下週到期，不含聊天內容和聊過的人', () => {
  const text = weekReport(reviewWeek('2026-12-21', data, T), people, T);
  expect(text).toBe([
    '週報 12/21（一）到 12/27（日）', '',
    '本週完成', '- 樣品（陳柏宇）', '- 寄合約給林小美', '',
    '還沒完成', '- 測試報告（陳柏宇），逾期 3 天', '- 交週報，12/25（五）', '- 週日那件（陳柏宇），12/27（日）', '',
    '下週到期', '- 報價單（陳柏宇），12/30（三）',
  ].join('\n'));
  expect(text).not.toContain('聊天');
});

it('沒有任何事時，週報是空的', () => {
  expect(weekReport(reviewWeek('2026-12-21', { ...data, tasks: [] }, T), people, T)).toBe('');
});
