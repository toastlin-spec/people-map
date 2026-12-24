import { addDays, daysBetween, formatDay, weekday } from './dates';
import { ownName, resolveId } from './names';
import { sortTasks } from './tasks';
import type { Id, Person, RecordEntity, Task } from './types';

type People = ReadonlyMap<Id, Person>;
interface Source {
  records: RecordEntity[];
  tasks: Task[];
  people: People;
}
export interface Week {
  /** 週一到週日。 */
  from: string;
  to: string;
  /** 逾期從這天算：今天，或那週的週日。 */
  asOf: string;
  /** 重複的事這週做了好幾次時只列一次。 */
  done: { task: Task; count: number }[];
  /** 這週日為止到期、還沒完成的，含逾期。 */
  open: Task[];
  next: Task[];
  late: number;
  /** 還沒完成，但沒有期限，所以不在上面。 */
  noDue: number;
  people: { id: Id; count: number }[];
}

export const mondayOf = (day: string): string => addDays(day, -((weekday(day) + 6) % 7));

/** 當地那天零點。 */
export function startOf(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}
const alive = (id: Id, people: People): Person | undefined => {
  const p = people.get(resolveId(id, people));
  return p && !p.deletedAt ? p : undefined;
};

/** 以前的週，待辦以那週結束時的情況為準。 */
export function reviewWeek(from: string, { records, tasks, people }: Source, today: string): Week {
  const to = addDays(from, 6);
  const nextTo = addDays(to, 7);
  const start = startOf(from);
  const end = startOf(addDays(to, 1));
  const asOf = today < to ? today : to;

  const done = new Map<string, Week['done'][number]>();
  const open: Task[] = [];
  for (const t of [...tasks].sort((a, b) => (a.doneAt ?? 0) - (b.doneAt ?? 0))) {
    if (t.deletedAt) continue;
    if (t.doneAt && t.doneAt < end) {
      if (t.doneAt < start) continue;
      const key = [t.content, t.direction, resolveId(t.personId, people)].join('\n');
      done.set(key, { task: t, count: (done.get(key)?.count ?? 0) + 1 });
    } else if (t.createdAt < end) open.push(t);
  }

  const talks = new Map<Id, { count: number; last: number }>();
  for (const r of records) {
    if (r.deletedAt || r.occurredAt < start || r.occurredAt >= end) continue;
    for (const id of new Set(r.personIds.map((p) => resolveId(p, people)))) {
      const p = alive(id, people);
      if (!p || p.isMe) continue;
      const old = talks.get(id);
      talks.set(id, { count: (old?.count ?? 0) + 1, last: Math.max(old?.last ?? 0, r.occurredAt) });
    }
  }

  const due = sortTasks(open.filter((t) => t.dueDate && t.dueDate <= nextTo));
  const mine = due.filter((t) => t.dueDate! <= to);
  return {
    from, to, asOf,
    done: [...done.values()],
    open: mine,
    next: due.filter((t) => t.dueDate! > to),
    late: mine.filter((t) => t.dueDate! < asOf).length,
    noDue: open.filter((t) => !t.dueDate).length,
    people: [...talks].sort(([, a], [, b]) => b.count - a.count || b.last - a.last).map(([id, { count }]) => ({ id, count })),
  };
}

/** 「報價單（陳志明）」；內容已經寫了名字就不再加。 */
export function withPerson(t: Task, people: People): string {
  const p = alive(t.personId, people);
  if (!p || p.isMe || [p.name, p.alias].some((n) => n && t.content.includes(n))) return t.content;
  return `${t.content}（${ownName(p)}）`;
}

export const lateDays = (t: Task, { asOf }: Week): number => Math.max(0, daysBetween(t.dueDate!, asOf));

/** 要給別人看的，所以只有事情，不放聊天內容和聊過的人。沒有事情時是空字串。 */
export function weekReport(w: Week, people: People, today: string): string {
  const day = (t: Task) => formatDay(t.dueDate!, today);
  const parts: [string, string[]][] = [
    ['本週完成', w.done.map(({ task, count }) => withPerson(task, people) + (count > 1 ? `，${count} 次` : ''))],
    ['還沒完成', w.open.map((t) => `${withPerson(t, people)}，${lateDays(t, w) ? `逾期 ${lateDays(t, w)} 天` : day(t)}`)],
    ['下週到期', w.next.map((t) => `${withPerson(t, people)}，${day(t)}`)],
  ];
  const filled = parts.filter(([, list]) => list.length);
  if (!filled.length) return '';
  return [`週報 ${formatDay(w.from, today)}到 ${formatDay(w.to, today)}`, ...filled.map(([title, list]) => [title, ...list.map((l) => `- ${l}`)].join('\n'))].join('\n\n');
}
