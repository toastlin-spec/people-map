import { useDeferredValue, useMemo, useState } from 'react';
import { formatMoment } from '../domain/dates';
import { displayName, resolveId } from '../domain/names';
import { search } from '../domain/search';
import type { Person } from '../domain/types';
import { useData } from './data';
import { PersonRow } from './parts/PersonRow';

const MAX = 50;
/** 看完人物卡再回來時，搜尋的字還在。 */
let remembered = '';

function People({ title, list }: { title: string; list: Person[] }) {
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      <ul className="rows">{list.map((p) => <li key={p.id}><a className="person-row" href={`#person-${p.id}`}><PersonRow person={p} /></a></li>)}</ul>
    </section>
  );
}

export function SearchScreen() {
  const { people, alive, records, tasks, today } = useData();
  const [query, setQuery] = useState(remembered);
  const q = useDeferredValue(query);
  const found = useMemo(() => search(q, { people: [...people.values()], records, tasks }), [q, people, records, tasks]);
  const byId = useMemo(() => new Map(records.map((r) => [r.id, r])), [records]);
  const hits = new Set(found.people);
  return (
    <div className="page search">
      <header className="page-head"><h1>搜尋</h1></header>
      <input type="search" aria-label="搜尋" placeholder="姓名、部門、線索、聊過的內容" value={query} onChange={(e) => {
        remembered = e.target.value;
        setQuery(remembered);
      }} />
      {!q.trim() && (alive.length ? <People title="最近往來" list={alive.slice(0, 10)} /> : <p className="empty">還沒有資料可以搜尋</p>)}
      {q.trim() && !hits.size && !found.records.length && <p className="empty">找不到「{q.trim()}」</p>}
      {!!hits.size && <People title="人物" list={alive.filter((p) => hits.has(p.id)).slice(0, MAX)} />}
      {!!found.records.length && (
        <section aria-label="記錄">
          <h2>記錄</h2>
          <ul className="rows">
            {found.records.slice(0, MAX).map((id) => {
              const r = byId.get(id)!;
              const names = [...new Set(r.personIds.map((p) => resolveId(p, people)))].map((p) => displayName(p, people));
              return (
                <li key={id}>
                  <a className="entry" href={`#record-${id}`}>
                    <strong>{formatMoment(r.occurredAt, today)}</strong>
                    {r.content && <span>{r.content}</span>}
                    <span className="muted">{names.join('、')}</span>
                  </a>
                </li>
              );
            })}
          </ul>
          {found.records.length > MAX && <p className="muted">還有 {found.records.length - MAX} 筆，多輸入幾個字可以縮小範圍</p>}
        </section>
      )}
    </div>
  );
}
