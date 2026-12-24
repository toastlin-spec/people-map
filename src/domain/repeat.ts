import { addDays, daysBetween, today as dayOf, weekday } from './dates';

/** month- 後面是幾號；遇到較短的月份用月底，所以要記住原來的日子。 */
export type Repeat = 'day' | 'week' | '2weeks' | `month-${number}`;

const STEP = { day: 1, week: 7, '2weeks': 14 };
const LAST = 31;
const monthDay = (r: Repeat): number => Number(r.slice('month-'.length));

/** 那個月的幾號，太短時用月底。month 從 0 起算，可超過 11。 */
export function inMonth(year: number, month: number, day: number): string {
  const last = new Date(year, month + 1, 0, 12).getDate();
  return dayOf(new Date(year, month, Math.min(day, last), 12));
}

/** 晚於 due，而且不早於今天的最近一次。 */
export function nextDue(due: string, r: Repeat, today: string): string {
  if (r in STEP) {
    const step = STEP[r as keyof typeof STEP];
    return addDays(due, step * Math.max(1, Math.ceil(daysBetween(due, today) / step)));
  }
  const [y, m] = due.split('-').map(Number);
  for (let i = m - 1; ; i++) {
    const day = inMonth(y, i, monthDay(r));
    if (day > due && day >= today) return day;
  }
}

/** 已經過去的期限，移到今天或之後最近的一次。 */
export const catchUp = (due: string, r: Repeat, today: string): string => (due >= today ? due : nextDue(due, r, today));

export function repeatText(r: Repeat, due: string): string {
  if (r === 'day') return '每天';
  if (r in STEP) return `${r === 'week' ? '每' : '每兩週的'}週${'日一二三四五六'[weekday(due)]}`;
  return monthDay(r) === LAST ? '每月底' : `每月 ${monthDay(r)} 號`;
}

export const monthly = (due: string): Repeat => `month-${Number(due.slice(8))}`;

/** 改了期限之後的重複方式。 */
export function repeatOn(r: Repeat, due: string): Repeat {
  if (r in STEP) return r;
  const [y, m] = due.split('-').map(Number);
  return inMonth(y, m - 1, monthDay(r)) === due ? r : monthly(due);
}
