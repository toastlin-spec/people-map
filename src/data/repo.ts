import type { Table } from 'dexie';
import { revOf } from '../sync/merge';
import { today } from '../domain/dates';
import { nextDue, type Repeat } from '../domain/repeat';
import { ME, type Base, type Direction, type EntityMap, type EntityType, type Fields, type Id, type Person, type Photo, type PhotoBlobs, type RecordEntity, type Task } from '../domain/types';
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
  // 只是請瀏覽器盡量不要清掉資料；不等它回應，才不會因此打不開
  void Promise.resolve(globalThis.navigator?.storage?.persist?.()).catch(() => {});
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

/** 以前的資料沒有的欄位，等同 null。 */
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** 這些相片裡，還有人或記錄在用的。要讀完所有記錄，沒有相片要查時就不讀。 */
export async function stillUsed(photos: Photo[]): Promise<Set<Id>> {
  if (!photos.length) return new Set();
  const used = new Set<Id | null>();
  for (const p of await db.person.toArray()) if (!p.deletedAt) used.add(p.avatarPhotoId);
  for (const r of await db.record.toArray()) if (!r.deletedAt) r.photoIds.forEach((id) => used.add(id));
  return new Set(photos.map((p) => p.id).filter((id) => used.has(id)));
}

/** 合併兩台的修改或還原之後，還在使用的相片可能帶著刪除標記；不拿掉，滿 30 天就會被清除。 */
export async function keepUsedPhotos(): Promise<void> {
  for (const id of await stillUsed(await db.photo.filter((p) => !!p.deletedAt).toArray())) await write('photo', id, { deletedAt: null });
}

/** 記錄回來時，跟著它一起刪除的待辦也回來；先前單獨刪除的維持刪除。 */
export async function reviveTasks(recordId: Id, at: number): Promise<void> {
  for (const t of await db.task.where('recordId').equals(recordId).toArray()) if (t.deletedAt === at) await write('task', t.id, { deletedAt: null });
}

/**
 * 只寫入表單裡改過的欄位。opened 是打開表單時的內容，之後可能被同步更新過；
 * 兩邊改了同一欄時用這次的，被蓋掉的那份留成舊版。
 */
async function writeChanges<T extends EntityType>(type: T, id: Id, next: Partial<EntityMap[T]>, opened: EntityMap[T]): Promise<EntityMap[T]> {
  const stored = await table(type).get(id);
  if (!stored) throw new Error(`找不到 ${type}`);
  const keys = (Object.keys(next) as (keyof EntityMap[T])[]).filter((k) => !same(next[k], opened[k]));
  if (!keys.length) return stored;
  if (keys.some((k) => !same(stored[k], opened[k]) && !same(stored[k], next[k]))) {
    const now = Date.now();
    await db.conflictCopy.put({
      ...revOf(stored), id: `cc-${type}-${id}-${stored.updatedAt}-${stored.deviceId}`, createdAt: now, updatedAt: now, deletedAt: null,
      entityType: type, entityId: id, snapshot: stored, replacedAt: now,
    });
  }
  const patch = Object.fromEntries(keys.map((k) => [k, next[k]])) as Partial<EntityMap[T]>;
  // 打開後才被另一台刪除：和同步的規則一樣，較晚的修改會讓它回來
  const back = stored.deletedAt && !opened.deletedAt ? { deletedAt: null, ...(type === 'person' && { mergedInto: null }) } : {};
  if (stored.deletedAt && type === 'record' && !opened.deletedAt) await reviveTasks(id, stored.deletedAt);
  return write(type, id, { ...patch, ...back } as Partial<EntityMap[T]>);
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
  return db.transaction('rw', [db.person, db.record, table(type), db.task, db.photo, db.meta], async () => {
    const at = (await table(type).get(id))?.deletedAt;
    if (!at) return;
    await write(type, id, type === 'person' ? { deletedAt: null, mergedInto: null } : { deletedAt: null });
    if (type === 'record') await reviveTasks(id, at);
    await keepUsedPhotos();
  });
}

