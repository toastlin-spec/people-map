import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ME } from '../domain/types';
import { personFields } from '../test/factory';
import { db, openDb } from './db';
import { create, init, markNudged, remove, restore, savePerson, saveRecord, setDone, update, type RecordInput } from './repo';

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

describe('表單打開後，資料被同步更新了', () => {
  const copies = async () => (await db.conflictCopy.toArray()).map((c) => c.snapshot as Record<string, unknown>);
  it('只寫入有改的欄位，另一台新增的不會被蓋掉，也不留舊版', async () => {
    const id = await savePerson({ fields: { name: '王小美' } });
    const opened = (await db.person.get(id))!;
    await update('person', id, { mobile: '0900' });
    await savePerson({ id, opened, fields: { name: '王小美', mobile: '', extension: '12' } });
    expect(await db.person.get(id)).toMatchObject({ mobile: '0900', extension: '12' });
    expect(await copies()).toEqual([]);
  });
  it('兩邊改了同一欄：用這次的，被蓋掉的留在舊版', async () => {
    const id = await savePerson({ fields: { name: '王小美' } });
    const opened = (await db.person.get(id))!;
    await update('person', id, { title: '會計' });
    await savePerson({ id, opened, fields: { name: '王小美', title: '出納' } });
    expect((await db.person.get(id))!.title).toBe('出納');
    expect(await copies()).toMatchObject([{ title: '會計' }]);
  });
  it('什麼都沒改就不產生新版本；另一台刪掉的人，改了就會回來', async () => {
    const id = await savePerson({ fields: { name: '王小美' } });
    const opened = (await db.person.get(id))!;
    await savePerson({ id, opened, fields: { name: '王小美' } });
    expect((await db.person.get(id))!.updatedAt).toBe(opened.updatedAt);
    await remove('person', id);
    await savePerson({ id, opened, fields: { title: '會計' } });
    expect(await db.person.get(id)).toMatchObject({ deletedAt: null, title: '會計' });
  });
  it('記錄：另一台加的待辦、相片和內容都留著，只套用這次改的', async () => {
    const id = await savePerson({ fields: { name: '王小美' } });
    const r = await saveRecord(input({ personIds: [id], content: '原本', tasks: [{ personId: id, direction: 'byMe', content: '報價單', dueDate: null }, { personId: id, direction: 'byMe', content: '合約', dueDate: null }] }));
    const [t1, t2] = await db.task.where('recordId').equals(r.id).sortBy('content');
    const form = { id: r.id, occurredAt: r.occurredAt, personIds: r.personIds, content: r.content, photos: [], tasks: [t1, t2].map(({ id: tid, personId, direction, content, dueDate }) => ({ id: tid, personId, direction, content, dueDate })) };
    const opened = { input: form, record: r, tasks: [t1, t2] };
    // 另一台：加一項待辦、改內容、改 t1 的期限
    await create('task', { recordId: r.id, personId: id, direction: 'toMe', content: '另一台加的', dueDate: null, doneAt: null });
    await update('record', r.id, { content: '另一台改的' });
    await update('task', t1.id, { dueDate: '2026-12-30' });
    // 這台：只刪掉 t2、改時間
    await saveRecord({ ...form, occurredAt: 5, tasks: [form.tasks[0]], opened });
    expect(await db.record.get(r.id)).toMatchObject({ content: '另一台改的', occurredAt: 5 });
    const alive = (await db.task.where('recordId').equals(r.id).toArray()).filter((t) => !t.deletedAt);
    expect(alive.map((t) => [t.content, t.dueDate]).sort()).toEqual([[t1.content, '2026-12-30'], ['另一台加的', null]].sort());
    expect(await copies()).toEqual([]);
    await saveRecord({ ...form, content: '這台改的', tasks: [form.tasks[0]], opened });
    expect((await db.record.get(r.id))!.content).toBe('這台改的');
    expect(await copies()).toMatchObject([{ content: '另一台改的' }]);
  });
});

it('要求保留儲存空間沒有回應或失敗時，照樣啟動', async () => {
  for (const persist of [() => new Promise<boolean>(() => {}), () => Promise.reject(new Error('no'))]) {
    vi.stubGlobal('navigator', { storage: { persist } });
    await expect(Promise.race([init().then(() => 'ok'), new Promise((ok) => setTimeout(ok, 500, '卡住'))])).resolves.toBe('ok');
  }
  vi.unstubAllGlobals();
});

