import { expect, test, type Page } from '@playwright/test';
import { person, record, task } from '../src/test/factory';
import { fakeSpeech, say } from './fakes';
import { NOW, PNG, seed } from './seed';

const SENTENCE = '跟阿明說，下週三前給我新機台的報價單，王副總也在。';
const people = [person('ming', { name: '陳志明', alias: '阿明' }), person('wang', { alias: '王副總' }), person('mei', { alias: '小美' })];
const mic = (page: Page) => page.getByRole('link', { name: '語音記錄' });
const who = (page: Page) => page.getByRole('region', { name: '和誰' });
const save = (page: Page) => page.getByRole('button', { name: '儲存' });
const section = (page: Page, name: string) => page.getByRole('region', { name: '人物卡' }).getByRole('region', { name });

test.beforeEach(({ page }) => page.clock.setFixedTime(NOW));

async function speak(page: Page, text: string) {
  await mic(page).click();
  await expect(page.getByRole('heading', { name: '正在聽…' })).toBeVisible();
  await say(page, [text, true]);
  await page.getByRole('button', { name: '說完了' }).click();
}
async function type(page: Page, text: string) {
  await mic(page).click();
  await page.getByRole('button', { name: '改用鍵盤輸入' }).click();
  await page.getByLabel('聊了什麼').fill(text);
  await page.getByRole('button', { name: '幫我整理' }).click();
}

test('說一句話、確認、儲存 → 人物卡出現記錄和交辦', async ({ page }) => {
  await fakeSpeech(page);
  await seed(page, { person: people });
  await speak(page, SENTENCE);
  await expect(page.getByRole('heading', { name: '確認這筆記錄' })).toBeVisible();
  await expect(who(page).getByRole('button', { name: /^移除/ })).toHaveCount(2);
  await expect(page.getByLabel('聊了什麼')).toHaveValue(SENTENCE);
  await expect(page.getByRole('region', { name: '待辦' })).toContainText(/新機台的報價單\s*我交辦給陳志明\s*12\/30（三）前/);
  await expect(page.getByLabel('日期和時間')).toHaveValue('2026-12-24T14:32');
  await save(page).click();
  await expect(page.getByRole('heading', { name: '陳志明' })).toBeVisible();
  await expect(section(page, '聊過的事')).toContainText(SENTENCE);
  await expect(section(page, '還沒完成')).toContainText('新機台的報價單');
  await page.goBack();
  await mic(page).click();
  await expect(page.getByRole('heading', { name: '正在聽…' })).toBeVisible();
});

test('聽的時候，人名和期限會標示出來', async ({ page }) => {
  await fakeSpeech(page);
  await seed(page, { person: people });
  await mic(page).click();
  await say(page, ['跟阿名說', true], ['下週三前給我報價單', false]);
  await expect(page.locator('mark')).toHaveText(['阿名', '下週三']);
  await expect(page.getByText('聽出 1 個人、1 件待辦、1 個期限')).toBeVisible();
});

test('兩個讀音相同的人 → 要選了才能儲存，交辦也跟著填入', async ({ page }) => {
  await fakeSpeech(page);
  await seed(page, { person: [...people, person('min', { alias: '阿民', title: '司機' })] });
  await speak(page, '請阿敏明天寄合約');
  const ask = page.getByRole('region', { name: '你說的是哪一位？' });
  await expect(ask.getByRole('button')).toHaveCount(3);
  await expect(ask).toContainText('阿明');
  await expect(save(page)).toBeDisabled();
  await ask.getByRole('button', { name: /阿民/ }).click();
  await expect(ask).toBeHidden();
  await expect(page.getByRole('region', { name: '待辦' })).toContainText('我交辦給阿民');
  await expect(save(page)).toBeEnabled();
});

test('沒認出人 → 儲存鈕停用並說明，文字保留；可以當場新增', async ({ page }) => {
  await fakeSpeech(page);
  await seed(page, { person: people });
  await speak(page, '今天認識了新同事');
  await expect(save(page)).toBeDisabled();
  await expect(page.getByText('請選擇和誰')).toBeVisible();
  await expect(page.getByLabel('聊了什麼')).toHaveValue('今天認識了新同事');
  await who(page).getByRole('button', { name: '加人' }).click();
  await page.getByRole('searchbox', { name: '找人' }).fill('小張');
  await page.getByRole('button', { name: '新增「小張」' }).click();
  await save(page).click();
  await expect(page.getByRole('heading', { name: '小張' })).toBeVisible();
});

