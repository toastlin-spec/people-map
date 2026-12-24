import { expect, it } from 'vitest';
import { byId, me, person, record, relation, task } from '../test/factory';
import { differences } from './describe';

const people = byId(me(), person('ming', { alias: '阿明' }), person('li', { alias: '小李' }));
const today = '2026-12-24';

it('人物：只列出不同的欄位', () => {
  const a = person('ming', { alias: '阿明', title: '專員', tags: ['貓'] });
  expect(differences('person', a, { ...a, title: '經理', tags: [], mobile: '0912', updatedAt: 9 }, people, today)).toEqual([
    { label: '職務', old: '專員', now: '經理' }, { label: '標籤', old: '貓', now: '' }, { label: '手機', old: '', now: '0912' },
  ]);
});
it('記錄、交辦、關係用看得懂的文字；刪除也列出', () => {
  const r = record('r', ['ming'], '舊', { occurredAt: new Date(2026, 11, 20, 9, 5).getTime() });
  expect(differences('record', r, { ...r, personIds: ['ming', 'li'], content: '新', deletedAt: 5 }, people, today)).toEqual([
    { label: '和誰', old: '阿明', now: '阿明、小李' }, { label: '內容', old: '舊', now: '新' }, { label: '狀態', old: '', now: '已刪除' },
  ]);
  const t = task('t', '報價單', '2026-12-30');
  expect(differences('task', t, { ...t, direction: 'toMe', dueDate: null, doneAt: 5 }, people, today)).toEqual([
    { label: '方向', old: '我交辦給阿明', now: '我要做，和阿明有關' }, { label: '期限', old: '12/30（三）', now: '' }, { label: '完成', old: '', now: '已完成' },
  ]);
  const b = relation('boss', 'li', 'ming');
  expect(differences('relation', b, { ...b, type: 'custom', customLabel: '球友' }, people, today)).toEqual([{ label: '關係', old: '小李是阿明的上司', now: '小李和阿明：球友' }]);
});
