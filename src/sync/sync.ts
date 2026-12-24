import { db } from '../data/db';
import { thumbOf } from '../data/photos';
import { keepUsedPhotos, reviveTasks } from '../data/repo';
import type { Base, EntityMap, EntityType, Id } from '../domain/types';
import { SyncError, type CloudFile, type CloudStore } from './drive';
import { compareRev, emptySnapshot, keyOf, planMerge, revOf, TYPES, type Rev, type Snapshot } from './merge';
import { purgeExpired } from './purge';

export const SCHEMA_VERSION = 1;
export interface Progress {
  stage: 'read' | 'photos' | 'write';
  done: number;
  total: number;
}
export interface SyncResult {
  received: number;
  sent: number;
  conflicts: number;
}
interface DeviceFile {
  schemaVersion: number;
  entities: Snapshot;
}

const LAST = 'lastSyncAt';
/** 上傳前設定、完成後清除；還在時代表不知道雲端收到了沒有。 */
const UPLOADING = 'uploading';
const entityTables = () => TYPES.map((t) => db.table(t));
const photoName = (id: Id) => `photo-${id}.jpg`;

let running = false;
/** 同一時間只能有一次同步，跨分頁也是。 */
async function exclusive<T>(work: () => Promise<T>): Promise<T> {
  if (running) throw new SyncError('busy');
  running = true;
  try {
    const locks = globalThis.navigator?.locks;
    if (!locks) return await work();
    return await locks.request('people-map-sync', { ifAvailable: true }, (lock) => {
      if (!lock) throw new SyncError('busy');
      return work();
    });
  } finally {
    running = false;
  }
}

async function readSnapshot(): Promise<Snapshot> {
  const s = emptySnapshot();
  for (const t of TYPES) s[t] = (await db.table(t).toArray()) as never;
  return s;
}

const isEntity = (e: unknown): e is Base => {
  const x = e as Partial<Base> | null;
  return typeof x === 'object' && x !== null && typeof x.id === 'string' && typeof x.updatedAt === 'number' && typeof x.deviceId === 'string';
};

/** 損壞的檔案回傳 null，不影響其他檔案。 */
async function readDevice(store: CloudStore, file: CloudFile): Promise<Snapshot | null> {
  const text = await (await store.read(file.id)).text();
  let raw: Partial<DeviceFile> | null;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw?.schemaVersion !== 'number') return null;
  if (raw.schemaVersion > SCHEMA_VERSION) throw new SyncError('newer-version');
  const s = emptySnapshot();
  for (const t of TYPES) {
    const list: unknown = raw.entities?.[t];
    if (Array.isArray(list)) s[t] = list.filter(isEntity) as never;
  }
  return s;
}

type Changed = { type: EntityType; entity: EntityMap[EntityType] }[];
/** 人物、記錄，加上不屬於這些記錄的交辦。空白的「我」不算。 */
function countItems(changed: Changed): number {
  const records = new Set(changed.filter((c) => c.type === 'record').map((c) => c.entity.id));
  return changed.filter(({ type, entity }) =>
    entity.updatedAt > 0 && (type === 'person' || type === 'record' || (type === 'task' && !records.has((entity as EntityMap['task']).recordId ?? ''))),
  ).length;
}

/** 本機有、雲端還沒有的修改。沒同步過就刪除的不算。 */
async function unsynced(types: EntityType[]): Promise<Changed> {
  const base = new Map((await db.base.toArray()).map((b): [string, Rev] => [b.key, b]));
  const out: Changed = [];
  for (const type of types) {
    for (const entity of (await db.table(type).toArray()) as EntityMap[EntityType][]) {
      const seen = base.get(keyOf(type, entity.id));
      if (seen ? compareRev(entity, seen) > 0 : entity.updatedAt > 0 && !entity.deletedAt) out.push({ type, entity });
    }
  }
  return out;
}
export const unsyncedCount = async (): Promise<number> => countItems(await unsynced(['person', 'record', 'task']));
/** 包含關係、位置等不列入數量的修改。 */
export const hasUnsynced = async (): Promise<boolean> => (await unsynced(TYPES)).length > 0;
export const lastSyncAt = async (): Promise<number | null> => ((await db.meta.get(LAST))?.value as number | undefined) ?? null;

function merge(remotes: Snapshot[], own: Snapshot[]): Promise<{ received: number; conflicts: number }> {
  return db.transaction('rw', [...entityTables(), db.base, db.meta], async () => {
    const base = new Map((await db.base.toArray()).map((b): [string, Rev] => [b.key, revOf(b)]));
    const news = new Map<string, Rev>();
    const raise = (key: string, rev: Rev) => {
      const old = base.get(key);
      if (old && compareRev(rev, old) <= 0) return;
      base.set(key, rev);
      news.set(key, rev);
    };
    // 上次上傳到一半斷線時，雲端其實可能已經收到；當成同步過，才不會誤判成衝突
    for (const s of own) for (const t of TYPES) for (const e of s[t]) raise(keyOf(t, e.id), revOf(e));

    const plan = planMerge(await readSnapshot(), remotes, base, Date.now());
    for (const b of plan.bases) raise(b.key, b.rev);
    for (const t of TYPES) await db.table(t).bulkPut(plan.puts.filter((p) => p.type === t).map((p) => p.entity));
    await db.conflictCopy.bulkPut(plan.conflicts);
    // 一台刪了、另一台後來又修改：記錄會回來，跟著刪的待辦和相片也要一起回來
    for (const { entityType, entityId, snapshot } of plan.conflicts) {
      const { deletedAt } = snapshot as Base;
      if (entityType === 'record' && deletedAt && !(await db.record.get(entityId))?.deletedAt) await reviveTasks(entityId, deletedAt);
    }
    await keepUsedPhotos();
    await db.base.bulkPut([...news].map(([key, rev]) => ({ key, ...rev })));
    return { received: countItems(plan.puts), conflicts: plan.conflicts.length };
  });
}

