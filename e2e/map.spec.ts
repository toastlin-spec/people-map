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

test('圓圈裡是職務，下面是姓名和部門；兩個不會重複', async ({ page }) => {
  await page.goto('/#new-person');
  await page.getByLabel('姓名').fill('王小美');
  await page.getByLabel('職務').fill('會計');
  await page.getByLabel('部門').fill('財務部');
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByRole('heading', { name: '王小美' })).toBeVisible();
  await page.goto('/#map');
  await expect(node(page, '王小美，會計').locator('.avatar')).toHaveText('會計');
  await expect(node(page, '王小美，會計').locator('.node-name')).toHaveText('王小美');
  await expect(node(page, '王小美，會計').locator('.node-dept')).toHaveText('財務部');
});

test('簡稱填成職務也不會重複；只有一個名稱時圓圈顯示人形；有照片時職務在下面', async ({ page }) => {
  await seed(page, {
    person: [person('a', { name: '王小美', alias: '會計' }), person('b', { alias: '會計二' }), person('c', { name: '林大同', title: '廠長', department: '生產部', avatarPhotoId: 'x' })],
    relation: ['a', 'b', 'c'].map(knows),
  });
  await expect(node(page, '王小美').locator('.avatar')).toHaveText('會計');
  await expect(node(page, '會計二').locator('.avatar')).toHaveText('');
  await expect(node(page, '會計二').locator('.avatar svg')).toBeVisible();
  await expect(node(page, '林大同，廠長').locator('.node-dept')).toHaveText('廠長');
});

test('長的職務排在圓圈裡，不會超出', async ({ page }) => {
  const titles = ['會計', '工程師', '業務經理', '資深工程師', '業務副總經理', '資深軟體工程師', 'Sales Manager'];
  await seed(page, { person: titles.map((title, i) => person(`p${i}`, { name: `同事${i}`, title, createdAt: i })), relation: titles.map((_, i) => knows(`p${i}`)) });
  await expect(node(page, /^同事/)).toHaveCount(titles.length);
  await expect(map(page).locator('.node.person .avatar > span')).toHaveCount(12);
  // 每一行的四個角都要在圓圈內側（字的實際筆畫比字框小一點）
  const over = await map(page).locator('.node.person .avatar').evaluateAll((all) => all.flatMap((a) => {
    const c = a.getBoundingClientRect();
    const inner = (c.width / 2) * (1 - (2 * parseFloat(getComputedStyle(a).borderTopWidth)) / (a as HTMLElement).offsetWidth);
    return [...a.querySelectorAll('span')].filter((s) => {
      const r = document.createRange();
      r.selectNodeContents(s);
      const b = r.getBoundingClientRect();
      const line = s.getBoundingClientRect();
      const h = Math.max(Math.abs(line.top - c.top - c.height / 2), Math.abs(line.bottom - c.top - c.height / 2));
      return Math.hypot(b.width / 2, h) > inner * 1.08;
    }).map((s) => s.textContent);
  }));
  expect(over).toEqual([]);
});

test('剛打開時，按鈕和提示文字不會蓋到人', async ({ page }) => {
  const ids = ['a', 'b', 'c', 'd', 'g', 'e', 'f'];
  await seed(page, {
    person: ids.map((id, i) => person(id, { name: `同事${id}`, title: '會計', department: '財務部', createdAt: i })),
    relation: [...ids.slice(0, 5).map(knows), relation('boss', 'e', 'c'), relation('boss', 'f', 'd')],
  });
  await expect(node(page, /^同事/)).toHaveCount(7);
  const box = async (l: Locator) => (await l.boundingBox())!;
  const covers = [await box(page.getByRole('button', { name: '回到我' })), await box(page.getByText('點圓圈看最近的互動'))];
  const area = await box(map(page));
  for (const n of await node(page, /^同事/).all()) {
    const b = await box(n);
    expect(b.y).toBeGreaterThanOrEqual(area.y);
    for (const c of covers) expect(b.x + b.width <= c.x || c.x + c.width <= b.x || b.y + b.height <= c.y).toBe(true);
  }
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
  await node(page, '陳志明，專員，1 件未完成').click();
  await expect(small(page)).toContainText(/陳志明.*今天 12\/24（四）14:32.*跟阿明說，下週三前給我報價單/s);
});

