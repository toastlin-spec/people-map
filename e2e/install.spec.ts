import { devices, expect, test, type Page } from '@playwright/test';
import { person, relation } from '../src/test/factory';
import { seed } from './seed';

test.use({ userAgent: devices['iPhone 13'].userAgent });
const hint = (page: Page) => page.getByRole('region', { name: '加到主畫面' });

test('iPhone Safari：說明怎麼加到主畫面，以及兩邊資料分開；看過就不再出現，設定頁仍可查看', async ({ page }) => {
  await page.goto('/');
  await expect(hint(page)).toContainText(/分享.*加入主畫面.*主畫面的圖示/s);
  await expect(hint(page)).toContainText('資料是分開的');
  await hint(page).getByRole('button', { name: '知道了' }).click();
  await expect(hint(page)).toBeHidden();
  await page.reload();
  await expect(page.getByRole('region', { name: '關係圖' })).toBeVisible();
  await expect(hint(page)).toBeHidden();
  await page.goto('/#settings');
  await expect(hint(page)).toBeVisible();
  await expect(hint(page).getByRole('button', { name: '知道了' })).toBeHidden();
});

test('已經在 Safari 記了資料時，提醒先同步再換到主畫面', async ({ page }) => {
  await page.goto('/');
  await expect(hint(page)).toBeVisible();
  await expect(hint(page)).not.toContainText('已經有');
  await seed(page, { person: [person('a', { name: '王小美' }), person('b', { name: '林大同' })], relation: [relation('colleague', 'me', 'a')] });
  await expect(hint(page)).toContainText('這裡已經有 2 個人的資料');
  await expect(hint(page)).toContainText('先連結 Google 同步');
});

test('從主畫面開啟時不顯示', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  await page.goto('/');
  await expect(page.getByRole('region', { name: '關係圖' })).toBeVisible();
  await expect(hint(page)).toBeHidden();
  await page.goto('/#settings');
  await expect(page.getByRole('heading', { name: '設定' })).toBeVisible();
  await expect(hint(page)).toBeHidden();
});

test.describe('其他裝置', () => {
  test.use({ userAgent: devices['Desktop Chrome'].userAgent });
  test('不顯示 iPhone 的步驟', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('region', { name: '關係圖' })).toBeVisible();
    await expect(hint(page)).toBeHidden();
  });
});
