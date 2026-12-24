import { expect, test, type Page } from '@playwright/test';
import { person, record, relation } from '../src/test/factory';
import { NOW, seed } from './seed';

const rows = {
  person: [person('ming', { name: '陳志明', alias: '阿明' }), person('mei', { name: '林小美' })],
  relation: [relation('colleague', 'me', 'ming'), relation('colleague', 'me', 'mei')],
  record: [record('r1', ['ming'], '請他寄合約', { occurredAt: new Date(2026, 11, 20, 9, 5).getTime() })],
};
const todo = (page: Page) => page.getByRole('region', { name: '待辦' });
const cards = (page: Page) => todo(page).getByRole('button', { name: /^修改/ });
const items = (page: Page) => page.getByRole('list', { name: '未完成' }).getByRole('listitem');
const save = (page: Page) => page.getByRole('button', { name: '儲存' });

test.beforeEach(({ page }) => page.clock.setFixedTime(NOW));

test('新增對話時打字，事項自動列出，儲存後就在待辦頁', async ({ page }) => {
  await seed(page, rows, '#talk-ming');
  await page.getByLabel('聊了什麼').fill('聊新機台，請他下週三前給我報價單。我要訂會議室');
  await expect(cards(page)).toHaveText([/報價單\s*我交辦給陳志明\s*12\/30（三）前/, /訂會議室\s*我要做，和陳志明有關/]);
  await page.getByLabel('聊了什麼').fill('聊新機台，請他下週三前給我報價單。我要訂會議室和投影機');
  await expect(cards(page)).toHaveText([/報價單/, /訂會議室和投影機/]);
  await save(page).click();
  await expect(save(page)).toBeHidden();
  await page.goto('/#tasks');
  await expect(items(page)).toHaveText([/報價單.*我交辦給陳志明.*12\/30/s, /訂會議室和投影機.*我要做/s]);
});

test('自動找到的可以移除、加回來、修改；繼續打字不會變回去', async ({ page }) => {
  await seed(page, rows, '#talk-ming');
  const text = page.getByLabel('聊了什麼');
  await text.fill('請他寄合約，我要訂會議室');
  await todo(page).getByRole('button', { name: '移除：寄合約' }).click();
  await expect(cards(page)).toHaveText([/訂會議室/]);
  await cards(page).first().click();
  await page.getByRole('dialog').getByLabel('要做什麼').fill('訂 3 樓會議室');
  await page.getByRole('dialog').getByRole('button', { name: '完成' }).click();
  await text.fill('請他寄合約，我要訂會議室，聊得很開心');
  await expect(cards(page)).toHaveText([/訂 3 樓會議室/]);
  await todo(page).getByRole('button', { name: '內容裡還有 1 件事，加到待辦' }).click();
  await expect(cards(page)).toHaveText([/訂 3 樓會議室/, /寄合約/]);
  await expect(todo(page).getByRole('button', { name: /內容裡還有/ })).toBeHidden();
});

test('打完馬上按儲存，事項也會加入', async ({ page }) => {
  await seed(page, rows, '#talk-ming');
  await page.getByLabel('聊了什麼').fill('請他寄樣品');
  await save(page).click();
  await expect(save(page)).toBeHidden();
  await page.goto('/#tasks');
  await expect(items(page)).toHaveText([/寄樣品/]);
});

test('沒有找到事項時，可以把內容直接加到待辦', async ({ page }) => {
  await seed(page, rows, '#talk-ming');
  await page.getByLabel('聊了什麼').fill('三樓冷氣');
  await todo(page).getByRole('button', { name: '加待辦' }).click();
  await expect(page.getByRole('dialog').getByLabel('要做什麼')).toHaveValue('三樓冷氣');
});

test('寫到一半離開，移除過的事項回來後還是移除', async ({ page }) => {
  await seed(page, rows, '#person-ming');
  await page.goto('/#talk-ming');
  await page.getByLabel('聊了什麼').fill('請他寄合約，我要訂會議室');
  await todo(page).getByRole('button', { name: '移除：寄合約' }).click();
  await page.getByRole('button', { name: '返回' }).click();
  await page.goto('/#talk-ming');
  await expect(cards(page)).toHaveText([/訂會議室/]);
});

test('以前寫的對話：打開不會自己加，按一下才加到待辦', async ({ page }) => {
  await seed(page, rows, '#record-r1');
  await expect(page.getByLabel('聊了什麼')).toHaveValue('請他寄合約');
  await expect(cards(page)).toHaveCount(0);
  await todo(page).getByRole('button', { name: '內容裡還有 1 件事，加到待辦' }).click();
  await save(page).click();
  await expect(save(page)).toBeHidden();
  await page.goto('/#tasks');
  await expect(items(page)).toHaveText([/寄合約/]);
});

test('待辦頁可以把以前對話裡的事項一次找出來，勾選後加入', async ({ page }) => {
  await seed(page, { ...rows, record: [...rows.record, record('r2', ['mei'], '我要訂會議室，記得回電話', { occurredAt: new Date(2026, 11, 21).getTime() })] }, '#tasks');
  await page.getByRole('button', { name: '從以前的對話找到 3 件事' }).click();
  const d = page.getByRole('dialog', { name: '以前對話裡的事' });
  await expect(d.getByRole('checkbox')).toHaveCount(3);
  await d.getByRole('checkbox', { name: /回電話/ }).uncheck();
  await d.getByRole('button', { name: '加入 2 件' }).click();
  await expect(items(page)).toHaveCount(2);
  await expect(page.getByRole('button', { name: /從以前的對話/ })).toBeHidden();
  await page.reload();
  await expect(items(page)).toHaveCount(2);
  await expect(page.getByRole('button', { name: /從以前的對話/ })).toBeHidden();
});

test('新增人物時寫的事項，儲存後有對話記錄，也在待辦頁', async ({ page }) => {
  await seed(page, rows, '#new-person');
  await page.getByLabel('姓名').fill('張大同');
  await page.getByLabel('聊了什麼、有什麼事').fill('在展場認識，請他明天寄型錄。我要回電話給大同');
  await expect(cards(page)).toHaveText([/寄型錄\s*我交辦給張大同\s*12\/25（五）前/, /回電話給大同\s*我要做，和張大同有關/]);
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByRole('region', { name: '人物卡' }).getByRole('region', { name: '聊過的事' })).toContainText('在展場認識');
  await page.goto('/#tasks');
  await expect(items(page)).toHaveText([/寄型錄.*張大同.*12\/25/s, /回電話給大同.*張大同/s]);
});

test('新增人物沒寫內容，就只建立人物', async ({ page }) => {
  await seed(page, rows, '#new-person');
  await page.getByLabel('姓名').fill('張大同');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByRole('region', { name: '人物卡' })).toContainText('還沒有往來記錄');
});
