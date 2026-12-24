import { useState } from 'react';
import type { TaskInput } from '../data/repo';
import { formatDay } from '../domain/dates';
import { displayName } from '../domain/names';
import { monthly, nextDue, repeatOn, repeatText, type Repeat } from '../domain/repeat';
import type { Id } from '../domain/types';
import { useData } from './data';
import { Dialog } from './parts/Dialog';
import { PersonPicker } from './parts/PersonPicker';

interface Props {
  value: TaskInput;
  suggest?: Id[];
  /** 還沒存檔的人要自己提供名稱。 */
  nameOf?(id: Id): string;
  onDone(t: TaskInput): void;
  onDelete?(): void;
  onClose(): void;
}

/** 新增或修改一項待辦。personId 為空字串代表還沒選對象。 */
export function TaskDialog({ value, suggest, nameOf, onDone, onDelete, onClose }: Props) {
  const { people, today } = useData();
  const [t, setT] = useState(value);
  const [picking, setPicking] = useState(false);
  const ready = t.content.trim() && t.personId;
  const { dueDate, repeat = null } = t;
  const setDue = (d: string | null) => setT({ ...t, dueDate: d, repeat: d && repeat ? repeatOn(repeat, d) : null });
  const choices: (Repeat | null)[] = dueDate ? [null, 'day', 'week', '2weeks', repeat?.startsWith('month') ? repeat : monthly(dueDate)] : [];
  return (
    <Dialog title="待辦事項" onClose={onClose}>
      <label className="field">
        <span>要做什麼</span>
        <input value={t.content} onChange={(e) => setT({ ...t, content: e.target.value })} />
      </label>
      <div className="row radios">
        <label className="radio"><input type="radio" name="dir" checked={t.direction === 'byMe'} onChange={() => setT({ ...t, direction: 'byMe' })} />我交辦的</label>
        <label className="radio"><input type="radio" name="dir" checked={t.direction === 'toMe'} onChange={() => setT({ ...t, direction: 'toMe' })} />我要做的</label>
      </div>
      <button className="btn outline" onClick={() => setPicking(true)}>對象：{t.personId ? (nameOf?.(t.personId) ?? displayName(t.personId, people)) : '請選擇'}</button>
      <div className="date-field">
        <label className="field">
          <span>期限</span>
          <input type="date" value={t.dueDate ?? ''} onChange={(e) => setDue(e.target.value || null)} />
        </label>
        {t.dueDate && <button className="btn plain" onClick={() => setDue(null)}>清除期限</button>}
      </div>
      <fieldset className="repeats">
        <legend>重複</legend>
        {dueDate ? (
          <>
            <div className="wrap">
              {choices.map((r) => (
                <label key={r ?? ''} className="choice"><input type="radio" name="repeat" checked={r === repeat} onChange={() => setT({ ...t, repeat: r })} />{r === '2weeks' ? '每兩週' : r ? repeatText(r, dueDate) : '不重複'}</label>
              ))}
            </div>
            {repeat && <p className="muted">打勾後，自動排下一次：{formatDay(nextDue(dueDate, repeat, today), today)}</p>}
          </>
        ) : (
          <p className="muted">先填期限，才能設定重複</p>
        )}
      </fieldset>
      <button className="btn dark" disabled={!ready} onClick={() => onDone({ ...t, content: t.content.trim() })}>完成</button>
      {onDelete && <button className="btn plain red" onClick={onDelete}>刪除待辦</button>}
      <button className="btn plain" onClick={onClose}>取消</button>
      {picking && <PersonPicker exclude={[]} suggest={suggest} allowCreate onClose={() => setPicking(false)} onPick={(personId) => { setT({ ...t, personId }); setPicking(false); }} />}
    </Dialog>
  );
}
