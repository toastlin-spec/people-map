import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { db, openDb } from './db';
import { clearPlaces, init, movePerson, savePerson } from './repo';

let n = 0;
let id = '';
beforeEach(async () => {
  openDb(`place-${n++}`);
  await init();
  id = await savePerson({ fields: { alias: '阿明' } });
});

it('記住位置，再移動時更新同一筆；人物資料不改寫', async () => {
  const before = await db.person.get(id);
  await movePerson(id, { x: 10, y: 20 });
  const first = (await db.place.get(id))!;
  await movePerson(id, { x: 30, y: 40 });
  expect(await db.place.toArray()).toMatchObject([{ id, x: 30, y: 40, deletedAt: null, createdAt: first.createdAt }]);
  expect((await db.place.get(id))!.updatedAt).toBeGreaterThan(first.updatedAt);
  expect(await db.person.get(id)).toEqual(before);
});

it('回到自動位置只做刪除標記，之後可以再移動；沒有移動過的人不留資料', async () => {
  await movePerson(id, null);
  expect(await db.place.count()).toBe(0);
  await movePerson(id, { x: 10, y: 20 });
  await movePerson(id, null);
  expect((await db.place.get(id))!.deletedAt).not.toBeNull();
  await movePerson(id, { x: 5, y: 6 });
  expect(await db.place.get(id)).toMatchObject({ x: 5, y: 6, deletedAt: null });
});

it('自動排列會清掉所有人的位置，已清掉的不再改寫', async () => {
  const b = await savePerson({ fields: { alias: '小美' } });
  await movePerson(id, { x: 1, y: 1 });
  await movePerson(b, { x: 2, y: 2 });
  await movePerson(b, null);
  const gone = await db.place.get(b);
  await clearPlaces();
  expect((await db.place.get(id))!.deletedAt).not.toBeNull();
  expect(await db.place.get(b)).toEqual(gone);
});
