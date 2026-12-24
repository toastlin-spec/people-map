import type { Base, ConflictCopy, EntityMap, EntityType, Id } from '../domain/types';

export interface Rev {
  updatedAt: number;
  deviceId: Id;
}
export type Snapshot = { [T in EntityType]: EntityMap[T][] };
export interface MergePlan {
  /** 要寫入本機的。 */
  puts: { type: EntityType; entity: EntityMap[EntityType] }[];
  /** 雲端已有的版本，要記進 base。 */
  bases: { key: string; rev: Rev }[];
  conflicts: ConflictCopy[];
}

export const emptySnapshot = (): Snapshot => ({ person: [], relation: [], record: [], task: [], photo: [], place: [], conflictCopy: [] });
export const TYPES = Object.keys(emptySnapshot()) as EntityType[];
/** 只有這些種類被覆蓋時要留下舊版；相片不會修改，位置沒有需要還原的內容。 */
const KEEP_OLD: EntityType[] = ['person', 'relation', 'record', 'task'];

export const revOf = (e: Rev): Rev => ({ updatedAt: e.updatedAt, deviceId: e.deviceId });
export const keyOf = (type: EntityType, id: Id) => `${type}:${id}`;

/** 先比時間，再比裝置，所以每台裝置選出的都是同一份。 */
export function compareRev(a: Rev, b: Rev): number {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt - b.updatedAt;
  return a.deviceId === b.deviceId ? 0 : a.deviceId < b.deviceId ? -1 : 1;
}

const content = (e: Base) => JSON.stringify({ ...e, updatedAt: 0, createdAt: 0, deviceId: '' });

/** 比較本機和雲端的每一筆，決定要寫入什麼。不碰資料庫。base 是上次同步時雲端已有的版本。 */
export function planMerge(local: Snapshot, remotes: Snapshot[], base: ReadonlyMap<string, Rev>, now: number): MergePlan {
  const plan: MergePlan = { puts: [], bases: [], conflicts: [] };
  const known = new Set([local, ...remotes].flatMap((s) => s.conflictCopy.map((c) => c.id)));

  for (const type of TYPES) {
    const mine = new Map<Id, Base>(local[type].map((e) => [e.id, e]));
    const cloud = new Map<Id, Base>();
    for (const r of remotes) {
      for (const e of r[type] as Base[]) {
        const best = cloud.get(e.id);
        if (!best || compareRev(e, best) > 0) cloud.set(e.id, e);
      }
    }

    for (const id of [...cloud.keys()].sort()) {
      const theirs = cloud.get(id)!;
      const key = keyOf(type, id);
      const seen = base.get(key);
      const isNew = (e: Rev) => !seen || compareRev(e, seen) > 0;
      if (isNew(theirs)) plan.bases.push({ key, rev: revOf(theirs) });

      const ours = mine.get(id);
      const order = ours ? compareRev(theirs, ours) : 1;
      if (order > 0) plan.puts.push({ type, entity: theirs as EntityMap[EntityType] });
      if (!ours || !order || !KEEP_OLD.includes(type) || !isNew(ours) || !isNew(theirs)) continue;

      // 兩邊都在上次同步之後改過
      const loser = order > 0 ? ours : theirs;
      const copyId = `cc-${type}-${id}-${loser.updatedAt}-${loser.deviceId}`;
      if (loser.updatedAt === 0 || known.has(copyId) || content(ours) === content(theirs)) continue;
      plan.conflicts.push({
        id: copyId, createdAt: now, updatedAt: now, deviceId: loser.deviceId, deletedAt: null,
        entityType: type, entityId: id, snapshot: loser, replacedAt: now,
      });
    }
  }
  return plan;
}
