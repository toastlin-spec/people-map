import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { db } from '../data/db';
import { departmentColors, type DeptColor } from '../domain/colors';
import { today } from '../domain/dates';
import { lastContacts } from '../domain/records';
import type { Id, Person, Place, RecordEntity, Relation, Task } from '../domain/types';

export interface Data {
  /** 含已刪除的人，用來顯示名稱；列表請用 alive。 */
  people: ReadonlyMap<Id, Person>;
  /** 不含已刪除的人和「我」，最近往來的在前。 */
  alive: Person[];
  relations: Relation[];
  records: RecordEntity[];
  tasks: Task[];
  /** 手動移動過的人在地圖上的位置。 */
  places: ReadonlyMap<Id, Place>;
  colors: Map<string, DeptColor>;
  today: string;
}

const Context = createContext<Data | null>(null);
export const useData = (): Data => useContext(Context)!;

function useToday(): string {
  const [day, setDay] = useState(today);
  useEffect(() => {
    const check = () => setDay(today());
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return day;
}

export function DataProvider({ children }: { children: ReactNode }) {
  const people = useLiveQuery(() => db.person.toArray());
  const relations = useLiveQuery(() => db.relation.toArray());
  const records = useLiveQuery(() => db.record.toArray());
  const tasks = useLiveQuery(() => db.task.toArray());
  const placeRows = useLiveQuery(() => db.place.toArray());
  const places = useMemo(() => placeRows && new Map(placeRows.filter((p) => !p.deletedAt).map((p) => [p.id, p])), [placeRows]);
  const day = useToday();

  const data = useMemo<Data | null>(() => {
    if (!people || !relations || !records || !tasks || !places) return null;
    const map = new Map(people.map((p) => [p.id, p]));
    const last = lastContacts(records, map);
    const at = (p: Person) => last.get(p.id) ?? p.createdAt;
    return {
      people: map,
      alive: people.filter((p) => !p.deletedAt && !p.isMe).sort((a, b) => at(b) - at(a)),
      relations,
      records,
      tasks,
      places,
      colors: departmentColors(people),
      today: day,
    };
  }, [people, relations, records, tasks, places, day]);

  return data && <Context value={data}>{children}</Context>;
}
