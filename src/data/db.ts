import Dexie, { type Table } from 'dexie';
import type { ConflictCopy, Id, Person, Photo, Place, RecordEntity, Relation, Task } from '../domain/types';

export interface BlobRow {
  id: Id;
  full: Blob;
  thumb: Blob;
}
/** 上次同步時雲端已有的版本。 */
export interface BaseRow {
  key: string;
  updatedAt: number;
  deviceId: Id;
}
export interface MetaRow {
  key: string;
  value: unknown;
}

export class PeopleMapDb extends Dexie {
  person!: Table<Person, Id>;
  relation!: Table<Relation, Id>;
  record!: Table<RecordEntity, Id>;
  task!: Table<Task, Id>;
  photo!: Table<Photo, Id>;
  place!: Table<Place, Id>;
  conflictCopy!: Table<ConflictCopy, Id>;
  blobs!: Table<BlobRow, Id>;
  base!: Table<BaseRow, string>;
  meta!: Table<MetaRow, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      person: 'id',
      relation: 'id',
      record: 'id',
      task: 'id, recordId',
      photo: 'id, ownerId',
      conflictCopy: 'id',
      blobs: 'id',
      base: 'key',
      meta: 'key',
    });
    this.version(2).stores({ place: 'id' });
  }
}

export let db = new PeopleMapDb('people-map');

/** 改用另一個資料庫；db 會一併換掉。 */
export function openDb(name: string): void {
  db.close();
  db = new PeopleMapDb(name);
}
