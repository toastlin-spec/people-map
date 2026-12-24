import type { Repeat } from './repeat';

export type Id = string;

export interface Base {
  id: Id;
  createdAt: number;
  updatedAt: number;
  /** 最後修改的裝置。 */
  deviceId: Id;
  deletedAt: number | null;
}

export interface Person extends Base {
  name: string;
  alias: string;
  title: string;
  department: string;
  clue: string;
  tags: string[];
  extension: string;
  mobile: string;
  email: string;
  avatarPhotoId: Id | null;
  isMe: boolean;
  mergedInto: Id | null;
}

/** boss：from 是 to 的上司。client：from 是 to 的客戶。其餘不分方向。 */
export type RelationType = 'boss' | 'colleague' | 'client' | 'friend' | 'family' | 'custom';

export interface Relation extends Base {
  fromId: Id;
  toId: Id;
  type: RelationType;
  customLabel: string;
}

export interface RecordEntity extends Base {
  occurredAt: number;
  personIds: Id[];
  content: string;
  photoIds: Id[];
}

export type Direction = 'byMe' | 'toMe';

export interface Task extends Base {
  recordId: Id | null;
  personId: Id;
  direction: Direction;
  content: string;
  /** 當地日期 YYYY-MM-DD。 */
  dueDate: string | null;
  doneAt: number | null;
  /** 以期限那天為準。以前的待辦沒有這兩欄。 */
  repeat?: Repeat | null;
  /** 上次催的時間。 */
  nudgedAt?: number | null;
}

export interface Photo extends Base {
  width: number;
  height: number;
  ownerId: Id;
}

/** 手動移動後的位置，id 就是人物的 id。原點是「我」，上下拉長前的座標。 */
export interface Place extends Base {
  x: number;
  y: number;
}

export interface ConflictCopy extends Base {
  entityType: EntityType;
  entityId: Id;
  snapshot: unknown;
  replacedAt: number;
}

export interface EntityMap {
  person: Person;
  relation: Relation;
  record: RecordEntity;
  task: Task;
  photo: Photo;
  place: Place;
  conflictCopy: ConflictCopy;
}
export type EntityType = keyof EntityMap;
export type Fields<T extends EntityType> = Omit<EntityMap[T], keyof Base>;

export interface PhotoBlobs {
  full: Blob;
  thumb: Blob;
  width: number;
  height: number;
}

/** 「我」使用固定 id，兩台裝置才不會各建一個。 */
export const ME = 'me';
