import { useEffect, useMemo, useState } from 'react';
import { prefs, setPref, todosSince } from '../data/prefs';
import { addTasks, type TaskInput } from '../data/repo';
import { formatDay, today as dayOf } from '../domain/dates';
import { sortFound, toTask } from '../domain/found';
import { displayName, resolveId } from '../domain/names';
import { repeatText } from '../domain/repeat';
import { directionText, sortTasks } from '../domain/tasks';
import type { Direction, Id } from '../domain/types';
import { useData } from './data';
import { Dialog } from './parts/Dialog';
import { Icon } from './parts/Icon';
import { TaskRow } from './parts/TaskRow';
import { useParser } from './parser';

type Tab = 'all' | Direction;
const TABS: [Tab, string][] = [['all', '全部'], ['byMe', '我交辦的'], ['toMe', '我要做的']];
const EMPTY: Record<Tab, string> = { all: '沒有還沒完成的事。寫對話時提到的事，會自動加到這裡', byMe: '沒有還在等的事', toMe: '沒有要做的事' };

export function TasksScreen() {
  const { tasks, people } = useData();
  const [tab, setTab] = useState<Tab>('all');
  const of = (d: Tab) => tasks.filter((t) => !t.deletedAt && (d === 'all' || t.direction === d));
  const open = sortTasks(of(tab).filter((t) => !t.doneAt));
  const done = of(tab).filter((t) => t.doneAt).sort((a, b) => b.doneAt! - a.doneAt!);
  const rows = (list: typeof open) => list.map((t) => {
    const name = displayName(t.personId, people);
    return <TaskRow key={t.id} task={t} note={tab === 'all' ? directionText(t, name) : name} />;
  });
  return (
    <div className="page tasks">
      <header className="page-head"><h1>待辦</h1><a className="btn plain" href="#week">每週回顧</a></header>
      <OldTodos />
      <div className="tabs">
        {TABS.map(([d, label]) => (
          <button key={d} aria-pressed={d === tab} onClick={() => setTab(d)}>{label} {of(d).filter((t) => !t.doneAt).length}</button>
        ))}
      </div>
      {open.length ? <ul aria-label="未完成">{rows(open)}</ul> : <p className="empty">{EMPTY[tab]}</p>}
      {!!done.length && (
        <details>
          <summary>已完成 {done.length}</summary>
          <ul aria-label="已完成">{rows(done)}</ul>
        </details>
      )}
    </div>
  );
}

type Old = TaskInput & { recordId: Id };
/** 太久以前的多半已經過去，也避免資料多時卡住。 */
const RECENT_DAYS = 90;
const RECENT_COUNT = 300;

/** 自動加入待辦之前就寫好的對話：找出裡面的事，讓使用者一次勾選。 */
function OldTodos() {
  const { records, tasks, people, today } = useData();
  const { parse } = useParser();
  const [hidden, setHidden] = useState(prefs.oldTodosSeen);
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true));
    return () => clearTimeout(timer);
  }, []);
  const found = useMemo((): Old[] => {
    if (hidden || !ready || !parse) return [];
    const since = Date.now() - RECENT_DAYS * 86_400_000;
    const old = records.filter((r) => !r.deletedAt && r.createdAt < todosSince && r.occurredAt >= since && r.content);
    return old.sort((a, b) => b.occurredAt - a.occurredAt).slice(0, RECENT_COUNT).flatMap((r) => {
      const ids = r.personIds.map((p) => resolveId(p, people));
      const own = tasks.filter((t) => t.recordId === r.id);
      return sortFound(parse(r.content, dayOf(new Date(r.occurredAt))).todos, own, {}).fresh
        .map((t) => ({ ...toTask(t, ids), recordId: r.id }))
        .map((t) => ({ ...t, personId: t.personId || ids[0] }));
    });
  }, [hidden, ready, parse, records, tasks, people]);
  const [off, setOff] = useState<ReadonlySet<number>>(new Set());
  if (hidden || !found.length) return null;

  const close = () => {
    void setPref('oldTodosSeen', true);
    setHidden(true);
  };
  const chosen = found.filter((_, i) => !off.has(i));
  return (
    <>
      <button className="btn outline" onClick={() => setOpen(true)}><Icon name="search" size={20} />從以前的對話找到 {found.length} 件事</button>
      {open && (
        <Dialog title="以前對話裡的事" onClose={() => setOpen(false)}>
          <p>勾選要加到待辦的事。之後寫的對話會自動加入。</p>
          <div className="picker">
            {found.map((t, i) => (
              <label key={i} className="radio pick-todo">
                <input type="checkbox" checked={!off.has(i)} onChange={() => setOff((s) => { const n = new Set(s); if (!n.delete(i)) n.add(i); return n; })} />
                <span><strong>{t.content}</strong><br />{directionText(t, displayName(t.personId, people))}{t.dueDate && `，${formatDay(t.dueDate, today)}前`}{t.dueDate && t.repeat && `，${repeatText(t.repeat, t.dueDate)}`}</span>
              </label>
            ))}
          </div>
          <button className="btn dark" disabled={!chosen.length} onClick={() => void addTasks(chosen).then(close)}>加入 {chosen.length} 件</button>
          <button className="btn plain" onClick={close}>都不用加</button>
        </Dialog>
      )}
    </>
  );
}
