import { useMemo, useState } from 'react';
import { formatMoment } from '../domain/dates';
import { displayName, resolveId } from '../domain/names';
import { recordsOf } from '../domain/records';
import { relationsOf } from '../domain/relations';
import { sortTasks } from '../domain/tasks';
import type { Id, RecordEntity } from '../domain/types';
import { useData } from './data';
import { go } from './route';
import { Avatar, useDeptStyle } from './parts/Avatar';
import { Icon } from './parts/Icon';
import { PersonRow } from './parts/PersonRow';
import { PhotoThumb } from './parts/PhotoThumb';
import { TaskRow } from './parts/TaskRow';
import { MergeDialog } from './MergeDialog';
import { RelationsDialog } from './RelationsDialog';

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="section-head"><h2>{title}</h2>{action}</div>
      {children}
    </section>
  );
}

function Entry({ record, selfId }: { record: RecordEntity; selfId: Id }) {
  const { people, today } = useData();
  const others = [...new Set(record.personIds.map((p) => resolveId(p, people)))].filter((p) => p !== selfId);
  return (
    <li>
      <a href={`#record-${record.id}`} className="entry">
        <strong>{formatMoment(record.occurredAt, today)}</strong>
        {record.content && <span>{record.content}</span>}
        {!!others.length && <span className="muted">還有{others.map((p) => displayName(p, people)).join('、')}</span>}
      </a>
      {!!record.photoIds.length && <div className="thumbs">{record.photoIds.map((p) => <PhotoThumb key={p} id={p} />)}</div>}
    </li>
  );
}

export function PersonScreen({ id: rawId }: { id: Id }) {
  const { people } = useData();
  const id = resolveId(rawId, people);
  const p = people.get(id);
  if (!p || p.deletedAt) {
    return (
      <div className="page">
        <p>這個人已經刪除，或不存在。</p>
        <a className="btn outline" href="#map">回到地圖</a>
      </div>
    );
  }
  return <Card key={id} id={id} />;
}

function Card({ id }: { id: Id }) {
  const { people, relations, records, tasks, today } = useData();
  const p = people.get(id)!;
  const [editing, setEditing] = useState(false);
  const [merging, setMerging] = useState(false);
  const mine = useMemo(() => recordsOf(id, records, people), [id, records, people]);
  const open = useMemo(() => sortTasks(tasks.filter((t) => !t.deletedAt && !t.doneAt && resolveId(t.personId, people) === id)), [id, tasks, people]);
  const links = useMemo(() => relationsOf(id, relations, people), [id, relations, people]);
  const photos = mine.flatMap((r) => r.photoIds);
  const title = p.name || displayName(id, people);
  const sub = [p.name && p.alias, p.department + p.title].filter(Boolean).join('，');
  const last = mine[0];

  return (
    <article className="person" style={useDeptStyle(p)}>
      <header>
        <div className="person-top">
          <a href="#map" aria-label="回到地圖"><Icon name="back" />地圖</a>
          <a href={`#edit-${id}`}><Icon name="pen" size={20} />編輯</a>
        </div>
        <div className="person-id">
          <Avatar person={p} size={92} label="照片" />
          <div>
            <h1>{title}</h1>
            {sub && <p>{sub}</p>}
          </div>
        </div>
        {p.clue && title !== `？${p.clue}` && <p className="clue">{p.clue}</p>}
        {!!p.tags.length && <p className="tags">{p.tags.join('、')}</p>}
        {(p.extension || p.mobile || p.email) && (
          <div className="contacts">
            {p.extension && <a href={`tel:${p.extension}`}><Icon name="phone" size={20} />分機 {p.extension}</a>}
            {p.mobile && <a href={`tel:${p.mobile}`}><Icon name="phone" size={20} />手機</a>}
            {p.email && <a href={`mailto:${p.email}`}><Icon name="mail" size={20} />寄信</a>}
          </div>
        )}
      </header>
      <div className="person-body">
        {!p.isMe && <button className="btn dark wide" onClick={() => go(`#talk-${id}`)}><Icon name="plus" size={22} width={2.5} />新增對話</button>}
        {!p.isMe && (
          <Section title="上次往來">
            {last ? <p className="last"><strong>{formatMoment(last.occurredAt, today)}</strong><span>{last.content}</span></p> : <p className="muted">還沒有往來記錄</p>}
          </Section>
        )}
        {!!open.length && (
          <Section title="還沒完成">
            <ul>{open.map((t) => <TaskRow key={t.id} task={t} note={t.direction === 'byMe' ? '我交辦的' : '交辦給我的'} calendar={false} />)}</ul>
          </Section>
        )}
        <Section title="關係" action={<button className="btn plain" aria-label="編輯關係" onClick={() => setEditing(true)}>編輯</button>}>
          {links.length ? (
            <ul className="relations">
              {links.map((l) => (
                <li key={l.relationId}><a href={`#person-${l.otherId}`} className="person-row"><PersonRow person={people.get(l.otherId)!} note={l.label} /></a></li>
              ))}
            </ul>
          ) : <p className="muted">還沒有關係</p>}
        </Section>
        {!!mine.length && (
          <Section title="聊過的事">
            <ul className="timeline">{mine.map((r) => <Entry key={r.id} record={r} selfId={id} />)}</ul>
          </Section>
        )}
        {!!photos.length && (
          <Section title="相片"><div className="thumbs">{photos.map((x) => <PhotoThumb key={x} id={x} />)}</div></Section>
        )}
        {!p.isMe && <button className="btn plain merge" onClick={() => setMerging(true)}>合併到另一個人</button>}
      </div>
      {merging && <MergeDialog id={id} onClose={() => setMerging(false)} />}
      {editing && <RelationsDialog id={id} title={title} onClose={() => setEditing(false)} />}
    </article>
  );
}
