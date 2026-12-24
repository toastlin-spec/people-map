import { expect, test, type Page } from '@playwright/test';
import { person, record, relation, task } from '../src/test/factory';
import { NOW, PNG, seed } from './seed';

const ming = person('ming', { name: '陳志明', alias: '阿明', title: '專員', department: '採購部', clue: '三樓靠窗、戴眼鏡', extension: '2315', email: 'ming@example.com' });
const wang = person('wang', { alias: '王副總', department: '採購部' });
const mei = person('mei', { alias: '小美' });
const card = (page: Page) => page.getByRole('region', { name: '人物卡' });
const section = (page: Page, name: string) => card(page).getByRole('region', { name });

test.beforeEach(({ page }) => page.clock.setFixedTime(NOW));

test('只填線索也能建立人物，名稱顯示為「？三樓戴眼鏡」，並和我是同事', async ({ page }) => {
  await page.goto('/#new-person');
  await page.getByLabel('記憶線索').fill('三樓戴眼鏡');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(card(page).getByRole('heading', { name: '？三樓戴眼鏡' })).toBeVisible();
  await expect(section(page, '關係').getByRole('link', { name: '我 同事' })).toBeVisible();
});

test('全部空白時，儲存鈕停用，並說明原因；只有照片也可以', async ({ page }) => {
  await page.goto('/#new-person');
  await page.getByLabel('職務').fill('專員');
  await expect(page.getByRole('button', { name: '儲存' })).toBeDisabled();
  await expect(page.getByText('姓名、簡稱、線索、照片至少填一項')).toBeVisible();
  await page.getByLabel('照片').setInputFiles(PNG);
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(card(page).getByRole('img', { name: '照片' })).toBeVisible();
});

test('照片無法讀取時說明原因，其他內容不變', async ({ page }) => {
  await page.goto('/#new-person');
  await page.getByLabel('簡稱').fill('阿明');
  await page.getByLabel('照片').setInputFiles({ ...PNG, buffer: Buffer.from('不是圖') });
  await expect(page.getByText('這張相片無法讀取')).toBeVisible();
  await expect(page.getByLabel('簡稱')).toHaveValue('阿明');
});

test('透過阿明認識，且是上司 → 兩邊的卡片都顯示關係，並且和我沒有直接關係', async ({ page }) => {
  await seed(page, { person: [ming, mei] }, '#new-person');
  await page.getByLabel('簡稱').fill('王副總');
  await page.getByRole('radio', { name: '透過某人認識' }).check();
  await expect(page.getByRole('button', { name: '儲存' })).toBeDisabled();
  await page.getByRole('button', { name: '選擇是誰' }).click();
  await page.getByRole('searchbox', { name: '找人' }).fill('眼鏡');
  await expect(page.getByRole('dialog').getByRole('button', { name: /小美/ })).toBeHidden();
  await page.getByRole('dialog').getByRole('button', { name: /阿明/ }).click();
  await page.getByLabel('是陳志明的').selectOption('上司');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(section(page, '關係').getByRole('link')).toHaveText([/陳志明\s*下屬/]);
  await section(page, '關係').getByRole('link').click();
  await expect(card(page).getByRole('heading', { name: '陳志明' })).toBeVisible();
  await expect(section(page, '關係').getByRole('link')).toHaveText([/王副總\s*上司/]);
});