test('語音沒有開始 → 出現鍵盤備援；下次直接進入備援，並可再試語音', async ({ page }) => {
  await fakeSpeech(page, false);
  await seed(page, { person: people });
  await page.evaluate(() => new Promise((ok) => {
    const r = indexedDB.open('people-map');
    r.onsuccess = () => { const tx = r.result.transaction('meta', 'readwrite'); tx.objectStore('meta').put({ key: 'speechWorked', value: true }); tx.oncomplete = () => { r.result.close(); ok(0); }; };
  }));
  await page.reload();
  await mic(page).click();
  await expect(page.getByLabel('聊了什麼')).toBeVisible({ timeout: 6000 });
  await expect(page.getByText('按鍵盤右下角的麥克風開始說話')).toBeVisible();
  await page.getByRole('link', { name: '取消' }).click();
  await page.reload();
  await mic(page).click();
  await expect(page.getByLabel('聊了什麼')).toBeVisible({ timeout: 1000 });
  expect(await page.evaluate(() => (window as never as { __starts?: number }).__starts)).toBeUndefined();
  await page.getByRole('button', { name: '再試一次語音' }).click();
  expect(await page.evaluate(() => (window as never as { __starts?: number }).__starts)).toBe(1);
});

test('沒有語音辨識的瀏覽器直接使用鍵盤，整理結果與語音相同', async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as never as Record<string, unknown>).webkitSpeechRecognition;
    delete (window as never as Record<string, unknown>).SpeechRecognition;
  });
  await seed(page, { person: people });
  await mic(page).click();
  await page.getByLabel('聊了什麼').fill(SENTENCE);
  await page.getByRole('button', { name: '幫我整理' }).click();
  await expect(who(page).getByRole('button', { name: /^移除/ })).toHaveCount(2);
  await expect(page.getByRole('region', { name: '待辦' })).toContainText(/新機台的報價單\s*我交辦給陳志明\s*12\/30（三）前/);
});

test('聽到一半改用鍵盤，已聽到的文字會帶過去', async ({ page }) => {
  await fakeSpeech(page);
  await seed(page, { person: people });
  await mic(page).click();
  await say(page, ['跟阿明聊到', false]);
  await page.getByRole('button', { name: '改用鍵盤輸入' }).click();
  await expect(page.getByLabel('聊了什麼')).toHaveValue('跟阿明聊到');
});

test('返回修改文字再整理一次：自己加的人和待辦都還在，移除的人不會回來', async ({ page }) => {
  await fakeSpeech(page);
  await seed(page, { person: people });
  await type(page, SENTENCE);
  await who(page).getByRole('button', { name: '移除王副總' }).click();
  await who(page).getByRole('button', { name: '加人' }).click();
  await page.getByRole('dialog', { name: '選擇人物' }).getByRole('button', { name: /小美/ }).click();
  await page.getByRole('button', { name: '加待辦' }).click();
  await page.getByRole('dialog').getByLabel('要做什麼').fill('準備簡報');
  await page.getByRole('dialog').getByRole('button', { name: /對象/ }).click();
  await page.getByRole('dialog', { name: '選擇人物' }).getByRole('button', { name: /小美/ }).click();
  await page.getByRole('dialog', { name: '待辦事項' }).getByRole('button', { name: '完成' }).click();
  await page.getByRole('button', { name: '返回修改文字' }).click();
  await page.getByLabel('聊了什麼').fill(`${SENTENCE}我要訂會議室`);
  await page.getByRole('button', { name: '幫我整理' }).click();
  await expect(who(page).getByRole('button', { name: /^移除/ })).toHaveCount(2);
  await expect(who(page)).toContainText('小美');
  await expect(who(page)).not.toContainText('王副總');
  await expect(page.getByRole('region', { name: '待辦' }).getByRole('button', { name: /^修改/ })).toHaveText([/準備簡報/, /報價單/, /訂會議室/]);
});

