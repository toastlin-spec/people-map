import { today as dayOf } from './dates';
import type { Todo } from './parse/todos';
import { catchUp, type Repeat } from './repeat';
import type { Direction, Id } from './types';

/** 使用者對自動找到的事做過的處理，以原文記住。 */
export interface Handled {
  /** 改過，已經變成一般的待辦。 */
  taken?: string[];
  /** 移除了，可以再加回來。 */
  removed?: string[];
}

// 處理過之後那一句可能還會繼續寫，所以開頭相同就算同一件
const has = (list: string[] | undefined, source: string) => !!list?.some((s) => s.startsWith(source) || source.startsWith(s));

/** fresh 會自動加入；left 是移除過、還可以加回來的。 */
export function sortFound(todos: Todo[], tasks: { content: string; direction: Direction }[], { taken, removed }: Handled): { fresh: Todo[]; left: Todo[] } {
  const open = todos.filter((t) => !has(taken, t.source) && !tasks.some((x) => x.content === t.content && x.direction === t.direction));
  return { fresh: open.filter((t) => !has(removed, t.source)), left: open.filter((t) => has(removed, t.source)) };
}

/** 沒說名字就算對話的第一個人；讀音相同分不清楚時留空，讓使用者選。 */
export function toTask({ candidates, direction, content, dueDate, repeat }: Todo, personIds: Id[], today = dayOf()): { personId: Id; direction: Direction; content: string; dueDate: string | null; repeat?: Repeat } {
  const here = candidates.filter((c) => personIds.includes(c));
  const personId = !candidates.length ? personIds[0] : candidates.length === 1 ? candidates[0] : here.length === 1 ? here[0] : '';
  return { personId: personId ?? '', direction, content, dueDate: dueDate && repeat ? catchUp(dueDate, repeat, today) : dueDate, repeat };
}
