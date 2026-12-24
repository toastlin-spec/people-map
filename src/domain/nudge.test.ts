import { expect, it } from 'vitest';
import { person, task } from '../test/factory';
import { callName, nudgeText } from './nudge';

const T = '2026-12-25';
const text = (...due: (string | null)[]) => nudgeText('小陳', due.map((d, i) => task(String(i), ['測試報告初稿', '借用單', '簽名'][i], d)), T);

it('一件：逾期、今天、還沒到、沒有期限', () => {
  expect(text('2026-12-22')).toBe('小陳您好，想跟您確認「測試報告初稿」，原訂 12/22（二）完成，請問目前進度如何？謝謝。');
  expect(text(T)).toBe('小陳您好，想跟您確認「測試報告初稿」，預計今天完成，請問目前進度如何？謝謝。');
  expect(text('2026-12-30')).toBe('小陳您好，想跟您確認「測試報告初稿」，預計 12/30（三）完成，請問目前進度如何？謝謝。');
  expect(text(null)).toBe('小陳您好，想跟您確認「測試報告初稿」，請問目前進度如何？謝謝。');
});
it('好幾件列成清單', () => {
  expect(text('2026-12-22', T, null)).toBe('小陳您好，想跟您確認這 3 件事的進度：\n1. 測試報告初稿，原訂 12/22（二）\n2. 借用單，預計今天\n3. 簽名\n再麻煩您回覆，謝謝。');
});
it('沒有勾選就沒有訊息；不知道名字就不寫稱呼', () => {
  expect(nudgeText('小陳', [], T)).toBe('');
  expect(nudgeText('', [task('a', '簽名', null)], T)).toBe('您好，想跟您確認「簽名」，請問目前進度如何？謝謝。');
});
it('稱呼先用簡稱，沒有才用姓名；不會把記憶線索寫進去', () => {
  expect(callName(person('a', { name: '陳柏宇', alias: '小陳' }))).toBe('小陳');
  expect(callName(person('a', { name: '陳柏宇' }))).toBe('陳柏宇');
  expect(callName(person('a', { clue: '三樓戴眼鏡' }))).toBe('');
});
