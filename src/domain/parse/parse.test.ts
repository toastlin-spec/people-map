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
const taskOf = (text: string, people = ppl) => parseUtterance(text, people, T).task;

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
  it.each(['2月30號', '13/45', '3樓', '第5號機台', '百分之12/30份', '32號'])('「%s」不算日期', (text) => expect(findDates(text, T)).toEqual([]));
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
  it('字形完全相符者優先，只列他', () => {
    const two = [...ppl, { id: 'min', names: ['阿民'] }];
    expect(who('遇到阿民', two)).toEqual([['min']]);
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
  it.each(['新同事他叫阿明，在研發部', '今天跟小美在茶水間聊到她的貓', '遇到阿明', '跟阿明說', '請阿明', '下週三要開會', ''])('「%s」不是交辦', (text) => expect(taskOf(text)).toBeNull());
});

it('沒有認出任何人時不拋出錯誤', () => {
  expect(parseUtterance('今天天氣很好', ppl, T)).toMatchObject({ names: [], task: null });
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
