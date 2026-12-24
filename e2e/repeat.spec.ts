import { expect, test, type Page } from '@playwright/test';
import { person, relation, task } from '../src/test/factory';
import { NOW, seed } from './seed';

const rows = {
  person: [person('wang', { alias: '王副總' }), person('ming', { name: '陳志明', alias: '阿明' })],
  relation: [relation('colleague', 'me', 'ming')],
  task: [task('a', '交週報', '2026-12-25', 'toMe', { personId: 'wang' }), task('b', '借用單', null)],
};
const items = (page: Page) => page.getByRole('list', { name: '未完成' }).getByRole('listitem');
const dialog = (page: Page) => page.getByRole('dialog', { name: '待辦事項' });
const chip = (page: Page, name: string) => dialog(page).getByRole('radio', { name });

test.beforeEach(({ page }) => page.clock.setFixedTime(NOW));

test('設定每週重複，打勾後自動排下一次；取消打勾就收回', async ({ page }) => {
  await seed(page, rows, '#tasks');
  await page.getByRole('button', { name: '修改：交週報' }).click();
  await expect(chip(page, '不重複')).toBeChecked();
  await dialog(page).getByText('每週五', { exact: true }).click();
  await expect(dialog(page).getByText('打勾後，自動排下一次：2027/1/1（五）')).toBeVisible();
  await dialog(page).getByRole('button', { name: '完成' }).click();
  await expect(items(page).first()).toHaveText(/交週報.*12\/25（五）.*每週五/s);

  await page.getByRole('button', { name: '完成：交週報' }).click();
  await expect(items(page).first()).toHaveText(/交週報.*2027\/1\/1（五）.*每週五/s);
  await page.getByText('已完成 1').click();
  await expect(page.getByRole('list', { name: '已完成' }).getByRole('listitem')).toHaveText([/交週報.*12\/25/s]);
  await page.getByRole('button', { name: '取消完成：交週報' }).click();
  await expect(items(page)).toHaveCount(2);
  await expect(items(page).first()).toHaveText(/12\/25（五）/);
});

test('改期限時，選項跟著改；清除期限就不重複', async ({ page }) => {
  await seed(page, rows, '#tasks');
  await page.getByRole('button', { name: '修改：交週報' }).click();
  await dialog(page).getByText('每月 25 號').click();
  await dialog(page).getByLabel('期限').fill('2027-01-08');
  await expect(chip(page, '每月 8 號')).toBeChecked();
  await expect(chip(page, '每週五')).toBeVisible();
  await dialog(page).getByRole('button', { name: '清除期限' }).click();
  await expect(dialog(page).getByText('先填期限，才能設定重複')).toBeVisible();
  await dialog(page).getByRole('button', { name: '完成' }).click();
  await expect(items(page).first()).toHaveText(/交週報.*沒有期限/s);
  await expect(items(page).first()).not.toHaveText(/每月|每週/);
});

test('對話裡寫「每週五要交週報」，會自動設定重複', async ({ page }) => {
  await seed(page, { ...rows, task: [] }, '#talk-ming');
  await page.getByLabel('聊了什麼').fill('他要我每週五交週報');
  await expect(page.getByRole('region', { name: '待辦' }).getByRole('button', { name: '修改：交週報' })).toHaveText(/12\/25（五）前.*每週五/s);
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByRole('button', { name: '儲存' })).toBeHidden();
  await page.goto('/#tasks');
  await expect(items(page)).toHaveText([/交週報.*每週五/s]);
});

test('修改對話時，待辦的重複方式不會不見', async ({ page }) => {
  await seed(page, { ...rows, task: [] }, '#talk-ming');
  await page.getByLabel('聊了什麼').fill('他要我每週五交週報');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByRole('button', { name: '儲存' })).toBeHidden();
  await page.goto('/#person-ming');
  await page.locator('a[href^="#record-"]').first().click();
  await page.getByLabel('聊了什麼').fill('他要我每週五交週報，很急');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByRole('button', { name: '儲存' })).toBeHidden();
  await page.goto('/#tasks');
  await expect(items(page)).toHaveText([/交週報.*每週五/s]);
});
