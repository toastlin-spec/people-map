import { expect, test, type Page } from '@playwright/test';
import { person, task } from '../src/test/factory';
import { NOW, seed } from './seed';

const rows = {
  person: [person('ming', { alias: '阿明' })],
  task: [task('a', '逾期的', '2026-12-22'), task('b', '今天的', '2026-12-24', 'toMe'), task('c', '明天的', '2026-12-25')],
};
interface Setup { iphone?: boolean; installed?: boolean; supported?: boolean; permission?: string }
type W = { __badge: number[]; __asked: number };

async function open(page: Page, { iphone = true, installed = true, supported = true, permission = 'granted' }: Setup = {}, hash = '#settings') {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript((o) => {
    const w = window as never as W;
    w.__badge = [];
    w.__asked = 0;
    const set = (k: string, value: unknown) => Object.defineProperty(navigator, k, { configurable: true, value });
    if (o.iphone) {
      set('userAgent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15');
      set('vendor', 'Apple Computer, Inc.');
    }
    set('standalone', o.installed);
    if (o.supported) {
      set('setAppBadge', async (n: number) => { w.__badge.push(n); });
      set('clearAppBadge', async () => { w.__badge.push(0); });
    } else {
      delete (Navigator.prototype as never as Record<string, unknown>).setAppBadge;
      delete (Navigator.prototype as never as Record<string, unknown>).clearAppBadge;
    }
    const N = { permission: sessionStorage.getItem('asked') ? o.permission : 'default', requestPermission: async () => {
      w.__asked++;
      sessionStorage.setItem('asked', '1');
      return (N.permission = o.permission);
    } };
    Object.defineProperty(window, 'Notification', { configurable: true, value: N });
  }, { iphone, installed, supported, permission });
  await seed(page, rows, hash);
}
const area = (page: Page) => page.getByRole('region', { name: '圖示上的數字' });
const toggle = (page: Page) => area(page).getByRole('switch', { name: '在 App 圖示顯示到期件數' });
const last = (page: Page) => page.evaluate(() => (window as never as W).__badge.at(-1));

test('預設關閉；打開後顯示今天到期加逾期，完成後減少，關掉就清除', async ({ page }) => {
  await open(page);
  await expect(toggle(page)).not.toBeChecked();
  expect(await last(page)).toBeUndefined();
  await toggle(page).click();
  await expect(toggle(page)).toBeChecked();
  await expect(area(page)).toContainText('今天到期 1 件');
  await expect(area(page)).toContainText('逾期 1 件');
  await expect.poll(() => last(page)).toBe(2);
  await page.goto('/#tasks');
  await page.getByRole('button', { name: '完成：逾期的' }).click();
  await expect.poll(() => last(page)).toBe(1);
  await page.getByRole('button', { name: '完成：今天的' }).click();
  await expect.poll(() => last(page)).toBe(0);
  await page.reload();
  await page.getByRole('button', { name: /^已完成|明天的/ }).first().waitFor();
  await expect.poll(() => last(page)).toBe(0);
  await page.goto('/#settings');
  await expect(toggle(page)).toBeChecked();
  await toggle(page).click();
  await expect(toggle(page)).not.toBeChecked();
  await expect(area(page)).not.toContainText('逾期');
});

test('不允許通知時不會打開，並說明怎麼處理', async ({ page }) => {
  await open(page, { permission: 'denied' });
  await toggle(page).click();
  await expect(area(page).getByRole('alert')).toContainText('設定');
  await expect(toggle(page)).not.toBeChecked();
  expect(await last(page)).toBeUndefined();
});

test('iPhone 的瀏覽器裡沒有開關，說明要從主畫面打開', async ({ page }) => {
  await open(page, { installed: false, supported: false });
  await expect(area(page)).toContainText('從主畫面的圖示打開');
  await expect(toggle(page)).toHaveCount(0);
});

test('電腦要先安裝；安裝後不必允許通知', async ({ page }) => {
  await open(page, { iphone: false, installed: false });
  await expect(area(page)).toContainText('安裝');
  await expect(toggle(page)).toHaveCount(0);
  const app = await page.context().newPage();
  await open(app, { iphone: false });
  await toggle(app).click();
  await expect.poll(() => last(app)).toBe(2);
  expect(await app.evaluate(() => (window as never as W).__asked)).toBe(0);
});

test('不支援的裝置只說明原因', async ({ page }) => {
  await open(page, { supported: false });
  await expect(area(page)).toContainText('不支援');
  await expect(toggle(page)).toHaveCount(0);
});

test('清除這台裝置的資料時，數字也清掉', async ({ page }) => {
  await open(page);
  await toggle(page).click();
  await expect.poll(() => last(page)).toBe(2);
  await page.evaluate(() => Object.defineProperty(navigator, 'clearAppBadge', { configurable: true, value: async () => sessionStorage.setItem('cleared', '1') }));
  await page.getByRole('button', { name: '清除這台裝置的資料' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '清除' }).click();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('cleared')).catch(() => null)).toBe('1');
});
