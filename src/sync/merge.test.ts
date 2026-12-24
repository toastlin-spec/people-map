import { expect, it } from 'vitest';
import { person, record, relation, task } from '../test/factory';
import type { Base, EntityMap, EntityType, Person } from '../domain/types';
import { compareRev, emptySnapshot, planMerge, revOf, type MergePlan, type Rev, type Snapshot } from './merge';

const NOW = 1000;
const snap = (s: Partial<Snapshot> = {}): Snapshot => ({ ...emptySnapshot(), ...s });
const at = <T extends Base>(e: T, updatedAt: number, deviceId: string, patch: Partial<T> = {}): T => ({ ...e, ...patch, updatedAt, deviceId });
const base = (...rows: [string, number, string][]) => new Map<string, Rev>(rows.map(([k, updatedAt, deviceId]) => [k, { updatedAt, deviceId }]));
const v1 = person('ming', { alias: '阿明' });
const put = (p: MergePlan, type: EntityType, id: string) => p.puts.find((x) => x.type === type && x.entity.id === id)?.entity;

it('版本先比時間，再比裝置', () => {
  expect(compareRev({ updatedAt: 2, deviceId: 'a' }, { updatedAt: 1, deviceId: 'b' })).toBeGreaterThan(0);
  expect(compareRev({ updatedAt: 1, deviceId: 'a' }, { updatedAt: 1, deviceId: 'b' })).toBeLessThan(0);
  expect(compareRev({ updatedAt: 1, deviceId: 'a' }, { updatedAt: 1, deviceId: 'a' })).toBe(0);
});

it('只有雲端有 → 寫入本機，並記住版本', () => {
  const p = planMerge(snap(), [snap({ person: [v1] })], base(), NOW);
  expect(p).toEqual({ puts: [{ type: 'person', entity: v1 }], bases: [{ key: 'person:ming', rev: revOf(v1) }], conflicts: [] });
});

it('只有本機有 → 不用寫入，也不會記成已同步', () => {
  expect(planMerge(snap({ person: [v1] }), [snap()], base(), NOW)).toEqual({ puts: [], bases: [], conflicts: [] });
});

it('雲端較新、本機沒改 → 採用雲端，沒有衝突', () => {
  const v2 = at(v1, 5, 'd2', { title: '經理' });
  const p = planMerge(snap({ person: [v1] }), [snap({ person: [v2] })], base(['person:ming', 1, 'd1']), NOW);
  expect(put(p, 'person', 'ming')).toEqual(v2);
  expect(p.conflicts).toEqual([]);
});

it('本機較新、雲端是舊版 → 保留本機，沒有衝突', () => {
  const p = planMerge(snap({ person: [at(v1, 5, 'd1', { title: '經理' })] }), [snap({ person: [v1] })], base(['person:ming', 1, 'd1']), NOW);
  expect(p).toEqual({ puts: [], bases: [], conflicts: [] });
});

it.each([['雲端', 5, 6], ['本機', 6, 5]])('兩邊都改過、%s較新 → 較新者勝，落敗者成為 conflictCopy', (_, mine, theirs) => {
  const [a, b] = [at(v1, mine, 'd1', { title: '本機寫的' }), at(v1, theirs, 'd2', { title: '雲端寫的' })];
  const p = planMerge(snap({ person: [a] }), [snap({ person: [b] })], base(['person:ming', 1, 'd1']), NOW);
  const loser = mine < theirs ? a : b;
  expect(put(p, 'person', 'ming')).toEqual(mine < theirs ? b : undefined);
  expect(p.conflicts).toEqual([{
    id: `cc-person-ming-${loser.updatedAt}-${loser.deviceId}`, createdAt: NOW, updatedAt: NOW, deviceId: loser.deviceId, deletedAt: null,
    entityType: 'person', entityId: 'ming', snapshot: loser, replacedAt: NOW,
  }]);
  expect(p.bases).toEqual([{ key: 'person:ming', rev: revOf(b) }]);
});

it('同一衝突合併兩次，只有一份 conflictCopy；舊版處理掉之後也不會再出現', () => {
  const [a, b] = [at(v1, 5, 'd1', { title: '甲' }), at(v1, 6, 'd2', { title: '乙' })];
  const first = planMerge(snap({ person: [a] }), [snap({ person: [b] })], base(), NOW).conflicts[0];
  const again = planMerge(snap({ person: [a], conflictCopy: [{ ...first, deletedAt: 1200 }] }), [snap({ person: [b] })], base(), 2000);
  expect(again.conflicts).toEqual([]);
  // 另一台已經留下同一份
  expect(planMerge(snap({ person: [a] }), [snap({ person: [b], conflictCopy: [first] })], base(), 2000).conflicts).toEqual([]);
});

it('兩邊改成一樣的內容、位置、相片，都不算衝突', () => {
  const same = planMerge(snap({ person: [at(v1, 5, 'd1', { title: '經理' })] }), [snap({ person: [at(v1, 6, 'd2', { title: '經理' })] })], base(), NOW);
  expect(same.conflicts).toEqual([]);
  const place = { id: 'ming', createdAt: 1, deletedAt: null, x: 1, y: 1 };
  const p = planMerge(snap({ place: [{ ...place, updatedAt: 5, deviceId: 'd1' }] }), [snap({ place: [{ ...place, x: 9, updatedAt: 6, deviceId: 'd2' }] })], base(), NOW);
  expect(p.conflicts).toEqual([]);
  expect(put(p, 'place', 'ming')).toMatchObject({ x: 9 });
});

