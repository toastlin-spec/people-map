import type { Person } from './types';

export interface DeptColor {
  light: string;
  dark: string;
}
const PALETTE: DeptColor[] = [
  { light: '#f08c00', dark: '#ffa94d' },
  { light: '#1864d6', dark: '#74a9ff' },
  { light: '#c2255c', dark: '#f783ac' },
  { light: '#0b7285', dark: '#3bc9db' },
  { light: '#6741d9', dark: '#b197fc' },
  { light: '#2b8a3e', dark: '#69db7c' },
  { light: '#a0522d', dark: '#d9a066' },
  { light: '#495057', dark: '#ced4da' },
];
const NONE: DeptColor = { light: '#7a8290', dark: '#7a8290' };

/** 已刪除的人也計入，刪人後其他部門才不會突然變色。 */
export function departmentColors(people: Person[]): Map<string, DeptColor> {
  const out = new Map<string, DeptColor>([['', NONE]]);
  const ordered = [...people].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  for (const { department } of ordered) {
    if (!out.has(department)) out.set(department, PALETTE[(out.size - 1) % PALETTE.length]);
  }
  return out;
}

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** 墨色或白色，取和背景對比較高的。 */
export function textOn(background: string): string {
  const L = luminance(background) + 0.05;
  return L / (luminance('#16181d') + 0.05) >= 1.05 / L ? '#16181d' : '#ffffff';
}
