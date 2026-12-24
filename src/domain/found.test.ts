import { expect, it } from 'vitest';
import { sortFound, toTask } from './found';
import type { Todo } from './parse/todos';

const todo = (source: string, content = source, candidates: string[] = []): Todo => ({ source, content, candidates, direction: 'byMe', dueDate: null });
const texts = (l: Todo[]) => l.map((t) => t.content);

it('找到的事預設都加入；處理過的不再加，移除的可以加回來', () => {
  const todos = [todo('請他寄合約'), todo('我要訂會議室'), todo('記得回電話')];
  const { fresh, left } = sortFound(todos, [], { taken: ['請他寄合約'], removed: ['我要訂會議室'] });
  expect([texts(fresh), texts(left)]).toEqual([['記得回電話'], ['我要訂會議室']]);
});
it('處理過之後繼續把那句寫完，也不會再加一次', () => {
  expect(sortFound([todo('請他寄合約和發票')], [], { taken: ['請他寄合約'] }).fresh).toEqual([]);
  expect(texts(sortFound([todo('請他寄合約')], [], { removed: ['請他寄合約和發票'] }).left)).toEqual(['請他寄合約']);
});
it('已經有相同的待辦就不重複', () => {
  const { fresh, left } = sortFound([todo('請他寄合約', '寄合約')], [{ content: '寄合約', direction: 'byMe' }], {});
  expect([fresh, left]).toEqual([[], []]);
});
it('對象：說了名字就用他；沒說就用對話的第一個人；分不清楚時留空', () => {
  const who = (candidates: string[], people: string[]) => toTask(todo('x', 'x', candidates), people).personId;
  expect(who(['mei'], ['ming'])).toBe('mei');
  expect(who([], ['ming', 'mei'])).toBe('ming');
  expect(who([], [])).toBe('');
  expect(who(['ming', 'min'], ['min', 'mei'])).toBe('min');
  expect(who(['ming', 'min'], ['mei'])).toBe('');
  expect(who(['ming', 'min'], ['ming', 'min'])).toBe('');
});
it('只留下待辦需要的欄位', () => expect(toTask(todo('請他寄', '寄'), ['a'])).toEqual({ personId: 'a', direction: 'byMe', content: '寄', dueDate: null }));
it('重複的事帶出重複方式；以前那天已經過去時，移到最近一次', () => {
  const t = { ...todo('每週五要交週報', '交週報'), dueDate: '2026-12-04', repeat: 'week' as const };
  expect(toTask(t, ['a'], '2026-12-24')).toEqual({ personId: 'a', direction: 'byMe', content: '交週報', dueDate: '2026-12-25', repeat: 'week' });
  expect(toTask({ ...todo('請他寄'), dueDate: '2026-12-04' }, ['a'], '2026-12-24').dueDate).toBe('2026-12-04');
});
