import type { Table } from 'dexie';
import { ME, type Base, type Direction, type EntityMap, type EntityType, type Fields, type Id, type PhotoBlobs, type RecordEntity } from '../domain/types';
import { db } from './db';

const table = <T extends EntityType>(type: T) => db[type] as unknown as Table<EntityMap[T], Id>;
/** 取用 deviceId 需要 meta，因此每個寫入交易都包含它。 */
const deviceId = async () => (await db.meta.get('deviceId'))!.value as Id;
const nextRev = (old: number) => Math.max(Date.now(), old + 1);

export async function init(): Promise<void> {
  await db.transaction('rw', db.person, db.meta, async () => {
    if (!(await db.meta.get('deviceId'))) await db.meta.put({ key: 'deviceId', value: crypto.randomUUID() });
    if (!(await db.person.get(ME))) {
      // updatedAt 為 0：新裝置上空白的「我」永遠不會蓋掉雲端已填好的資料
      await db.person.add({
        id: ME, createdAt: 0, updatedAt: 0, deviceId: await deviceId(), deletedAt: null,
        name: '', alias: '', title: '', department: '', clue: '', tags: [], extension: '', mobile: '', email: '',
        avatarPhotoId: null, isMe: true, mergedInto: null,
      });
    }
  });
  await globalThis.navigator?.storage?.persist?.();
}

async function insert<T extends EntityType>(type: T, fields: Fields<T>, id: Id = crypto.randomUUID()): Promise<EntityMap[T]> {
  const now = Date.now();
  const base: Base = { id, createdAt: now, updatedAt: now, deviceId: await deviceId(), deletedAt: null };
  const entity = { ...fields, ...base } as unknown as EntityMap[T];
  await table(type).add(entity);
  return entity;
}

async function write<T extends EntityType>(type: T, id: Id, patch: Partial<EntityMap[T]>): Promise<EntityMap[T]> {
  const old = await table(type).get(id);
  if (!old) throw new Error(`找不到 ${type}`);
  const next = { ...old, ...patch, updatedAt: nextRev(old.updatedAt), deviceId: await deviceId() };
  await table(type).put(next);
  return next;
}

export function create<T extends EntityType>(type: T, fields: Fields<T>): Promise<EntityMap[T]> {
  return db.transaction('rw', table(type), db.meta, () => insert(type, fields));
}

export function update<T extends EntityType>(type: T, id: Id, patch: Partial<Fields<T>>): Promise<EntityMap[T]> {
  return db.transaction('rw', table(type), db.meta, () => write(type, id, patch as Partial<EntityMap[T]>));
}

export function remove(type: EntityType, id: Id): Promise<void> {
  return db.transaction('rw', table(type), db.task, db.photo, db.meta, async () => {
    const deletedAt = Date.now();
    await write(type, id, { deletedAt });
    if (type !== 'record') return;
    for (const t of await db.task.where('recordId').equals(id).toArray()) if (!t.deletedAt) await write('task', t.id, { deletedAt });
    for (const p of await db.photo.where('ownerId').equals(id).toArray()) if (!p.deletedAt) await write('photo', p.id, { deletedAt });
  });
}

export function restore(type: EntityType, id: Id): Promise<void> {
  return db.transaction('rw', table(type), db.task, db.photo, db.meta, async () => {
    const at = (await table(type).get(id))?.deletedAt;
    if (!at) return;
    await write(type, id, type === 'person' ? { deletedAt: null, mergedInto: null } : { deletedAt: null });
    if (type !== 'record') return;
    // 只還原跟著記錄一起刪除的，先前單獨刪除的維持刪除
    for (const t of await db.task.where('recordId').equals(id).toArray()) if (t.deletedAt === at) await write('task', t.id, { deletedAt: null });
    for (const p of await db.photo.where('ownerId').equals(id).toArray()) if (p.deletedAt === at) await write('photo', p.id, { deletedAt: null });
  });
}

