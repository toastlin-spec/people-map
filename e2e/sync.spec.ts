import { expect, test, type Browser, type Page } from '@playwright/test';
import { person, record, relation, task } from '../src/test/factory';
import { connect, FakeCloud } from './drive';
import { NOW, PNG, seed } from './seed';

const banner = (page: Page) => page.getByRole('region', { name: '同步' });
const drive = (page: Page) => page.getByRole('region', { name: 'Google 雲端硬碟' });
const map = (page: Page) => page.getByRole('region', { name: '關係圖' });
const day = (d: number, h = 9) => new Date(2026, 11, d, h, 0);
const ming = person('ming', { alias: '阿明', department: '採購部' });
const knows = relation('colleague', 'me', 'ming');

async function device(browser: Browser, cloud: FakeCloud) {
  const context = await browser.newContext({ baseURL: 'http://localhost:4173', locale: 'zh-TW', timezoneId: 'Asia/Taipei', viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.clock.setFixedTime(NOW);
  await connect(page, cloud);
  return page;
}
async function link(page: Page) {
  await page.goto('/#settings');
  await drive(page).getByRole('button', { name: '連結 Google 帳號' }).click();
  await expect(drive(page)).toContainText('已同步');
}

test('手機新增、同步；電腦同步後看到同一個人、記錄和相片', async ({ browser }) => {
  const cloud = new FakeCloud();
  const [phone, computer] = [await device(browser, cloud), await device(browser, cloud)];
  await seed(phone, { person: [ming], relation: [knows] }, '#talk-ming');
  await phone.getByLabel('聊了什麼').fill('下個月要換主管');
  await phone.getByLabel('選相片').setInputFiles(PNG);
  await phone.getByRole('button', { name: '儲存' }).click();
  await expect(phone.getByRole('button', { name: '儲存' })).toBeHidden();
  await link(phone);
  expect(cloud.names()).toEqual([expect.stringMatching(/^device-.+\.json$/), expect.stringMatching(/^photo-.+\.jpg$/), '人脈地圖']);

  await link(computer);
  await computer.goto('/#person-ming');
  await expect(computer.getByText('下個月要換主管').first()).toBeVisible();
  await expect(computer.getByRole('button', { name: '放大相片' }).first().locator('img')).toBeVisible();
  // 反方向也通
  await computer.getByRole('button', { name: '新增對話' }).click();
  await computer.getByLabel('聊了什麼').fill('電腦補記的');
  await computer.getByRole('button', { name: '儲存' }).click();
  await expect(computer.getByRole('button', { name: '儲存' })).toBeHidden();
  await expect(computer.getByText('電腦補記的').first()).toBeVisible();
  await computer.goto('/#settings');
  await expect(drive(computer)).toContainText('有 1 筆還沒同步');
  await drive(computer).getByRole('button', { name: '立即同步' }).click();
  await expect(drive(computer)).toContainText('已同步');
  await drive(phone).getByRole('button', { name: '立即同步' }).click();
  await expect(drive(phone)).toContainText('收到 1 筆');
  await phone.goto('/#person-ming');
  await expect(phone.getByText('電腦補記的').first()).toBeVisible();
});

test('從未連結 Google 時不顯示提示列，設定頁有「連結 Google 帳號」', async ({ page }) => {
  await connect(page, new FakeCloud());
  await seed(page, { person: [ming], relation: [knows] });
  await expect(map(page)).toBeVisible();
  await expect(banner(page)).toBeHidden();
  await page.goto('/#settings');
  await expect(drive(page).getByRole('button', { name: '連結 Google 帳號' })).toBeVisible();
});

test('每天第一次打開顯示提示和新資料數量；同步後消失，隔天再出現', async ({ page }) => {
  await page.clock.setFixedTime(day(24));
  await connect(page, new FakeCloud());
  await link(page);
  await page.goto('/#map');
  await expect(banner(page)).toContainText('已同步');
  await page.reload();
  await expect(map(page)).toBeVisible();
  await expect(banner(page)).toBeHidden();

  await page.clock.setFixedTime(day(25));
  await page.reload();
  await expect(banner(page)).toContainText('今天還沒同步');
  await expect(banner(page)).not.toContainText('新資料');
  await page.goto('/#new-person');
  await page.getByLabel('簡稱').fill('阿明');
  await page.getByRole('button', { name: '儲存' }).click();
  await page.getByRole('link', { name: '回到地圖' }).click();
  await expect(banner(page)).toContainText('今天還沒同步，有 1 筆新資料');
  await banner(page).getByRole('button', { name: '同步' }).click();
  await expect(banner(page)).toContainText('已同步');
  await page.reload();
  await expect(map(page)).toBeVisible();
  await expect(banner(page)).toBeHidden();
  await page.clock.setFixedTime(day(26));
  await page.reload();
  await expect(banner(page)).toContainText('今天還沒同步');
});

test('沒有網路、授權過期、空間已滿，各顯示說明與下一步；資料都還在', async ({ page }) => {
  const cloud = new FakeCloud();
  await connect(page, cloud);
  await seed(page, { person: [ming], relation: [knows] });
  await link(page);
  await page.goto('/#new-person');
  await page.getByLabel('簡稱').fill('小美');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByRole('heading', { name: '小美' })).toBeVisible();
  await page.goto('/#settings');
  const now = drive(page).getByRole('button', { name: '立即同步' });

  cloud.fail = 'offline';
  await now.click();
  await expect(drive(page)).toContainText('目前沒有網路，資料都還在這台裝置');
  cloud.fail = { status: 403, reason: 'storageQuotaExceeded' };
  await drive(page).getByRole('button', { name: '再試一次' }).click();
  await expect(drive(page)).toContainText('你的 Google 雲端硬碟空間已滿，這台裝置仍可正常使用');
  cloud.fail = { status: 401, reason: 'authError' };
  await drive(page).getByRole('button', { name: '再試一次' }).click();
  await expect(drive(page)).toContainText('需要重新連結 Google');
  cloud.fail = null;
  await drive(page).getByRole('button', { name: '重新連結' }).click();
  await expect(drive(page)).toContainText('已同步');
  await expect(drive(page)).not.toContainText('需要重新連結');
});

test('另一台裝置的 App 較新時停止，並說明', async ({ page }) => {
  const cloud = new FakeCloud();
  cloud.items.set('x', { id: 'x', name: 'device-x.json', mimeType: 'application/json', modifiedTime: '1', body: Buffer.from('{"schemaVersion":99}').toString('base64') });
  await connect(page, cloud);
  await page.goto('/#settings');
  await drive(page).getByRole('button', { name: '連結 Google 帳號' }).click();
  await expect(drive(page)).toContainText('另一台裝置的 App 較新，請先更新這台');
});

test('同步相片時顯示進度，按鈕停用；可以離開設定頁，同步會繼續', async ({ page }) => {
  const cloud = new FakeCloud();
  let release!: () => void;
  cloud.hold = new Promise((ok) => (release = ok));
  await connect(page, cloud);
  await seed(page, { person: [ming], relation: [knows] }, '#talk-ming');
  await page.getByLabel('選相片').setInputFiles([PNG, PNG]);
  await expect(page.getByRole('button', { name: '放大相片' })).toHaveCount(2);
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByRole('button', { name: '儲存' })).toBeHidden();
  await page.goto('/#settings');
  await drive(page).getByRole('button', { name: '連結 Google 帳號' }).click();
  await expect(drive(page)).toContainText('正在同步相片 0／2');
  await page.getByRole('link', { name: '地圖' }).click();
  await expect(banner(page)).toContainText('正在同步相片 0／2');
  release();
  await expect(banner(page)).toContainText('已同步');
});