it('刪除比修改新 → 維持刪除；修改比刪除新 → 還原，並留下 conflictCopy', () => {
  const gone = (t: number, d: string) => at(v1, t, d, { deletedAt: t });
  const kept = planMerge(snap({ person: [at(v1, 5, 'd1', { title: '經理' })] }), [snap({ person: [gone(6, 'd2')] })], base(['person:ming', 1, 'd1']), NOW);
  expect(put(kept, 'person', 'ming')!.deletedAt).toBe(6);
  const back = planMerge(snap({ person: [gone(5, 'd1')] }), [snap({ person: [at(v1, 6, 'd2', { title: '經理' })] })], base(['person:ming', 1, 'd1']), NOW);
  expect(put(back, 'person', 'ming')).toMatchObject({ deletedAt: null, title: '經理' });
  expect(back.conflicts).toMatchObject([{ snapshot: { deletedAt: 5 } }]);
});

it('新裝置自動建立的 me（updatedAt 0）不會蓋掉雲端的 me，也不算衝突', () => {
  const blank = person('me', { isMe: true, updatedAt: 0, createdAt: 0, deviceId: 'z' });
  const filled = person('me', { isMe: true, name: '林大同', updatedAt: 3, deviceId: 'a' });
  const fresh = planMerge(snap({ person: [blank] }), [snap({ person: [filled] })], base(), NOW);
  expect(put(fresh, 'person', 'me')).toEqual(filled);
  expect(fresh.conflicts).toEqual([]);
  expect(planMerge(snap({ person: [filled] }), [snap({ person: [blank] })], base(), NOW)).toMatchObject({ puts: [], conflicts: [] });
});

it('同一筆在三台裝置上有不同版本 → 結果與 remotes 順序無關', () => {
  const remotes = [3, 9, 6].map((t, i) => snap({ person: [at(v1, t, `d${i + 2}`, { title: `版本${t}` })] }));
  const plan = (r: Snapshot[]) => planMerge(snap({ person: [at(v1, 7, 'd1', { title: '本機' })] }), r, base(['person:ming', 1, 'd1']), NOW);
  const want = plan(remotes);
  expect(put(want, 'person', 'ming')).toMatchObject({ title: '版本9' });
  for (const order of [[0, 2, 1], [1, 0, 2], [2, 1, 0]]) expect(plan(order.map((i) => remotes[i]))).toEqual(want);
});

it('隨機操作 200 組、三台裝置互相同步兩輪後，三台內容完全相同', () => {
  for (let seed = 1; seed <= 200; seed++) {
    let s = seed;
    const next = (n: number) => (s = (s * 48271) % 2147483647) % n;
    let clock = 10;
    const devices = ['d1', 'd2', 'd3'].map((id) => ({ id, data: emptySnapshot(), base: new Map<string, Rev>() }));
    const cloud = new Map<string, Snapshot>();
    const edit = (d: (typeof devices)[number]) => {
      const type = (['person', 'relation', 'record', 'task'] as const)[next(4)];
      const list = d.data[type] as Base[];
      const make: Record<string, (id: string) => Base> = { person: (id) => person(id), relation: () => relation('friend', 'a', 'b'), record: (id) => record(id, ['a'], ''), task: (id) => task(id, '', null) };
      const id = `x${next(5)}`;
      const i = list.findIndex((e) => e.id === id);
      // 各裝置的時鐘不準，但同一筆的版本一定往前
      const t = Math.max(clock + next(6) - 3, (i < 0 ? 0 : list[i].updatedAt) + 1);
      const e = { ...(i < 0 ? make[type](id) : list[i]), id, updatedAt: t, deviceId: d.id, content: `內容${next(1000)}`, deletedAt: next(4) ? null : t };
      if (i < 0) list.push(e);
      else list[i] = e;
      clock++;
    };
    const sync = (d: (typeof devices)[number]) => {
      const p = planMerge(d.data, [...cloud].filter(([id]) => id !== d.id).map(([, x]) => x), d.base, clock++);
      for (const { type, entity } of [...p.puts, ...p.conflicts.map((entity) => ({ type: 'conflictCopy' as const, entity }))]) {
        const list = d.data[type] as Base[];
        const i = list.findIndex((e) => e.id === entity.id);
        if (i < 0) list.push(entity);
        else list[i] = entity;
      }
      cloud.set(d.id, structuredClone(d.data));
      for (const type of Object.keys(d.data) as EntityType[]) for (const e of d.data[type]) d.base.set(`${type}:${e.id}`, revOf(e));
    };
    for (let i = 0; i < 12; i++) (next(3) ? edit : sync)(devices[next(3)]);
    for (let round = 0; round < 2; round++) devices.forEach(sync);
    const view = (d: (typeof devices)[number]) => Object.fromEntries(Object.entries(d.data).map(([k, list]) => [k, [...(list as Base[])].sort((a, b) => (a.id < b.id ? -1 : 1))]));
    expect(view(devices[1]), `種子 ${seed}`).toEqual(view(devices[0]));
    expect(view(devices[2]), `種子 ${seed}`).toEqual(view(devices[0]));
  }
});

it('5,000 筆記錄合併少於 200ms', () => {
  const list = Array.from({ length: 5000 }, (_, i) => record(`r${i}`, ['a'], '內容'));
  const newer: Person[] = [];
  const t0 = performance.now();
  planMerge(snap({ record: list, person: newer }), [snap({ record: list.map((r) => ({ ...r, updatedAt: 9, deviceId: 'd2' })) as EntityMap['record'][] })], base(), NOW);
  expect(performance.now() - t0).toBeLessThan(200);
});
