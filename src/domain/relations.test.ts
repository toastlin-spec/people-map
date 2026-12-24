import { expect, it } from 'vitest';
import { byId, person, relation } from '../test/factory';
import { choiceOf, relationFields, relationsOf } from './relations';

const ppl = byId(person('ming'), person('wang'), person('zhang'), person('li'), person('gone', { deletedAt: 1 }),
  person('unk', { deletedAt: 1, mergedInto: 'ming' }));
const labels = (id: string, ...r: Parameters<typeof relationsOf>[1]) => relationsOf(id, r, ppl).map((v) => [v.otherId, v.label]);

it('上司與下屬依方向顯示', () => {
  const r = relation('boss', 'wang', 'ming');
  expect(labels('ming', r)).toEqual([['wang', '上司']]);
  expect(labels('wang', r)).toEqual([['ming', '下屬']]);
});
it('客戶與廠商依方向顯示', () => {
  const r = relation('client', 'zhang', 'li');
  expect(labels('li', r)).toEqual([['zhang', '客戶']]);
  expect(labels('zhang', r)).toEqual([['li', '廠商']]);
});
it('自訂關係兩邊顯示同一名稱', () => {
  const r = relation('custom', 'ming', 'li', { customLabel: '球友' });
  expect(labels('ming', r)).toEqual([['li', '球友']]);
  expect(labels('li', r)).toEqual([['ming', '球友']]);
});
it('同一對人可以有不同種類的關係', () => {
  expect(labels('ming', relation('colleague', 'ming', 'li'), relation('friend', 'li', 'ming'))).toEqual([['li', '同事'], ['li', '朋友']]);
});
it('合併後兩端相同的關係不顯示，重複的只顯示一條', () => {
  expect(labels('ming', relation('colleague', 'unk', 'ming'), relation('boss', 'wang', 'unk'), relation('boss', 'wang', 'ming'))).toEqual([['wang', '上司']]);
});
it('不含已刪除的關係，也不含對象已刪除的關係', () => {
  expect(labels('ming', relation('friend', 'ming', 'li', { deletedAt: 1 }), relation('friend', 'ming', 'gone'))).toEqual([]);
});

it.each(['上司', '下屬', '同事', '客戶', '廠商', '朋友', '家人'])('選「%s」建立的關係，從自己看對方就是它', (label) => {
  const r = relation('friend', 'x', 'y', relationFields('ming', 'li', label));
  expect(labels('ming', r)).toEqual([['li', label]]);
  expect(choiceOf('ming', r, ppl)).toBe(label);
});
it('自訂關係保留名稱', () => {
  const r = relation('friend', 'x', 'y', relationFields('ming', 'li', '自訂', '球友'));
  expect(labels('ming', r)).toEqual([['li', '球友']]);
  expect(choiceOf('ming', r, ppl)).toBe('自訂');
});
