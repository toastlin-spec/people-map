import { expect, test, type Page } from '@playwright/test';
import { person, record, relation, task } from '../src/test/factory';
import { seed } from './seed';

const at = (d: number, h = 10) => new Date(2026, 11, d, h).getTime();
const rows = {
  person: [person('chen', { name: '陳柏宇', alias: '小陳', department: '研發部' }), person('mei', { name: '林小美', department: '業務部' })],
  relation: [relation('colleague', 'me', 'chen'), relation('colleague', 'me', 'mei')],
  record: [record('r1', ['chen'], '私人內容', { occurredAt: at(24) }), record('r2', ['chen', 'mei'], '私人內容', { occurredAt: at(22) }), record('r3', ['mei'], '上週', { occurredAt: at(15) })],
  task: [
    task('a', '訂會議室', null, 'toMe', { personId: 'mei', createdAt: at(21), doneAt: at(23) }),
    task('b', '測試報告初稿', '2026-12-22', 'byMe', { personId: 'chen', createdAt: at(21) }),
    task('c', '報價單', '2026-12-30', 'byMe', { personId: 'mei', createdAt: at(21) }),
  ],
};
const banner = (page: Page) => page.getByRole('region', { name: '每週回顧提醒' });
const heading = (page: Page) => page.getByRole('heading', { name: '每週回顧' });
const part = (page: Page, name: string) => page.getByRole('region', { name });
const friday = new Date(2026, 11, 25, 16);

async function fakeCopy(page: Page, ok = true) {
  await page.addInitScript((works) => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => {
      if (!works) throw new DOMException('x', 'NotAllowedError');
      (window as never as { __copied: string }).__copied = t;
    } } });
  }, ok);
}

test('從待辦頁打開，看到這週的整理，複製成週報', async ({ page }) => {
  await page.clock.setFixedTime(friday);
  await fakeCopy(page);
  await seed(page, rows, '#tasks');
  await page.getByRole('link', { name: '每週回顧' }).click();
  await expect(heading(page)).toBeVisible();
  await expect(page.getByText('12/21（一）到 12/27（日）')).toBeVisible();
  await expect(part(page, '完成的事').getByRole('listitem')).toHaveText([/訂會議室（林小美）\s*週三/]);
  await expect(part(page, '還沒完成').getByRole('listitem')).toHaveText([/測試報告初稿（陳柏宇）\s*逾期 3 天/]);
  await expect(part(page, '下週到期').getByRole('listitem')).toHaveText([/報價單（林小美）\s*週三/]);
  await expect(part(page, '聊過的人').getByRole('listitem')).toHaveText([/陳柏宇\s*2 次/, /林小美\s*1 次/]);
  await page.getByRole('button', { name: '複製成週報' }).click();
  await expect(page.getByRole('status')).toHaveText('已複製，不含聊天內容和聊過的人');
  const text = await page.evaluate(() => (window as never as { __copied: string }).__copied);
  expect(text).toMatch(/^週報 12\/21（一）到 12\/27（日）/);
  expect(text).not.toContain('私人內容');
  await page.getByRole('button', { name: '返回' }).click();
  await expect(page.getByRole('heading', { name: '待辦' })).toBeVisible();
});

test('可以往前翻到有資料的那週，不能翻到未來', async ({ page }) => {
  await page.clock.setFixedTime(friday);
  await seed(page, { ...rows, person: rows.person.map((p) => ({ ...p, createdAt: at(15) })) }, '#week');
  await expect(page.getByRole('button', { name: '下一週' })).toBeDisabled();
  await page.getByRole('button', { name: '上一週' }).click();
  await expect(page.getByText('12/14（一）到 12/20（日）')).toBeVisible();
  await expect(part(page, '聊過的人').getByRole('listitem')).toHaveText([/林小美\s*1 次/]);
  await expect(part(page, '下週到期').getByRole('listitem')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '上一週' })).toBeDisabled();
  await page.getByRole('button', { name: '下一週' }).click();
  await expect(page.getByText('12/21（一）到 12/27（日）')).toBeVisible();
});

test('自動複製失敗時，顯示文字讓使用者自己複製', async ({ page }) => {
  await page.clock.setFixedTime(friday);
  await fakeCopy(page, false);
  await seed(page, rows, '#week');
  await page.getByRole('button', { name: '複製成週報' }).click();
  await expect(page.getByLabel('週報文字')).toHaveValue(/^週報 12\/21/);
});

test('週五在地圖上提醒，看過就不再出現；下週五再提醒', async ({ page }) => {
  await page.clock.setFixedTime(friday);
  await seed(page, rows);
  await expect(banner(page)).toBeVisible();
  await banner(page).getByRole('link', { name: '看回顧' }).click();
  await expect(heading(page)).toBeVisible();
  await page.getByRole('button', { name: '返回' }).click();
  await expect(page.getByRole('region', { name: '關係圖' })).toBeVisible();
  await expect(banner(page)).toBeHidden();
  await page.reload();
  await expect(page.getByRole('region', { name: '關係圖' })).toBeVisible();
  await expect(banner(page)).toBeHidden();
  await page.clock.setFixedTime(new Date(2027, 0, 1, 9));
  await page.goto('/#talk-chen');
  await page.getByLabel('聊了什麼').fill('新年快樂');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByRole('button', { name: '儲存' })).toBeHidden();
  await page.goto('/#map');
  await page.reload();
  await expect(banner(page)).toBeVisible();
  await banner(page).getByRole('button', { name: '不用了' }).click();
  await expect(banner(page)).toBeHidden();
});

test('週四，或這週沒有任何記錄時，不提醒', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 24, 16));
  await seed(page, rows);
  await expect(page.getByRole('region', { name: '關係圖' })).toBeVisible();
  await expect(banner(page)).toBeHidden();
  await page.clock.setFixedTime(new Date(2027, 0, 8, 16));
  await page.reload();
  await expect(page.getByRole('region', { name: '關係圖' })).toBeVisible();
  await expect(banner(page)).toBeHidden();
});
