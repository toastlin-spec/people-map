import { addDays, today, weekday } from '../dates';

export interface DateHit {
  start: number;
  end: number;
  day: string;
}

const NUM = '\\d{1,2}|[一二三四五六七八九十]{1,3}';
const PATTERN = new RegExp(
  [
    '(?<rel>大後天|後天|明天|今天)',
    // 「上週三」已經過去，「每週五」不是單一天，都不是期限
    '(?<![上每]個?)(?<pre>下下|下|這|本)?(?:個)?(?:週|周|星期|禮拜)(?<wd>[一二三四五六日天])',
    '(?<endNext>下)?(?:這)?(?:個)?月底',
    `(?<![\\d第一二三四五六七八九十]|[上每]個?月)(?:(?<nextM>下個月)|(?:(?<m>${NUM})月))?(?<d>${NUM})[號日](?![機線碼樓])`,
    '(?<![\\d/])(?<m2>\\d{1,2})/(?<d2>\\d{1,2})(?![\\d/份])',
  ].join('|'),
  'gu',
);

const DIGITS = '一二三四五六七八九';
function toNumber(s: string): number {
  if (/^\d+$/.test(s)) return Number(s);
  const m = /^([一二三四五六七八九])?(十)?([一二三四五六七八九])?$/.exec(s);
  if (!m) return NaN;
  const digit = (c: string | undefined) => (c ? DIGITS.indexOf(c) + 1 : 0);
  if (!m[2]) return s.length === 1 ? digit(m[1]) : NaN;
  return (m[1] ? digit(m[1]) : 1) * 10 + digit(m[3]);
}

/** month 從 0 起算，可超過 11；日期不存在時回傳 null。 */
function make(year: number, month: number, day: number): string | null {
  const d = new Date(year, month, day, 12);
  return day >= 1 && d.getDate() === day ? today(d) : null;
}

/** 往後找第一個存在且不早於今天的日期。 */
function firstFrom(todayStr: string, tries: number, at: (i: number) => string | null): string | null {
  for (let i = 0; i < tries; i++) {
    const day = at(i);
    if (day && day >= todayStr) return day;
  }
  return null;
}

function resolve(g: Record<string, string | undefined>, todayStr: string): string | null {
  const [y, m] = todayStr.split('-').map(Number);
  if (g.rel) return addDays(todayStr, ['今天', '明天', '後天', '大後天'].indexOf(g.rel));
  if (g.wd) {
    const target = '一二三四五六日'.indexOf(g.wd === '天' ? '日' : g.wd);
    const now = (weekday(todayStr) + 6) % 7;
    if (!g.pre) return addDays(todayStr, (target - now + 7) % 7);
    return addDays(todayStr, target - now + (g.pre === '下下' ? 14 : g.pre === '下' ? 7 : 0));
  }
  if (g.d || g.d2) {
    const day = toNumber((g.d ?? g.d2)!);
    if (g.nextM) return make(y, m, day);
    const month = g.m ?? g.m2;
    if (!month) return firstFrom(todayStr, 12, (i) => make(y, m - 1 + i, day));
    const n = toNumber(month);
    return n >= 1 && n <= 12 ? firstFrom(todayStr, 9, (i) => make(y + i, n - 1, day)) : null;
  }
  return today(new Date(y, m + (g.endNext ? 1 : 0), 0, 12)); // 月底
}

export function findDates(text: string, todayStr: string): DateHit[] {
  const out: DateHit[] = [];
  for (const hit of text.matchAll(PATTERN)) {
    const day = resolve(hit.groups!, todayStr);
    if (day) out.push({ start: hit.index, end: hit.index + hit[0].length, day });
  }
  return out;
}
