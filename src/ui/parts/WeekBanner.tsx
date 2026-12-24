import { useMemo, useState } from 'react';
import { prefs, setPref } from '../../data/prefs';
import { weekday } from '../../domain/dates';
import { mondayOf, startOf } from '../../domain/week';
import { useData } from '../data';
import { Icon } from './Icon';

/** 週五到週日才提醒，平日還沒什麼可回顧。 */
const isWeekEnd = (day: string) => [5, 6, 0].includes(weekday(day));

export function seeWeek(today: string): void {
  if (isWeekEnd(today) && prefs.weekSeen !== mondayOf(today)) void setPref('weekSeen', mondayOf(today));
}

/** 每週提醒一次；看過、按掉，或這週什麼都沒有就不出現。 */
export function WeekBanner() {
  const { records, tasks, today } = useData();
  const [seen, setSeen] = useState(prefs.weekSeen);
  const due = isWeekEnd(today) && seen !== mondayOf(today);
  const any = useMemo(() => {
    if (!due) return false;
    const start = startOf(mondayOf(today));
    return records.some((r) => !r.deletedAt && r.occurredAt >= start) || tasks.some((t) => !t.deletedAt && (t.doneAt ?? 0) >= start);
  }, [due, records, tasks, today]);
  if (!any) return null;
  return (
    <section className="sync-banner week-banner" aria-label="每週回顧提醒">
      <p>這週的回顧整理好了</p>
      <a className="btn plain" href="#week">看回顧</a>
      <button className="icon-btn" aria-label="不用了" onClick={() => { seeWeek(today); setSeen(prefs.weekSeen); }}><Icon name="x" size={20} width={2.5} /></button>
    </section>
  );
}
