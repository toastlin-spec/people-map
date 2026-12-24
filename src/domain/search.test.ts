import { expect, it } from 'vitest';
import { me, person, record, task } from '../test/factory';
import { search } from './search';

const d = {
  people: [
    me(),
    person('ming', { alias: '阿明', department: '採購部', clue: '三樓、戴眼鏡', tags: ['登山'] }),
    person('mei', { alias: '小美', department: '採購部' }),
    person('lisa', { name: 'Lisa 許', title: '工程師' }),
    person('gone', { alias: '眼鏡行', deletedAt: 1 }),
    person('unk', { clue: '戴眼鏡的採購', deletedAt: 1, mergedInto: 'ming' }),
  ],
  records: [
    record('r0', ['mei'], '聊機台', { occurredAt: 5 }),
    record('r1', ['ming'], '聊機台', { occurredAt: 9 }),
    record('r2', ['ming'], '報價單取消', { deletedAt: 1 }),
  ],
  tasks: [task('t1', '報價單', null, 'byMe', { recordId: 'r1' }), task('t2', '合約', null, 'byMe', { recordId: 'r1', deletedAt: 1 })],
};

it('多個詞可分散在不同欄位，但要全部符合', () => expect(search('採購 眼鏡', d).people).toEqual(['ming']));
it('標籤和職位也找得到', () => {
  expect(search('登山', d).people).toEqual(['ming']);
  expect(search('工程', d).people).toEqual(['lisa']);
});
it('全形、大小寫視為相同', () => expect(search('ＬＩＳＡ', d).people).toEqual(['lisa']));
it('記錄內容或所屬交辦符合，由新到舊', () => {
  expect(search('報價單', d).records).toEqual(['r1']);
  expect(search('機台', d).records).toEqual(['r1', 'r0']);
  expect(search('合約', d).records).toEqual([]);
});
it('可以用人名加內容找記錄', () => expect(search('小美 機台', d).records).toEqual(['r0']));
it('只有空白時沒有結果', () => expect(search('   ', d)).toEqual({ people: [], records: [] }));
it('500 人、5,000 筆記錄時少於 100ms', () => {
  const people = Array.from({ length: 500 }, (_, i) => person(`p${i}`, { alias: `同事${i}`, department: '研發部', clue: '戴眼鏡' }));
  const records = Array.from({ length: 5000 }, (_, i) => record(`r${i}`, [`p${i % 500}`], `第${i}次聊到新機台的報價單和交期`.repeat(3)));
  const tasks = Array.from({ length: 2000 }, (_, i) => task(`t${i}`, '寄合約', null, 'byMe', { recordId: `r${i}` }));
  const t0 = performance.now();
  expect(search('同事7 報價', { people, records, tasks }).records.length).toBeGreaterThan(100);
  expect(performance.now() - t0).toBeLessThan(100);
});