test('打字後改用說的，原本的文字會接在前面', async ({ page }) => {
  await fakeSpeech(page);
  await seed(page, { person: people });
  await mic(page).click();
  await page.getByRole('button', { name: '改用鍵盤輸入' }).click();
  await page.getByLabel('聊了什麼').fill('遇到阿明');
  await page.getByRole('button', { name: '重新用說的' }).click();
  await expect(page.getByRole('heading', { name: '正在聽…' })).toBeVisible();
  await say(page, ['王副總也在', true]);
  await page.getByRole('button', { name: '說完了' }).click();
  await expect(page.getByLabel('聊了什麼')).toHaveValue('遇到阿明，王副總也在');
});

test('連續打字時不會每個字都重寫草稿', async ({ page }) => {
  await fakeSpeech(page);
  await seed(page, { person: people });
  await mic(page).click();
  await page.getByRole('button', { name: '改用鍵盤輸入' }).click();
  await page.evaluate(() => {
    const real = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) {
      const w = window as never as { __puts: number };
      if (this.name === 'meta') w.__puts = (w.__puts ?? 0) + 1;
      return real.apply(this, a);
    };
  });
  await page.getByLabel('聊了什麼').pressSequentially('abcdefghijklmnopqrst');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as never as { __puts: number }).__puts)).toBeLessThan(6);
});

test('重新整理後草稿仍在，包括相片；也可以捨棄', async ({ page }) => {
  await fakeSpeech(page);
  await seed(page, { person: people });
  await type(page, '跟阿明聊新機台');
  await page.getByLabel('選相片').setInputFiles(PNG);
  await expect(page.getByRole('button', { name: '放大相片' })).toHaveCount(1);
  await page.getByLabel('聊了什麼').fill('跟阿明聊新機台的位置');
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.getByLabel('聊了什麼')).toHaveValue('跟阿明聊新機台的位置');
  await expect(page.getByRole('button', { name: '放大相片' })).toHaveCount(1);
  await expect(who(page)).toContainText('陳志明');
  await page.getByRole('button', { name: '捨棄' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '捨棄' }).click();
  await expect(page).toHaveURL(/#map$/);
  await mic(page).click();
  await expect(page.getByRole('heading', { name: '正在聽…' })).toBeVisible();
});

test('裝置空間不足時說明，畫面內容不變，之後可以再儲存', async ({ page }) => {
  await fakeSpeech(page);
  await seed(page, { person: people });
  await type(page, SENTENCE);
  await page.getByLabel('選相片').setInputFiles(PNG);
  await expect(page.getByRole('button', { name: '放大相片' })).toHaveCount(1);
  await page.evaluate(() => {
    const real = IDBObjectStore.prototype.add;
    (window as never as { __fix(): void }).__fix = () => { IDBObjectStore.prototype.add = real; };
    IDBObjectStore.prototype.add = function (...a) {
      if (this.name === 'blobs') throw new DOMException('滿了', 'QuotaExceededError');
      return real.apply(this, a);
    };
  });
  await save(page).click();
  await expect(page.getByText('裝置空間不足，內容還沒儲存')).toBeVisible();
  await expect(page.getByLabel('聊了什麼')).toHaveValue(SENTENCE);
  await expect(page.getByRole('button', { name: '放大相片' })).toHaveCount(1);
  await page.evaluate(() => (window as never as { __fix(): void }).__fix());
  await save(page).click();
  await expect(section(page, '相片').getByRole('button', { name: '放大相片' })).toHaveCount(1);
  await expect(section(page, '聊過的事').getByRole('listitem')).toHaveCount(1);
});

test('無法讀取的相片會說明，其他內容照常儲存', async ({ page }) => {
  await fakeSpeech(page);
  await seed(page, { person: people });
  await type(page, '跟阿明聊新機台');
  await page.getByLabel('選相片').setInputFiles([PNG, { ...PNG, buffer: Buffer.from('不是圖') }]);
  await expect(page.getByText('有 1 張相片無法讀取')).toBeVisible();
  await expect(page.getByRole('button', { name: '放大相片' })).toHaveCount(1);
  await save(page).click();
  await expect(section(page, '聊過的事')).toContainText('跟阿明聊新機台');
});

