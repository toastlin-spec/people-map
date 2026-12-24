import { useState } from 'react';
import { mergePerson } from '../data/repo';
import { displayName } from '../domain/names';
import type { Id } from '../domain/types';
import { useData } from './data';
import { Avatar } from './parts/Avatar';
import { Dialog } from './parts/Dialog';
import { PersonPicker } from './parts/PersonPicker';
import { go } from './route';

const ROWS = [['name', '姓名'], ['alias', '簡稱'], ['title', '職位'], ['department', '部門'], ['extension', '分機'], ['mobile', '手機'], ['email', 'Email']] as const;

export function MergeDialog({ id, onClose }: { id: Id; onClose(): void }) {
  const { people } = useData();
  const [intoId, setIntoId] = useState<Id | null>(null);
  const [failed, setFailed] = useState(false);
  if (!intoId) return <PersonPicker exclude={[id]} allowCreate={false} onPick={setIntoId} onClose={onClose} />;

  const [from, into] = [people.get(id)!, people.get(intoId)!];
  const [fromName, intoName] = [displayName(id, people), displayName(intoId, people)];
  const merge = async () => {
    try {
      await mergePerson(id, intoId);
      go(`#person-${intoId}`, true);
    } catch {
      setFailed(true);
    }
  };

  return (
    <Dialog title="這兩位是同一個人嗎？" onClose={onClose}>
      <table className="compare">
        <thead>
          <tr><th scope="col" /><th scope="col">{fromName}</th><th scope="col">{intoName}</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">照片</th><td><Avatar person={from} size={48} /></td><td><Avatar person={into} size={48} /></td></tr>
          {ROWS.filter(([k]) => from[k] || into[k]).map(([k, label]) => (
            <tr key={k}>
              <th scope="row">{label}</th>
              <td className={into[k] && from[k] && into[k] !== from[k] ? 'dropped' : undefined}>{from[k]}</td>
              <td>{into[k]}</td>
            </tr>
          ))}
          {(from.clue || into.clue) && <tr><th scope="row">線索</th><td>{from.clue}</td><td>{into.clue}</td></tr>}
          {!!(from.tags.length || into.tags.length) && <tr><th scope="row">標籤</th><td>{from.tags.join('、')}</td><td>{into.tags.join('、')}</td></tr>}
        </tbody>
      </table>
      <p>記錄、交辦、關係和相片都會移到「{intoName}」，空白的欄位會自動補上。兩邊寫得不一樣時，保留「{intoName}」的。30 天內可以在「設定」的「最近刪除」還原，把兩人分開。</p>
      {failed && <p role="alert">沒有合併成功，資料沒有改變。請再試一次。</p>}
      <div className="row">
        <button className="btn outline grow" onClick={onClose}>取消</button>
        <button className="btn grow" onClick={() => void merge()}>合併</button>
      </div>
    </Dialog>
  );
}
