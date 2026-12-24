import type { Direction, Id } from '../types';
import { findDates, type DateHit } from './dates';
import { toTokens } from './phonetic';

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
  task: { direction: Direction; candidates: Id[]; content: string; dueDate: string | null } | null;
}

interface Entry {
  id: Id;
  literal: string;
  tokens: string[];
}

const LATIN = /^[a-z0-9]$/;

function findNames(text: string, people: PersonRef[]): NameHit[] {
  const tokens = toTokens(text);
  const lower = text.split('').map((c) => c.normalize('NFKC').toLowerCase());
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
    const exact = entries.filter((e) => sameText(e, start));
    out.push({ start, end, candidates: [...new Set((exact.length ? exact : entries).map((e) => e.id))] });
  }
  return out.sort((a, b) => a.start - b.start);
}

const ASK_BEFORE = /(?:請|叫|要|麻煩)$/;
const PUNCTUATION = /^[，。；！？,;!?\n]/;
const WITH_BEFORE = /(?:跟|和)$/;
const SAY_AFTER = /^(?:說|講|交代)/;
const TO_ME_AFTER = /^(?:要我|叫我|請我|交代我)/;

function findTask(text: string, names: NameHit[], dates: DateHit[]): Parsed['task'] {
  for (const n of names) {
    const before = text.slice(0, n.start);
    const after = text.slice(n.end);
    const toMe = TO_ME_AFTER.exec(after);
    const say = WITH_BEFORE.test(before) ? SAY_AFTER.exec(after) : null;
    // 「他叫阿明，在研發部」是介紹，不是交辦，所以名字後面不可直接斷句
    const ask = ASK_BEFORE.test(before) && !PUNCTUATION.test(after);
    if (!toMe && !say && !ask) continue;
    const from = n.end + (toMe ?? say ?? [''])[0].length;
    const { content, dueDate } = readTask(text, from, dates, names);
    return content ? { direction: toMe ? 'toMe' : 'byMe', candidates: n.candidates, content, dueDate } : null;
  }
  return null;
}

/** 取第一段有內容的文字；期限可以在同一段，或前後只有期限的段落。 */
function readTask(text: string, from: number, dates: DateHit[], names: NameHit[]): { content: string; dueDate: string | null } {
  let dueDate: string | null = null;
  let content = '';
  for (const part of text.slice(from).matchAll(/[^，。；！？,;!?\n]+/g)) {
    let at = from + part.index;
    let end = at + part[0].length;
    // 語音常沒有標點：「報價單王副總也在」從「某人也…」斷開
    end = names.find((n) => n.start > at && n.end <= end && text.startsWith('也', n.end))?.start ?? end;
    const hits = dates.filter((d) => d.start >= at && d.end <= end);
    let rest = '';
    for (const h of hits) {
      rest += text.slice(at, h.start);
      at = h.end + (/^(?:之前|以前|前)/.exec(text.slice(h.end, end))?.[0].length ?? 0);
    }
    rest = (rest + text.slice(at, end)).trim().replace(/^(?:給我|幫我|要|請|把)+/, '').trim();
    if (content && rest) break;
    dueDate ??= hits[0]?.day ?? null;
    if (content) break;
    content = rest;
  }
  return { content, dueDate };
}

export function parseUtterance(text: string, people: PersonRef[], todayStr: string): Parsed {
  const names = findNames(text, people);
  const dates = findDates(text, todayStr).filter((d) => !names.some((n) => d.start < n.end && n.start < d.end));
  return { names, dates, task: findTask(text, names, dates) };
}
