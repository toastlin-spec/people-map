import { describe, expect, it } from 'vitest';
import { findDates } from './dates';
import { parseUtterance, type PersonRef } from './parse';
import { toTokens } from './phonetic';

const T = '2026-12-24'; // 週四
const ppl: PersonRef[] = [
  { id: 'ming', names: ['陳志明', '阿明'] },
  { id: 'wang', names: ['王副總'] },
  { id: 'chen', names: ['陳柏宇', '小陳'] },
  { id: 'mei', names: ['小美'] },
  { id: 'lisa', names: ['Lisa'] },
];
const who = (text: string, people = ppl) => parseUtterance(text, people, T).names.map((n) => n.candidates);
const todosOf = (text: string, people = ppl) => parseUtterance(text, people, T).todos.map(({ source: _, ...t }) => t);
const taskOf = (text: string, people = ppl) => todosOf(text, people)[0] ?? null;
const short = (text: string) => todosOf(text).map((t) => `${t.direction === 'byMe' ? '等' : '做'}${t.candidates.join('/')}:${t.content}${t.dueDate ? `@${t.dueDate.slice(5)}` : ''}`);

describe('讀音', () => {
  it.each([['阿名', '阿明'], ['王富總', '王副總'], ['曉晨', '小陳'], ['小程', '小陳'], ['ＬＩＳＡ', 'lisa']])('%s 和 %s 相同', (a, b) => expect(toTokens(a)).toEqual(toTokens(b)));
  it('讀音不同就是不同', () => expect(toTokens('小美')).not.toEqual(toTokens('小明')));
  it('每個字元對應一個讀音', () => expect(toTokens('阿明 A1，')).toHaveLength(6));
});

describe('日期', () => {
  it.each([
    ['今天', '2026-12-24'], ['明天', '2026-12-25'], ['後天', '2026-12-26'], ['大後天', '2026-12-27'],
    ['週五', '2026-12-25'], ['星期四', '2026-12-24'], ['禮拜三', '2026-12-30'], ['週日', '2026-12-27'], ['禮拜天', '2026-12-27'],
    ['下週三', '2026-12-30'], ['下周一', '2026-12-28'], ['下星期日', '2027-01-03'], ['下下週一', '2027-01-04'], ['這週五', '2026-12-25'], ['本週日', '2026-12-27'],
    ['30號', '2026-12-30'], ['5號', '2027-01-05'], ['二十八號', '2026-12-28'], ['下個月5號', '2027-01-05'],
    ['1月5號', '2027-01-05'], ['一月五日', '2027-01-05'], ['十二月三十號', '2026-12-30'], ['12/30', '2026-12-30'], ['12月30日', '2026-12-30'],
    ['月底', '2026-12-31'], ['這個月底', '2026-12-31'], ['下個月底', '2027-01-31'],
  ])('%s → %s', (text, day) => {
    expect(findDates(`請在${text}前給我`, T)).toEqual([{ start: 2, end: 2 + text.length, day }]);
  });
  it.each(['2月30號', '13/45', '3樓', '第5號機台', '百分之12/30份', '32號', '上週三', '上個星期五', '上個月5號', '每週一次', '每周二十小時', '每週五天', '每週', '每個月', '每次'])('「%s」不算日期', (text) => expect(findDates(text, T)).toEqual([]));
  it.each([
    ['每天', '2026-12-24', 'day'], ['每日', '2026-12-24', 'day'], ['每週五', '2026-12-25', 'week'], ['每個星期三', '2026-12-30', 'week'], ['每週四', '2026-12-24', 'week'],
    ['每兩週的週一', '2026-12-28', '2weeks'], ['每隔週五', '2026-12-25', '2weeks'], ['隔週五', '2026-12-25', '2weeks'],
    ['每月5號', '2027-01-05', 'month-5'], ['每個月二十八號', '2026-12-28', 'month-28'], ['每月底', '2026-12-31', 'month-31'], ['每個月月底', '2026-12-31', 'month-31'],
  ])('%s → %s，重複 %s', (text, day, repeat) => expect(findDates(`我${text}要交報表`, T)).toEqual([{ start: 1, end: 1 + text.length, day, repeat }]));
  it('31 號遇到小月時，跳到下一個有 31 號的月份', () => {
    expect(findDates('31號', '2027-02-10')[0].day).toBe('2027-03-31');
  });
  it('2月29號 會找到下一個閏年', () => expect(findDates('2月29號', T)[0].day).toBe('2028-02-29'));
  it('週日也算在同一週，下週一是隔天', () => expect(findDates('下週一', '2026-12-27')[0].day).toBe('2026-12-28'));
});

