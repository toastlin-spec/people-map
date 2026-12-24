import type { Id, Person } from './types';

/** 沿著合併關係找到最後的人。互相合併時取路徑中 id 最小的，讓每個起點結果相同。 */
export function resolveId(id: Id, people: ReadonlyMap<Id, Person>): Id {
  const path = [id];
  for (;;) {
    const next = people.get(path[path.length - 1])?.mergedInto;
    if (!next) return path[path.length - 1];
    const loop = path.indexOf(next);
    if (loop >= 0) return path.slice(loop).sort()[0];
    path.push(next);
  }
}

export function displayName(id: Id, people: ReadonlyMap<Id, Person>): string {
  const p = people.get(resolveId(id, people));
  if (!p || p.deletedAt) return '已刪除的人';
  return p.alias || p.name || (p.isMe ? '我' : `？${p.clue}`);
}
