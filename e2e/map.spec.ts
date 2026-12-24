import { expect, test, type Locator, type Page } from '@playwright/test';
import { person, record, relation, task } from '../src/test/factory';
import { fakeSpeech, say } from './fakes';
import { NOW, PNG, seed } from './seed';

const knows = (id: string) => relation('colleague', 'me', id);
const ming = person('ming', { name: '陳志明', alias: '阿明', title: '專員', department: '採購部' });
const rows = {
  person: [ming, person('wang', { alias: '王副總', department: '採購部' }), person('lisa', { alias: 'Lisa', department: '研發部' }), person('chen', { alias: '小陳', department: '研發部' })],
  relation: [knows('ming'), knows('lisa'), knows('chen'), relation('boss', 'wang', 'ming'), relation('friend', 'ming', 'chen', { createdAt: 9 })],
  record: [record('r1', ['ming'], '請他給新機台報價單', { occurredAt: NOW.getTime() })],
  task: [task('t1', '報價單', '2026-12-30'), task('t2', '規格書', null, 'toMe')],
};
const map = (page: Page) => page.getByRole('region', { name: '關係圖' });
const node = (page: Page, name: string | RegExp) => map(page).getByRole('button', { name });
const small = (page: Page) => page.getByRole('region', { name: '人物小卡' });
const opacity = (l: Locator) => l.evaluate((e) => Number(getComputedStyle(e).opacity));
const center = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width };
};

test.beforeEach(({ page }) => page.clock.setFixedTime(NOW));

test('第一次使用只有「我」，並提示怎麼開始', async ({ page }) => {
  await page.goto('/');
  await expect(map(page).getByRole('button', { name: /^我/ })).toBeVisible();
  await expect(page.getByText('按麥克風記下第一個人')).toBeVisible();
});

test('新增人員後回到地圖，看得到他連著我', async ({ page }) => {
  await page.goto('/#new-person');
  await page.getByLabel('簡稱').fill('阿明');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByRole('heading', { name: '阿明' })).toBeVisible();
  await page.getByRole('navigation', { name: '主選單' }).getByRole('link', { name: '地圖' }).click();
  await expect(node(page, '阿明')).toBeVisible();
  await expect(map(page).locator('line')).toHaveCount(1);
  await expect(page.getByText('按麥克風記下第一個人')).toBeHidden();
});

test('說完一段對話後，地圖上的人顯示未完成數量，小卡顯示這段對話', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await fakeSpeech(page);
  await seed(page, { person: [ming], relation: [knows('ming')] });
  await page.getByRole('link', { name: '語音記錄' }).click();
  await expect(page.getByRole('heading', { name: '正在聽…' })).toBeVisible();
  await say(page, ['跟阿明說，下週三前給我報價單', true]);
  await page.getByRole('button', { name: '說完了' }).click();
  await page.getByRole('button', { name: '儲存' }).click();
  await page.getByRole('link', { name: '回到地圖' }).click();
  await node(page, '阿明，1 件未完成').click();
  await expect(small(page)).toContainText(/阿明.*今天 14:32.*跟阿明說，下週三前給我報價單/s);
});

test('圈數和位置：直接認識的在內圈，同事的上司在外圈', async ({ page }) => {
  await seed(page, rows);
  const [me, a, w] = await Promise.all([/^我/, /^阿明/, '王副總'].map((n) => center(node(page, n))));
  const d = (p: { x: number; y: number }) => Math.hypot(p.x - me.x, p.y - me.y);
  expect(d(w)).toBeGreaterThan(d(a) + 40);
  await expect(map(page).locator('line')).toHaveCount(4);
});

test('點「我」可以填自己的姓名和照片，存檔後中央顯示照片', async ({ page }) => {
  await page.goto('/');
  await map(page).getByRole('button', { name: /^我/ }).click();
  await page.getByLabel('姓名').fill('林大同');
  await page.getByLabel('照片').setInputFiles(PNG);
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByRole('heading', { name: '林大同' })).toBeVisible();
  await page.goto('/#map');
  await expect(node(page, /林大同/).locator('img')).toBeVisible();
});