test('可以加多張相片、多項交辦，並修改時間', async ({ page }) => {
  await fakeSpeech(page);
  await seed(page, { person: people });
  await type(page, SENTENCE);
  await page.getByLabel('選相片').setInputFiles([PNG, PNG]);
  await page.getByLabel('拍照').setInputFiles(PNG);
  await expect(page.getByRole('button', { name: '放大相片' })).toHaveCount(3);
  await page.getByRole('button', { name: '移除第 2 張相片' }).click();
  await expect(page.getByRole('button', { name: '放大相片' })).toHaveCount(2);

  await page.getByRole('button', { name: '加待辦' }).click();
  const d = page.getByRole('dialog', { name: '待辦事項' });
  await expect(d.getByRole('button', { name: '完成' })).toBeDisabled();
  await d.getByLabel('要做什麼').fill('準備簡報');
  await d.getByLabel('我要做的').check();
  await d.getByRole('button', { name: /對象/ }).click();
  await page.getByRole('dialog', { name: '選擇人物' }).getByRole('button', { name: /王副總/ }).click();
  await d.getByLabel('期限').fill('2027-01-08');
  await d.getByRole('button', { name: '完成' }).click();
  await expect(page.getByRole('region', { name: '待辦' })).toContainText(/準備簡報\s*我要做，和王副總有關\s*2027\/1\/8（五）前/);

  await page.getByLabel('日期和時間').fill('2026-12-23T09:15');
  await save(page).click();
  await expect(section(page, '上次往來')).toContainText('12/23（三）09:15');
  await page.goto('/#person-wang');
  await expect(section(page, '還沒完成')).toContainText('準備簡報');
});

test('移除交辦的對象時，要重新選擇才能儲存', async ({ page }) => {
  await fakeSpeech(page);
  await seed(page, { person: people });
  await type(page, SENTENCE);
  await who(page).getByRole('button', { name: '移除陳志明' }).click();
  await expect(page.getByRole('region', { name: '待辦' })).toContainText('請選擇對象');
  await expect(save(page)).toBeDisabled();
});

test('編輯既有記錄會更新原本那筆，也可以刪除', async ({ page }) => {
  await seed(page, { person: people, record: [record('r1', ['ming'], '聊新機台', { occurredAt: NOW.getTime() })], task: [task('t1', '報價單', '2026-12-30', 'byMe', { recordId: 'r1' })] }, '#person-ming');
  await section(page, '聊過的事').getByRole('link').click();
  await page.getByLabel('聊了什麼').fill('聊舊機台');
  await page.getByRole('region', { name: '待辦' }).getByRole('button', { name: '修改：報價單' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '刪除待辦' }).click();
  await save(page).click();
  await expect(section(page, '聊過的事').getByRole('listitem')).toHaveCount(1);
  await expect(section(page, '聊過的事')).toContainText('聊舊機台');
  await expect(section(page, '還沒完成')).toBeHidden();
  await section(page, '聊過的事').getByRole('link').click();
  await page.getByRole('button', { name: '刪除記錄' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '刪除' }).click();
  await expect(section(page, '上次往來')).toContainText('還沒有往來記錄');
});

test('離線時可以新增記錄和相片，重新開啟後仍在', async ({ page, context }) => {
  await fakeSpeech(page);
  await seed(page, { person: people });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await type(page, SENTENCE);
  await page.getByLabel('選相片').setInputFiles(PNG);
  await expect(page.getByRole('button', { name: '放大相片' })).toHaveCount(1);
  await save(page).click();
  await expect(section(page, '聊過的事')).toContainText(SENTENCE);
  await page.reload();
  await expect(section(page, '聊過的事')).toContainText(SENTENCE);
  await expect(section(page, '相片').locator('img')).toHaveCount(1);
});

test('只有相片也可以記錄；畫面上方可以改成新增人物', async ({ page }) => {
  await fakeSpeech(page);
  await seed(page, { person: people });
  await mic(page).click();
  await expect(page.getByRole('link', { name: '新增人物' })).toHaveAttribute('href', '#new-person');
  await page.getByRole('button', { name: '改用鍵盤輸入' }).click();
  await page.getByRole('button', { name: '幫我整理' }).click();
  await who(page).getByRole('button', { name: '加人' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /小美/ }).click();
  await expect(page.getByText('請寫下內容，或加上待辦、相片')).toBeVisible();
  await page.getByLabel('選相片').setInputFiles(PNG);
  await save(page).click();
  await expect(section(page, '相片')).toBeVisible();
});