export type PersonForm = Pick<Fields<'person'>, 'name' | 'alias' | 'title' | 'department' | 'clue' | 'tags' | 'extension' | 'mobile' | 'email'>;
export interface PersonInput {
  id?: Id;
  /** 打開表單時的內容；只寫入和它不同的欄位。 */
  opened?: Person;
  fields: Partial<PersonForm>;
  /** 不提供代表不變，null 代表移除。 */
  avatar?: PhotoBlobs | null;
  /** 只用於新增；收到新人物的 id，回傳要一起建立的關係。 */
  relation?(selfId: Id): Fields<'relation'>;
  /** 只用於新增；認識時聊到的內容和待辦，和人物一起存成第一筆對話。 */
  talk?(selfId: Id): Pick<RecordInput, 'content' | 'tasks'> | undefined;
}

export function savePerson(input: PersonInput): Promise<Id> {
  return db.transaction('rw', [db.person, db.relation, db.record, db.task, db.photo, db.blobs, db.conflictCopy, db.meta], async () => {
    const id = input.id ?? crypto.randomUUID();
    const old = input.id ? await db.person.get(input.id) : undefined;
    const fields: Fields<'person'> = {
      name: '', alias: '', title: '', department: '', clue: '', tags: [], extension: '', mobile: '', email: '',
      avatarPhotoId: null, isMe: false, mergedInto: null,
      ...old,
      ...input.fields,
    };
    if (input.avatar !== undefined) {
      const shown = fields.avatarPhotoId;
      // 合併過的兩個人可能共用同一張，另一個人還在用就不能刪
      if (shown && !(await db.person.filter((p) => p.id !== id && !p.deletedAt && p.avatarPhotoId === shown).count())) await write('photo', shown, { deletedAt: Date.now() });
      fields.avatarPhotoId = input.avatar ? await insertPhoto(id, input.avatar) : null;
    }
    if (!fields.isMe && ![fields.name, fields.alias, fields.clue].some((s) => s.trim()) && !fields.avatarPhotoId) {
      throw new RangeError('姓名、簡稱、線索、照片至少要有一項');
    }
    if (old) {
      const next = { ...input.fields, ...(input.avatar !== undefined && { avatarPhotoId: fields.avatarPhotoId }) };
      await writeChanges('person', id, next, input.opened ?? old);
      await keepUsedPhotos();
    }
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
  return db.transaction('rw', [db.person, db.relation, db.record, db.task, db.photo, db.conflictCopy, db.meta], async () => {
    const copy = await db.conflictCopy.get(copyId);
    if (!copy?.snapshot || copy.deletedAt) return;
    const { id: _, createdAt: _c, updatedAt: _u, deviceId: _d, ...old } = copy.snapshot as Base;
    const at = (await table(copy.entityType).get(copy.entityId))?.deletedAt;
    await write(copy.entityType, copy.entityId, old);
    if (at && !old.deletedAt && copy.entityType === 'record') await reviveTasks(copy.entityId, at);
    await keepUsedPhotos();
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
  repeat?: Repeat | null;
}
export interface RecordInput {
  id?: Id;
  occurredAt: number;
  personIds: Id[];
  content: string;
  tasks: TaskInput[];
  photos: { id?: Id; blobs?: PhotoBlobs }[];
}
/** 打開修改畫面時的內容，存檔時用來分辨哪些是這次改的。 */
export interface OpenedRecord {
  input: RecordInput;
  record: RecordEntity;
  tasks: Task[];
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

/** 重複待辦的下一次。id 由原本那筆和日期組成，兩台裝置才會排出同一筆。 */
const seriesOf = (id: Id) => `${id.split('@')[0]}@`;
const following = ({ personId, direction, content, repeat }: Task, dueDate: string): Fields<'task'> =>
  ({ recordId: null, personId, direction, content, dueDate, doneAt: null, repeat, nudgedAt: null });

/** 打勾或取消。重複的待辦打勾後排下一次；取消時，收回還沒動過的下一次。 */
export function setDone(id: Id, done: boolean): Promise<void> {
  return db.transaction('rw', db.task, db.meta, async () => {
    const t = await db.task.get(id);
    if (!t || !!t.doneAt === done) return;
    await write('task', id, { doneAt: done ? Date.now() : null });
    if (!t.repeat || !t.dueDate) return;
    const later = (await db.task.where('id').startsWith(seriesOf(id)).toArray()).filter((x) => !x.deletedAt && x.dueDate && x.dueDate > t.dueDate!);
    if (!done) {
      const [next] = later;
      const untouched = (Object.entries(following(t, next?.dueDate ?? '')) as [keyof Task, unknown][]).every(([k, v]) => same(next?.[k], v));
      if (later.length === 1 && untouched) await write('task', next.id, { deletedAt: Date.now() });
      return;
    }
    if (later.some((x) => !x.doneAt)) return;
    const fields = following(t, nextDue(t.dueDate, t.repeat, today()));
    const nextId = seriesOf(id) + fields.dueDate;
    const old = await db.task.get(nextId);
    if (!old) await insert('task', fields, nextId);
    else if (old.deletedAt) await write('task', nextId, { ...fields, deletedAt: null });
  });
}

export function markNudged(ids: Id[]): Promise<void> {
  return db.transaction('rw', db.task, db.meta, async () => {
    for (const id of ids) await write('task', id, { nudgedAt: Date.now() });
  });
}

export async function saveRecord(input: RecordInput & { opened?: OpenedRecord }): Promise<RecordEntity> {
  const { opened } = input;
  const content = input.content.trim();
  if (!input.personIds.length) throw new RangeError('沒有選擇人物');
  if (!content && !input.tasks.length && !input.photos.length) throw new RangeError('內容、交辦、相片至少要有一項');

  return db.transaction('rw', [db.person, db.record, db.task, db.photo, db.blobs, db.conflictCopy, db.meta], async () => {
    const id = input.id ?? crypto.randomUUID();
    const deletedAt = Date.now();
    const stored = input.id ? await db.record.get(input.id) : undefined;
    if (input.id && !stored) throw new Error('找不到 record');

    // 打開後另一台加的相片、待辦不在表單裡，不能當成使用者移除了
    const shownPhotos = opened?.input.photos.flatMap((p) => p.id ?? []) ?? stored?.photoIds ?? [];
    const kept = input.photos.flatMap((p) => p.id ?? []);
    const gone = shownPhotos.filter((p) => !kept.includes(p));
    const photoIds = [...new Set([...kept, ...(stored?.photoIds ?? [])])].filter((p) => !gone.includes(p));
    for (const p of input.photos) if (!p.id && p.blobs) photoIds.push(await insertPhoto(id, p.blobs));
    for (const p of gone) if (!(await db.photo.get(p))?.deletedAt) await write('photo', p, { deletedAt });

    const old = new Map((opened?.tasks ?? (await db.task.where('recordId').equals(id).toArray())).map((t) => [t.id, t]));
    const listed = new Set<Id>();
    for (const { id: taskId, ...f } of input.tasks) {
      const was = taskId ? old.get(taskId) : undefined;
      if (!was) await insert('task', { ...f, recordId: id, doneAt: null });
      else {
        listed.add(was.id);
        const before = opened?.input.tasks.find((t) => t.id === was.id);
        await writeChanges('task', was.id, f, { ...was, ...before });
      }
    }
    for (const t of old.values()) if (!listed.has(t.id) && !(await db.task.get(t.id))?.deletedAt) await write('task', t.id, { deletedAt });

    const fields = { occurredAt: input.occurredAt, personIds: [...new Set(input.personIds)], content };
    if (!stored) return insert('record', { ...fields, photoIds }, id);
    // 相片已經合併好，直接和現在存的比，不會誤判成兩邊都改
    const base: RecordEntity = opened ? { ...opened.record, personIds: opened.input.personIds, photoIds: stored.photoIds } : stored;
    const saved = await writeChanges('record', id, { ...fields, photoIds }, base);
    await keepUsedPhotos();
    return saved;
  });
}