test('圈數和位置：直接認識的在內圈，同事的上司在外圈', async ({ page }) => {
  await seed(page, rows);
  const [me, a, w] = await Promise.all([/^我/, /^陳志明/, '王副總'].map((n) => center(node(page, n))));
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
  await expect(page.getByText('點圓圈看最近的互動')).toBeVisible();
  await node(page, '陳志明，專員，2 件未完成').click();
  await expect(small(page)).toContainText(/陳志明.*阿明，採購部專員.*今天 12\/24（四）14:32.*請他給新機台報價單/s);
  await expect.poll(() => opacity(node(page, 'Lisa'))).toBeLessThan(0.5);
  expect(await Promise.all([/^陳志明/, '王副總', '小陳', /^我/].map((n) => opacity(node(page, n))))).toEqual([1, 1, 1, 1]);
  // 沒有掛在樹上的關係，點人時才畫出來
  await expect(map(page).locator('line.cross')).toHaveCount(1);
  const box = (await map(page).boundingBox())!;
  await page.touchscreen.tap(box.x + 6, box.y + 6);
  await expect(small(page)).toBeHidden();
  await node(page, /^陳志明/).click();
  await small(page).getByRole('link', { name: '打開人物卡' }).click();
  await expect(page.getByRole('heading', { name: '陳志明' })).toBeVisible();
});

test('完成交辦後，地圖上的數量減少', async ({ page }) => {
  await seed(page, rows, '#tasks');
  await page.getByRole('button', { name: '完成：報價單' }).click();
  await page.goto('/#map');
  await expect(node(page, '陳志明，專員，1 件未完成')).toBeVisible();
});

const drag = async (page: Page, from: { x: number; y: number }, dx: number, dy: number) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 4 });
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 });
  await page.mouse.up();
};

test('拖曳空白處會移動整張地圖；可以回到我', async ({ page }) => {
  await seed(page, rows);
  const me = node(page, /^我/);
  const before = await center(me);
  const box = (await map(page).boundingBox())!;
  await drag(page, { x: box.x + 20, y: box.y + 20 }, 60, 90);
  const after = await center(me);
  expect(after.x - before.x).toBeCloseTo(60, 0);
  expect(after.y - before.y).toBeCloseTo(90, 0);
  await page.getByRole('button', { name: '回到我' }).click();
  await expect.poll(async () => Math.round((await center(me)).x)).toBe(Math.round(before.x));
});

