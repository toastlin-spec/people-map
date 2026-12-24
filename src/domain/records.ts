import { resolveId } from './names';
import type { Id, Person, RecordEntity } from './types';

const involves = (r: RecordEntity, id: Id, people: ReadonlyMap<Id, Person>) => r.personIds.some((p) => resolveId(p, people) === id);

/** 由新到舊。 */
export function recordsOf(id: Id, records: RecordEntity[], people: ReadonlyMap<Id, Person>): RecordEntity[] {
  return records.filter((r) => !r.deletedAt && involves(r, id, people)).sort((a, b) => b.occurredAt - a.occurredAt);
}

export function lastContacts(records: RecordEntity[], people: ReadonlyMap<Id, Person>): Map<Id, number> {
  const out = new Map<Id, number>();
  for (const r of records) {
    if (r.deletedAt) continue;
    for (const p of r.personIds) {
      const id = resolveId(p, people);
      out.set(id, Math.max(out.get(id) ?? 0, r.occurredAt));
    }
  }
  return out;
}
