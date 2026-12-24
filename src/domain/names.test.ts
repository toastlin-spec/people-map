import { expect, it } from 'vitest';
import { byId, person } from '../test/factory';
import { avatarChar, displayName, resolveId } from './names';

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
  ['ming', '阿明'],
  ['li', '李經理'],
  ['unk', '？三樓戴眼鏡'],
  ['photo', '？'],
  ['gone', '已刪除的人'],
  ['不存在', '已刪除的人'],
  ['old', '阿明'],
])('displayName(%s) 是 %s', (id, name) => expect(displayName(id, ppl)).toBe(name));

it('沒填資料的「我」顯示為我', () => expect(displayName('me', byId(person('me', { isMe: true })))).toBe('我'));
it('連續合併會走到最後的人', () => expect(resolveId('old', ppl)).toBe('ming'));
it('互相合併時不會無限迴圈，且每個起點結果相同', () => {
  expect(resolveId('x', ppl)).toBe(resolveId('y', ppl));
});

it.each([['阿明', '明'], ['小美', '美'], ['王副總', '王'], ['Lisa', 'L'], ['阿', '阿'], ['？三樓', '？'], ['𠮷田', '𠮷']])('「%s」的圖示字是「%s」', (name, ch) => expect(avatarChar(name)).toBe(ch));
