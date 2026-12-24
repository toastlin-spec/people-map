import type { Repeat } from '../repeat';
import type { Direction, Id } from '../types';
import type { DateHit } from './dates';
import type { NameHit } from './parse';

/** 從內容找到的一件事。 */
export interface Todo {
  /** 找到它的那段原文，用來記住使用者已經處理過。 */
  source: string;
  direction: Direction;
  /** 空的代表沒說名字，由畫面填入對話的對象；超過一個時要讓使用者選。 */
  candidates: Id[];
  content: string;
  dueDate: string | null;
  repeat?: Repeat;
}
type Placed = Todo & { start: number; end: number };

const CLAUSE = /[^，。；！？,;!?\n]+/g;
const BREAK = /[，。；！？,;!?\n]/;
const PUNCTUATION = /^[，。；！？,;!?\n]/;
const BEFORE = /^(?:下班)?(?:之前|以前|前)/;

const ASK_BEFORE = /(?:請|叫|要|麻煩|拜託)$/;
const WITH_BEFORE = /(?:跟|和)$/;
const HAND_AFTER = /^(?:交代|交辦)/;
const SAY_AFTER = /^(?:說|講)/;
const TO_ME_AFTER = /^(?:有|還)?(?:要我|叫我|請我(?!吃|喝)|交代我|交辦我|拜託我|麻煩我|希望我|提醒我)(?!的)/;
const TREAT = /^(?:吃|喝)/;
/** 「跟他說…」後面是這些字，才是請他做事，而不是聊天的內容。 */
const VERB = '(?:請|麻煩|幫|把|要|記得|別忘|先|去|給|交|寄|傳|做|準備|確認|回覆|回電|完成|處理|更新|整理|提供|通知|安排|聯絡|查|修|改|買|訂|送|打|找|問|約|補|填|簽|印|發(?!生|現)|拿|帶|開)';
const DIRECTIVE = new RegExp(`^${VERB}`);
const I_WANT = new RegExp(`^[，：:,\\s]*我要(?!的|${VERB})`);
const I_SAY = /^[，：:,\s]*我(?!們?公司)/;

const GIVE_ME = /(?:給|回覆|通知|告訴|聯絡|找)我/;
const PROMISE = /^(?:也|還)?(?:說)?(?:答應|負責)/;
const LEAVING = /離職|退休|休假|請假|結婚|搬|出差|出國/;
const PAST = /昨天|前天|已經|剛剛|剛才|上個?(?:週|周|星期|禮拜|月)|上次|[了過]$/;
const ASKING = /[嗎呢吧]$/;
const PRONOUN = /(?<![其吉])(?:對方|[他她]們?)(?!人)/g;

/** 句子開頭不影響意思的字。 */
const LEAD = /^(?:(?:然後|還有|另外|所以|順便|而且|不過|但是|但|以及|備註[:：]?|\d{1,2}[.、)）]|[-•*・☐□]|也|再|最後|之後|回去|回頭|下次|等一下|等等|改天|(?:會|會議|開完會)後|(?:我)?(?:跟|和|向|對).{1,8}?(?:說|講)(?=我))\s*)+/;
const TIME = '(?:(?:早上|上午|中午|下午|晚上)?(?:\\d{1,2}|[一二兩三四五六七八九十]{1,3})點(?:半|\\d{1,2}分?)?|(?:早上|上午|中午|下午|晚上)?\\d{1,2}:\\d{2}|早上|上午|中午|下午|晚上)';
const SELF = new RegExp(
  `^(?:我們?)?(?<time>${TIME})?(?:也|還|再|一定|先)*(?:(?:要|不)?(?:記得|別忘了|別忘記)要?|不要忘記|不能忘記|需要|必須|要(?!不要|是|求|價|好|的|點))(?<what>.+)$`
  + `|^我們?(?<time2>${TIME})?(?:也|還|再|一定|先)*(?:會(?!議|計)|得(?!到|了)|負責|答應(?:了)?(?:他|她|對方)?(?:要|會)?)(?<what2>.+)$`,
);
/** 「老闆要我…」：不在名單裡的人交代的。 */
const TOLD = /^(?:.{0,6}?[^需不想主])?(?:要我|叫我|請我(?!吃|喝)|交代我|交辦我|拜託我|麻煩我)(?![的們])(.+)$/;
/** 直接寫要做什麼：「寄合約給小美」。 */
const ACTION = /^(?:寄|交(?!流|談|換|情|友|往|貨|通|接)|打電話|回覆|回電|確認|準備|處理|整理|更新|提供|通知|提醒(?!我)|安排|聯絡|詢問|追蹤|檢查|申請|預約|訂(?!單|婚)|買|送(?!貨)|傳(?!說|聞|統)|完成|繳|填|簽|印(?!象)|催|補(?!充說|記))(?!了|過|得|好|完|的).+$/;
const STATE = /很|太|不好|延遲/;
const REQUEST = /^(?:請|麻煩|拜託)(?!假|客|教|問|帖|款|領|吃|喝)(.+)$/;

