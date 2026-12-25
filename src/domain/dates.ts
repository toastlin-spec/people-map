/** 日期一律是當地的 YYYY-MM-DD 字串；以中午計算，避開日光節約時間。 */
const toDate = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

export function today(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export function addDays(day: string, n: number): string {
  const d = toDate(day);
  d.setDate(d.getDate() + n);
  return today(d);
}

export const weekday = (day: string): number => toDate(day).getDay();

export const daysBetween = (from: string, to: string): number =>
  Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);

export function formatDay(day: string, todayStr: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const year = day.slice(0, 4) === todayStr.slice(0, 4) ? '' : `${y}/`;
  return `${year}${m}/${d}（${'日一二三四五六'[weekday(day)]}）`;
}

/** 「12/23」，不含星期；今年以外會加上年份。 */
export const shortDay = (day: string, todayStr: string): string => formatDay(day, todayStr).replace(/（.*/, '');

/** 「今天 12/24（四）14:32」或「12/21（一）10:05」。 */
export function formatMoment(at: number, todayStr: string): string {
  const d = new Date(at);
  const day = today(d);
  return `${day === todayStr ? '今天 ' : ''}${formatDay(day, todayStr)}${clock(d)}`;
}
const clock = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** 「2026/12/25 14:05」，哪一天看都一樣。 */
export const formatStamp = (d: Date): string => `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${clock(d)}`;

/** 給 <input type="datetime-local"> 使用。 */
export function toLocalInput(at: number): string {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${today(d)}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
