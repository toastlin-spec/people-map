import { expect, test, type Page } from '@playwright/test';
import { person, record, relation, task } from '../src/test/factory';
import { fakeSpeech, say } from './fakes';
import { NOW, seed } from './seed';

const rows = {
  person: [person('ming', { name: '陳志明' }), person('mei', { name: '林小美', title: '會計', department: '會計' })],
  relation: [relation('colleague', 'me', 'ming'), relation('colleague', 'me', 'mei')],
  record: [record('r1', ['ming'], '原本', { occurredAt: NOW.getTime() - 86_400_000 })],
  task: [task('t1', '報價單', null, 'byMe', { recordId: 'r1' })],
};
const card = (page: Page) => page.getByRole('region', { name: '人物卡' });
const save = (page: Page) => page.getByRole('button', { name: '儲存' });

/** 像同步一樣，在畫面打開時直接改資料庫。 */
const behind = (page: Page, table: string, id: string, patch: object) =>
  page.evaluate(([t, i, p]) => new Promise<void>((ok) => {
    const open = indexedDB.open('people-map');
    open.onsuccess = () => {
      const store = open.result.transaction(t as string, 'readwrite').objectStore(t as string);
      const get = store.get(i as string);
      get.onsuccess = () => { store.put({ ...get.result, id: i, ...(p as object), updatedAt: Date.now() - 1000, deviceId: 'other' }).onsuccess = () => { open.result.close(); ok(); }; };
    };
  }), [table, id, patch] as const);

const toMap = async (page: Page) => {
  await page.goto('/#map');
  await expect(page.getByRole('region', { name: '關係圖' })).toBeVisible();
  await expect(page.getByLabel('姓名')).toBeHidden();
};

test.beforeEach(({ page }) => page.clock.setFixedTime(NOW));

test('編輯人物時另一台的修改同步進來：儲存後兩邊改的都在', async ({ page }) => {
  await seed(page, rows, '#edit-ming');
  await expect(page.getByLabel('姓名')).toHaveValue('陳志明');
  await behind(page, 'person', 'ming', { mobile: '0900000000' });
  await page.getByLabel('分機').fill('123');
  await save(page).click();
  await expect(card(page).getByRole('link', { name: '分機 123' })).toBeVisible();
  await expect(card(page).getByRole('link', { name: '手機' })).toBeVisible();
});

test('修改記錄時另一台加了內容和待辦：只套用這次改的', async ({ page }) => {
  await seed(page, rows, '#record-r1');
  await expect(page.getByLabel('聊了什麼')).toHaveValue('原本');
  await behind(page, 'record', 'r1', { content: '另一台改的' });
  await behind(page, 'task', 't2', { ...task('t2', '合約', null, 'byMe', { recordId: 'r1' }) });
  await page.getByLabel('日期和時間').fill('2026-12-20T10:00');
  await save(page).click();
  await expect(card(page).getByRole('region', { name: '聊過的事' })).toContainText(/12\/20（日）10:00.*另一台改的/);
  await page.reload(); // 測試直接改資料庫，畫面不會自己更新
  await expect(card(page).getByRole('region', { name: '還沒完成' }).getByRole('listitem')).toHaveCount(2);
});

test('還在用說的時候不能儲存；按返回，說過的話也留在草稿', async ({ page }) => {
  await fakeSpeech(page);
  await seed(page, rows, '#person-ming');
  await card(page).getByRole('button', { name: '新增對話' }).click();
  await page.getByLabel('聊了什麼').fill('午餐時聊到');
  await page.getByRole('button', { name: '用說的' }).click();
  await say(page, ['新機台下個月到', true]);
  await expect(page.getByText('新機台下個月到')).toBeVisible();
  await expect(save(page)).toBeDisabled();
  await expect(page.getByText('說完請先按「說完了」')).toBeVisible();
  await page.getByRole('button', { name: '返回' }).click();
  await expect(card(page)).toBeVisible();
  await card(page).getByRole('button', { name: '新增對話' }).click();
  await expect(page.getByLabel('聊了什麼')).toHaveValue('午餐時聊到，新機台下個月到');
});

test('新增人物寫到一半離開，回來還在；儲存後就清空', async ({ page }) => {
  await seed(page, rows, '#map');
  await page.goto('/#new-person');
  await page.getByLabel('姓名').fill('張大同');
  await page.getByLabel('聊了什麼、有什麼事').fill('請他寄型錄');
  await page.goBack();
  await expect(page.getByLabel('姓名')).toBeHidden();
  await page.reload();
  await page.goto('/#new-person');
  await expect(page.getByLabel('姓名')).toHaveValue('張大同');
  await expect(page.getByRole('button', { name: '修改：寄型錄' })).toBeVisible();
  await expect(page.getByText('已帶回上次沒存完的內容')).toBeVisible();
  await save(page).click();
  await expect(card(page).getByRole('heading', { name: '張大同' })).toBeVisible();
  await page.goto('/#new-person');
  await expect(page.getByLabel('姓名')).toHaveValue('');
});

test('編輯人物寫到一半離開，回來還在，也可以捨棄', async ({ page }) => {
  await seed(page, rows, '#person-ming');
  await page.goto('/#edit-ming');
  await page.getByLabel('職務').fill('採購');
  await toMap(page);
  await page.goto('/#edit-ming');
  await expect(page.getByLabel('職務')).toHaveValue('採購');
  await page.getByRole('button', { name: '捨棄' }).click();
  await expect(page.getByLabel('職務')).toHaveValue('');
  await toMap(page);
  await page.goto('/#edit-ming');
  await expect(page.getByLabel('職務')).toHaveValue('');
  await expect(page.getByText('已帶回上次沒存完的內容')).toBeHidden();
});

test('職務和部門相同時，地圖、小卡、人物卡都只寫一次', async ({ page }) => {
  await seed(page, rows, '#map');
  await expect(page.getByRole('region', { name: '關係圖' }).getByRole('button', { name: /林小美/ })).toHaveText(/^會計\s*林小美$/);
  await page.goto('/#person-mei');
  await expect(card(page).getByRole('banner').or(card(page).locator('header')).first()).not.toContainText('會計會計');
});
