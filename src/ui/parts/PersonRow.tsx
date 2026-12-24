import { displayName } from '../../domain/names';
import type { Person } from '../../domain/types';
import { useData } from '../data';
import { Avatar } from './Avatar';

/** 名稱下面的一行，例如「阿明，採購部專員」。 */
export const aboutOf = (p: Person) => [p.name && p.alias !== p.name && p.alias, p.department + p.title].filter(Boolean).join('，');

/** 圖示、名稱和一行說明；外層自行決定是連結或按鈕。 */
export function PersonRow({ person, note }: { person: Person; note?: string }) {
  const { people } = useData();
  // 沒有名字的人，名稱就是線索，不重複顯示
  const sub = note ?? (aboutOf(person) || (person.alias || person.name ? person.clue : ''));
  return (
    <>
      <Avatar person={person} size={52} />
      <span className="two-line">
        <strong>{displayName(person.id, people)}</strong>
        {sub && <span className="muted">{sub}</span>}
      </span>
    </>
  );
}