test('拖曳圓圈可以換位置：外圈的人跟著走，其他人不動，不算點擊，重新打開後仍在', async ({ page }) => {
  await seed(page, rows);
  const [me, a, w, lisa] = [/^我/, /^陳志明/, '王副總', 'Lisa'].map((n) => node(page, n));
  const was = { me: await center(me), a: await center(a), w: await center(w), lisa: await center(lisa) };
  await drag(page, was.a, -90, 40);
  const now = await center(a);
  expect(now.x - was.a.x).toBeCloseTo(-90, 0);
  expect(now.y - was.a.y).toBeCloseTo(40, 0);
  expect((await center(w)).x).toBeLessThan(was.w.x - 40);
  expect(await center(me)).toEqual(was.me);
  expect(await center(lisa)).toEqual(was.lisa);
  await expect(small(page)).toBeHidden();
  await expect(page).toHaveURL(/\/(#map)?$/);
  await expect(page.getByRole('button', { name: '復原' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: '自動排列' })).toBeVisible();
  const [m2, a2] = [await center(me), await center(a)];
  // 重新打開時倍率可能不同，比較方向：原本在正上方，現在在左上
  expect(a2.x).toBeLessThan(m2.x - 40);
});

test('移動後可以復原', async ({ page }) => {
  await seed(page, rows);
  const lisa = node(page, 'Lisa');
  const was = await center(lisa);
  await drag(page, was, 30, 70);
  await page.getByRole('button', { name: '復原' }).click();
  await expect.poll(() => center(lisa)).toEqual(was);
  await expect(page.getByRole('button', { name: '復原' })).toBeHidden();
  await expect(page.getByRole('button', { name: '自動排列' })).toBeHidden();
});

test('自動排列：確認後所有人回到原位', async ({ page }) => {
  await seed(page, rows);
  const lisa = node(page, 'Lisa');
  const was = await center(lisa);
  await drag(page, was, 20, 60);
  await drag(page, await center(node(page, '小陳')), 20, -40);
  await page.getByRole('button', { name: '自動排列' }).click();
  await expect(page.getByRole('dialog')).toContainText('2 個人');
  await page.getByRole('dialog').getByRole('button', { name: '恢復' }).click();
  await expect.poll(() => center(lisa)).toEqual(was);
});

test('有照片的人也可以拖曳', async ({ page }) => {
  await page.goto('/#new-person');
  await page.getByLabel('簡稱').fill('阿明');
  await page.getByLabel('照片').setInputFiles(PNG);
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByRole('heading', { name: '阿明' })).toBeVisible();
  await page.goto('/#map');
  await expect(node(page, '阿明').locator('img')).toBeVisible();
  const was = await center(node(page, '阿明'));
  const me = await center(node(page, /^我/));
  await drag(page, { x: was.x, y: was.y - 25 }, 60, 30);
  expect((await center(node(page, '阿明'))).x - was.x).toBeCloseTo(60, 0);
  expect(await center(node(page, /^我/))).toEqual(me);
});

test('拖曳圓圈途中放上第二指時改成縮放，圓圈回到原位', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await seed(page, rows);
  const a = await center(node(page, 'Lisa'));
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...xy: [number, number][]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: xy.map(([x, y], id) => ({ x, y, id })) });
  await send('touchStart', [a.x, a.y]);
  await send('touchMove', [a.x + 30, a.y + 30]);
  await expect.poll(async () => Math.round((await center(node(page, 'Lisa'))).x - a.x)).toBe(30);
  await send('touchStart', [a.x + 30, a.y + 30], [a.x + 30, a.y + 130]);
  await send('touchEnd');
  await expect.poll(async () => Math.round((await center(node(page, 'Lisa'))).x - a.x)).toBe(0);
  await expect(page.getByRole('button', { name: '自動排列' })).toBeHidden();
});

test('小卡列出最近 3 次互動，更早的到人物卡看', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  const at = (d: number) => new Date(2026, 11, d, 9, 0).getTime();
  await seed(page, { ...rows, record: [24, 23, 20, 11, 3].map((d) => record(`r${d}`, ['ming'], `第 ${d} 天的事`, { occurredAt: at(d) })) });
  await node(page, /^陳志明/).click();
  await expect(small(page).getByRole('listitem')).toHaveText([/今天.*第 24 天的事/, /12\/23.*第 23 天的事/, /第 20 天的事/]);
  await expect(small(page)).toContainText('還有 2 次更早的互動');
  await small(page).getByRole('link', { name: '打開人物卡' }).click();
  await expect(page.getByText('第 3 天的事')).toBeVisible();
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

test('縮小停下來後，姓名的字會放大一些，仍讀得到', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await seed(page, rows);
  const name = node(page, 'Lisa').locator('.node-name');
  await expect(name).toHaveCSS('font-size', '15px');
  const me = await center(node(page, /^我/));
  await page.mouse.move(me.x, me.y);
  await page.mouse.wheel(0, 500);
  await expect(name).toHaveCSS('font-size', '18.75px');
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
  await node(page, /^陳志明/).click();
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
  await node(page, /^陳志明/).click();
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
