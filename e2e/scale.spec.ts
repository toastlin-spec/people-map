import { expect, test } from '@playwright/test';
import { person, record, relation } from '../src/test/factory';
import { PNG, seed } from './seed';

const PEOPLE = 500;
const depts = Array.from({ length: 12 }, (_, i) => `部門${i}`);

test('500 人、5,000 筆記錄、1,000 張相片：地圖 2 秒內可操作，全部展開後縮放仍順暢（CPU 放慢 4 倍）', async ({ page }) => {
  test.setTimeout(90_000);
  const ids = Array.from({ length: PEOPLE }, (_, i) => `p${i}`);
  const photo = (id: string) => ({ id, createdAt: 1, updatedAt: 1, deviceId: 'd1', deletedAt: null, width: 1, height: 1 });
  await seed(page, {
    person: ids.map((id, i) => person(id, { name: `同事${i}`, title: ['會計', '工程師', '業務經理'][i % 3], department: depts[Math.floor(i / 3) % 12], createdAt: i })),
    // 三分之二直接認識，其餘掛在別人下面
    relation: ids.map((id, i) => relation('colleague', i % 3 ? 'me' : i ? `p${i - 1}` : 'me', id, { createdAt: i })),
    record: Array.from({ length: 5000 }, (_, i) => record(`r${i}`, [`p${i % PEOPLE}`], `第 ${i} 次聊天，內容大約有這麼長，談到報價單和新機台`, { occurredAt: 1e12 + i * 6e6, photoIds: i < 1000 ? [`ph${i}`] : [] })),
    photo: Array.from({ length: 1000 }, (_, i) => photo(`ph${i}`)) as never,
  });
  await page.evaluate(async (b64) => {
    const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
    const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('people-map'); r.onsuccess = () => ok(r.result); });
    const tx = db.transaction('blobs', 'readwrite');
    for (let i = 0; i < 1000; i++) tx.objectStore('blobs').put({ id: `ph${i}`, full: blob, thumb: blob });
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  }, PNG.buffer.toString('base64'));

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const map = page.getByRole('region', { name: '關係圖' });
  await page.reload({ waitUntil: 'commit' });
  await map.getByRole('button', { name: /^部門0，/ }).click();
  await page.getByRole('button', { name: '收合部門0' }).waitFor();
  const ready = await page.evaluate(() => performance.now());

  // 全部展開，500 人都在畫面上
  for (let i = 1; i < 12; i++) await map.getByRole('button', { name: new RegExp(`^部門${i}，`) }).dispatchEvent('click');
  await expect(map.locator('.node.person')).toHaveCount(PEOPLE);
  await page.getByRole('button', { name: '回到我' }).click();

  const box = (await map.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.evaluate(() => {
    const w = window as never as { __frames: number[] };
    w.__frames = [];
    let last = performance.now();
    const tick = (t: number) => { w.__frames.push(t - last); last = t; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', d: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x - d, y, id: 1 }, { x: x + d, y, id: 2 }] });
  await touch('touchStart', 40);
  for (let i = 0; i < 120; i++) await touch('touchMove', 40 + 60 * Math.abs(Math.sin(i / 20)));
  await touch('touchEnd', 0);
  const frames = await page.evaluate(() => (window as never as { __frames: number[] }).__frames.slice(2).sort((a, b) => a - b));
  const p95 = frames[Math.floor(frames.length * 0.95)];
  console.log(`可操作 ${Math.round(ready)} ms；縮放 ${frames.length} 格，中位 ${frames[frames.length >> 1].toFixed(1)} ms，95% ${p95.toFixed(1)} ms`);
  expect(ready).toBeLessThan(2000);
  expect(frames.length).toBeGreaterThan(30);
  expect(p95).toBeLessThan(34);
});
