import { useState } from 'react';
import { displayName } from '../domain/names';
import { sortTasks } from '../domain/tasks';
import type { Direction } from '../domain/types';
import { useData } from './data';
import { TaskRow } from './parts/TaskRow';

const TABS: [Direction, string][] = [['byMe', '我交辦的'], ['toMe', '交辦給我的']];

export function TasksScreen() {
  const { tasks, people } = useData();
  const [tab, setTab] = useState<Direction>('byMe');
  const of = (d: Direction) => tasks.filter((t) => !t.deletedAt && t.direction === d);
  const open = sortTasks(of(tab).filter((t) => !t.doneAt));
  const done = of(tab).filter((t) => t.doneAt).sort((a, b) => b.doneAt! - a.doneAt!);
  return (
    <div className="page tasks">
      <header className="page-head"><h1>待辦</h1></header>
      <div className="tabs">
        {TABS.map(([d, label]) => (
          <button key={d} aria-pressed={d === tab} onClick={() => setTab(d)}>{label} {of(d).filter((t) => !t.doneAt).length}</button>
        ))}
      </div>
      {open.length ? (
        <ul aria-label="未完成">{open.map((t) => <TaskRow key={t.id} task={t} note={displayName(t.personId, people)} />)}</ul>
      ) : (
        <p className="empty">{tab === 'byMe' ? '沒有還在等的事' : '沒有要做的事'}</p>
      )}
      {!!done.length && (
        <details>
          <summary>已完成 {done.length}</summary>
          <ul aria-label="已完成">{done.map((t) => <TaskRow key={t.id} task={t} note={displayName(t.personId, people)} />)}</ul>
        </details>
      )}
    </div>
  );
}
