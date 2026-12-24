import { expect, it } from 'vitest';
import { byId, person, record } from '../test/factory';
import { lastContacts, recordsOf } from './records';

const ppl = byId(person('ming'), person('li'), person('unk', { deletedAt: 1, mergedInto: 'ming' }));
const list = [
  record('舊', ['ming'], '', { occurredAt: 10 }),
  record('新', ['li', 'unk'], '', { occurredAt: 30 }),
  record('刪', ['ming'], '', { occurredAt: 99, deletedAt: 1 }),
  record('別人', ['li'], '', { occurredAt: 50 }),
];
it('一個人的記錄由新到舊，含合併過來的，不含已刪除的', () => {
  expect(recordsOf('ming', list, ppl).map((r) => r.id)).toEqual(['新', '舊']);
});
it('每個人最近往來的時間', () => {
  expect([...lastContacts(list, ppl)].sort()).toEqual([['li', 50], ['ming', 30]]);
});
