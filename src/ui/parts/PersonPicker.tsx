import { useState } from 'react';
import { savePerson } from '../../data/repo';
import { relationFields } from '../../domain/relations';
import { ME, type Id } from '../../domain/types';
import { useData } from '../data';
import { Dialog } from './Dialog';
import { Icon } from './Icon';
import { PersonRow } from './PersonRow';

const norm = (s: string) => s.normalize('NFKC').toLowerCase();

interface Props {
  onPick(id: Id): void;
  onClose(): void;
  exclude: Id[];
  suggest?: Id[];
  allowCreate: boolean;
}

export function PersonPicker({ onPick, onClose, exclude, suggest = [], allowCreate }: Props) {
  const { alive } = useData();
  const [query, setQuery] = useState('');
  const q = norm(query.trim());
  const rank = (id: Id) => (suggest.includes(id) ? 0 : 1);
  const shown = alive
    .filter((p) => !exclude.includes(p.id) && norm([p.name, p.alias, p.clue].join('\n')).includes(q))
    .sort((a, b) => rank(a.id) - rank(b.id));

  const createNew = async () => {
    onPick(await savePerson({ fields: { alias: query.trim() }, relation: (self) => relationFields(ME, self, '同事') }));
  };

  return (
    <Dialog title="選擇人物" onClose={onClose}>
      <input type="search" aria-label="找人" placeholder="姓名、簡稱或線索" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul className="picker">
        {shown.map((p) => (
          <li key={p.id}>
            <button className="person-row" onClick={() => onPick(p.id)}><PersonRow person={p} /></button>
          </li>
        ))}
      </ul>
      {!shown.length && !(allowCreate && q) && <p className="muted">{q ? '找不到符合的人' : '還沒有可以選的人'}</p>}
      {allowCreate && q && (
        <button className="btn outline" onClick={() => void createNew()}><Icon name="plus" size={20} />新增「{query.trim()}」</button>
      )}
      <button className="btn plain" onClick={onClose}>取消</button>
    </Dialog>
  );
}
