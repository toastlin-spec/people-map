import { displayName, resolveId } from './names';
import type { Id, Person, RecordEntity, Task } from './types';

const norm = (s: string) => s.normalize('NFKC').toLowerCase();

/** 以空白分開的詞必須全部符合，可以分散在不同欄位。 */
export function search(query: string, d: { people: Person[]; records: RecordEntity[]; tasks: Task[] }): { people: Id[]; records: Id[] } {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return { people: [], records: [] };
  const hit = (parts: string[]) => {
    const text = norm(parts.join('\n'));
    return words.every((w) => text.includes(w));
  };

  const map = new Map(d.people.map((p) => [p.id, p]));
  const taskText = new Map<Id, string[]>();
  for (const t of d.tasks) {
    if (t.deletedAt || !t.recordId) continue;
    const list = taskText.get(t.recordId);
    if (list) list.push(t.content);
    else taskText.set(t.recordId, [t.content]);
  }
  const names = (id: Id) => {
    const p = map.get(resolveId(id, map));
    return p && !p.deletedAt ? `${p.name}\n${p.alias}\n${displayName(p.id, map)}` : '';
  };

  return {
    people: d.people
      .filter((p) => !p.deletedAt && !p.isMe && hit([p.name, p.alias, p.title, p.department, p.clue, ...p.tags]))
      .map((p) => p.id),
    records: d.records
      .filter((r) => !r.deletedAt && hit([r.content, ...(taskText.get(r.id) ?? []), ...r.personIds.map(names)]))
      .sort((a, b) => b.occurredAt - a.occurredAt)
      .map((r) => r.id),
  };
}
