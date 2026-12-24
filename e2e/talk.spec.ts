import { expect, test, type Page } from '@playwright/test';
import { person, record, relation } from '../src/test/factory';
import { fakeSpeech, say } from './fakes';
import { NOW, PNG, seed } from './seed';

const rows = {
  person: [person('ming', { name: '陳志明', alias: '阿明', department: '採購部' }), person('mei', { alias: '小美' })],
  relation: [relation('colleague', 'me', 'ming'), relation('colleague', 'me', 'mei')],
  record: [record('r1', ['ming'], '上次聊的', { occurredAt: new Date(2026, 11, 20, 9, 5).getTime() })],
};
const small = (page: Page) => page.getByRole('region', { name: '人物小卡' });
const card = (page: Page) => page.getByRole('region', { name: '人物卡' });
const talks = (page: Page) => card(page).getByRole('region', { name: '聊過的事' }).getByRole('listitem');

test.beforeEach(({ page }) => page.clock.setFixedTime(NOW));

test('手機：在地圖點人 → 新增對話 → 儲存，回到地圖就看得到，有日期和時間', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await seed(page, rows);
  await page.getByRole('region', { name: '關係圖' }).getByRole('button', { name: '陳志明' }).click();
  await small(page).getByRole('button', { name: '新增對話' }).click();
  await expect(page.getByRole('heading', { name: '和陳志明的對話' })).toBeVisible();
  await expect(page.getByLabel('聊了什麼')).toBeFocused();
  await expect(page.getByLabel('日期和時間')).toHaveValue('2026-12-24T14:32');
  await page.keyboard.type('他說下個月要換主管');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(small(page).getByRole('listitem').first()).toHaveText(/今天 12\/24（四）14:32\s*他說下個月要換主管/);
  await expect(small(page).getByRole('listitem')).toHaveCount(2);
  // 點一筆可以看完整內容或修改
  await small(page).getByRole('link', { name: /換主管/ }).click();
  await expect(page.getByLabel('聊了什麼')).toHaveValue('他說下個月要換主管');
});

test('人物卡：新增對話，可以改成之前的日期，儲存後留在人物卡並照時間排列', async ({ page }) => {
  await seed(page, rows, '#person-ming');
  await card(page).getByRole('button', { name: '新增對話' }).click();
  await page.getByLabel('聊了什麼').fill('補記：昨天一起開會');
  await page.getByLabel('日期和時間').fill('2026-12-23T10:15');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(card(page).getByRole('heading', { name: '陳志明' })).toBeVisible();
  await expect(talks(page)).toHaveText([/12\/23（三）10:15.*補記：昨天一起開會/, /12\/20（日）09:05.*上次聊的/]);
});

test('存檔途中就按返回，只退一頁', async ({ page }) => {
  await seed(page, rows, '#map');
  await page.goto('/#person-ming');
  await card(page).getByRole('button', { name: '新增對話' }).click();
  await page.getByLabel('聊了什麼').fill('按得很快');
  // 同一刻按下儲存和返回
  await page.evaluate(() => {
    [...document.querySelectorAll('button')].find((b) => b.textContent === '儲存')!.click();
    document.querySelector<HTMLButtonElement>('[aria-label=返回]')!.click();
  });
  await expect(talks(page).first()).toContainText('按得很快');
  await page.waitForTimeout(500);
  expect(page.url()).toMatch(/#person-ming$/);
  await card(page).getByRole('button', { name: '新增對話' }).click();
  await expect(page.getByLabel('聊了什麼')).toHaveValue('');
});

test('剛新增的人，馬上就能新增對話；也可以只加相片', async ({ page }) => {
  await page.goto('/#new-person');
  await page.getByLabel('簡稱').fill('老周');
  await page.getByRole('button', { name: '儲存' }).click();
  await card(page).getByRole('button', { name: '新增對話' }).click();
  await expect(page.getByRole('button', { name: '儲存' })).toBeDisabled();
  await page.getByLabel('選相片').setInputFiles(PNG);
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(talks(page)).toHaveCount(1);
});

test('用說的：文字接在後面，聽出的交辦也帶進來', async ({ page }) => {
  await fakeSpeech(page);
  await seed(page, rows, '#talk-ming');
  await page.getByLabel('聊了什麼').fill('午餐時聊到');
  await page.getByRole('button', { name: '用說的' }).click();
  await expect(page.getByText('正在聽…')).toBeVisible();
  await say(page, ['跟阿明說，下週三前給我報價單', true]);
  await expect(page.getByText('跟阿明說，下週三前給我報價單')).toBeVisible();
  await page.getByRole('button', { name: '說完了' }).click();
  await expect(page.getByLabel('聊了什麼')).toHaveValue('午餐時聊到，跟阿明說，下週三前給我報價單');
  await expect(page.getByRole('region', { name: '待辦' })).toContainText(/報價單.*12\/30（三）前/s);
  await expect(page.getByRole('button', { name: /^移除/ })).toHaveCount(2); // 對象和待辦各一
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(card(page).or(small(page)).or(page.getByRole('region', { name: '關係圖' })).first()).toBeVisible();
});

test('語音沒有啟動時說明，已寫的內容還在', async ({ page }) => {
  await page.addInitScript(() => {
    (window as never as Record<string, unknown>).SpeechRecognition = (window as never as Record<string, unknown>).webkitSpeechRecognition = class {
      onerror?: (e: unknown) => void;
      start() { setTimeout(() => this.onerror?.({ error: 'service-not-allowed' }), 0); }
      stop() {}
      abort() {}
    };
  });
  await seed(page, rows, '#talk-ming');
  await page.getByLabel('聊了什麼').fill('寫到一半');
  await page.getByRole('button', { name: '用說的' }).click();
  await expect(page.getByText('語音辨識沒有啟動')).toBeVisible();
  await expect(page.getByLabel('聊了什麼')).toHaveValue('寫到一半');
});

test('寫到一半離開，下次打開還在；每個人各自保留，不影響語音記錄', async ({ page }) => {
  await seed(page, rows, '#person-ming');
  await card(page).getByRole('button', { name: '新增對話' }).click();
  await page.getByLabel('聊了什麼').fill('寫到一半');
  await page.getByRole('button', { name: '返回' }).click();
  await expect(card(page)).toBeVisible();
  await page.reload();
  await page.goto('/#talk-mei');
  await expect(page.getByLabel('聊了什麼')).toHaveValue('');
  await page.goto('/#talk-ming');
  await expect(page.getByLabel('聊了什麼')).toHaveValue('寫到一半');
  await page.getByRole('button', { name: '捨棄' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '捨棄' }).click();
  await page.goto('/#talk-ming');
  await expect(page.getByLabel('聊了什麼')).toHaveValue('');
});
