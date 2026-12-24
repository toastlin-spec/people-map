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

/** 圖示上的數字：今天到期和逾期、還沒完成的，兩個方向都算。 */
export function dueCount(tasks: Task[], todayStr: string): { today: number; late: number } {
  const due = tasks.filter((t) => !t.doneAt && !t.deletedAt && t.dueDate && t.dueDate <= todayStr);
  const late = due.filter((t) => t.dueDate! < todayStr).length;
  return { today: due.length - late, late };
}

/** 每個人未完成的交辦數，兩個方向都算。 */
export function openCounts(tasks: Task[], people: ReadonlyMap<Id, Person>): Map<Id, number> {
  const out = new Map<Id, number>();
  for (const t of tasks) {
    if (t.doneAt || t.deletedAt) continue;
    const id = resolveId(t.personId, people);
    out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}

export const directionText = (task: Pick<Task, 'direction'>, name: string): string =>
  task.direction === 'byMe' ? `我交辦給${name}` : `我要做，和${name}有關`;

export function calendarUrl(task: Task, personName: string): string {
  const compact = (d: string) => d.replaceAll('-', '');
  const q = new URLSearchParams({ action: 'TEMPLATE', text: task.content, details: directionText(task, personName) });
  return `https://calendar.google.com/calendar/render?${q}&dates=${compact(task.dueDate!)}/${compact(addDays(task.dueDate!, 1))}`;
}
