import { useState } from 'react';
import { create, remove, update } from '../data/repo';
import { displayName, resolveId } from '../domain/names';
import { choiceOf, RELATION_CHOICES, relationFields } from '../domain/relations';
import type { Id, Relation } from '../domain/types';
import { useData } from './data';
import { Dialog } from './parts/Dialog';
import { Icon } from './parts/Icon';
import { PersonPicker } from './parts/PersonPicker';

export function RelationSelect({ label, value, onChange }: { label: string; value: string; onChange(v: string): void }) {
  return (
    <label className="inline-field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {RELATION_CHOICES.map((c) => <option key={c}>{c}</option>)}
      </select>
    </label>
  );
}

function Item({ selfId, relation }: { selfId: Id; relation: Relation }) {
  const { people } = useData();
  const from = resolveId(relation.fromId, people);
  const otherId = from === selfId ? resolveId(relation.toId, people) : from;
  const name = displayName(otherId, people);
  const choice = choiceOf(selfId, relation, people);
  const [custom, setCustom] = useState(relation.customLabel);
  return (
    <li className="relation-item">
      <RelationSelect label={`${name}是`} value={choice} onChange={(c) => void update('relation', relation.id, relationFields(selfId, otherId, c, custom.trim() || '其他'))} />
      <button className="icon-btn" aria-label={`刪除和${name}的關係`} onClick={() => void remove('relation', relation.id)}><Icon name="trash" /></button>
      {choice === '自訂' && (
        <input aria-label="關係名稱" placeholder="例如：球友" value={custom} onChange={(e) => {
          setCustom(e.target.value);
          void update('relation', relation.id, { customLabel: e.target.value.trim() || '其他' });
        }} />
      )}
    </li>
  );
}

export function RelationsDialog({ id, title, onClose }: { id: Id; title: string; onClose(): void }) {
  const { relations, people } = useData();
  const [picking, setPicking] = useState(false);
  const mine = relations.filter((r) => {
    const [a, b] = [resolveId(r.fromId, people), resolveId(r.toId, people)];
    const other = people.get(a === id ? b : a);
    return !r.deletedAt && a !== b && (a === id || b === id) && other && !other.deletedAt;
  });
  return (
    <Dialog title={`${title}的關係`} onClose={onClose}>
      {mine.length ? <ul className="plain">{mine.map((r) => <Item key={r.id} selfId={id} relation={r} />)}</ul> : <p className="muted">還沒有關係</p>}
      <button className="btn outline" onClick={() => setPicking(true)}><Icon name="plus" size={20} />加關係</button>
      <button className="btn dark" onClick={onClose}>完成</button>
      {picking && (
        <PersonPicker exclude={[id]} allowCreate={false} onClose={() => setPicking(false)} onPick={(other) => {
          setPicking(false);
          void create('relation', relationFields(id, other, '同事'));
        }} />
      )}
    </Dialog>
  );
}
