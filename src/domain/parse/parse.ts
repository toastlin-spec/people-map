import type { Id } from '../types';
import { findDates, type DateHit } from './dates';
import { toTokens } from './phonetic';
import { findTodos, type Todo } from './todos';

export interface PersonRef {
  id: Id;
  /** 姓名與簡稱，不含空字串。 */
  names: string[];
}
export interface NameHit {
  start: number;
  end: number;
  /** 超過一個時要讓使用者選，不可自行決定。 */
  candidates: Id[];
}
export interface Parsed {
  names: NameHit[];
  dates: DateHit[];
  todos: Todo[];
}

interface Entry {
  id: Id;
  literal: string;
  tokens: string[];
}

const LATIN = /^[a-z0-9]$/;

function indexNames(people: PersonRef[]): Map<string, Entry[]> {
  const byFirst = new Map<string, Entry[]>();
  for (const { id, names } of people) {
    for (const name of new Set(names)) {
      const nameTokens = toTokens(name);
      const e: Entry = { id, tokens: nameTokens, literal: name.normalize('NFKC').toLowerCase() };
      const list = byFirst.get(nameTokens[0]);
      if (list) list.push(e);
      else byFirst.set(nameTokens[0], [e]);
    }
  }
  return byFirst;
}

function findNames(text: string, byFirst: Map<string, Entry[]>): NameHit[] {
  const tokens = toTokens(text);
  const lower = text.split('').map((c) => c.normalize('NFKC').toLowerCase());

  const isLatin = (i: number) => LATIN.test(lower[i] ?? '');
  const sameText = (e: Entry, at: number) => lower.slice(at, at + e.tokens.length).join('') === e.literal;
  const matches = (e: Entry, at: number) => {
    const end = at + e.tokens.length;
    if (!e.tokens.every((t, k) => tokens[at + k] === t)) return false;
    // 英文名須是完整單字：Al 不可比對到 also
    if ((isLatin(at) && isLatin(at - 1)) || (isLatin(end - 1) && isLatin(end))) return false;
    // 只有一個字時同音字太多，必須字形相同
    return e.tokens.length > 1 || sameText(e, at);
  };

  const all: { start: number; end: number; entries: Entry[] }[] = [];
  for (let at = 0; at < tokens.length; at++) {
    const byLength = new Map<number, Entry[]>();
    for (const e of byFirst.get(tokens[at]) ?? []) {
      if (matches(e, at)) byLength.set(e.tokens.length, [...(byLength.get(e.tokens.length) ?? []), e]);
    }
    for (const [len, entries] of byLength) all.push({ start: at, end: at + len, entries });
  }

  // 長的優先，同長度取先出現的，不重疊
  all.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
  const used = new Uint8Array(tokens.length);
  const out: NameHit[] = [];
  for (const { start, end, entries } of all) {
    if (used.subarray(start, end).some(Boolean)) continue;
    used.fill(1, start, end);
    // 語音的字是猜的，不能因為字形相符就替使用者決定；只把它排在前面
    const sure = entries.filter((e) => sameText(e, start));
    out.push({ start, end, candidates: [...new Set([...sure, ...entries].map((e) => e.id))] });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** 名單只整理一次，之後邊打字邊找才不會卡。 */
export function prepare(people: PersonRef[]): (text: string, todayStr: string) => Parsed {
  const index = indexNames(people);
  return (text, todayStr) => {
    const names = findNames(text, index);
    const dates = findDates(text, todayStr).filter((d) => !names.some((n) => d.start < n.end && n.start < d.end));
    return { names, dates, todos: findTodos(text, names, dates, todayStr) };
  };
}

export const parseUtterance = (text: string, people: PersonRef[], todayStr: string): Parsed => prepare(people)(text, todayStr);
