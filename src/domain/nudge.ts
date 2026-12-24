import { formatDay } from './dates';
import type { Person, Task } from './types';

/** 訊息裡的稱呼。平常怎麼叫就怎麼寫，所以先用簡稱。 */
export const callName = (p: Person): string => p.alias || p.name;

function due(t: Task, today: string): string {
  if (!t.dueDate) return '';
  if (t.dueDate === today) return '，預計今天';
  return `，${t.dueDate < today ? '原訂' : '預計'} ${formatDay(t.dueDate, today)}`;
}

/** 詢問進度的訊息，使用者可以再修改。 */
export function nudgeText(name: string, tasks: Task[], today: string): string {
  if (!tasks.length) return '';
  if (tasks.length === 1) {
    const [t] = tasks;
    return `${name}您好，想跟您確認「${t.content}」${t.dueDate ? `${due(t, today)}完成` : ''}，請問目前進度如何？謝謝。`;
  }
  return [`${name}您好，想跟您確認這 ${tasks.length} 件事的進度：`, ...tasks.map((t, i) => `${i + 1}. ${t.content}${due(t, today)}`), '再麻煩您回覆，謝謝。'].join('\n');
}