/** 拿掉期限，留下要做的事。 */
function strip(text: string, start: number, end: number, dates: DateHit[]) {
  let rest = '';
  let at = start;
  let deadline = false;
  const hits = dates.filter((d) => d.start >= start && d.end <= end);
  for (const h of hits) {
    rest += text.slice(at, h.start).replace(/[在於]$/, '');
    const mark = BEFORE.exec(text.slice(h.end, end))?.[0].length ?? 0;
    deadline ||= mark > 0;
    at = h.end + mark;
    if (h.repeat && text[at] === '都') at++;
  }
  rest = (rest + text.slice(at, end)).replace(/[（(]\s*[）)]/g, '').trim();
  return { rest, day: hits[0]?.day ?? null, repeat: hits[0]?.repeat, deadline };
}
const clean = (s: string) => s.trim().replace(/^[：:、\s]+/, '').replace(/^(?:給我|幫我|要|請|把)+/, '').trim();

/** 取第一段有內容的文字；期限可以在同一段，或前後只有期限的段落。 */
function readTask(text: string, from: number, dates: DateHit[], names: NameHit[]) {
  let dueDate: string | null = null;
  let repeat: Repeat | undefined;
  let content = '';
  let end = from;
  for (const part of text.slice(from).matchAll(CLAUSE)) {
    const at = from + part.index;
    let stop = at + part[0].length;
    // 語音常沒有標點：「報價單王副總也在」從「某人也…」斷開
    stop = names.find((n) => n.start > at && n.end <= stop && text.startsWith('也', n.end))?.start ?? stop;
    const { rest, day, repeat: again } = strip(text, at, stop, dates);
    const found = clean(rest);
    if (content && found) break;
    if (!dueDate) [dueDate, repeat] = [day, again];
    end = stop;
    if (content) break;
    content = found;
  }
  return { content, dueDate, repeat, end };
}

/** 「待辦：寄合約、訂會議室」，或標題下面一行一件。 */
function listed(text: string, dates: DateHit[]): Placed[] {
  const out: Placed[] = [];
  for (const h of text.matchAll(/(?<=^|[\n，。；])[^\S\n]*(待辦|代辦|交辦)(?:事項)?[^\S\n]*[:：]/g)) {
    let at = h.index + h[0].length;
    const lines = text.slice(at).split('\n');
    const alone = !lines[0].trim();
    for (const [i, line] of lines.entries()) {
      const bullet = /^\s*(?:\d{1,2}[.、)）]|[-•*・☐□])/.exec(line)?.[0] ?? '';
      if (i && !bullet && !(alone && line.trim())) break;
      const base = at + bullet.length;
      for (const item of line.slice(bullet.length).matchAll(/[^，、,；;。]+/g)) {
        const start = base + item.index;
        const end = start + item[0].length;
        const { rest, day, repeat } = strip(text, start, end, dates);
        const content = clean(rest);
        if (content) out.push({ source: item[0].trim(), direction: h[1] === '交辦' ? 'byMe' : 'toMe', candidates: [], content, dueDate: day, repeat, start, end });
      }
      at += line.length + 1;
    }
  }
  return out;
}