export type PersonForm = Pick<Fields<'person'>, 'name' | 'alias' | 'title' | 'department' | 'clue' | 'tags' | 'extension' | 'mobile' | 'email'>;
export interface PersonInput {
  id?: Id;
  fields: Partial<PersonForm>;
  /** 不提供代表不變，null 代表移除。 */
  avatar?: PhotoBlobs | null;
  /** 只用於新增；收到新人物的 id，回傳要一起建立的關係。 */
  relation?(selfId: Id): Fields<'relation'>;
  /** 只用於新增；認識時聊到的內容和待辦，和人物一起存成第一筆對話。 */
  talk?(selfId: Id): Pick<RecordInput, 'content' | 'tasks'> | undefined;
}

export function savePerson(input: PersonInput): Promise<Id> {
  return db.transaction('rw', [db.person, db.relation, db.record, db.task, db.photo, db.blobs, db.meta], async () => {
    const id = input.id ?? crypto.randomUUID();
    const old = input.id ? await db.person.get(input.id) : undefined;
    const fields: Fields<'person'> = {
      name: '', alias: '', title: '', department: '', clue: '', tags: [], extension: '', mobile: '', email: '',
      avatarPhotoId: null, isMe: false, mergedInto: null,
      ...old,
      ...input.fields,
    };
    if (input.avatar !== undefined) {
      if (fields.avatarPhotoId) await write('photo', fields.avatarPhotoId, { deletedAt: Date.now() });
      fields.avatarPhotoId = input.avatar ? await insertPhoto(id, input.avatar) : null;
    }
    if (!fields.isMe && ![fields.name, fields.alias, fields.clue].some((s) => s.trim()) && !fields.avatarPhotoId) {
      throw new RangeError('姓名、簡稱、線索、照片至少要有一項');
    }
    if (old) await write('person', id, { ...input.fields, avatarPhotoId: fields.avatarPhotoId });
    else await insert('person', fields, id);
    if (!old && input.relation) await insert('relation', input.relation(id));
    const talk = old ? undefined : input.talk?.(id);
    if (talk) await saveRecord({ ...talk, occurredAt: Date.now(), personIds: [id], photos: [] });
    return id;
  });
}

/**
 * 把 from 併入 into。只改這兩個人；記錄、交辦、關係仍指向舊的 id，
 * 讀取時沿著 mergedInto 找到合併後的人，另一台裝置稍後同步進來的舊 id 也能正確顯示。
 */
export function mergePerson(fromId: Id, intoId: Id): Promise<void> {
  return db.transaction('rw', db.person, db.meta, async () => {
    const [from, into] = [await db.person.get(fromId), await db.person.get(intoId)];
    if (!from || !into || fromId === intoId || from.isMe || from.deletedAt || into.deletedAt) throw new RangeError('這兩個人不能合併');
    const filled = Object.fromEntries(
      (['name', 'alias', 'title', 'department', 'extension', 'mobile', 'email', 'avatarPhotoId'] as const).map((k) => [k, into[k] || from[k]]),
    );
    await write('person', intoId, {
      ...filled,
      clue: [...new Set([into.clue, from.clue].filter(Boolean))].join('、'),
      tags: [...new Set([...into.tags, ...from.tags])],
    });
    await write('person', fromId, { mergedInto: intoId, deletedAt: Date.now() });
  });
}

/** 記住人物在地圖上的位置；null 代表回到自動位置。 */
export function movePerson(id: Id, to: { x: number; y: number } | null): Promise<void> {
  return db.transaction('rw', db.place, db.meta, async () => {
    const old = await db.place.get(id);
    if (!to) {
      if (old && !old.deletedAt) await write('place', id, { deletedAt: Date.now() });
    } else if (old) await write('place', id, { ...to, deletedAt: null });
    else await insert('place', to, id);
  });
}

export function clearPlaces(): Promise<void> {
  return db.transaction('rw', db.place, db.meta, async () => {
    for (const p of await db.place.toArray()) if (!p.deletedAt) await write('place', p.id, { deletedAt: Date.now() });
  });
}

