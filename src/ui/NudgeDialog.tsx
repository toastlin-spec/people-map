import { useState } from 'react';
import { markNudged } from '../data/repo';
import { formatDay } from '../domain/dates';
import { displayName, resolveId } from '../domain/names';
import { callName, nudgeText } from '../domain/nudge';
import { overdueDays, sortTasks } from '../domain/tasks';
import type { Id, Task } from '../domain/types';
import { useData } from './data';
import { Dialog } from './parts/Dialog';
import { Icon } from './parts/Icon';

/** 寫好詢問進度的訊息，由使用者選 App 送出。App 不會自己傳。 */
export function NudgeDialog({ task, onClose }: { task: Task; onClose(): void }) {
  const { people, tasks, today } = useData();
  const who = resolveId(task.personId, people);
  const list = sortTasks(tasks.filter((t) => !t.deletedAt && !t.doneAt && t.direction === 'byMe' && resolveId(t.personId, people) === who));
  const [chosen, setChosen] = useState<ReadonlySet<Id>>(() => new Set(list.filter((t) => t.id === task.id || overdueDays(t, today)).map((t) => t.id)));
  const [written, setWritten] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const picked = list.filter((t) => chosen.has(t.id));
  const suggested = nudgeText(callName(people.get(who)!), picked, today);
  const text = written ?? suggested;
  const canShare = typeof navigator.share === 'function';
  const ready = !!picked.length && !!text.trim();
  const toggle = (id: Id) => setChosen((s) => {
    const next = new Set(s);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const nudged = () => markNudged(picked.map((t) => t.id));

  const share = async () => {
    setError('');
    try {
      await navigator.share({ text });
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') setError('沒辦法開啟分享，請改用「複製文字」');
      return;
    }
    await nudged();
    onClose();
  };
  const copy = async () => {
    setError('');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setError('沒辦法自動複製，請長按上面的訊息自己複製');
      return;
    }
    await nudged();
    setCopied(true);
  };

  return (
    <Dialog title={`催一下${displayName(who, people)}`} onClose={onClose}>
      <div>
        {list.map((t) => {
          const late = overdueDays(t, today);
          return (
            <label key={t.id} className="radio pick-nudge">
              <input type="checkbox" checked={chosen.has(t.id)} onChange={() => toggle(t.id)} />
              <span><strong>{t.content}</strong> <span className={late ? 'late' : 'muted'}>{late ? `逾期 ${late} 天` : t.dueDate ? formatDay(t.dueDate, today) : '沒有期限'}</span></span>
            </label>
          );
        })}
      </div>
      <label className="field">
        <span>訊息（可以修改）</span>
        <textarea rows={6} value={text} onChange={(e) => { setWritten(e.target.value); setCopied(false); }} />
      </label>
      {written !== null && written !== suggested && !!suggested && <button className="btn plain" onClick={() => { setWritten(null); setCopied(false); }}>依勾選重寫</button>}
      {error && <p role="alert" className="error">{error}</p>}
      {copied && <p role="status">已複製，到 LINE 或郵件貼上就能傳送</p>}
      {canShare && <button className="btn dark" disabled={!ready} onClick={() => void share()}><Icon name="send" size={22} />傳送</button>}
      <button className={`btn ${canShare ? 'outline' : 'dark'}`} disabled={!ready} onClick={() => void copy()}><Icon name="copy" size={22} />複製文字</button>
      <button className="btn plain" onClick={onClose}>{copied ? '關閉' : '取消'}</button>
    </Dialog>
  );
}