test('授權視窗打不開時，可以改用另一種方式；回來後自動接續同步，並記住', async ({ page }) => {
  const cloud = new FakeCloud();
  cloud.popup = 'popup_failed_to_open';
  await connect(page, cloud);
  await seed(page, { person: [ming], relation: [knows] }, '#settings');
  await drive(page).getByRole('button', { name: '連結 Google 帳號' }).click();
  await expect(drive(page)).toContainText('Google 視窗沒有打開');
  await drive(page).getByRole('button', { name: '換一種方式連結' }).click();
  await expect(drive(page)).toContainText('已同步');
  expect(page.url()).toMatch(/#settings$/);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain('secret-token');
  // 隔天直接用同一種方式，不再開視窗
  await page.clock.setFixedTime(day(28));
  await page.goto('/#map');
  await page.reload();
  await banner(page).getByRole('button', { name: '同步' }).click();
  await expect(banner(page)).toContainText('已同步');
});

test('關掉授權視窗時說明還沒連結，可以再試', async ({ page }) => {
  const cloud = new FakeCloud();
  cloud.popup = 'popup_closed';
  await connect(page, cloud);
  await page.goto('/#settings');
  await drive(page).getByRole('button', { name: '連結 Google 帳號' }).click();
  await expect(drive(page)).toContainText('還沒完成 Google 連結');
  cloud.popup = 'ok';
  await drive(page).getByRole('button', { name: '再試一次' }).click();
  await expect(drive(page)).toContainText('已同步');
});

test('被覆蓋的舊版可以和現在的內容比較，並還原', async ({ page }) => {
  const now = { ...ming, title: '經理', updatedAt: 9 };
  const copy = { id: 'cc-1', createdAt: 9, updatedAt: 9, deviceId: 'd2', deletedAt: null, entityType: 'person' as const, entityId: 'ming', snapshot: { ...ming, title: '專員', mobile: '0912', updatedAt: 8 }, replacedAt: NOW.getTime() };
  await page.clock.setFixedTime(NOW);
  await seed(page, { person: [now], relation: [knows], conflictCopy: [copy] }, '#settings');
  const old = page.getByRole('region', { name: '被覆蓋的舊版' });
  await old.getByRole('button', { name: /阿明/ }).click();
  const d = page.getByRole('dialog', { name: '阿明的舊版' });
  await expect(d.getByRole('row', { name: /職位/ })).toHaveText(/專員.*經理/);
  await expect(d.getByRole('row', { name: /簡稱/ })).toBeHidden();
  await d.getByRole('button', { name: '還原舊版' }).click();
  await expect(old).toBeHidden();
  await page.goto('/#person-ming');
  await expect(page.getByText('採購部專員')).toBeVisible();
});

test('最近刪除可以還原：人物、記錄連同交辦、已合併的人；超過 30 天的不列出', async ({ page }) => {
  const at = day(20).getTime();
  const gone = { deletedAt: at, updatedAt: at };
  await page.clock.setFixedTime(NOW);
  await seed(page, {
    person: [ming, person('mei', { alias: '小美', ...gone }), person('unk', { clue: '三樓戴眼鏡', mergedInto: 'ming', ...gone }), person('old', { alias: '老早刪的', deletedAt: day(24).getTime() - 31 * 86400_000 })],
    relation: [knows],
    record: [record('r1', ['ming'], '聊新機台', gone)],
    task: [task('t1', '報價單', null, 'byMe', { recordId: 'r1', ...gone }), task('t2', '單獨刪的', null, 'byMe', { ...gone, deletedAt: at + 1 })],
  }, '#settings');
  const list = page.getByRole('region', { name: '最近刪除' });
  await expect(list.getByRole('listitem')).toHaveCount(4);
  await expect(list).not.toContainText('老早刪的');
  await expect(list).toContainText('已合併到阿明');
  await list.getByRole('listitem').filter({ hasText: '聊新機台' }).getByRole('button', { name: '還原' }).click();
  await list.getByRole('listitem').filter({ hasText: '小美' }).getByRole('button', { name: '還原' }).click();
  await list.getByRole('listitem').filter({ hasText: '三樓戴眼鏡' }).getByRole('button', { name: '還原' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await page.goto('/#person-ming');
  await expect(page.getByRole('region', { name: '聊過的事' })).toContainText('聊新機台');
  await expect(page.getByRole('region', { name: '還沒完成' })).toContainText('報價單');
  await page.goto('/#person-unk');
  await expect(page.getByRole('heading', { name: '？三樓戴眼鏡' })).toBeVisible();
});

test('清除這台裝置的資料：有未同步資料時先警告，清除後回到第一次使用的畫面', async ({ page }) => {
  await seed(page, { person: [ming], relation: [knows] }, '#settings');
  await page.getByRole('button', { name: '清除這台裝置的資料' }).click();
  const d = page.getByRole('dialog');
  await expect(d).toContainText('還沒同步到雲端的資料會永久消失');
  await d.getByRole('button', { name: '取消' }).click();
  await page.goto('/#map');
  await expect(map(page).getByRole('button', { name: '阿明' })).toBeVisible();
  await page.goto('/#settings');
  await page.getByRole('button', { name: '清除這台裝置的資料' }).click();
  await d.getByRole('button', { name: '清除' }).click();
  await expect(page.getByText('按麥克風記下第一個人')).toBeVisible();
});