describe('人名', () => {
  it('設計文件的示例句', () => expect(who('跟阿明說，下週三前給我新機台的報價單，王副總也在。')).toEqual([['ming'], ['wang']]));
  it('依讀音找到人', () => expect(who('今天遇到阿名')).toEqual([['ming']]));
  it('兩個人讀音相同且沒有字形完全相符時，列出兩人', () => {
    const two = [...ppl, { id: 'min', names: ['阿民'] }];
    expect(who('遇到阿敏', two)).toEqual([['ming', 'min']]);
  });
  it('語音的字不一定對，讀音相同就都要列出，字形相符的排前面', () => {
    const two = [...ppl, { id: 'min', names: ['阿民'] }];
    expect(who('遇到阿民', two)).toEqual([['min', 'ming']]);
  });
  it('兩個人名字完全相同時，列出兩人', () => {
    expect(who('遇到小美', [...ppl, { id: 'mei2', names: ['小美'] }])).toEqual([['mei', 'mei2']]);
  });
  it('較長的名稱優先；單字名稱只接受字形完全相符', () => {
    const w = [...ppl, { id: 'w', names: ['王'] }];
    expect(who('王副總來了', w)).toEqual([['wang']]);
    expect(who('老王來了', w)).toEqual([['w']]);
    expect(who('忘了帶', w)).toEqual([]);
  });
  it('英文名須是完整單字', () => {
    const al = [{ id: 'al', names: ['Al'] }];
    expect(who('he also came', al)).toEqual([]);
    expect(who('跟AL聊天', al)).toEqual([['al']]);
  });
  it('同一個人出現兩次會標示兩處', () => expect(who('阿明說阿明會來')).toEqual([['ming'], ['ming']]));
  it('回傳的位置對得上原文', () => {
    const text = '今天遇到阿名和Lisa';
    expect(parseUtterance(text, ppl, T).names.map((n) => text.slice(n.start, n.end))).toEqual(['阿名', 'Lisa']);
  });
});

describe('交辦', () => {
  it.each([
    ['跟阿明說，下週三前給我新機台的報價單，王副總也在。', 'byMe', 'ming', '新機台的報價單', '2026-12-30'],
    ['跟阿名說，下週三前給我報價單', 'byMe', 'ming', '報價單', '2026-12-30'],
    ['跟阿明講下週三之前給我報價單', 'byMe', 'ming', '報價單', '2026-12-30'],
    ['請小陳明天交測試報告', 'byMe', 'chen', '交測試報告', '2026-12-25'],
    ['麻煩Lisa更新系統文件', 'byMe', 'lisa', '更新系統文件', null],
    ['我叫小美把合約影本寄出去', 'byMe', 'mei', '合約影本寄出去', null],
    ['王副總要我下週五做年度預算簡報', 'toMe', 'wang', '做年度預算簡報', '2027-01-01'],
    ['剛剛遇到阿明，他家的貓生病了，王副總請我月底以前交預算', 'toMe', 'wang', '交預算', '2026-12-31'],
    ['請阿明報價，12/30前', 'byMe', 'ming', '報價', '2026-12-30'],
  ])('%s', (text, direction, id, content, dueDate) => {
    expect(taskOf(text)).toEqual({ direction, candidates: [id], content, dueDate });
  });
  it.each([
    ['跟阿明說下週三前給我新機台的報價單王副總也在', '新機台的報價單'],
    ['請小陳明天交測試報告小美也會幫忙', '交測試報告'],
    ['請小陳把報告交給王副總', '報告交給王副總'],
  ])('沒有標點：「%s」的交辦是「%s」', (text, content) => expect(taskOf(text)).toMatchObject({ content }));
  it('下一句的日期不是期限，除非整句就只有期限', () => {
    expect(taskOf('請小美寄合約，明天我要開會')).toMatchObject({ content: '寄合約', dueDate: null });
    expect(taskOf('請小美寄合約，明天以前')).toMatchObject({ content: '寄合約', dueDate: '2026-12-25' });
  });
  it.each(['新同事他叫阿明，在研發部', '今天跟小美在茶水間聊到她的貓', '遇到阿明', '跟阿明說', '請阿明', ''])('「%s」不是交辦', (text) => expect(taskOf(text)).toBeNull());
});

it.each<[string, string[]]>([
  ['每週五要交週報', ['做:交週報@12-25*week']],
  ['我每週五都要交週報', ['做:交週報@12-25*week']],
  ['王副總要我每週四交進度', ['做wang:交進度@12-24*week']],
  ['請他每月5號給我對帳單', ['等:對帳單@01-05*month-5']],
  ['他每週四給我報表', ['等:報表@12-24*week']],
  ['跟阿明說，每兩週的週一給我進度', ['等ming:進度@12-28*2weeks']],
  ['每天寄日報', ['做:寄日報@12-24*day']],
  ['每週五下班前要交週報', ['做:交週報@12-25*week']],
  ['請他週五下班前給我報價單', ['等:報價單@12-25']],
  ['每天都很忙', []],
  ['他每週五都去打球', []],
  ['我們每週一次例會', []],
  ['請他下週三前給我報價單', ['等:報價單@12-30']],
])('重複的事：%s', (text, expected) => {
  expect(todosOf(text).map((t) => `${t.direction === 'byMe' ? '等' : '做'}${t.candidates.join('/')}:${t.content}@${t.dueDate?.slice(5)}${t.repeat ? `*${t.repeat}` : ''}`)).toEqual(expected);
});

