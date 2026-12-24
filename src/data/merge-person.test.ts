import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { recordsOf } from '../domain/records';
import { relationsOf } from '../domain/relations';
import { openCounts } from '../domain/tasks';
import { ME, type Person } from '../domain/types';
import { db, openDb } from './db';
import { init, mergePerson, remove, restore, savePerson, saveRecord, type PersonInput } from './repo';

let n = 0;
beforeEach(async () => {
  openDb(`merge-${n++}`);
  await init();
});
const add = (fields: PersonInput['fields'], p: Partial<PersonInput> = {}) => savePerson({ fields, ...p });
const get = async (id: string) => (await db.person.get(id))!;
const all = async () => new Map((await db.person.toArray()).map((p): [string, Person] => [p.id, p]));
const blobs = { full: new Blob(['x']), thumb: new Blob(['y']), width: 1, height: 1 };

it('空白欄位由被合併的人補上，已有的值不變，標籤取聯集，線索相連', async () => {
  const from = await add({ name: '陳志銘', title: '專員', clue: '三樓戴眼鏡', tags: ['貓', '登山'] }, { avatar: blobs });
  const into = await add({ name: '陳志明', alias: '阿明', clue: '講話很快', tags: ['貓'] });
  await mergePerson(from, into);
  expect(await get(into)).toMatchObject({
    name: '陳志明', alias: '阿明', title: '專員', clue: '講話很快、三樓戴眼鏡', tags: ['貓', '登山'], avatarPhotoId: (await get(from)).avatarPhotoId, deletedAt: null, mergedInto: null,
  });
  expect((await get(into)).avatarPhotoId).not.toBeNull();
  expect(await get(from)).toMatchObject({ mergedInto: into, name: '陳志銘' });
  expect((await get(from)).deletedAt).not.toBeNull();
});

it('線索相同時不重複', async () => {
  const [a, b] = [await add({ clue: '戴眼鏡' }), await add({ clue: '戴眼鏡' })];
  await mergePerson(a, b);
  expect((await get(b)).clue).toBe('戴眼鏡');
});

it('記錄、交辦、關係都算在合併後的人身上；連續合併也一樣，其他資料列不改寫', async () => {
  const [a, b, c, boss] = [await add({ alias: 'A' }), await add({ alias: 'B' }), await add({ alias: 'C' }), await add({ alias: '主管' })];
  await saveRecord({ occurredAt: 1, personIds: [a], content: '聊天', tasks: [{ personId: a, direction: 'byMe', content: '報價單', dueDate: null }], photos: [] });
  await db.relation.add({ id: 'r', fromId: boss, toId: a, type: 'boss', customLabel: '', createdAt: 1, updatedAt: 1, deviceId: 'd', deletedAt: null });
  const before = [await db.record.toArray(), await db.task.toArray(), await db.relation.toArray()];
  await mergePerson(a, b);
  await mergePerson(b, c);
  const people = await all();
  expect(recordsOf(c, await db.record.toArray(), people)).toHaveLength(1);
  expect(openCounts(await db.task.toArray(), people).get(c)).toBe(1);
  expect(relationsOf(c, await db.relation.toArray(), people)).toMatchObject([{ otherId: boss, label: '上司' }]);
  expect([await db.record.toArray(), await db.task.toArray(), await db.relation.toArray()]).toEqual(before);
});

it('不能合併自己、不能把「我」合併到別人、不能合併到已刪除的人；失敗時不改任何資料', async () => {
  const [a, b] = [await add({ alias: 'A' }), await add({ alias: 'B' })];
  await remove('person', b);
  const before = await db.person.toArray();
  await expect(mergePerson(a, a)).rejects.toThrow(RangeError);
  await expect(mergePerson(ME, a)).rejects.toThrow(RangeError);
  await expect(mergePerson(a, b)).rejects.toThrow(RangeError);
  expect(await db.person.toArray()).toEqual(before);
});

it('還原被合併的人時，兩人分開', async () => {
  const [a, b] = [await add({ alias: 'A' }), await add({ alias: 'B' })];
  await mergePerson(a, b);
  await restore('person', a);
  expect(await get(a)).toMatchObject({ deletedAt: null, mergedInto: null });
});
