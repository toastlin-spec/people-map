import { expect, test, type Page } from '@playwright/test';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const row = (page: Page, name: string) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) });

/** 假的 Google 授權程式：requestAccessToken 直接回傳權杖。 */
async function fakeGis(page: Page, response: object) {
  await page.route('https://accounts.google.com/gsi/client', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `window.google={accounts:{oauth2:{initTokenClient:(c)=>({requestAccessToken:()=>{window.__gis=c.scope+'|'+c.client_id;c.callback(${JSON.stringify(response)})}})}}}`,
    }));
}

test('離線重新整理仍可開啟', async ({ page, context }) => {
  await page.goto('/#check');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: '裝置檢查' })).toBeVisible();
});

test('manifest 可以安裝成主畫面 App', async ({ page, request }) => {
  await page.goto('/#check');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const m = await (await request.get(new URL(href!, page.url()).href)).json();
  expect(m).toMatchObject({ name: '人脈地圖', short_name: '人脈地圖', lang: 'zh-Hant', display: 'standalone', start_url: './' });
  for (const i of m.icons) expect((await request.get('/' + i.src)).ok()).toBe(true);
  expect((await request.get('/icons/apple-touch-icon.png')).ok()).toBe(true);
});

test('不是從主畫面開啟時會說明怎麼安裝', async ({ page }) => {
  await page.goto('/#check');
  await expect(row(page, '從主畫面開啟')).toContainText('加入主畫面');
});

test('拍照：讀得到相片就通過，讀不到就說明', async ({ page }) => {
  await page.goto('/#check');
  const r = row(page, '拍照');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await r.locator('input').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: png });
  await expect(r).toContainText('通過');
  await r.locator('input').setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: Buffer.from('不是圖') });
  await expect(r).toContainText('沒通過');
});

test('語音：顯示聽到的字', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as never as Record<string, unknown>;
    w.SpeechRecognition = w.webkitSpeechRecognition = class {
      onstart?: () => void; onresult?: (e: unknown) => void; onend?: () => void;
      start() {
        setTimeout(() => { this.onstart?.(); this.onresult?.({ results: [Object.assign([{ transcript: '今天天氣很好' }], { isFinal: true })] }); }, 10);
      }
      stop() { this.onend?.(); }
      abort() {}
    };
  });
  await page.goto('/#check');
  const r = row(page, '語音辨識');
  await r.getByRole('button', { name: '測試' }).click();
  await expect(r).toContainText('今天天氣很好');
  await r.getByRole('button', { name: '說完了' }).click();
  await expect(r).toContainText('通過');
});

test('彈出視窗授權成功後，可以寫入、讀回、刪除雲端測試檔', async ({ page }) => {
  await fakeGis(page, { access_token: 'secret-token-1', expires_in: 3599, scope: SCOPE });
  let stored = '';
  const calls: string[] = [];
  await page.route('https://www.googleapis.com/**', async (r) => {
    const q = r.request();
    expect(q.headers().authorization).toBe('Bearer secret-token-1');
    calls.push(q.method());
    if (q.method() === 'POST') { stored = /測試 \d+/.exec(q.postData() ?? '')![0]; return r.fulfill({ json: { id: 'f1' } }); }
    if (q.method() === 'GET') return r.fulfill({ body: stored, contentType: 'text/plain; charset=utf-8' });
    return r.fulfill({ status: 204 });
  });
  await page.goto('/#check');
  await expect(row(page, '雲端硬碟').getByRole('button')).toBeDisabled();
  await row(page, '彈出視窗').getByRole('button').click();
  await expect(row(page, '彈出視窗')).toContainText('通過');
  expect(await page.evaluate(() => (window as never as { __gis: string }).__gis)).toBe(`${SCOPE}|test-client`);
  await row(page, '雲端硬碟').getByRole('button').click();
  await expect(row(page, '雲端硬碟')).toContainText('通過');
  expect(calls).toEqual(['POST', 'GET', 'DELETE']);
});

test('使用者關掉授權視窗時顯示錯誤代碼', async ({ page }) => {
  await fakeGis(page, { error: 'access_denied' });
  await page.goto('/#check');
  await row(page, '彈出視窗').getByRole('button').click();
  await expect(row(page, '彈出視窗')).toContainText('access_denied');
});

test('沒有勾選雲端硬碟權限時不算通過', async ({ page }) => {
  await fakeGis(page, { access_token: 't', expires_in: 3599, scope: 'openid' });
  await page.goto('/#check');
  await row(page, '彈出視窗').getByRole('button').click();
  await expect(row(page, '彈出視窗')).toContainText('scope-missing');
});

test('整頁跳轉授權：帶正確參數、回來後通過，網址與儲存空間都不留權杖', async ({ page }) => {
  let sent!: URL;
  await page.route('https://accounts.google.com/o/oauth2/**', (r) => {
    sent = new URL(r.request().url());
    const back = `${sent.searchParams.get('redirect_uri')}#state=${sent.searchParams.get('state')}&access_token=secret-token-2&token_type=Bearer&expires_in=3599&scope=${encodeURIComponent(SCOPE)}`;
    return r.fulfill({ status: 302, headers: { location: back } });
  });
  await page.goto('/#check');
  await row(page, '整頁跳轉').getByRole('button').click();
  await expect(row(page, '整頁跳轉')).toContainText('通過');
  expect(Object.fromEntries(sent.searchParams)).toMatchObject({ client_id: 'test-client', response_type: 'token', scope: SCOPE, redirect_uri: 'http://localhost:4173/' });
  expect(page.url()).not.toContain('secret-token-2');
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain('secret-token-2');
  await expect(row(page, '雲端硬碟').getByRole('button')).toBeEnabled();
});

test('state 不符的權杖一律拒絕，並從網址清掉', async ({ page }) => {
  await page.goto('/#access_token=evil&state=wrong&scope=' + encodeURIComponent(SCOPE));
  await expect(row(page, '整頁跳轉')).toContainText('state-mismatch');
  expect(page.url()).not.toContain('evil');
  await expect(row(page, '雲端硬碟').getByRole('button')).toBeDisabled();
});

test('複製的結果不含權杖', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await fakeGis(page, { access_token: 'secret-token-3', expires_in: 3599, scope: SCOPE });
  await page.goto('/#check');
  await row(page, '彈出視窗').getByRole('button').click();
  await expect(row(page, '彈出視窗')).toContainText('通過');
  await page.getByRole('button', { name: '複製結果' }).click();
  await expect(page.getByText('已複製')).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('Google 授權（彈出視窗）：通過');
  expect(text).toContain('語音辨識：還沒測');
  expect(text).not.toContain('secret-token-3');
});
