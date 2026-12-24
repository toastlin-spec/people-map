import { useState } from 'react';
import type { TaskInput } from '../../data/repo';
import { formatDay } from '../../domain/dates';
import { sortFound, toTask, type Handled } from '../../domain/found';
import { displayName } from '../../domain/names';
import type { Todo } from '../../domain/parse/todos';
import { repeatText } from '../../domain/repeat';
import { directionText } from '../../domain/tasks';
import type { Id } from '../../domain/types';
import { useData } from '../data';
import type { Parse } from '../parser';
import { TaskDialog } from '../TaskDialog';
import { Icon } from './Icon';

export interface TodoState extends Handled {
  tasks: TaskInput[];
}
export interface Found {
  fresh: Todo[];
  left: Todo[];
  /** 自己加的，加上自動找到的；存檔就存這些。 */
  all: TaskInput[];
}

/** 打開時已經存好的內容，和那天的日期。裡面的事只提醒，不自動加入。 */
export interface Before {
  content: string;
  day: string;
}

export function find(parse: Parse | null, content: string, personIds: Id[], state: TodoState, before?: Before): Found {
  const old = parse && before ? parse(before.content, before.day).todos.map((t) => t.source) : [];
  const todos = parse?.(content, before?.day).todos ?? [];
  const { fresh, left } = sortFound(todos, state.tasks, { taken: state.taken, removed: [...(state.removed ?? []), ...old] });
  return { fresh, left, all: [...state.tasks, ...fresh.map((t) => toTask(t, personIds))] };
}

interface Props {
  content: string;
  personIds: Id[];
  state: TodoState;
  found: Found;
  onChange(s: TodoState): void;
  /** 還沒存檔的人要自己提供名稱。 */
  nameOf?(id: Id): string;
}

export function TodoSection({ content, personIds, state, found, onChange, nameOf }: Props) {
  const { people, today } = useData();
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const name = nameOf ?? ((id: Id) => displayName(id, people));
  const { tasks, taken = [], removed = [] } = state;
  const { fresh, left, all } = found;
  const auto = (i: number): Todo | undefined => fresh[i - tasks.length];

  const drop = (i: number) => {
    const t = auto(i);
    onChange(t ? { ...state, removed: [...removed, t.source] } : { ...state, tasks: tasks.filter((_, k) => k !== i) });
  };
  const edit = (i: number, to: TaskInput) => {
    const t = auto(i);
    onChange(t ? { ...state, tasks: [...tasks, to], taken: [...taken, t.source] } : { ...state, tasks: tasks.map((x, k) => (k === i ? to : x)) });
  };
  const first = content.trim();
  const blank: TaskInput = { personId: personIds.length === 1 ? personIds[0] : '', direction: 'byMe', content: !all.length && !left.length && first.length <= 60 ? first : '', dueDate: null };

  return (
    <section aria-label="待辦" className="todos">
      <h2 className="label">待辦</h2>
      <p className="muted small-text">內容裡要做的事會自動加進來，存好後就在「待辦」頁。</p>
      {all.map((t, i) => (
        <div key={t.id ?? auto(i)?.source ?? `own-${i}`} className="task-card">
          <button type="button" aria-label={`修改：${t.content}`} onClick={() => setEditing(i)}>
            <strong>{t.content}</strong>
            <span>{t.personId ? directionText(t, name(t.personId)) : '請選擇對象'}</span>
            {t.dueDate && <span className="due"><Icon name="cal" size={20} />{formatDay(t.dueDate, today)}前</span>}
            {t.dueDate && t.repeat && <span className="due"><Icon name="again" size={20} />{repeatText(t.repeat, t.dueDate)}</span>}
          </button>
          <button type="button" className="icon-btn" aria-label={`移除：${t.content}`} onClick={() => drop(i)}><Icon name="x" size={20} width={2.5} /></button>
        </div>
      ))}
      {!!left.length && (
        <button type="button" className="btn outline" onClick={() => onChange({ ...state, tasks: [...tasks, ...left.map((t) => toTask(t, personIds))], taken: [...taken, ...left.map((t) => t.source)] })}>
          <Icon name="plus" size={20} />內容裡還有 {left.length} 件事，加到待辦
        </button>
      )}
      <button type="button" className="btn plain" onClick={() => setEditing('new')}><Icon name="plus" size={20} />加待辦</button>
      {editing !== null && (
        <TaskDialog
          value={editing === 'new' ? blank : all[editing]}
          suggest={personIds}
          nameOf={name}
          onClose={() => setEditing(null)}
          onDone={(t) => { if (editing === 'new') onChange({ ...state, tasks: [...tasks, t] }); else edit(editing, t); setEditing(null); }}
          onDelete={editing === 'new' ? undefined : () => { drop(editing); setEditing(null); }}
        />
      )}
    </section>
  );
}
