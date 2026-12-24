import { expect, test, type Page } from '@playwright/test';
import { person, task } from '../src/test/factory';
import { seed } from './seed';

const at = (d: number) => new Date(2026, 11, d, 10).getTime();
const rows = {
  person: [person('chen', { name: '陳柏宇', alias: '小陳' }), person('ming', { alias: '阿明' }), person('gone', { alias: '小王', deletedAt: 1 })],
  task: [
    task('a', '測試報告初稿', '2026-12-22', 'byMe', { personId: 'chen', nudgedAt: at(23) }),
    task('b', '測試機台借用單', '2026-12-31', 'byMe', { personId: 'chen' }),
    task('c', '寄樣品', '2026-12-31', 'toMe', { personId: 'chen' }),
    task('d', '報價單', null, 'byMe', { personId: 'ming' }),
    task('e', '交接', null, 'byMe', { personId: 'gone', createdAt: 9 }),
  ],
};
type Shared = { __shared: string[]; __copied: string[]; __fail?: string };
const row = (page: Page, text: string) => page.getByRole('list', { name: '未完成' }).getByRole('listitem').filter({ hasText: text });
const dialog = (page: Page) => page.getByRole('dialog', { name: '催一下陳柏宇' });
const message = (page: Page) => dialog(page).getByLabel(/訊息/);
const shared = (page: Page) => page.evaluate(() => (window as never as Shared).__shared);
const copied = (page: Page) => page.evaluate(() => (window as never as Shared).__copied);

async function open(page: Page, share = true) {
  await page.clock.setFixedTime(new Date(2026, 11, 25, 10));
  await page.addInitScript((canShare) => {
    const w = window as never as Shared;
    w.__shared = [];
    w.__copied = [];
    Object.defineProperty(navigator, 'share', { configurable: true, value: canShare ? async ({ text }: { text: string }) => {
      if (w.__fail) throw new DOMException('x', w.__fail);
      w.__shared.push(text);
    } : undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => {
      if (w.__fail) throw new DOMException('x', w.__fail);
      w.__copied.push(t);
    } } });
  }, share);
  await seed(page, rows, '#tasks');
}
const nudge = (page: Page, text: string) => row(page, text).getByRole('button', { name: /^催一下/ }).click();

test('只有我交辦的、對象還在的才能催；訊息寫好後分享，並記下催過', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('button', { name: /^催一下/ })).toHaveCount(3);
  await expect(row(page, '寄樣品').getByRole('button', { name: /^催一下/ })).toHaveCount(0);
  await expect(row(page, '測試報告初稿')).toContainText('12/23 催過');
  await nudge(page, '測試機台借用單');
  // 按下的那件和已逾期的先勾好
  await expect(dialog(page).getByRole('checkbox', { name: /測試報告初稿/ })).toBeChecked();
  await expect(dialog(page).getByRole('checkbox', { name: /測試機台借用單/ })).toBeChecked();
  await expect(message(page)).toHaveValue(/^小陳您好，想跟您確認這 2 件事的進度：\n1\. 測試報告初稿/);
  await dialog(page).getByRole('checkbox', { name: /測試報告初稿/ }).uncheck();
  await expect(message(page)).toHaveValue('小陳您好，想跟您確認「測試機台借用單」，預計 12/31（四）完成，請問目前進度如何？謝謝。');
  await dialog(page).getByRole('button', { name: '傳送' }).click();
  await expect(dialog(page)).toBeHidden();
  expect(await shared(page)).toEqual(['小陳您好，想跟您確認「測試機台借用單」，預計 12/31（四）完成，請問目前進度如何？謝謝。']);
  await expect(row(page, '測試機台借用單')).toContainText('今天催過');
  await expect(row(page, '測試報告初稿')).toContainText('12/23 催過');
});

test('取消分享不算催過，訊息還在', async ({ page }) => {
  await open(page);
  await nudge(page, '測試機台借用單');
  await message(page).fill('自己寫的');
  await page.evaluate(() => { (window as never as Shared).__fail = 'AbortError'; });
  await dialog(page).getByRole('button', { name: '傳送' }).click();
  await expect(message(page)).toHaveValue('自己寫的');
  await expect(dialog(page).getByRole('alert')).toHaveCount(0);
  await dialog(page).getByRole('button', { name: '取消' }).click();
  await expect(row(page, '測試機台借用單')).not.toContainText('催過');
});

test('自己改過的訊息，再勾選也不會被蓋掉；可以依勾選重寫', async ({ page }) => {
  await open(page);
  await nudge(page, '測試報告初稿');
  await message(page).fill('小陳，報告好了嗎');
  await dialog(page).getByRole('checkbox', { name: /借用單/ }).check();
  await expect(message(page)).toHaveValue('小陳，報告好了嗎');
  await dialog(page).getByRole('button', { name: '依勾選重寫' }).click();
  await expect(message(page)).toHaveValue(/這 2 件事/);
  await expect(dialog(page).getByRole('button', { name: '依勾選重寫' })).toBeHidden();
});

test('不能分享的裝置只有複製；複製後記下催過', async ({ page }) => {
  await open(page, false);
  await nudge(page, '測試報告初稿');
  await expect(dialog(page).getByRole('button', { name: '傳送' })).toHaveCount(0);
  await dialog(page).getByRole('button', { name: '複製文字' }).click();
  await expect(dialog(page).getByRole('status')).toHaveText('已複製，到 LINE 或郵件貼上就能傳送');
  expect(await copied(page)).toHaveLength(1);
  await dialog(page).getByRole('button', { name: '關閉' }).click();
  await expect(row(page, '測試報告初稿')).toContainText('今天催過');
});

test('分享或複製失敗時說明怎麼辦，不記催過', async ({ page }) => {
  await open(page);
  await nudge(page, '測試機台借用單');
  await page.evaluate(() => { (window as never as Shared).__fail = 'NotAllowedError'; });
  await dialog(page).getByRole('button', { name: '傳送' }).click();
  await expect(dialog(page).getByRole('alert')).toHaveText('沒辦法開啟分享，請改用「複製文字」');
  await dialog(page).getByRole('button', { name: '複製文字' }).click();
  await expect(dialog(page).getByRole('alert')).toHaveText('沒辦法自動複製，請長按上面的訊息自己複製');
  await dialog(page).getByRole('button', { name: '取消' }).click();
  await expect(row(page, '測試機台借用單')).not.toContainText('催過');
});

test('全部取消勾選就不能傳送；人物卡上也能催', async ({ page }) => {
  await open(page);
  await page.goto('/#person-chen');
  await page.getByRole('button', { name: '催一下：測試報告初稿' }).click();
  await dialog(page).getByRole('checkbox', { name: /測試報告初稿/ }).uncheck();
  await expect(dialog(page).getByRole('button', { name: '傳送' })).toBeDisabled();
  await expect(dialog(page).getByRole('button', { name: '複製文字' })).toBeDisabled();
});
