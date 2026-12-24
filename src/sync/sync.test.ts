import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, openDb } from '../data/db';
import { create, init, mergePerson, movePerson, remove, restore, restoreCopy, savePerson, saveRecord, update } from '../data/repo';
import { recordsOf } from '../domain/records';
import type { Base, EntityType } from '../domain/types';
import { personFields } from '../test/factory';
import { SyncError, type CloudStore } from './drive';
import { TYPES } from './merge';
import { KEEP_MS, purgeExpired } from './purge';
import { hasUnsynced, lastSyncAt, runSync, unsyncedCount, type Progress } from './sync';

class MemoryStore implements CloudStore {
  files = new Map<string, { name: string; body: Blob; modifiedTime: string }>();
  calls = 0;
  /** 第幾次呼叫時中斷；after 代表雲端已經處理完才斷線。 */
  breakAt: { call: number; after: boolean } | null = null;
  #n = 0;
  #t = 0;
  async #step<T>(work: () => T): Promise<T> {
    const hit = this.breakAt?.call === ++this.calls;
    if (hit && !this.breakAt!.after) throw new SyncError('offline');
    const r = work();
    if (hit) throw new SyncError('offline');
    return r;
  }
  list = () => this.#step(() => [...this.files].map(([id, f]) => ({ id, name: f.name, modifiedTime: f.modifiedTime })));
  read = (id: string) => this.#step(() => this.files.get(id)!.body);
  write = (name: string, body: Blob, existingId?: string) =>
    this.#step(() => void this.files.set(existingId ?? `f${++this.#n}`, { name, body, modifiedTime: String(++this.#t) }));
  remove = (id: string) => this.#step(() => void this.files.delete(id));
  names = () => [...this.files.values()].map((f) => f.name).sort();
}

let run = 0;
let cloud: MemoryStore;
const on = async (device: string) => {
  openDb(`sync-${run}-${device}`);
  await init();
};
const sync = async (device?: string, progress?: (p: Progress) => void) => {
  if (device) await on(device);
  return runSync(cloud, progress, async (full) => full);
};
const blobs = (text: string) => ({ full: new Blob([text], { type: 'image/jpeg' }), thumb: new Blob([`小${text}`]), width: 4, height: 3 });
/** 全部資料，相片換成文字內容。 */
const dump = async (device: string) => {
  await on(device);
  const out: Record<string, unknown> = {};
  for (const t of TYPES) out[t] = ((await db.table(t).toArray()) as Base[]).sort((a, b) => (a.id < b.id ? -1 : 1));
  out.blobs = await Promise.all((await db.blobs.orderBy('id').toArray()).map(async (b) => [b.id, await b.full.text()]));
  return out;
};
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e as SyncError).code);
const note = (personIds: string[], content: string, photos: string[] = []) =>
  saveRecord({ occurredAt: 1, personIds, content, tasks: [], photos: photos.map((p) => ({ blobs: blobs(p) })) });
const alive = async (t: EntityType) => ((await db.table(t).toArray()) as Base[]).filter((e) => !e.deletedAt);

beforeEach(async () => {
  run++;
  cloud = new MemoryStore();
  await on('手機');
});

it('兩台各自新增，互相同步後內容完全相同，包括相片', async () => {
  const ming = await savePerson({ fields: { alias: '阿明' }, avatar: blobs('頭像') });
  await note([ming], '報價單', ['白板']);
  await movePerson(ming, { x: 5, y: 6 });
  const seen: Progress[] = [];
  expect(await sync(undefined, (p) => seen.push(p))).toEqual({ received: 0, sent: 2, conflicts: 0 });
  expect(seen.filter((p) => p.stage === 'photos')).toEqual([{ stage: 'photos', done: 0, total: 2 }, { stage: 'photos', done: 1, total: 2 }, { stage: 'photos', done: 2, total: 2 }]);
  await on('電腦');
  await savePerson({ fields: { alias: '小美' } });
  expect(await sync()).toEqual({ received: 2, sent: 1, conflicts: 0 });
  await sync('手機');
  const phone = await dump('手機');
  expect(await dump('電腦')).toEqual(phone);
  expect(phone.person).toHaveLength(3);
  expect(phone.blobs).toHaveLength(2);
  expect(phone.place).toMatchObject([{ id: ming, x: 5, y: 6 }]);
  // 已經上傳過的相片不會再傳一次
  const before = cloud.calls;
  await sync('手機');
  expect(cloud.calls - before).toBe(4); // list、讀另一台、上傳前再 list 一次、寫自己
});