describe('對話裡的事項', () => {
  it.each([
    // 用「他」代替名字
    ['請他明天寄合約', ['等:寄合約@12-25']],
    ['他要我月底前交預算', ['做:交預算@12-31']],
    ['跟他說下週三前給我報價單', ['等:報價單@12-30']],
    ['跟她說把合約寄出去', ['等:合約寄出去']],
    // 自己要做的
    ['我要寄合約給他', ['做:寄合約給他']],
    ['記得訂會議室', ['做:訂會議室']],
    ['聊到新機台，我明天要準備簡報', ['做:準備簡報@12-25']],
    ['下週三要開會', ['做:開會@12-30']],
    ['明天下午三點要開會', ['做:下午三點開會@12-25']],
    ['我答應他後天回覆', ['做:回覆@12-26']],
    ['12/30前完成測試報告', ['做:完成測試報告@12-30']],
    ['跟阿明說我會寄合約', ['做:寄合約']],
    ['跟阿明說，我會寄合約', ['做:寄合約']],
    ['寄合約給小美', ['做:寄合約給小美']],
    ['下週一交報告', ['做:交報告@12-28']],
    ['打電話給客戶', ['做:打電話給客戶']],
    ['提醒阿明繳費', ['做:提醒阿明繳費']],
    ['開會討論新系統，會後要寄會議記錄給大家', ['做:寄會議記錄給大家']],
    ['老闆要我明天去台中', ['做:去台中@12-25']],
    ['王副總交代我寄合約，還要我通知各部門', ['做wang:寄合約', '做:通知各部門']],
    ['發票要在25號前送件', ['做:發票要送件@12-25']],
    // 等對方做的
    ['阿明說報價單下週三給我', ['等ming:報價單給我@12-30']],
    ['他明天會給我報價單', ['等:會給我報價單@12-25']],
    ['阿明下週三前交報告', ['等ming:交報告@12-30']],
    ['下週三前給我報價單', ['等:報價單@12-30']],
    ['麻煩明天回覆', ['等:回覆@12-25']],
    ['跟他說我要報價單', ['等:報價單']],
    // 好幾件事
    ['請小陳明天交測試報告，也請小美寄合約，我要訂會議室', ['等chen:交測試報告@12-25', '等mei:寄合約', '做:訂會議室']],
    ['請他寄合約\n我要訂會議室\n記得回電話', ['等:寄合約', '做:訂會議室', '做:回電話']],
    ['待辦：寄合約、訂會議室，回電話', ['做:寄合約', '做:訂會議室', '做:回電話']],
    ['聊了新案子\n代辦事項：\n1. 寄合約 12/30\n2. 訂會議室', ['做:寄合約@12-30', '做:訂會議室']],
    ['交辦：明天寄合約', ['等:寄合約@12-25']],
  ])('%s', (text, want) => expect(short(text)).toEqual(want));

  it.each([
    '他說下個月要換主管', '他明天要去日本', '他月底前要離職', '他請我吃飯', '請他喝咖啡', '他給我一張名片', '今天他給我一張名片', '他要我的電話',
    '昨天要開會', '上週三要開會', '我已經寄合約了', '要不要一起吃飯', '要是下雨就取消', '跟小美說她的貓很可愛', '跟他說合約寄了', '他會彈吉他', '我會計算', '請假三天', '交情很好', '交貨很慢', '傳說中的主管', '送貨送得很慢', '寄了合約', '不需要我', '回家路上聊到', '補記：昨天一起開會', '其他要點',
  ])('「%s」不算', (text) => expect(short(text)).toEqual([]));

  it('記得是從哪一句找到的，內容前面多寫字也不變', () => {
    const source = (t: string) => parseUtterance(t, ppl, T).todos.map((x) => x.source);
    expect(source('請他寄合約，我要訂會議室')).toEqual(['請他寄合約', '我要訂會議室']);
    expect(source('聊很久，請他寄合約')).toEqual(['請他寄合約']);
  });
});

it('沒有認出任何人時不拋出錯誤', () => {
  expect(parseUtterance('今天天氣很好', ppl, T)).toMatchObject({ names: [], todos: [] });
  expect(parseUtterance('今天天氣很好', [], T).names).toEqual([]);
});
it('500 人、2,000 字的內容少於 50ms', () => {
  const many = Array.from({ length: 500 }, (_, i) => ({ id: `p${i}`, names: [`陳${String.fromCharCode(0x4e00 + i * 7)}${String.fromCharCode(0x5200 + i * 5)}`, `小${String.fromCharCode(0x4e00 + i * 7)}`] }));
  const text = '跟阿明說，下週三前給我新機台的報價單。'.repeat(105).slice(0, 2000);
  parseUtterance(text, many, T);
  const t0 = performance.now();
  parseUtterance(text, many, T);
  expect(performance.now() - t0).toBeLessThan(50);
});
