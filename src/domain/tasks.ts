import { addDays, daysBetween } from './dates';
import { resolveId } from './names';
import type { Id, Person, Task } from './types';

/** 期限早的在前，逾期自然排最前；沒有期限的放最後。 */
export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.createdAt - b.createdAt);
}

/** 0 代表未逾期。 */
export function overdueDays(task: Task, todayStr: string): number {
  return task.doneAt || !task.dueDate ? 0 : Math.max(0, daysBetween(task.dueDate, todayStr));
}

export function openCount(personId: Id, tasks: Task[], people: ReadonlyMap<Id, Person>): number {
  return tasks.filter((t) => !t.doneAt && !t.deletedAt && resolveId(t.personId, people) === personId).length;
}

export const directionText = (task: Pick<Task, 'direction'>, name: string): string =>
  task.direction === 'byMe' ? `我交辦給${name}` : `${name}交辦給我`;

export function calendarUrl(task: Task, personName: string): string {
  const compact = (d: string) => d.replaceAll('-', '');
  const q = new URLSearchParams({ action: 'TEMPLATE', text: task.content, details: directionText(task, personName) });
  return `https://calendar.google.com/calendar/render?${q}&dates=${compact(task.dueDate!)}/${compact(addDays(task.dueDate!, 1))}`;
}
