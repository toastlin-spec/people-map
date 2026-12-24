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

/** 他自己的名稱：姓名，沒填時用簡稱。已刪除或已合併的人也適用。 */
export const ownName = (p: Person): string => p.name || p.alias || (p.isMe ? '我' : `？${p.clue}`);

export function displayName(id: Id, people: ReadonlyMap<Id, Person>): string {
  const p = people.get(resolveId(id, people));
  if (!p || p.deletedAt) return '已刪除的人';
  return ownName(p);
}

/** 圓圈裡的字：職務，沒填時用簡稱。不和旁邊的名稱重複；沒有可用的就是空字串。 */
/** 圓圈和姓名已經寫過的字，不再寫一次。 */
export function underName(p: Person): string {
  const inCircle = p.avatarPhotoId ? '' : circleText(p);
  return [p.avatarPhotoId ? p.title : '', p.department].find((s) => s && s !== inCircle && s !== ownName(p)) ?? '';
}
/** 部門和職務合成一段，例如「採購部專員」；相同時只寫一次。 */
export const roleOf = (p: Person): string => (p.department === p.title ? p.title : p.department + p.title);

export function circleText(p: Person): string {
  const name = ownName(p);
  return [p.title, p.alias].find((t) => t && t !== name) ?? '';
}

const MIN_SIZE = 13;
const LINE = 1.05;
/** 以字級為 1 的寬度。 */
const widthOf = (s: string) => Array.from(s).reduce((n, c) => n + (c < '\u0250' ? 0.6 : 1), 0);

function split(text: string): string[] | null {
  const chars = Array.from(text);
  if (/^[\u0000-\u024f…]+$/.test(text)) {
    const at = text.indexOf(' ');
    return at > 0 ? [text.slice(0, at), text.slice(at + 1)] : null;
  }
  const half = Math.floor(chars.length / 2);
  return half ? [chars.slice(0, half).join('').trim(), chars.slice(half).join('').trim()] : null;
}

/** 把字排進直徑 inner 的圓：能一行就一行，不行分兩行，還放不下就用「…」。字級不小於 13px。 */
export function fitCircle(text: string, inner: number): { lines: string[]; size: number } {
  const chars = Array.from(text);
  for (let n = chars.length; n > 0; n--) {
    const t = n === chars.length ? text : `${chars.slice(0, n).join('').trim()}…`;
    for (const lines of [[t], split(t)]) {
      if (!lines) continue;
      const width = Math.max(...lines.map(widthOf));
      // 左右留白，四個角差不多碰到圓；字的筆畫比字框小，所以可以多放一點
      const size = Math.min(inner * 0.42, (inner * 0.92) / width, (inner * 1.04) / Math.hypot(width, lines.length * LINE));
      if (size >= MIN_SIZE) return { lines, size };
    }
  }
  return { lines: [], size: MIN_SIZE };
}
