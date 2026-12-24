import type { Page } from '@playwright/test';
import type { EntityMap, EntityType } from '../src/domain/types';

export type Rows = { [T in EntityType]?: EntityMap[T][] };

/** 直接把資料放進資料庫，再重新整理。 */
export async function seed(page: Page, rows: Rows, hash = '') {
  await page.goto('/');
  await page.getByRole('navigation', { name: '主選單' }).waitFor();
  await page.evaluate(async (all) => {
    const db = await new Promise<IDBDatabase>((ok, no) => {
      const r = indexedDB.open('people-map');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    for (const [table, list] of Object.entries(all)) {
      const tx = db.transaction(table, 'readwrite');
      for (const row of list) tx.objectStore(table).put(row);
      await new Promise((ok) => (tx.oncomplete = ok));
    }
    db.close();
  }, rows as Record<string, object[]>);
  await page.goto('/' + hash);
  await page.reload();
}

/** 1×1 的 PNG。 */
export const PNG = {
  name: 'a.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
};
export const NOW = new Date(2026, 11, 24, 14, 32);
