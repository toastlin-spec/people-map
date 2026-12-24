import { formatDay, formatMoment, today as dayOf } from './dates';
import { displayName } from './names';
import { LABELS } from './relations';
import { repeatText } from './repeat';
import { directionText } from './tasks';
import type { EntityMap, EntityType, Id, Person, RecordEntity, Relation, Task } from './types';

export interface Difference {
  label: string;
  old: string;
  now: string;
}
type People = ReadonlyMap<Id, Person>;
type Rows = [string, string][];

function relationText(r: Relation, people: People): string {
  const [from, to] = [displayName(r.fromId, people), displayName(r.toId, people)];
  if (r.type === 'boss' || r.type === 'client') return `${from}是${to}的${LABELS[r.type][0]}`;
  return `${from}和${to}：${r.type === 'custom' ? r.customLabel : LABELS[r.type][0]}`;
}

function rowsOf(type: EntityType, e: unknown, people: People, today: string): Rows {
  if (type === 'person') {
    const p = e as Person;
    return [['姓名', p.name], ['簡稱', p.alias], ['職務', p.title], ['部門', p.department], ['線索', p.clue], ['標籤', p.tags.join('、')], ['分機', p.extension], ['手機', p.mobile], ['Email', p.email],
      ['合併到', p.mergedInto ? displayName(p.mergedInto, people) : '']];
  }
  if (type === 'record') {
    const r = e as RecordEntity;
    return [['時間', formatMoment(r.occurredAt, today)], ['和誰', r.personIds.map((p) => displayName(p, people)).join('、')], ['內容', r.content], ['相片', r.photoIds.length ? `${r.photoIds.length} 張` : '']];
  }
  if (type === 'task') {
    const t = e as Task;
    return [['內容', t.content], ['方向', directionText(t, displayName(t.personId, people))], ['期限', t.dueDate ? formatDay(t.dueDate, today) : ''], ['重複', t.repeat && t.dueDate ? repeatText(t.repeat, t.dueDate) : ''],
      ['完成', t.doneAt ? '已完成' : ''], ['催過', t.nudgedAt ? formatDay(dayOf(new Date(t.nudgedAt)), today) : '']];
  }
  return type === 'relation' ? [['關係', relationText(e as Relation, people)]] : [];
}

/** 舊版和現在不一樣的地方，寫成看得懂的文字。 */
export function differences<T extends EntityType>(type: T, old: EntityMap[T], now: EntityMap[T], people: People, today: string): Difference[] {
  const rows = (e: EntityMap[T]): Rows => [...rowsOf(type, e, people, today), ['狀態', e.deletedAt ? '已刪除' : '']];
  const after = rows(now);
  return rows(old).map(([label, value], i) => ({ label, old: value, now: after[i][1] })).filter((d) => d.old !== d.now);
}
