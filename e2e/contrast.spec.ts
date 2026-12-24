import { expect, test, type Page } from '@playwright/test';
import { person, record, relation, task } from '../src/test/factory';
import { connect, FakeCloud } from './drive';
import { NOW, seed } from './seed';

/** 找出對比不到 4.5:1 的文字。停用的按鈕、變淡的人不算。 */
const lowContrast = (page: Page) =>
  page.evaluate(() => {
    type C = [number, number, number, number];
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const parse = (css: string): C => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (f: C, b: C): C => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1) as C;
    const behind = (e: Element | null): C => {
      if (!e) return [255, 255, 255, 1];
      const c = parse(getComputedStyle(e).backgroundColor);
      return c[3] === 1 ? c : over(c, behind(e.parentElement));
    };
    const lum = (c: C) => {
      const [r, g, b] = c.slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const bad: string[] = [];
    let seen = 0;
    const check = (e: Element, css: string, text: string) => {
      const bg = behind(e);
      const [a, b] = [lum(over(parse(css), bg)), lum(bg)].sort((x, y) => y - x);
      const ratio = (a + 0.05) / (b + 0.05);
      seen++;
      if (ratio < 4.5) bad.push(`${ratio.toFixed(2)} ${e.tagName}.${e.className} ${text}`);
    };
    for (const e of document.querySelectorAll('body *')) {
      const box = e.getBoundingClientRect();
      if (!box.width || !box.height || e.closest('svg, :disabled')) continue;
      let faded = false;
      for (let p: Element | null = e; p; p = p.parentElement) faded ||= Number(getComputedStyle(p).opacity) < 1;
      if (faded) continue;
      const text = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent!.trim()).join('');
      if (text) check(e, getComputedStyle(e).color, text.slice(0, 20));
      if ((e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement) && e.placeholder && !e.value) check(e, getComputedStyle(e, '::placeholder').color, e.placeholder);
    }
    return { bad, seen };
  });

const depts = ['採購部', '研發部', '業務部', '財務部', '人資部', '生產部', '品保部', '資訊部', ''];
const at = (d: number) => new Date(2026, 11, d, 9, 0).getTime();
const gone = { deletedAt: at(20), updatedAt: at(20) };
const ming = person('p0', { name: '陳志明', alias: '阿明', title: '專員', department: '採購部', clue: '三樓靠窗', tags: ['貓'], extension: '2315', email: 'a@example.com' });
const rows = {
  person: [ming, ...depts.slice(1).map((department, i) => person(`p${i + 1}`, { name: `同事${i}`, title: '會計', department, createdAt: i + 2 })), person('gone', { name: '刪除的人', ...gone })],
  relation: [...depts.map((_, i) => relation('colleague', 'me', `p${i}`)), relation('boss', 'p1', 'p0')],
  record: [record('r1', ['p0'], '聊新機台', { occurredAt: at(24) }), record('r2', ['p0'], '規格書', { occurredAt: at(20) })],
  task: [task('t1', '報價單', '2026-12-20', 'byMe', { personId: 'p0' }), task('t2', '合約', null, 'toMe', { personId: 'p1', doneAt: at(23) })],
  conflictCopy: [{ id: 'cc', createdAt: 9, updatedAt: 9, deviceId: 'd2', deletedAt: null, entityType: 'person' as const, entityId: 'p0', snapshot: { ...ming, title: '助理' }, replacedAt: at(22) }],
};

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(colorScheme === 'dark' ? '深色' : '淺色', () => {
    test.use({ colorScheme });
    test('所有畫面的文字對比至少 4.5:1', async ({ page }) => {
      test.setTimeout(60_000);
      const cloud = new FakeCloud();
      await page.clock.setFixedTime(NOW);
      await connect(page, cloud);
      await seed(page, rows);
      const found: string[] = [];
      const look = async (name: string, atLeast = 3) => {
        const { bad, seen } = await lowContrast(page);
        expect(seen, name).toBeGreaterThanOrEqual(atLeast);
        found.push(...bad.map((b) => `${name}：${b}`));
      };
      const map = page.getByRole('region', { name: '關係圖' });
      await expect(map.getByRole('button')).toHaveCount(10);
      await look('地圖', 20);
      await map.getByRole('button', { name: /^陳志明/ }).click();
      await page.waitForTimeout(250);
      await look('小卡', 8);
      for (const [hash, text] of [['#person-p0', '合併到另一個人'], ['#edit-p0', '刪除人物'], ['#new-person', '怎麼認識的？'], ['#talk-p0', '和陳志明的對話'], ['#record-r1', '修改記錄'], ['#tasks', '報價單'], ['#week', '複製成週報'], ['#check', '裝置檢查']]) {
        await page.goto(`/${hash}`);
        await expect(page.getByText(text).first()).toBeVisible();
        await look(hash);
      }
      for (const [i, d] of depts.entries()) {
        await page.goto(`/#person-p${i}`);
        await expect(page.getByRole('heading', { name: i ? `同事${i - 1}` : '陳志明' })).toBeVisible();
        await look(`人物卡 ${d}`);
      }
      await page.goto('/#search');
      await page.getByRole('searchbox').fill('新機台');
      await expect(page.getByText('聊新機台')).toBeVisible();
      await look('搜尋');
      await page.goto('/#record');
      await page.getByLabel('聊了什麼').or(page.getByRole('button', { name: '改用鍵盤輸入' })).first().waitFor();
      await look('語音記錄');

      await page.goto('/#settings');
      cloud.fail = { status: 403, reason: 'storageQuotaExceeded' };
      await page.getByRole('button', { name: '連結 Google 帳號' }).click();
      await expect(page.getByText('空間已滿')).toBeVisible();
      await look('設定', 12);
      await page.getByRole('region', { name: '被覆蓋的舊版' }).getByRole('button').click();
      await look('舊版比較');
      await page.keyboard.press('Escape');
      await page.goto('/#map');
      await look('地圖的同步提示', 10);
      await page.clock.setFixedTime(new Date(2026, 11, 25, 16));
      await page.goto('/#map');
      await page.reload();
      await expect(page.getByText('這週的回顧整理好了')).toBeVisible();
      await look('週五的回顧提醒', 10);
      await page.goto('/#tasks');
      await page.getByRole('button', { name: '催一下：報價單' }).click();
      await look('催一下');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: '修改：報價單' }).click();
      await look('待辦的重複');
      expect(found).toEqual([]);
    });
  });
}