/** 逐張進行；中斷後，已經完成的不會重來。 */
async function syncPhotos(store: CloudStore, files: CloudFile[], thumb: (full: Blob) => Promise<Blob>, onProgress: (p: Progress) => void): Promise<void> {
  const cloud = new Map<string, CloudFile[]>();
  for (const f of files) cloud.set(f.name, [...(cloud.get(f.name) ?? []), f]);
  const have = new Set(await db.blobs.toCollection().primaryKeys());
  const gone = new Set(await purgeExpired(Date.now()));

  const jobs: (() => Promise<void>)[] = [];
  for (const { id, deletedAt } of await db.photo.toArray()) {
    const [there, ...extra] = cloud.get(photoName(id)) ?? [];
    if (gone.has(id)) {
      if (there) jobs.push(async () => { for (const f of [there, ...extra]) await store.remove(f.id); });
    } else if (deletedAt) {
      continue;
    } else if (have.has(id) && !there) {
      jobs.push(async () => store.write(photoName(id), (await db.blobs.get(id))!.full));
    } else if (!have.has(id) && there) {
      jobs.push(async () => {
        const full = await store.read(there.id);
        const small = await thumb(full).catch(() => null);
        if (small) await db.blobs.put({ id, full, thumb: small });
      });
    }
  }
  if (!jobs.length) return;
  for (let done = 0; done < jobs.length; done++) {
    onProgress({ stage: 'photos', done, total: jobs.length });
    await jobs[done]();
  }
  onProgress({ stage: 'photos', done: jobs.length, total: jobs.length });
}

/** 每台裝置只寫自己的檔案，所以兩台同時同步也不會互相覆蓋。 */
async function upload(store: CloudStore, name: string, mine: CloudFile[]): Promise<number> {
  const data = await db.transaction('r', entityTables(), readSnapshot);
  const sent = await unsyncedCount();
  const file: DeviceFile = { schemaVersion: SCHEMA_VERSION, entities: data };
  await db.meta.put({ key: UPLOADING, value: true });
  await store.write(name, new Blob([JSON.stringify(file)], { type: 'application/json' }), mine[0]?.id);
  for (const f of mine.slice(1)) await store.remove(f.id);

  await db.transaction('rw', db.base, db.meta, async () => {
    // 記的是上傳的那一份的版本；同步途中新增的內容仍算未同步
    await db.base.bulkPut(TYPES.flatMap((t) => (data[t] as Base[]).map((e) => ({ key: keyOf(t, e.id), ...revOf(e) }))));
    await db.meta.delete(UPLOADING);
    await db.meta.put({ key: LAST, value: Date.now() });
  });
  return sent;
}

/** 另一台一直在寫時也要停得下來；剩下的下次同步再合併。 */
const MAX_ROUNDS = 4;

export function runSync(store: CloudStore, onProgress: (p: Progress) => void = () => {}, thumb: (full: Blob) => Promise<Blob> = thumbOf): Promise<SyncResult> {
  return exclusive(async () => {
    const name = `device-${(await db.meta.get('deviceId'))!.value as Id}.json`;
    const total = { received: 0, conflicts: 0 };
    const read = new Map<string, string>();
    let mine: CloudFile[] = [];
    // 相片可能傳很久，期間另一台也會同步；上傳自己的檔案前再看一次，有新的就再合併
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const files = await store.list();
      mine = files.filter((f) => f.name === name);
      const others = files.filter((f) => f.name !== name && /^device-.+\.json$/.test(f.name) && read.get(f.id) !== f.modifiedTime);
      if (round && !others.length) break;
      const doubt = !round && (await db.meta.get(UPLOADING)) ? mine : [];

      // 全部讀完、確認版本都看得懂，才開始寫入
      const snapshots: (Snapshot | null)[] = [];
      for (const [done, f] of [...others, ...doubt].entries()) {
        onProgress({ stage: 'read', done, total: others.length + doubt.length });
        snapshots.push(await readDevice(store, f));
        read.set(f.id, f.modifiedTime);
      }
      const ok = (s: Snapshot | null): s is Snapshot => s !== null;
      const got = await merge(snapshots.slice(0, others.length).filter(ok), snapshots.slice(others.length).filter(ok));
      total.received += got.received;
      total.conflicts += got.conflicts;
      await syncPhotos(store, files, thumb, onProgress);
    }
    onProgress({ stage: 'write', done: 0, total: 1 });
    const sent = await upload(store, name, mine);
    return { ...total, sent };
  });
}
