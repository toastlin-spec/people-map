import { expect, test, type Page } from '@playwright/test';
import { person, record, task } from '../src/test/factory';
import { NOW, seed } from './seed';

const rows = {
  person: [person('ming', { alias: '阿明', department: '採購部' }), person('chen', { alias: '小陳' }), person('gone', { alias: '小王', deletedAt: 1 })],
  record: [record('r1', ['ming'], '聊新機台')],
  task: [
    task('a', '合約影本', null),
    task('b', '報價單', '2026-12-30', 'byMe', { recordId: 'r1' }),
    task('c', '測試報告', '2026-12-22', 'byMe', { personId: 'chen' }),
    task('d', '年度預算', '2027-01-08', 'toMe'),
    task('e', '早就做完', null, 'byMe', { doneAt: 1 }),
    task('f', '刪掉的', null, 'byMe', { deletedAt: 1 }),
    task('g', '離職交接', null, 'byMe', { personId: 'gone', createdAt: 9 }),
  ],
};
const items = (page: Page) => page.getByRole('list', { name: '未完成' }).getByRole('listitem');
const done = (page: Page) => page.getByRole('list', { name: '已完成' }).getByRole('listitem');

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await seed(page, rows, '#tasks');
});

test('分頁數量只算未完成，逾期排最前，沒有期限排最後', async ({ page }) => {
  await expect(page.getByRole('button', { name: '全部 5' })).toHaveAttribute('aria-pressed', 'true');
  await expect(items(page)).toHaveText([/測試報告.*我交辦給小陳/s, /報價單/, /年度預算.*我要做，和阿明有關/s, /合約影本/, /離職交接/]);
  await page.getByRole('button', { name: '我交辦的 4' }).click();
  await expect(items(page)).toHaveText([/測試報告.*小陳.*12\/22（二）.*逾期 2 天/s, /報價單.*阿明.*12\/30（三）/s, /合約影本.*阿明.*沒有期限/s, /離職交接.*已刪除的人/s]);
  await page.getByRole('button', { name: '我要做的 1' }).click();
  await expect(items(page)).toHaveText([/年度預算.*2027\/1\/8（五）/s]);
});

test('打勾後移到收合的已完成，可以取消', async ({ page }) => {
  await page.getByRole('button', { name: '我交辦的 4' }).click();
  await page.getByRole('button', { name: '完成：報價單' }).click();
  await expect(page.getByRole('button', { name: '我交辦的 3' })).toBeVisible();
  await expect(done(page).first()).toBeHidden();
  await page.getByText('已完成 2').click();
  await expect(done(page)).toHaveText([/報價單/, /早就做完/]);
  await page.getByRole('button', { name: '取消完成：報價單' }).click();
  await expect(items(page)).toHaveCount(4);
  await page.reload();
  await expect(page.getByRole('button', { name: '我交辦的 4' })).toBeVisible();
});

test('可以修改內容、期限、對象，也可以刪除', async ({ page }) => {
  await page.getByRole('button', { name: '修改：報價單' }).click();
  const d = page.getByRole('dialog', { name: '待辦事項' });
  await d.getByLabel('要做什麼').fill('新報價單');
  await d.getByLabel('期限').fill('2026-12-25');
  await d.getByRole('button', { name: /對象/ }).click();
  await page.getByRole('dialog', { name: '選擇人物' }).getByRole('button', { name: /小陳/ }).click();
  await d.getByRole('button', { name: '完成' }).click();
  await expect(items(page).nth(1)).toHaveText(/新報價單.*小陳.*12\/25（五）/s);
  await page.getByRole('button', { name: '修改：新報價單' }).click();
  await d.getByRole('button', { name: '刪除待辦' }).click();
  await expect(items(page)).toHaveCount(4);
});

test('有期限才有「加到日曆」，以新分頁開啟', async ({ page }) => {
  const link = items(page).nth(1).getByRole('link', { name: '加到日曆' });
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('href', /action=TEMPLATE.*dates=20261230\/20261231/);
  await expect(items(page).nth(3).getByRole('link')).toHaveCount(0);
});

test('人物卡上也能打勾完成', async ({ page }) => {
  await page.goto('/#person-chen');
  await page.getByRole('button', { name: '完成：測試報告' }).click();
  await expect(page.getByRole('region', { name: '還沒完成' })).toBeHidden();
});
