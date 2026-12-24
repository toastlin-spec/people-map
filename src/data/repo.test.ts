import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ME } from '../domain/types';
import { personFields } from '../test/factory';
import { db, openDb } from './db';
import { create, init, remove, restore, savePerson, saveRecord, update, type RecordInput } from './repo';

let n = 0;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(1000);
  openDb(`test-${n++}`);
  await init();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const input = (p: Partial<RecordInput> = {}): RecordInput => ({ occurredAt: 1, personIds: ['a'], content: '聊天', tasks: [], photos: [], ...p });
const blobs = (text = 'x') => ({ full: new Blob([text]), thumb: new Blob(['t']), width: 4, height: 3 });

it('init 重複執行只有一個 me，且 updatedAt 為 0', async () => {
  const device = (await db.meta.get('deviceId'))!.value;
  await init();
  expect(await db.person.toArray()).toMatchObject([{ id: ME, isMe: true, updatedAt: 0 }]);
  expect((await db.meta.get('deviceId'))!.value).toBe(device);
});

it('init 不會蓋掉已填好的 me', async () => {
  await update('person', ME, { name: '林大同' });
  await init();
  expect((await db.person.get(ME))!.name).toBe('林大同');
});

it('update 的 updatedAt 至少比舊值大 1，即使時鐘倒退', async () => {
  vi.setSystemTime(5000);
  const p = await create('person', personFields({ alias: '阿明' }));
  vi.setSystemTime(1000);
  expect((await update('person', p.id, { title: '專員' })).updatedAt).toBe(5001);
});

it('remove 只設 deletedAt，資料列仍在；restore 可以還原', async () => {
  const p = await create('person', personFields({ alias: '阿明' }));
  vi.setSystemTime(2000);
  await remove('person', p.id);
  expect(await db.person.get(p.id)).toMatchObject({ alias: '阿明', deletedAt: 2000, updatedAt: 2000 });
  await restore('person', p.id);
  expect(await db.person.get(p.id)).toMatchObject({ deletedAt: null, updatedAt: 2001 });
});

it('刪除記錄會以相同 deletedAt 一併刪除它的交辦和相片，還原時一起回來', async () => {
  const r = await saveRecord(input({ tasks: [{ personId: 'a', direction: 'byMe', content: '報價單', dueDate: null }], photos: [{ blobs: blobs() }] }));
  vi.setSystemTime(3000);
  await remove('record', r.id);
  expect((await db.task.toArray())[0].deletedAt).toBe(3000);
  expect((await db.photo.toArray())[0].deletedAt).toBe(3000);
  await restore('record', r.id);
  expect((await db.task.toArray())[0].deletedAt).toBeNull();
  expect((await db.photo.toArray())[0].deletedAt).toBeNull();
});

it('刪除記錄前就已單獨刪除的交辦，還原記錄時不會回來', async () => {
  const r = await saveRecord(input({ tasks: [{ personId: 'a', direction: 'byMe', content: '報價單', dueDate: null }] }));
  const t = (await db.task.toArray())[0];
  vi.setSystemTime(3000);
  await remove('task', t.id);
  vi.setSystemTime(4000);
  await remove('record', r.id);
  await restore('record', r.id);
  expect((await db.task.get(t.id))!.deletedAt).toBe(3000);
});

it('刪除人物不影響他的記錄和交辦', async () => {
  const p = await create('person', personFields({ alias: '阿明' }));
  await saveRecord(input({ personIds: [p.id], tasks: [{ personId: p.id, direction: 'byMe', content: '報價單', dueDate: null }] }));
  await remove('person', p.id);
  expect((await db.record.toArray())[0].deletedAt).toBeNull();
  expect((await db.task.toArray())[0].deletedAt).toBeNull();
});

it.each([
  ['沒有人', input({ personIds: [] })],
  ['內容、交辦、相片全空', input({ content: '  ' })],
])('saveRecord %s時拋出 RangeError', async (_, i) => {
  await expect(saveRecord(i)).rejects.toThrow(RangeError);
  expect(await db.record.count()).toBe(0);
});

it('只有相片或只有交辦也可以儲存，相片內容讀得回來', async () => {
  const r = await saveRecord(input({ content: '', photos: [{ blobs: blobs('原圖') }] }));
  const b = await db.blobs.get(r.photoIds[0]);
  expect(await b!.full.text()).toBe('原圖');
  await saveRecord(input({ content: '', tasks: [{ personId: 'a', direction: 'toMe', content: '簡報', dueDate: '2027-01-08' }] }));
  expect(await db.record.count()).toBe(2);
});