it('修改同一筆：較新的留下，另一份在 conflictCopy，兩台都看得到', async () => {
  const id = await savePerson({ fields: { alias: '阿明' } });
  await sync();
  await sync('電腦');
  await update('person', id, { title: '電腦寫的' });
  await on('手機');
  await new Promise((ok) => setTimeout(ok, 3));
  await update('person', id, { title: '手機寫的' });
  await sync();
  expect((await sync('電腦')).conflicts).toBe(1);
  await sync('手機');
  const phone = await dump('手機');
  expect(await dump('電腦')).toEqual(phone);
  expect(phone.conflictCopy).toMatchObject([{ entityType: 'person', entityId: id, snapshot: { title: '電腦寫的' } }]);
  expect(phone.person).toContainEqual(expect.objectContaining({ id, title: '手機寫的' }));
});

it('一台刪除、另一台沒動：不會復活', async () => {
  const id = await savePerson({ fields: { alias: '阿明' } });
  await sync();
  await sync('電腦');
  await remove('person', id);
  await sync();
  await sync('手機');
  await sync('電腦');
  expect((await db.person.get(id))!.deletedAt).not.toBeNull();
  expect(await db.conflictCopy.count()).toBe(0);
});

it('一台合併人物、另一台對舊人物新增記錄：記錄出現在合併後的人身上', async () => {
  const [unk, ming] = [await savePerson({ fields: { clue: '三樓戴眼鏡' } }), await savePerson({ fields: { alias: '阿明' } })];
  await sync();
  await sync('電腦');
  await note([unk], '電梯裡遇到');
  await sync();
  await on('手機');
  await mergePerson(unk, ming);
  await sync();
  const people = new Map((await db.person.toArray()).map((p) => [p.id, p]));
  expect(recordsOf(ming, await db.record.toArray(), people)).toMatchObject([{ content: '電梯裡遇到' }]);
});

it.each([false, true])('在每一次雲端呼叫處各中斷一次再重試：沒有遺失、重複或多出的衝突（雲端已處理：%s）', async (after) => {
  for (let call = 1; ; call++) {
    run++;
    cloud = new MemoryStore();
    await on('手機');
    const id = await savePerson({ fields: { alias: '阿明' }, avatar: blobs('頭像') });
    await sync();
    await sync('電腦');
    await note([id], '電腦記的', ['電腦相片']);
    await sync();
    await on('手機');
    await update('person', id, { title: '經理' });
    await note([id], '手機記的', ['手機相片']);

    cloud.calls = 0;
    cloud.breakAt = { call, after };
    const result = await code(sync());
    cloud.breakAt = null;
    // 斷線期間，另一台拿到了什麼就接著改什麼
    await sync('電腦');
    const p = (await db.person.get(id))!;
    if (p.title === '經理') await update('person', id, { department: '採購部' });
    await sync();
    await sync('手機');
    await sync('電腦');
    const phone = await dump('手機');
    expect(await dump('電腦'), `第 ${call} 次`).toEqual(phone);
    expect(phone.record).toHaveLength(2);
    expect(phone.blobs).toHaveLength(3);
    expect(phone.conflictCopy, `第 ${call} 次`).toEqual([]);
    expect(phone.person).toContainEqual(expect.objectContaining({ id, title: '經理' }));
    expect(new Set(cloud.names()).size).toBe(cloud.files.size);
    if (result === 'ok') return void expect(call).toBeGreaterThan(5);
  }
});

it('同步進行中新增的記錄不會遺失，仍算未同步', async () => {
  const id = await savePerson({ fields: { alias: '阿明' } });
  const write = cloud.write;
  cloud.write = async (...a) => {
    await note([id], '同步到一半寫的');
    return write(...a);
  };
  await sync();
  cloud.write = write;
  expect(await unsyncedCount()).toBe(1);
  await sync();
  expect(await unsyncedCount()).toBe(0);
  await sync('電腦');
  expect(await alive('record')).toHaveLength(1);
});

it('同時呼叫兩次，第二次拋出 busy；結束後可以再同步', async () => {
  const first = sync();
  expect(await code(runSync(cloud))).toBe('busy');
  await first;
  expect(await code(sync())).toBe('ok');
});

it('雲端 schemaVersion 較新 → newer-version，且本機與雲端都沒有寫入', async () => {
  await savePerson({ fields: { alias: '阿明' } });
  await cloud.write('device-x.json', new Blob([JSON.stringify({ schemaVersion: 99, entities: { person: [{ ...personFields(), id: 'p', updatedAt: 1, createdAt: 1, deviceId: 'x', deletedAt: null }] } })]));
  const before = await dump('手機');
  expect(await code(sync())).toBe('newer-version');
  expect(await dump('手機')).toEqual(before);
  expect(cloud.names()).toEqual(['device-x.json']);
  expect(await lastSyncAt()).toBeNull();
});

