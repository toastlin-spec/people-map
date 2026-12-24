import type { CSSProperties } from 'react';
import { usePhotoUrl } from '../../data/photos';
import { textOn, type DeptColor } from '../../domain/colors';
import { avatarChar, displayName } from '../../domain/names';
import type { Person } from '../../domain/types';
import { useData } from '../data';

/** 部門色隨深淺色模式切換；--on-dept 是放在上面的文字顏色。 */
export const deptStyle = (c: DeptColor) =>
  ({ '--dept': `light-dark(${c.light}, ${c.dark})`, '--on-dept': `light-dark(${textOn(c.light)}, ${textOn(c.dark)})` }) as CSSProperties;

export function useDeptStyle(p: Person): CSSProperties {
  return deptStyle(useData().colors.get(p.department)!);
}

export function Avatar({ person, size = 48, label }: { person: Person; size?: number; label?: string }) {
  const { people } = useData();
  const url = usePhotoUrl(person.avatarPhotoId, 'thumb');
  const style = { ...useDeptStyle(person), width: size, height: size, fontSize: size * 0.4, borderWidth: Math.max(4, Math.round(size / 15)) };
  return (
    <span className={`avatar ${person.isMe ? 'me' : ''}`} style={style} aria-hidden={label ? undefined : true}>
      {url ? <img src={url} alt={label ?? ''} /> : person.isMe ? '我' : avatarChar(displayName(person.id, people))}
    </span>
  );
}
