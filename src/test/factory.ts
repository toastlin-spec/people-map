import type { Direction, Fields, Person, RecordEntity, Relation, RelationType, Task } from '../domain/types';

export const personFields = (p: Partial<Fields<'person'>> = {}): Fields<'person'> => ({
  name: '', alias: '', title: '', department: '', clue: '', tags: [], extension: '', mobile: '', email: '',
  avatarPhotoId: null, isMe: false, mergedInto: null, ...p,
});

const base = (id: string, createdAt = 1) => ({ id, createdAt, updatedAt: createdAt, deviceId: 'd1', deletedAt: null });

export const person = (id: string, p: Partial<Person> = {}): Person => ({ ...base(id), ...personFields(), ...p });
export const me = () => person('me', { isMe: true });
export const relation = (type: RelationType, fromId: string, toId: string, p: Partial<Relation> = {}): Relation => ({
  ...base(`${type}:${fromId}:${toId}`), fromId, toId, type, customLabel: '', ...p,
});
export const record = (id: string, personIds: string[], content: string, p: Partial<RecordEntity> = {}): RecordEntity => ({
  ...base(id), occurredAt: 1, personIds, content, photoIds: [], ...p,
});
export const task = (id: string, content: string, dueDate: string | null, direction: Direction = 'byMe', p: Partial<Task> = {}): Task => ({
  ...base(id), recordId: null, personId: 'ming', direction, content, dueDate, doneAt: null, ...p,
});
export const byId = (...people: Person[]) => new Map(people.map((p) => [p.id, p]));
