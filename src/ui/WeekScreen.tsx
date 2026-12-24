import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { addDays, formatDay, today as dayOf, weekday } from '../domain/dates';
import { displayName } from '../domain/names';
import { lateDays, mondayOf, reviewWeek, weekReport, withPerson } from '../domain/week';
import { useData } from './data';
import { Icon } from './parts/Icon';
import { seeWeek } from './parts/WeekBanner';
import { go } from './route';

const weekName = (day: string) => `週${'日一二三四五六'[weekday(day)]}`;

function Part({ title, rows }: { title: string; rows: { key: string; text: ReactNode; note: string; late?: boolean }[] }) {
  if (!rows.length) return null;
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      <ul>{rows.map((r) => <li key={r.key}><span>{r.text}</span><span className={r.late ? 'late' : 'muted'}>{r.note}</span></li>)}</ul>
    </section>
  );
}

export function WeekScreen() {
  const { records, tasks, people, today } = useData();
  const current = mondayOf(today);
  const [from, setFrom] = useState(current);
  const [result, setResult] = useState<'copied' | 'failed' | null>(null);
  useEffect(() => seeWeek(today), [today]);

  const w = useMemo(() => reviewWeek(from, { records, tasks, people }, today), [from, records, tasks, people, today]);
  const first = useMemo(() => {
    const times = [...records.filter((r) => !r.deletedAt).map((r) => r.occurredAt), ...tasks.filter((t) => !t.deletedAt).map((t) => t.doneAt ?? t.createdAt)];
    return times.length ? mondayOf(dayOf(new Date(times.reduce((a, b) => Math.min(a, b))))) : current;
  }, [records, tasks, current]);
  const report = weekReport(w, people, today);
  const move = (days: number) => { setFrom(addDays(from, days)); setResult(null); };
  const empty = !report && !w.people.length;

  return (
    <div className="page week">
      <header className="page-head">
        <button className="icon-btn" aria-label="返回" onClick={() => (history.length > 1 ? history.back() : go('#tasks'))}><Icon name="back" /></button>
        <h1>每週回顧</h1>
      </header>
      <div className="week-nav">
        <button className="icon-btn" aria-label="上一週" disabled={from <= first} onClick={() => move(-7)}><Icon name="back" /></button>
        <strong>{formatDay(w.from, today)}到 {formatDay(w.to, today)}</strong>
        <button className="icon-btn" aria-label="下一週" disabled={from >= current} onClick={() => move(7)}><Icon name="next" /></button>
      </div>
      <dl className="stats">
        <div><dt>聊過的人</dt><dd>{w.people.length}</dd></div>
        <div><dt>完成</dt><dd>{w.done.reduce((n, d) => n + d.count, 0)}</dd></div>
        <div><dt>逾期</dt><dd>{w.late}</dd></div>
      </dl>
      {empty && <p className="empty">這週沒有記錄</p>}
      <Part title="完成的事" rows={w.done.map(({ task: t, count }) => ({ key: t.id, text: withPerson(t, people), note: count > 1 ? `${count} 次` : weekName(dayOf(new Date(t.doneAt!))) }))} />
      <Part title="還沒完成" rows={w.open.map((t) => {
        const late = lateDays(t, w);
        return { key: t.id, text: withPerson(t, people), late: late > 0, note: late ? `逾期 ${late} 天` : t.dueDate === today ? '今天' : weekName(t.dueDate!) };
      })} />
      <Part title="下週到期" rows={w.next.map((t) => ({ key: t.id, text: withPerson(t, people), note: weekName(t.dueDate!) }))} />
      <Part title="聊過的人" rows={w.people.map(({ id, count }) => ({ key: id, text: <a href={`#person-${id}`}>{displayName(id, people)}</a>, note: `${count} 次` }))} />
      {!!w.noDue && <p className="muted">另外有 {w.noDue} 件沒有期限的事，在「待辦」頁。</p>}
      {report && (
        <button className="btn dark wide" onClick={() => void navigator.clipboard.writeText(report).then(() => setResult('copied'), () => setResult('failed'))}><Icon name="copy" size={22} />複製成週報</button>
      )}
      {result === 'copied' && <p role="status">已複製，不含聊天內容和聊過的人</p>}
      {result === 'failed' && (
        <label className="field">
          <span>週報文字</span>
          <textarea rows={10} readOnly value={report} onFocus={(e) => e.target.select()} />
          <span role="status">沒辦法自動複製，請長按文字自己複製</span>
        </label>
      )}
    </div>
  );
}
