import type { CSSProperties } from 'react';
import { usePhotoUrl } from '../../data/photos';
import { textOn, type DeptColor } from '../../domain/colors';
import { circleText, fitCircle } from '../../domain/names';
import type { Person } from '../../domain/types';
import { useData } from '../data';
import { Icon } from './Icon';

/** 部門色隨深淺色模式切換；--on-dept 是放在上面的文字顏色。 */
export const deptStyle = (c: DeptColor) =>
  ({ '--dept': `light-dark(${c.light}, ${c.dark})`, '--on-dept': `light-dark(${textOn(c.light)}, ${textOn(c.dark)})` }) as CSSProperties;

export function useDeptStyle(p: Person): CSSProperties {
  return deptStyle(useData().colors.get(p.department)!);
}

/** 圓圈：照片，或職務；都沒有時是人形。 */
export function Avatar({ person, size = 48, label }: { person: Person; size?: number; label?: string }) {
  const url = usePhotoUrl(person.avatarPhotoId, 'thumb');
  const borderWidth = Math.max(4, Math.round(size / 15));
  const { lines, size: fontSize } = fitCircle(person.isMe ? '我' : circleText(person), size - borderWidth * 2);
  const style = { ...useDeptStyle(person), width: size, height: size, fontSize, borderWidth };
  return (
    <span className={`avatar ${person.isMe ? 'me' : ''}`} style={style} aria-hidden={label ? undefined : true}>
      {url ? <img src={url} alt={label ?? ''} /> : lines.length ? lines.map((l, i) => <span key={i}>{l}</span>) : <Icon name="user" size={size * 0.5} />}
    </span>
  );
}
