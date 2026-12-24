import { resolveId } from './names';
import type { Id, Person, Relation, RelationType } from './types';

export interface RelationView {
  relationId: Id;
  otherId: Id;
  label: string;
}

/** 從「自己」看「對方」：[對方是 from 時, 對方是 to 時]。 */
export const LABELS: Record<Exclude<RelationType, 'custom'>, [string, string]> = {
  boss: ['上司', '下屬'],
  client: ['客戶', '廠商'],
  colleague: ['同事', '同事'],
  friend: ['朋友', '朋友'],
  family: ['家人', '家人'],
};

export function relationsOf(id: Id, relations: Relation[], people: ReadonlyMap<Id, Person>): RelationView[] {
  const seen = new Set<string>();
  const out: RelationView[] = [];
  for (const r of relations) {
    if (r.deletedAt) continue;
    const from = resolveId(r.fromId, people);
    const to = resolveId(r.toId, people);
    if (from === to || (from !== id && to !== id)) continue;
    const otherId = from === id ? to : from;
    const other = people.get(otherId);
    if (!other || other.deletedAt) continue;
    const label = r.type === 'custom' ? r.customLabel : LABELS[r.type][otherId === from ? 0 : 1];
    const key = `${otherId}\n${label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ relationId: r.id, otherId, label });
  }
  return out;
}