/** 以舊版的內容做一次新的修改，之後同步也會採用它。 */
export function restoreCopy(copyId: Id): Promise<void> {
  return db.transaction('rw', [db.person, db.relation, db.record, db.task, db.conflictCopy, db.meta], async () => {
    const copy = await db.conflictCopy.get(copyId);
    if (!copy?.snapshot || copy.deletedAt) return;
    const { id: _, createdAt: _c, updatedAt: _u, deviceId: _d, ...old } = copy.snapshot as Base;
    await write(copy.entityType, copy.entityId, old);
    await write('conflictCopy', copyId, { deletedAt: Date.now() });
  });
}

/** 清掉這台裝置上的所有資料，之後要重新載入頁面。 */
export async function clearDevice(): Promise<void> {
  await db.delete();
  localStorage.clear();
}

export interface TaskInput {
  id?: Id;
  personId: Id;
  direction: Direction;
  content: string;
  dueDate: string | null;
}
export interface RecordInput {
  id?: Id;
  occurredAt: number;
  personIds: Id[];
  content: string;
  tasks: TaskInput[];
  photos: { id?: Id; blobs?: PhotoBlobs }[];
}

/** 相片的圖檔和資料一起寫入；必須在含 photo、blobs、meta 的交易裡呼叫。 */
async function insertPhoto(ownerId: Id, { full, thumb, width, height }: PhotoBlobs): Promise<Id> {
  const p = await insert('photo', { ownerId, width, height });
  await db.blobs.add({ id: p.id, full, thumb });
  return p.id;
}

export function addPhoto(ownerId: Id, blobs: PhotoBlobs): Promise<Id> {
  return db.transaction('rw', db.photo, db.blobs, db.meta, () => insertPhoto(ownerId, blobs));
}

/** 從以前的對話補上待辦。 */
export function addTasks(tasks: (TaskInput & { recordId: Id })[]): Promise<void> {
  return db.transaction('rw', db.task, db.meta, async () => {
    for (const { id: _, ...t } of tasks) await insert('task', { ...t, doneAt: null });
  });
}

export async function saveRecord(input: RecordInput): Promise<RecordEntity> {
  const content = input.content.trim();
  if (!input.personIds.length) throw new RangeError('沒有選擇人物');
  if (!content && !input.tasks.length && !input.photos.length) throw new RangeError('內容、交辦、相片至少要有一項');

  return db.transaction('rw', db.record, db.task, db.photo, db.blobs, db.meta, async () => {
    const id = input.id ?? crypto.randomUUID();
    const deletedAt = Date.now();

    const photoIds: Id[] = [];
    for (const p of input.photos) {
      if (p.id) photoIds.push(p.id);
      else if (p.blobs) photoIds.push(await insertPhoto(id, p.blobs));
    }
    for (const p of await db.photo.where('ownerId').equals(id).toArray()) {
      if (!p.deletedAt && !photoIds.includes(p.id)) await write('photo', p.id, { deletedAt });
    }

    const kept = new Set<Id>();
    const old = new Map((await db.task.where('recordId').equals(id).toArray()).map((t) => [t.id, t]));
    for (const { id: taskId, ...f } of input.tasks) {
      const was = taskId ? old.get(taskId) : undefined;
      if (!was) {
        kept.add((await insert('task', { ...f, recordId: id, doneAt: null })).id);
        continue;
      }
      kept.add(was.id);
      const changed = (Object.keys(f) as (keyof typeof f)[]).some((k) => f[k] !== was[k]);
      if (changed) await write('task', was.id, f);
    }
    for (const t of old.values()) if (!t.deletedAt && !kept.has(t.id)) await write('task', t.id, { deletedAt });

    const fields = { occurredAt: input.occurredAt, personIds: [...new Set(input.personIds)], content, photoIds };
    return input.id ? write('record', id, fields) : insert('record', fields, id);
  });
}