it.each(['{"schemaVer', 'null', '[]', '{"schemaVersion":1}', '{"schemaVersion":1,"entities":{"person":[null,{"id":5},"x"],"record":7}}'])('雲端 JSON 損壞 → 略過該檔並繼續，本機資料不變：%s', async (text) => {
  await savePerson({ fields: { alias: '阿明' } });
  await cloud.write('device-x.json', new Blob([text]));
  const before = await dump('手機');
  expect(await code(sync())).toBe('ok');
  expect(await dump('手機')).toEqual(before);
});

it('雲端被清空 → 由本機重新上傳全部資料與相片', async () => {
  await savePerson({ fields: { alias: '阿明' }, avatar: blobs('頭像') });
  await sync();
  cloud.files.clear();
  await sync();
  expect(cloud.files.size).toBe(2);
  expect(await sync('電腦')).toMatchObject({ received: 1, conflicts: 0 });
  // 還沒填過的「我」兩台各有一份，由裝置編號決定留哪一份，手機再同步一次才會完全相同
  await sync('手機');
  expect(await dump('電腦')).toEqual(await dump('手機'));
});

it('刪除滿 30 天：內容清空、相片移除、刪除標記仍在，另一台同步後不會復活', async () => {
  const id = await savePerson({ fields: { alias: '阿明', mobile: '0912' }, avatar: blobs('頭像') });
  const r = await note([id], '機密內容', ['白板']);
  await sync();
  await sync('電腦');
  await sync('手機');
  await remove('record', r.id);
  await remove('person', id);
  const rev = (await db.record.get(r.id))!.updatedAt;
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + KEEP_MS + 1000 });
  try {
    await sync();
    expect(await db.record.get(r.id)).toMatchObject({ content: '', personIds: [], photoIds: [], updatedAt: rev });
    expect(await db.person.get(id)).toMatchObject({ alias: '', mobile: '' });
    expect((await db.record.get(r.id))!.deletedAt).not.toBeNull();
    expect((await db.blobs.toArray()).map((b) => b.id)).not.toContain(r.photoIds[0]);
    expect(cloud.names()).not.toContain(`photo-${r.photoIds[0]}.jpg`);
    await sync('電腦');
    expect(await alive('record')).toEqual([]);
    await sync('手機');
    expect((await dump('電腦')).record).toEqual((await dump('手機')).record);
    expect(await Promise.all([...cloud.files.values()].map((f) => f.body.text())).then((t) => t.join())).not.toContain('機密內容');
  } finally {
    vi.useRealTimers();
  }
});

it('未滿 30 天的刪除保留內容；被合併的人清空後仍找得到合併後的人；舊版滿 30 天也清空', async () => {
  const [a, b] = [await savePerson({ fields: { alias: 'A' } }), await savePerson({ fields: { alias: 'B' } })];
  await mergePerson(a, b);
  await create('conflictCopy', { entityType: 'person', entityId: a, snapshot: { alias: '舊' }, replacedAt: Date.now() });
  await purgeExpired(Date.now() + KEEP_MS - 10_000);
  expect(await db.person.get(a)).toMatchObject({ alias: 'A' });
  await purgeExpired(Date.now() + KEEP_MS + 10_000);
  expect(await db.person.get(a)).toMatchObject({ alias: '', mergedInto: b });
  expect((await db.conflictCopy.toArray())[0]).toMatchObject({ snapshot: null });
  expect((await db.conflictCopy.toArray())[0].deletedAt).not.toBeNull();
});

it('未同步數量：人物、記錄，加上不屬於這些記錄的交辦；空白的「我」和沒同步過就刪除的不算', async () => {
  expect(await unsyncedCount()).toBe(0);
  expect(await hasUnsynced()).toBe(false);
  const id = await savePerson({ fields: { alias: '阿明' } });
  await saveRecord({ occurredAt: 1, personIds: [id], content: '聊天', tasks: [{ personId: id, direction: 'byMe', content: '報價單', dueDate: null }], photos: [] });
  await create('task', { recordId: null, personId: id, direction: 'byMe', content: '單獨的', dueDate: null, doneAt: null });
  await remove('person', await savePerson({ fields: { alias: '打錯' } }));
  expect(await unsyncedCount()).toBe(3);
  await sync();
  expect(await unsyncedCount()).toBe(0);
  expect(await lastSyncAt()).toBeGreaterThan(0);
  await update('task', (await alive('task'))[0].id, { doneAt: 5 });
  expect(await unsyncedCount()).toBe(1);
  await sync();
  await movePerson(id, { x: 1, y: 1 });
  expect(await unsyncedCount()).toBe(0);
  expect(await hasUnsynced()).toBe(true);
});

it('相片讀不出來時略過，不影響其他資料；下次再試', async () => {
  await savePerson({ fields: { alias: '阿明' }, avatar: blobs('頭像') });
  await sync();
  await on('電腦');
  await runSync(cloud, undefined, async () => { throw new Error('壞掉'); });
  expect(await db.blobs.count()).toBe(0);
  expect(await alive('person')).toHaveLength(2);
  await sync();
  expect(await db.blobs.count()).toBe(1);
});