test('人物卡由上而下的順序，與聯絡連結', async ({ page }) => {
  await seed(page, {
    person: [ming, wang],
    relation: [relation('boss', 'wang', 'ming')],
    record: [
      record('r1', ['ming', 'wang'], '聊新機台', { occurredAt: NOW.getTime() }),
      record('r0', ['ming'], '他家的貓剛動完手術', { occurredAt: new Date(2026, 11, 21, 10, 5).getTime() }),
    ],
    task: [task('t1', '新機台的報價單', '2026-12-30', 'byMe'), task('t2', '確認規格書', '2026-12-28', 'toMe'), task('t3', '做完了', null, 'byMe', { doneAt: 1 })],
  }, '#person-ming');
  await expect(card(page)).toContainText(
    /陳志明.*阿明，採購部專員.*三樓靠窗、戴眼鏡.*分機 2315.*寄信.*上次往來.*今天 12\/24（四）14:32.*聊新機台.*還沒完成.*確認規格書.*12\/28（一）.*新機台的報價單.*12\/30（三）.*關係.*王副總.*上司.*聊過的事.*今天 12\/24（四）14:32.*12\/21（一）10:05.*貓剛動完手術/s,
  );
  await expect(card(page)).not.toContainText('做完了');
  await expect(card(page).getByRole('link', { name: '分機 2315' })).toHaveAttribute('href', 'tel:2315');
  await expect(card(page).getByRole('link', { name: '寄信' })).toHaveAttribute('href', 'mailto:ming@example.com');
});

test('修改人物', async ({ page }) => {
  await seed(page, { person: [ming] }, '#person-ming');
  await card(page).getByRole('link', { name: '編輯' }).click();
  await expect(page.getByLabel('姓名')).toHaveValue('陳志明');
  await page.getByLabel('部門').fill('研發部');
  await page.getByLabel('標籤').fill('咖啡、貓 登山');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(card(page)).toContainText('研發部專員');
  await expect(card(page)).toContainText('咖啡、貓、登山');
});

test('刪除人物需要確認；刪除後記錄仍在，名稱為「已刪除的人」', async ({ page }) => {
  await seed(page, { person: [ming, wang], record: [record('r1', ['ming', 'wang'], '聊新機台')], relation: [relation('boss', 'wang', 'ming')] }, '#edit-ming');
  await page.getByRole('button', { name: '刪除人物' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '取消' }).click();
  await page.getByRole('button', { name: '刪除人物' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '刪除' }).click();
  await expect(page).toHaveURL(/#map$/);
  await page.goto('/#person-wang');
  await expect(section(page, '聊過的事')).toContainText('聊新機台');
  await expect(section(page, '聊過的事')).toContainText('已刪除的人');
  await expect(section(page, '關係').getByRole('link')).toHaveCount(0);
  await page.goto('/#person-ming');
  await expect(page.getByText('這個人已經刪除')).toBeVisible();
});

test('可以新增、修改、刪除一條關係', async ({ page }) => {
  await seed(page, { person: [ming, wang] }, '#person-ming');
  await section(page, '關係').getByRole('button', { name: '編輯關係' }).click();
  const dialog = page.getByRole('dialog', { name: '陳志明的關係' });
  await dialog.getByRole('button', { name: '加關係' }).click();
  await page.getByRole('dialog', { name: '選擇人物' }).getByRole('button', { name: /王副總/ }).click();
  await dialog.getByLabel('王副總是').selectOption('上司');
  await dialog.getByRole('button', { name: '完成' }).click();
  await expect(section(page, '關係').getByRole('link')).toHaveText([/王副總\s*上司/]);
  await section(page, '關係').getByRole('button', { name: '編輯關係' }).click();
  await dialog.getByLabel('王副總是').selectOption('自訂');
  await dialog.getByLabel('關係名稱').fill('球友');
  await dialog.getByRole('button', { name: '完成' }).click();
  await expect(section(page, '關係').getByRole('link')).toHaveText([/王副總\s*球友/]);
  await section(page, '關係').getByRole('button', { name: '編輯關係' }).click();
  await dialog.getByRole('button', { name: '刪除和王副總的關係' }).click();
  await dialog.getByRole('button', { name: '完成' }).click();
  await expect(section(page, '關係').getByRole('link')).toHaveCount(0);
});

test('編輯自己：不問怎麼認識，也不能刪除', async ({ page }) => {
  await page.goto('/#edit-me');
  await expect(page.getByText('怎麼認識的')).toBeHidden();
  await expect(page.getByRole('button', { name: '刪除人物' })).toBeHidden();
  await page.getByLabel('姓名').fill('林大同');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(card(page).getByRole('heading', { name: '林大同' })).toBeVisible();
});

test('無法辨識的網址回到首頁', async ({ page }) => {
  await page.goto('/#abc');
  await expect(page.getByRole('heading', { name: '人脈地圖' })).toBeVisible();
});

test('電腦版：選單在左、人物卡在右，首頁仍看得到', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await seed(page, { person: [ming] }, '#person-ming');
  const [nav, main, aside] = await Promise.all([page.getByRole('navigation', { name: '主選單' }), page.getByRole('main'), card(page)].map((l) => l.boundingBox()));
  expect(nav!.x).toBe(0);
  expect(main!.x).toBeGreaterThanOrEqual(nav!.x + nav!.width);
  expect(aside!.x).toBeGreaterThanOrEqual(main!.x + main!.width);
  await expect(page.getByRole('main')).toContainText('陳志明');
});