it('saveRecord 編輯時更新原本那筆，少掉的交辦和相片標記為刪除，沒改的交辦版本不變', async () => {
  const r = await saveRecord(input({
    tasks: [{ personId: 'a', direction: 'byMe', content: '留著', dueDate: null }, { personId: 'a', direction: 'byMe', content: '拿掉', dueDate: null }],
    photos: [{ blobs: blobs('1') }, { blobs: blobs('2') }],
  }));
  const [keep, drop] = ['留著', '拿掉'].map((c) => db.task.filter((t) => t.content === c).first());
  const k = (await keep)!;
  vi.setSystemTime(9000);
  const again = await saveRecord(input({ id: r.id, content: '改過', tasks: [{ id: k.id, personId: 'a', direction: 'byMe', content: '留著', dueDate: null }], photos: [{ id: r.photoIds[1] }] }));
  expect(again).toMatchObject({ id: r.id, content: '改過', createdAt: r.createdAt, photoIds: [r.photoIds[1]] });
  expect((await db.task.get(k.id))!.updatedAt).toBe(k.updatedAt);
  expect((await db.task.get((await drop)!.id))!.deletedAt).toBe(9000);
  expect((await db.photo.get(r.photoIds[0]))!.deletedAt).toBe(9000);
  expect(await db.record.count()).toBe(1);
});

it('編輯記錄不會改變交辦的完成狀態', async () => {
  const r = await saveRecord(input({ tasks: [{ personId: 'a', direction: 'byMe', content: '報價單', dueDate: null }] }));
  const t = (await db.task.toArray())[0];
  await update('task', t.id, { doneAt: 5 });
  await saveRecord(input({ id: r.id, tasks: [{ id: t.id, personId: 'a', direction: 'byMe', content: '新報價單', dueDate: null }] }));
  expect(await db.task.get(t.id)).toMatchObject({ content: '新報價單', doneAt: 5 });
});

it('saveRecord 中途失敗時，什麼都沒有寫入', async () => {
  vi.spyOn(db.blobs, 'add').mockRejectedValue(new DOMException('滿了', 'QuotaExceededError'));
  await expect(saveRecord(input({ tasks: [{ personId: 'a', direction: 'byMe', content: 'x', dueDate: null }], photos: [{ blobs: blobs() }] }))).rejects.toThrow();
  expect([await db.record.count(), await db.task.count(), await db.photo.count()]).toEqual([0, 0, 0]);
});

it('savePerson 一起建立人物、關係和照片', async () => {
  const id = await savePerson({ fields: { alias: '王副總' }, avatar: blobs('臉'), relation: (self) => ({ fromId: self, toId: 'ming', type: 'boss', customLabel: '' }) });
  const p = (await db.person.get(id))!;
  expect(p).toMatchObject({ alias: '王副總', name: '', isMe: false });
  expect(await (await db.blobs.get(p.avatarPhotoId!))!.full.text()).toBe('臉');
  expect((await db.photo.get(p.avatarPhotoId!))!.ownerId).toBe(id);
  expect(await db.relation.toArray()).toMatchObject([{ fromId: id, toId: 'ming', type: 'boss' }]);
});
it('savePerson 更換或移除照片時，舊照片標記為刪除；沒提供照片時不變', async () => {
  const id = await savePerson({ fields: { alias: '阿明' }, avatar: blobs() });
  const first = (await db.person.get(id))!.avatarPhotoId!;
  await savePerson({ id, fields: { alias: '阿明', title: '專員' } });
  expect((await db.person.get(id))!.avatarPhotoId).toBe(first);
  await savePerson({ id, fields: { alias: '阿明' }, avatar: null });
  expect((await db.person.get(id))!.avatarPhotoId).toBeNull();
  expect((await db.photo.get(first))!.deletedAt).not.toBeNull();
});
it('姓名、簡稱、線索、照片全空時不能儲存，但「我」可以', async () => {
  await expect(savePerson({ fields: { name: ' ', title: '專員' } })).rejects.toThrow(RangeError);
  await savePerson({ id: ME, fields: { title: '專員' } });
  const id = await savePerson({ fields: {}, avatar: blobs() });
  await expect(savePerson({ id, fields: {}, avatar: null })).rejects.toThrow(RangeError);
});