describe('重複待辦', () => {
  const T = (y: number, m: number, d: number) => new Date(y, m - 1, d, 10).getTime();
  const weekly = { recordId: 'r1', personId: 'wang', direction: 'toMe', content: '交週報', dueDate: '2026-12-25', doneAt: null, repeat: 'week', nudgedAt: 5 } as const;
  const live = async () => (await db.task.toArray()).filter((t) => !t.deletedAt && !t.doneAt);

  it('打勾後留下這次，另外排下一次', async () => {
    vi.setSystemTime(T(2026, 12, 25));
    const t = await create('task', weekly);
    await setDone(t.id, true);
    expect((await db.task.get(t.id))!.doneAt).toBe(T(2026, 12, 25));
    expect(await live()).toMatchObject([{ id: `${t.id}@2027-01-01`, content: '交週報', personId: 'wang', direction: 'toMe', dueDate: '2027-01-01', repeat: 'week', recordId: null, nudgedAt: null }]);
    vi.setSystemTime(T(2027, 1, 1));
    await setDone(`${t.id}@2027-01-01`, true);
    expect(await live()).toMatchObject([{ id: `${t.id}@2027-01-08` }]);
  });

  it('不重複的只會完成；重複打勾不會多排', async () => {
    const once = await create('task', { ...weekly, repeat: null });
    await setDone(once.id, true);
    expect(await live()).toEqual([]);
    vi.setSystemTime(T(2026, 12, 25));
    const t = await create('task', weekly);
    await Promise.all([setDone(t.id, true), setDone(t.id, true)]);
    expect(await live()).toHaveLength(1);
  });

  it('取消打勾會收回還沒動過的下一次，再打勾又會排好', async () => {
    vi.setSystemTime(T(2026, 12, 25));
    const t = await create('task', weekly);
    await setDone(t.id, true);
    await setDone(t.id, false);
    expect((await live()).map((x) => x.id)).toEqual([t.id]);
    await setDone(t.id, true);
    expect(await live()).toMatchObject([{ id: `${t.id}@2027-01-01`, content: '交週報', deletedAt: null }]);
  });

  it('下一次已經改過或完成，取消打勾時不收回', async () => {
    vi.setSystemTime(T(2026, 12, 25));
    const t = await create('task', weekly);
    await setDone(t.id, true);
    await update('task', `${t.id}@2027-01-01`, { content: '交月報' });
    await setDone(t.id, false);
    expect((await live()).map((x) => x.content).sort()).toEqual(['交月報', '交週報']);
  });

  it('下一次被刪除之後，再打勾也會排好', async () => {
    vi.setSystemTime(T(2026, 12, 25));
    const t = await create('task', weekly);
    await setDone(t.id, true);
    await remove('task', `${t.id}@2027-01-01`);
    await setDone(t.id, false);
    await setDone(t.id, true);
    expect(await live()).toHaveLength(1);
  });

  it('兩台裝置各自打勾，排出的是同一筆', async () => {
    vi.setSystemTime(T(2026, 12, 25));
    const t = await create('task', weekly);
    await setDone(t.id, true);
    const first = await live();
    openDb(`other-${n++}`);
    await init();
    await db.task.add(t);
    await setDone(t.id, true);
    expect((await live()).map((x) => x.id)).toEqual(first.map((x) => x.id));
  });

  it('以前的待辦沒有重複欄位，加上重複時不會留下假的舊版', async () => {
    const { id } = await saveRecord(input({ tasks: [{ personId: 'a', direction: 'toMe', content: '交週報', dueDate: '2026-12-25' }] }));
    const [t] = await db.task.toArray();
    const { repeat: _r, nudgedAt: _n, ...plain } = t;
    await db.task.put(plain as never);
    const record = (await db.record.get(id))!;
    const before = { id: t.id, personId: 'a', direction: 'toMe', content: '交週報', dueDate: '2026-12-25', repeat: null } as const;
    const opened = { input: input({ id, tasks: [before] }), record, tasks: [plain as never] };
    await saveRecord({ ...input({ id, tasks: [before] }), opened });
    expect((await db.task.get(t.id))!.updatedAt).toBe(t.updatedAt);
    await saveRecord({ ...input({ id, tasks: [{ ...before, repeat: 'week' }] }), opened });
    expect((await db.task.get(t.id))!.repeat).toBe('week');
    expect(await db.conflictCopy.count()).toBe(0);
  });

  it('markNudged 只記勾選的', async () => {
    const a = await create('task', weekly);
    const b = await create('task', weekly);
    vi.setSystemTime(9000);
    await markNudged([a.id]);
    expect([(await db.task.get(a.id))!.nudgedAt, (await db.task.get(b.id))!.nudgedAt]).toEqual([9000, 5]);
  });
});
