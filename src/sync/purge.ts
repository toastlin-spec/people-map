import { db } from '../data/db';
import { stillUsed } from '../data/repo';
import type { EntityMap, EntityType, Fields, Id } from '../domain/types';

/** 刪除的內容和被覆蓋的舊版保留這麼久。 */
export const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

/** 清空後的樣子。mergedInto 要留著，舊的 id 才找得到合併後的人。 */
const EMPTY: { [T in EntityType]?: Partial<Fields<T>> } = {
  person: { name: '', alias: '', title: '', department: '', clue: '', tags: [], extension: '', mobile: '', email: '', avatarPhotoId: null },
  relation: { fromId: '', toId: '', customLabel: '' },
  record: { personIds: [], content: '', photoIds: [] },
  task: { recordId: null, personId: '', content: '', dueDate: null },
  photo: { ownerId: '' },
};

/**
 * 清空刪除滿 30 天的內容，留下刪除標記，舊裝置才不會讓資料復活。
 * 不改版本，所以每台裝置各自清空後仍然一致。回傳相片 id，雲端的圖檔也要移除。
 */
export function purgeExpired(now: number): Promise<Id[]> {
  return db.transaction('rw', [db.person, db.relation, db.record, db.task, db.photo, db.conflictCopy, db.blobs], async () => {
    const expired = (at: number | null) => at !== null && now - at > KEEP_MS;
    const photos: Id[] = [];
    for (const type of Object.keys(EMPTY) as EntityType[]) {
      const empty = EMPTY[type]!;
      const table = db.table<EntityMap[EntityType], Id>(type);
      let rows = await table.filter((e) => expired(e.deletedAt)).toArray();
      if (type === 'photo') {
        const used = await stillUsed(rows as EntityMap['photo'][]);
        rows = rows.filter((e) => !used.has(e.id));
        photos.push(...rows.map((e) => e.id));
      }
      const full = rows.filter((e) => Object.entries(empty).some(([k, v]) => String(e[k as keyof typeof e] ?? '') !== String(v ?? '')));
      if (full.length) await table.bulkPut(full.map((e) => ({ ...e, ...empty })));
    }
    await db.blobs.bulkDelete(photos);
    const old = await db.conflictCopy.filter((c) => c.snapshot !== null && expired(c.replacedAt)).toArray();
    await db.conflictCopy.bulkPut(old.map((c) => ({ ...c, snapshot: null, deletedAt: c.deletedAt ?? c.replacedAt + KEEP_MS })));
    return photos;
  });
}
