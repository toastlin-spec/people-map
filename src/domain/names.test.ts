import { expect, it } from 'vitest';
import { byId, person } from '../test/factory';
import { circleText, displayName, fitCircle, resolveId } from './names';

const ppl = byId(
  person('ming', { name: '陳志明', alias: '阿明' }),
  person('li', { name: '李經理' }),
  person('unk', { clue: '三樓戴眼鏡' }),
  person('photo', { avatarPhotoId: 'x' }),
  person('gone', { alias: '小王', deletedAt: 5 }),
  person('old', { clue: '戴眼鏡', deletedAt: 5, mergedInto: 'mid' }),
  person('mid', { deletedAt: 5, mergedInto: 'ming' }),
  person('x', { alias: '甲', deletedAt: 5, mergedInto: 'y' }),
  person('y', { alias: '乙', deletedAt: 5, mergedInto: 'x' }),
);

it.each([
  ['ming', '陳志明'],
  ['li', '李經理'],
  ['unk', '？三樓戴眼鏡'],
  ['photo', '？'],
  ['gone', '已刪除的人'],
  ['不存在', '已刪除的人'],
  ['old', '陳志明'],
])('displayName(%s) 是 %s', (id, name) => expect(displayName(id, ppl)).toBe(name));

it('沒填資料的「我」顯示為我', () => expect(displayName('me', byId(person('me', { isMe: true })))).toBe('我'));
it('連續合併會走到最後的人', () => expect(resolveId('old', ppl)).toBe('ming'));
it('互相合併時不會無限迴圈，且每個起點結果相同', () => {
  expect(resolveId('x', ppl)).toBe(resolveId('y', ppl));
});

it.each([
  ['有職務', { name: '王小美', alias: '小美', title: '會計' }, '會計'],
  ['沒有職務時用簡稱', { name: '王小美', alias: '會計' }, '會計'],
  ['職務和姓名相同時不重複', { name: '會計', title: '會計' }, ''],
  ['只有簡稱', { alias: '會計' }, ''],
  ['只有姓名', { name: '王小美' }, ''],
  ['只有簡稱和職務', { alias: '小美', title: '會計' }, '會計'],
])('圓圈裡的字：%s', (_, p, text) => expect(circleText(person('a', p))).toBe(text));

const fit = (text: string, inner = 48) => fitCircle(text, inner).lines;
it('三個字以內一行，四到六個字分兩行，更長的用「…」', () => {
  expect(fit('會計')).toEqual(['會計']);
  expect(fit('工程師')).toEqual(['工程師']);
  expect(fit('業務經理')).toEqual(['業務', '經理']);
  expect(fit('資深工程師')).toEqual(['資深', '工程師']);
  expect(fit('業務副總經理')).toEqual(['業務副', '總經理']);
  expect(fit('資深軟體工程師')).toEqual(['資深軟', '體工…']);
});
it('英文只在空白處換行', () => {
  expect(fit('PM')).toEqual(['PM']);
  expect(fit('Sales Rep')).toEqual(['Sales', 'Rep']);
  expect(fit('Manager')).toEqual(['Man…']);
});
it('小圓圈放得比較少，大圓圈四個字也是一行；字級都不小於 13', () => {
  expect(fit('業務副總經理', 44)).toEqual(['業務', '副…']);
  expect(fit('工程師', 44)).toEqual(['工程師']);
  expect(fit('業務經理', 80)).toEqual(['業務經理']);
  for (const inner of [44, 48, 80]) for (const t of ['會', '會計', '工程師', '資深軟體工程師', 'Sales Manager', '𠮷田𠮷田𠮷田𠮷田']) {
    const { lines, size } = fitCircle(t, inner);
    expect(size).toBeGreaterThanOrEqual(13);
    // 左右都要留白，不能貼到圓框
    for (const l of lines) if (!/[a-z]/i.test(l)) expect(Array.from(l).length * size).toBeLessThanOrEqual(inner * 0.92 + 0.01);
  }
});