test('手機：點人後相關的人不變淡、其他人變淡，小卡可以打開人物卡，點空白處取消', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await seed(page, rows);
  await expect(page.getByText('點一個人，看他和誰有關係')).toBeVisible();
  await node(page, '阿明，2 件未完成').click();
  await expect(small(page)).toContainText(/阿明.*採購部專員.*今天 14:32.*請他給新機台報價單/s);
  await expect.poll(() => opacity(node(page, 'Lisa'))).toBeLessThan(0.5);
  expect(await Promise.all([/^阿明/, '王副總', '小陳', /^我/].map((n) => opacity(node(page, n))))).toEqual([1, 1, 1, 1]);
  // 沒有掛在樹上的關係，點人時才畫出來
  await expect(map(page).locator('line.cross')).toHaveCount(1);
  const box = (await map(page).boundingBox())!;
  await page.touchscreen.tap(box.x + 6, box.y + 6);
  await expect(small(page)).toBeHidden();
  await node(page, /^阿明/).click();
  await small(page).getByRole('link', { name: '打開人物卡' }).click();
  await expect(page.getByRole('heading', { name: '陳志明' })).toBeVisible();
});

test('完成交辦後，地圖上的數量減少', async ({ page }) => {
  await seed(page, rows, '#tasks');
  await page.getByRole('button', { name: '完成：報價單' }).click();
  await page.goto('/#map');
  await expect(node(page, '阿明，1 件未完成')).toBeVisible();
});

test('拖曳會移動地圖，而且不會誤點人物；可以回到我', async ({ page }) => {
  await seed(page, rows);
  const me = node(page, /^我/);
  const before = await center(me);
  const from = await center(node(page, 'Lisa'));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 30, from.y + 40, { steps: 4 });
  await page.mouse.move(from.x + 60, from.y + 90, { steps: 4 });
  await page.mouse.up();
  const after = await center(me);
  expect(after.x - before.x).toBeCloseTo(60, 0);
  expect(after.y - before.y).toBeCloseTo(90, 0);
  await expect(small(page)).toBeHidden();
  await expect(page).toHaveURL(/\/(#map)?$/);
  await page.getByRole('button', { name: '回到我' }).click();
  await expect.poll(async () => Math.round((await center(me)).x)).toBe(Math.round(before.x));
});

test('滾輪以游標為中心縮放，並有上下限', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await seed(page, rows);
  const lisa = node(page, 'Lisa');
  const a = await center(lisa);
  await page.mouse.move(a.x, a.y);
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await center(lisa)).w).toBeGreaterThan(a.w * 1.2);
  const b = await center(lisa);
  expect(Math.abs(b.x - a.x)).toBeLessThan(3);
  for (let i = 0; i < 30; i++) await page.mouse.wheel(0, -500);
  await expect.poll(async () => (await center(lisa)).w / a.w).toBeLessThanOrEqual(6);
  await page.getByRole('button', { name: '回到我' }).click();
  await expect.poll(async () => Math.round((await center(lisa)).w)).toBe(Math.round(a.w));
});

