import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
let server: Server;
let version = 1;
let down = false;

// 自己的伺服器才能模擬「發佈新版」：service worker 的內容改變
test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    if (down) return void req.socket.destroy();
    const path = new URL(req.url!, 'http://x').pathname;
    const file = path === '/' ? '/index.html' : path;
    try {
      let body: Buffer | string = await readFile(join('dist-e2e', file));
      if (file === '/sw.js') body = `${body}\n// 版本 ${version}`;
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain', 'cache-control': 'no-store' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((ok) => server.listen(0, 'localhost', ok));
});
test.afterAll(() => server.close());

test.describe.configure({ mode: 'serial' });

test('有新版本時先詢問，不會自己重新整理；按更新後才換版，草稿仍在', async ({ page }) => {
  await page.goto(`http://localhost:${(server.address() as AddressInfo).port}/`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.getByRole('button', { name: '更新', exact: true })).toBeHidden();
  await page.evaluate(() => { (window as never as { __same: boolean }).__same = true; });

  version++;
  // 手機上 App 常常只是切到背景，回到前景時要檢查有沒有新版
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText('有新版本')).toBeVisible();
  expect(await page.evaluate(() => (window as never as { __same?: boolean }).__same)).toBe(true);

  await page.getByRole('link', { name: '語音記錄' }).click();
  await expect(page.getByText('有新版本')).toBeHidden();
  await page.getByRole('button', { name: '改用鍵盤輸入' }).click();
  await page.getByLabel('聊了什麼').fill('寫到一半');
  await page.getByRole('link', { name: '取消' }).click();
  await page.getByRole('button', { name: '更新', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as never as { __same?: boolean }).__same).catch(() => true)).toBeUndefined();
  await expect(page.getByText('有新版本')).toBeHidden();
  await page.getByRole('link', { name: '語音記錄' }).click();
  await expect(page.getByLabel('聊了什麼')).toHaveValue('寫到一半');
});

test('填寫人物資料時不顯示更新，避免按下後內容消失', async ({ page }) => {
  await page.goto(`http://localhost:${(server.address() as AddressInfo).port}/`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  version++;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText('有新版本')).toBeVisible();
  await page.evaluate(() => { location.hash = '#new-person'; });
  await page.getByLabel('姓名').fill('王小美');
  await expect(page.getByText('有新版本')).toBeHidden();
  await page.getByRole('button', { name: '返回' }).click();
  await expect(page.getByText('有新版本')).toBeVisible();
});

test('隱私權說明有自己的網頁；裝過 App 的手機也打得開，不會變成地圖', async ({ page }) => {
  const origin = `http://localhost:${(server.address() as AddressInfo).port}`;
  await page.goto(`${origin}/`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.goto(`${origin}/privacy.html`);
  await expect(page.getByRole('heading', { name: '人脈地圖隱私權說明' })).toBeVisible();
  await expect(page.getByRole('link', { name: '回到人脈地圖' })).toHaveAttribute('href', './');
});

const home = () => `http://localhost:${(server.address() as AddressInfo).port}/`;
async function ready(page: Page) {
  await page.goto(home());
  await page.evaluate(() => navigator.serviceWorker.ready);
}
const about = (page: Page) => page.getByRole('region', { name: '版本' });

test('一直開著的 App 每小時檢查；按了稍後，一小時後再提醒', async ({ page }) => {
  await page.clock.install();
  await ready(page);
  await page.reload();
  await page.getByRole('navigation', { name: '主選單' }).waitFor();
  version++;
  await page.clock.fastForward('59:00');
  await expect(page.getByText('有新版本')).toBeHidden();
  await page.clock.fastForward('02:00');
  await expect(page.getByText('有新版本')).toBeVisible();
  await page.getByRole('button', { name: '稍後' }).click();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText('有新版本')).toBeHidden();
  await page.clock.fastForward('01:01:00');
  await expect(page.getByText('有新版本')).toBeVisible();
});

test('第一次打開後沒關過的網頁，按更新也會換版', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => { (window as never as { __same: boolean }).__same = true; });
  version++;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.getByRole('button', { name: '更新', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as never as { __same?: boolean }).__same).catch(() => true)).toBeUndefined();
});

test('設定頁看得到版本，可以自己檢查更新', async ({ page }) => {
  await ready(page);
  await page.reload();
  await page.goto(`${home()}#settings`);
  await expect(about(page)).toContainText(/\d{4}\/\d{1,2}\/\d{1,2} \d{2}:\d{2}/);
  const check = about(page).getByRole('button', { name: '檢查更新' });
  await check.click();
  await expect(about(page).getByRole('status')).toHaveText('已經是最新版本');
  down = true; // 瀏覽器在背景檢查，模擬離線擋不到
  await check.click();
  await expect(about(page).getByRole('status')).toHaveText('檢查不到新版本，請確認網路後再試');
  down = false;
  version++;
  await check.click();
  await expect(about(page).getByRole('status')).toHaveText('有新版本，請按上方的「更新」');
  await page.getByRole('button', { name: '稍後' }).click();
  await check.click();
  await page.getByRole('button', { name: '更新', exact: true }).click();
  await expect(page.getByText('有新版本', { exact: true })).toBeHidden();
  await check.click();
  await expect(about(page).getByRole('status')).toHaveText('已經是最新版本');
});
