import { useRef, useState } from 'react';
import { remove, setDone, update } from '../../data/repo';
import { formatDay } from '../../domain/dates';
import { displayName, resolveId } from '../../domain/names';
import { repeatText } from '../../domain/repeat';
import { calendarUrl, overdueDays } from '../../domain/tasks';
import type { Task } from '../../domain/types';
import { useData } from '../data';
import { TaskDialog } from '../TaskDialog';
import { deptStyle } from './Avatar';
import { Icon } from './Icon';

const valueOf = ({ id, personId, direction, content, dueDate, repeat = null }: Task) => ({ id, personId, direction, content, dueDate, repeat });

/** note 說明對象或方向；calendar 為 false 時不顯示「加到日曆」。 */
export function TaskRow({ task: t, note, calendar = true }: { task: Task; note: string; calendar?: boolean }) {
  const { people, colors, today } = useData();
  const [editing, setEditing] = useState(false);
  const opened = useRef(valueOf(t));
  const late = overdueDays(t, today);
  const name = displayName(t.personId, people);
  const department = people.get(resolveId(t.personId, people))?.department ?? '';
  return (
    <li className={`task ${t.doneAt ? 'done' : ''}`} style={deptStyle(colors.get(department) ?? colors.get('')!)}>
      <button className="tick" aria-label={`${t.doneAt ? '取消完成' : '完成'}：${t.content}`} aria-pressed={!!t.doneAt} onClick={() => void setDone(t.id, !t.doneAt)}>
        <span>{t.doneAt && <Icon name="check" size={18} width={3.5} />}</span>
      </button>
      <div>
        <button className="task-text" aria-label={`修改：${t.content}`} onClick={() => { opened.current = valueOf(t); setEditing(true); }}>
          <strong>{t.content}</strong>
          <span className="muted">{note}</span>
          {t.dueDate ? (
            <strong className={late ? 'late' : ''}>{formatDay(t.dueDate, today)}{late > 0 && `　逾期 ${late} 天`}</strong>
          ) : (
            <span className="muted">沒有期限</span>
          )}
          {t.repeat && t.dueDate && !t.doneAt && <span className="repeat"><Icon name="again" size={18} />{repeatText(t.repeat, t.dueDate)}</span>}
        </button>
        {calendar && t.dueDate && !t.doneAt && (
          <a className="calendar" href={calendarUrl(t, name)} target="_blank" rel="noopener"><Icon name="cal" size={20} />加到日曆</a>
        )}
      </div>
      {editing && (
        <TaskDialog
          value={opened.current}
          onClose={() => setEditing(false)}
          onDone={({ id: _, ...next }) => {
            setEditing(false);
            // 只寫改過的，打開期間同步進來的其他修改才不會被蓋掉
            const changed = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== opened.current[k as keyof typeof next]));
            if (Object.keys(changed).length) void update('task', t.id, changed);
          }}
          onDelete={() => void remove('task', t.id)}
        />
      )}
    </li>
  );
}
