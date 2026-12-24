import { expect, test } from '@playwright/test';
import { person, record } from '../src/test/factory';
import { NOW, seed } from './seed';

const people = [
  person('ming', { alias: '阿明', department: '採購部', clue: '戴眼鏡' }),
  person('mei', { alias: '小美', department: '採購部' }),
  ...Array.from({ length: 12 }, (_, i) => person(`p${i}`, { alias: `同事${i}` })),
];
const records = [record('r1', ['ming'], '聊新機台', { occurredAt: NOW.getTime() }), ...Array.from({ length: 60 }, (_, i) => record(`x${i}`, ['mei'], `例會 ${i}`, { occurredAt: 1000 + i }))];

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await seed(page, { person: people, record: records }, '#search');
});

test('沒輸入時顯示最近往來的 10 人', async ({ page }) => {
  const list = page.getByRole('region', { name: '最近往來' }).getByRole('listitem');
  await expect(list).toHaveCount(10);
  await expect(list.first()).toContainText('阿明');
});

test('結果分成人物和記錄；看完人物卡返回後，搜尋的字還在', async ({ page }) => {
  await page.getByRole('searchbox').fill('採購 眼鏡');
  await expect(page.getByRole('region', { name: '人物' }).getByRole('listitem')).toHaveText([/阿明/]);
  await page.getByRole('searchbox').fill('機台');
  await expect(page.getByRole('region', { name: '記錄' }).getByRole('listitem')).toHaveText([/今天 12\/24（四）14:32.*聊新機台.*阿明/s]);
  await page.getByRole('region', { name: '記錄' }).getByRole('link').click();
  await expect(page.getByRole('heading', { name: '修改記錄' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('searchbox')).toHaveValue('機台');
});

test('找不到時說明；結果太多時只列前 50 筆', async ({ page }) => {
  await page.getByRole('searchbox').fill('不存在的字');
  await expect(page.getByText('找不到「不存在的字」')).toBeVisible();
  await page.getByRole('searchbox').fill('例會');
  await expect(page.getByRole('region', { name: '記錄' }).getByRole('listitem')).toHaveCount(50);
  await expect(page.getByText('還有 10 筆，多輸入幾個字可以縮小範圍')).toBeVisible();
});