/** 兩台都有阿明和一筆有相片的記錄。 */
async function shared() {
  const id = await savePerson({ fields: { alias: '阿明' }, avatar: blobs('頭像') });
  const r = await saveRecord({ occurredAt: 1, personIds: [id], content: '原本', tasks: [{ personId: id, direction: 'byMe', content: '報價單', dueDate: null }], photos: [{ blobs: blobs('白板') }] });
  await sync();
  await sync('電腦');
  return { id, r };
}
/** 過了 31 天，兩台都再同步。回傳還在的相片。 */
async function monthLater() {
  await sync('手機');
  await sync('電腦');
  await sync('手機');
  const later = Date.now() + KEEP_MS + 86_400_000;
  vi.spyOn(Date, 'now').mockReturnValue(later);
  await sync('手機');
  await sync('電腦');
  vi.restoreAllMocks();
  const texts = async (d: string) => ((await dump(d)).blobs as [string, string][]).map(([, t]) => t).sort();
  const phone = await texts('手機');
  expect(await texts('電腦')).toEqual(phone);
  return phone;
}

describe('還在使用的相片不會被清掉', () => {
  it('手機刪了記錄，電腦之後又修改：記錄、相片、待辦都回來', async () => {
    const { r } = await shared();
    await on('手機');
    await remove('record', r.id);
    await sync();
    await on('電腦');
    await new Promise((ok) => setTimeout(ok, 2));
    await update('record', r.id, { content: '電腦改過' });
    expect(await monthLater()).toEqual(['白板', '頭像']);
    expect(await alive('record')).toMatchObject([{ content: '電腦改過' }]);
    expect(await alive('task')).toMatchObject([{ content: '報價單' }]);
    expect([...cloud.files.values()].filter((f) => f.name.startsWith('photo'))).toHaveLength(2);
  });
  it('手機換了照片，電腦之後改了別的欄位：顯示的那張還在', async () => {
    const { id } = await shared();
    await on('手機');
    await savePerson({ id, fields: {}, avatar: blobs('新頭像') });
    await sync();
    await on('電腦');
    await new Promise((ok) => setTimeout(ok, 2));
    await update('person', id, { title: '經理' });
    expect(await monthLater()).toContain('頭像');
  });
  it('還原被刪除蓋掉的舊版：相片和待辦一起回來', async () => {
    const { r } = await shared();
    await on('電腦');
    await update('record', r.id, { content: '電腦改過' });
    await sync();
    await on('手機');
    await new Promise((ok) => setTimeout(ok, 2));
    await remove('record', r.id);
    await sync();
    const [copy] = await alive('conflictCopy');
    await restoreCopy(copy.id);
    expect(await alive('photo')).toHaveLength(2);
    expect(await alive('task')).toHaveLength(1);
    expect(await monthLater()).toEqual(['白板', '頭像']);
  });
  it('合併後還原，兩個人共用一張照片：其中一個移除，另一個還在', async () => {
    const x = await savePerson({ fields: { alias: '阿明' }, avatar: blobs('頭像') });
    const y = await savePerson({ fields: { alias: '小陳' } });
    await mergePerson(x, y);
    await restore('person', x);
    await savePerson({ id: y, fields: {}, avatar: null });
    expect(await monthLater()).toEqual(['頭像']);
  });
});

it('上傳相片時另一台也同步了：上傳前再合併一次，兩邊改的都留著', async () => {
  const { id } = await shared();
  await on('手機');
  await update('person', id, { title: '手機改的' });
  await note([id], '有相片', ['大相片']);
  let once = true;
  const write = cloud.write;
  cloud.write = async (name, body, existing) => {
    if (once && name.startsWith('photo')) {
      once = false;
      // 手機還在上傳相片，電腦改好並同步完了
      const phone = db;
      openDb(`sync-${run}-電腦`);
      await update('person', id, { title: '電腦改的' });
      const file = [...cloud.files].find(([, f]) => f.name === `device-${deviceName}.json`)!;
      const entities: Record<string, unknown> = {};
      for (const t of TYPES) entities[t] = await db.table(t).toArray();
      await write(file[1].name, new Blob([JSON.stringify({ schemaVersion: 1, entities })]), file[0]);
      openDb(phone.name);
    }
    return write(name, body, existing);
  };
  await on('電腦');
  const deviceName = (await db.meta.get('deviceId'))!.value as string;
  await on('手機');
  expect((await sync()).conflicts).toBe(1);
  const both = [(await db.person.get(id))!.title, ...(await alive('conflictCopy')).map((c) => ((c as never as { snapshot: { title: string } }).snapshot.title))];
  expect(both.sort()).toEqual(['手機改的', '電腦改的'].sort());
});
