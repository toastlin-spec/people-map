import { addDays, today, weekday } from '../dates';
import { inMonth, type Repeat } from '../repeat';

export interface DateHit {
  start: number;
  end: number;
  day: string;
  /** 「每週五」「每月 5 號」；day 是最近的一次。 */
  repeat?: Repeat;
}

const NUM = '\\d{1,2}|[一二三四五六七八九十]{1,3}';
const WEEK = '(?:週|周|星期|禮拜)';
const PATTERN = new RegExp(
  [
    '(?<daily>每[天日])',
    // 「每週一次」「每週二十小時」不是星期幾
    `(?:(?<alternate>每隔|每[兩二2]個?${WEEK}的?|隔)|每個?)${WEEK}(?<ewd>[一二三四五六日天])(?![次個回場趟篇份件遍]|十(?!點)|天(?!氣))`,
    `每個?月的?(?:(?<ed>${NUM})[號日](?![機線碼樓])|月?(?<monthEnd>底))`,
    '(?<rel>大後天|後天|明天|今天)',
    // 「上週三」已經過去，「每週五」不是單一天，都不是期限
    '(?<![上每]個?)(?<pre>下下|下|這|本)?(?:個)?(?:週|周|星期|禮拜)(?<wd>[一二三四五六日天])(?!次)',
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

const weekdayFrom = (todayStr: string, c: string): number => '一二三四五六日'.indexOf(c === '天' ? '日' : c) - ((weekday(todayStr) + 6) % 7);

function every(g: Record<string, string | undefined>, todayStr: string): Pick<DateHit, 'day' | 'repeat'> | null {
  if (g.daily) return { day: todayStr, repeat: 'day' };
  if (g.ewd) return { day: addDays(todayStr, (weekdayFrom(todayStr, g.ewd) + 7) % 7), repeat: g.alternate ? '2weeks' : 'week' };
  const n = g.monthEnd ? 31 : g.ed ? toNumber(g.ed) : 0;
  if (!(n >= 1 && n <= 31)) return null;
  const [y, m] = todayStr.split('-').map(Number);
  const day = firstFrom(todayStr, 2, (i) => inMonth(y, m - 1 + i, n));
  return day ? { day, repeat: `month-${n}` } : null;
}

function resolve(g: Record<string, string | undefined>, todayStr: string): string | null {
  const [y, m] = todayStr.split('-').map(Number);
  if (g.rel) return addDays(todayStr, ['今天', '明天', '後天', '大後天'].indexOf(g.rel));
  if (g.wd) {
    const ahead = weekdayFrom(todayStr, g.wd);
    if (!g.pre) return addDays(todayStr, (ahead + 7) % 7);
    return addDays(todayStr, ahead + (g.pre === '下下' ? 14 : g.pre === '下' ? 7 : 0));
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
    const g = hit.groups!;
    const found = g.daily || g.ewd || g.ed || g.monthEnd ? every(g, todayStr) : { day: resolve(g, todayStr) };
    if (found?.day) out.push({ ...found, day: found.day, start: hit.index, end: hit.index + hit[0].length });
  }
  return out;
}