export function findTodos(text: string, names: NameHit[], dates: DateHit[], todayStr: string): Todo[] {
  const out = listed(text, dates);
  const free = (start: number, end: number) => !out.some((o) => o.start < end && start < o.end);
  const clauseStart = (at: number) => {
    while (at > 0 && !BREAK.test(text[at - 1])) at--;
    return at;
  };
  const add = (start: number, end: number, t: Omit<Todo, 'source'>) => out.push({ ...t, start, end, source: text.slice(start, end).trim() });

  // 有說是誰的：名字，或「他」
  const pronouns = [...text.matchAll(PRONOUN)].map((m) => ({ start: m.index, end: m.index + m[0].length, candidates: [] as Id[] }));
  const speakers = [...names, ...pronouns.filter((p) => !names.some((n) => p.start < n.end && n.start < p.end))].sort((a, b) => a.start - b.start);
  let done = 0;
  for (const n of speakers) {
    if (n.start < done || !free(n.start, n.end)) continue;
    const before = text.slice(0, n.start);
    const after = text.slice(n.end);
    const start = Math.max(done, clauseStart(n.start));
    const clauseEnd = n.end + (BREAK.exec(after)?.index ?? after.length);

    const toMe = TO_ME_AFTER.exec(after)?.[0];
    const hand = WITH_BEFORE.test(before) ? HAND_AFTER.exec(after)?.[0] : undefined;
    let say = WITH_BEFORE.test(before) ? SAY_AFTER.exec(after)?.[0] : undefined;
    // 「他叫阿明，在研發部」是介紹，不是交辦，所以名字後面不可直接斷句
    const ask = ASK_BEFORE.test(before) && !PUNCTUATION.test(after) && !TREAT.test(after) && !/^[的說]/.test(after);
    if (say) {
      const said = after.slice(say.length);
      const want = I_WANT.exec(said)?.[0];
      if (want) say += want;
      else if (I_SAY.test(said)) continue; // 「跟他說我會…」是自己要做的，下面再找
    }
    if (toMe || hand || say || ask) {
      const from = n.end + (toMe ?? hand ?? say ?? '').length;
      const { content, dueDate, repeat, end } = readTask(text, from, dates, names);
      if (!content || content.startsWith('的')) continue;
      if (say && !I_WANT.test(after.slice(1)) && (/[了過]$/.test(content) || (!dueDate && !DIRECTIVE.test(text.slice(from).replace(/^[，：:,\s]+/, ''))))) continue;
      add(start, end, { direction: toMe ? 'toMe' : 'byMe', candidates: n.candidates, content, dueDate, repeat });
      done = end;
      continue;
    }

    // 「他明天會給我報價單」「阿明下週三前交報告」
    if (text.slice(start, n.start).replace(LEAD, '').trim()) continue;
    const clause = text.slice(start, clauseEnd);
    if (PAST.test(clause) || ASKING.test(clause) || LEAVING.test(clause)) continue;
    const { rest, day, repeat, deadline } = strip(text, n.end, clauseEnd, dates);
    const later = deadline || !!repeat || (!!day && day > todayStr);
    if (!(deadline || PROMISE.test(rest) || (later && GIVE_ME.test(rest)))) continue;
    const content = clean(rest.replace(PROMISE, '').replace(SAY_AFTER, ''));
    if (!content) continue;
    add(start, clauseEnd, { direction: 'byMe', candidates: n.candidates, content, dueDate: day, repeat });
    done = clauseEnd;
  }

  // 沒說是誰的，一句一句看
  for (const part of text.matchAll(CLAUSE)) {
    const start = part.index;
    const end = start + part[0].length;
    if (!free(start, end) || PAST.test(part[0]) || ASKING.test(part[0])) continue;
    const { rest, day, repeat, deadline } = strip(text, start, end, dates);
    const s = rest.replace(LEAD, '');
    const told = TOLD.exec(s)?.[1];
    const self = SELF.exec(s)?.groups;
    const request = REQUEST.exec(s)?.[1];
    const later = deadline || !!repeat || (!!day && day > todayStr);
    const someone = (at: string) => speakers.some((n) => at.startsWith(text.slice(n.start, n.end)));
    let found: [Direction, string] | null = null;
    if (told) found = ['toMe', clean(told)];
    else if (self) found = ['toMe', (self.time ?? self.time2 ?? '') + clean(self.what ?? self.what2)];
    else if (request && !someone(request)) found = ['byMe', clean(request)];
    else if (later && GIVE_ME.test(s)) found = ['byMe', clean(s)];
    else if ((deadline && !someone(s)) || (ACTION.test(s) && !STATE.test(s))) found = ['toMe', clean(s)];
    if (found?.[1]) add(start, end, { direction: found[0], candidates: [], content: found[1], dueDate: day, repeat });
  }
  return out.sort((a, b) => a.start - b.start).map(({ start: _s, end: _e, ...t }) => t);
}