test('手機版不會左右捲動，觸控目標至少 44px', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await seed(page, { person: [ming, wang], relation: [relation('boss', 'wang', 'ming')], record: [record('r1', ['ming'], '很長的內容'.repeat(40))] }, '#person-ming');
  for (const hash of ['#person-ming', '#edit-ming', '#new-person', '#map', '#settings']) {
    await page.goto('/' + hash);
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), hash).toBeLessThanOrEqual(390);
    const small = await page.locator('button:visible, a:visible, select:visible').evaluateAll((els) =>
      els.map((e) => [e.textContent, Math.round(e.getBoundingClientRect().height)] as const).filter(([, h]) => h < 44));
    expect(small, hash).toEqual([]);
  }
});

test('合併到另一個人：先並列兩人資料確認，合併後記錄和關係都在', async ({ page }) => {
  const unk = person('unk', { clue: '三樓戴眼鏡', title: '專員' });
  await seed(page, {
    person: [person('ming', { name: '陳志明', alias: '阿明' }), wang, unk],
    record: [record('r1', ['unk'], '電梯裡打過招呼'), record('r2', ['ming', 'unk'], '一起開會')],
    relation: [relation('boss', 'wang', 'unk')],
  }, '#person-unk');
  await card(page).getByRole('button', { name: '合併到另一個人' }).click();
  await page.getByRole('dialog', { name: '選擇人物' }).getByRole('button', { name: /阿明/ }).click();
  const d = page.getByRole('dialog', { name: '這兩位是同一個人嗎？' });
  await expect(d.getByRole('columnheader')).toHaveText(['', '？三樓戴眼鏡', '陳志明']);
  await expect(d.getByRole('row', { name: /職務/ })).toHaveText(/專員/);
  await d.getByRole('button', { name: '取消' }).click();
  await expect(card(page).getByRole('heading', { name: '？三樓戴眼鏡' })).toBeVisible();

  await card(page).getByRole('button', { name: '合併到另一個人' }).click();
  await page.getByRole('dialog', { name: '選擇人物' }).getByRole('button', { name: /阿明/ }).click();
  await d.getByRole('button', { name: '合併' }).click();
  await expect(card(page).getByRole('heading', { name: '陳志明' })).toBeVisible();
  await expect(card(page)).toContainText('三樓戴眼鏡');
  await expect(section(page, '聊過的事').getByRole('listitem')).toHaveCount(2);
  await expect(section(page, '關係').getByRole('link')).toHaveText([/王副總\s*上司/]);
  await section(page, '聊過的事').getByRole('link', { name: /一起開會/ }).click();
  await expect(page.getByRole('button', { name: '移除陳志明' })).toHaveCount(1);
  await page.goto('/#person-unk');
  await expect(card(page).getByRole('heading', { name: '陳志明' })).toBeVisible();
});

test('「我」的卡片沒有合併', async ({ page }) => {
  await page.goto('/#person-me');
  await expect(card(page).getByRole('heading', { name: '我' })).toBeVisible();
  await expect(card(page).getByRole('button', { name: '合併到另一個人' })).toBeHidden();
});