test('雙指可以縮放', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await seed(page, rows);
  const me = node(page, /^我/);
  const a = await center(me);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', d: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: a.x - d, y: a.y, id: 1 }, { x: a.x + d, y: a.y, id: 2 }] });
  await touch('touchStart', 40);
  for (const d of [50, 60, 70, 80]) await touch('touchMove', d);
  await touch('touchEnd', 80);
  const b = await center(me);
  expect(b.w / a.w).toBeCloseTo(2, 1);
  expect(Math.abs(b.x - a.x)).toBeLessThan(3);
  await expect(page).toHaveURL(/\/(#map)?$/);
});

test('超過 30 人時收成部門泡泡，點了展開，再點部門標籤收合', async ({ page }) => {
  const people = Array.from({ length: 34 }, (_, i) => person(`p${i}`, { alias: `同事${i}`, department: i < 12 ? '採購部' : '', createdAt: i }));
  await seed(page, { person: people, relation: people.map((p) => knows(p.id)) });
  await expect(map(page).getByRole('button')).toHaveCount(3);
  await expect(node(page, '未分部門，22 人')).toBeVisible();
  await node(page, '採購部，12 人').click();
  await expect(node(page, '同事3')).toBeAttached();
  await expect(map(page).getByRole('button')).toHaveCount(1 + 12 + 1);
  await page.getByRole('button', { name: '收合採購部' }).click();
  await expect(node(page, '採購部，12 人')).toBeVisible();
});

test('未連結的人在下方一列，可以點開', async ({ page }) => {
  await seed(page, { person: [...rows.person, person('zhou', { alias: '周課長' })], relation: rows.relation });
  await page.getByRole('region', { name: '未連結' }).getByRole('link', { name: '周課長' }).click();
  await expect(page.getByRole('heading', { name: '周課長' })).toBeVisible();
});

test('鍵盤可以選人；選到畫面外的人時會移到看得見的地方', async ({ page, isMobile }) => {
  await seed(page, rows);
  const box = (await map(page).boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 20, box.y + 900, { steps: 5 });
  await page.mouse.up();
  await map(page).getByRole('button', { name: /^我/ }).focus();
  await page.keyboard.press('Tab');
  const focused = map(page).locator('button:focus');
  await expect.poll(async () => { const c = await center(focused); return c.y > box.y && c.y < box.y + box.height && c.x > box.x && c.x < box.x + box.width; }).toBe(true);
  await page.keyboard.press('Enter');
  if (isMobile) await expect(small(page)).toBeVisible();
  else await expect(page.getByRole('region', { name: '人物卡' })).toBeVisible();
});

test('電腦：點人時右側顯示人物卡，地圖留在左側並亮起關係', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await seed(page, rows);
  await node(page, /^阿明/).click();
  await expect(page.getByRole('region', { name: '人物卡' }).getByRole('heading', { name: '陳志明' })).toBeVisible();
  await expect(small(page)).toBeHidden();
  await expect.poll(() => opacity(node(page, 'Lisa'))).toBeLessThan(0.5);
  await page.getByRole('region', { name: '人物卡' }).getByRole('link', { name: '王副總 上司' }).click();
  await expect(node(page, '王副總')).toHaveAttribute('aria-pressed', 'true');
});

test('從人物卡回到地圖時，維持原本的縮放和選取', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await seed(page, rows);
  const from = await center(node(page, /^我/));
  await page.mouse.move(from.x, from.y + 200);
  await page.mouse.down();
  await page.mouse.move(from.x + 50, from.y + 230, { steps: 5 });
  await page.mouse.up();
  await node(page, /^阿明/).click();
  const before = await center(node(page, /^我/));
  await small(page).getByRole('link', { name: '打開人物卡' }).click();
  await page.getByRole('link', { name: '回到地圖' }).click();
  await expect(small(page)).toBeVisible();
  expect(Math.round((await center(node(page, /^我/))).x)).toBe(Math.round(before.x));
});

test('點下方的人時，地圖會移上來，不被小卡蓋住', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  const people = ['a', 'b', 'c', 'd'].map((id, i) => person(id, { alias: `同事${id}`, createdAt: i }));
  await seed(page, { person: [...people, person('low', { alias: '老周' })], relation: [...people.map((p) => knows(p.id)), relation('boss', 'low', 'c')] });
  await node(page, '老周').click();
  await expect(small(page)).toBeVisible();
  await expect.poll(async () => {
    const [n, c] = [(await node(page, '老周').boundingBox())!, (await small(page).boundingBox())!];
    return n.y + n.height <= c.y;
  }).toBe(true);
});
