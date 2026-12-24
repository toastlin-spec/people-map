import { expect, test } from '@playwright/test';

// 直接在瀏覽器裡測試模組，不經過畫面
test.use({ baseURL: 'http://localhost:4174' });

test('壓縮會依拍攝方向轉正，並移除拍攝地點等隱藏資訊', async ({ page }) => {
  await page.goto('/blank.html');
  const r = await page.evaluate(async () => {
    const { compress } = await import('/src/data/photos.ts' as string);
    const c = document.createElement('canvas');
    [c.width, c.height] = [2400, 1200];
    const g = c.getContext('2d')!;
    g.fillStyle = '#ff0000';
    g.fillRect(0, 0, 1200, 1200);
    g.fillStyle = '#0000ff';
    g.fillRect(1200, 0, 1200, 1200);
    const plain = new Uint8Array(await (await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/jpeg'))).arrayBuffer());
    // Exif：方向 6（順時針轉 90 度），加上 GPS 緯度標記
    const tiff = [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 2, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0x88, 0x25, 0, 4, 0, 0, 0, 1, 0, 0, 0, 38, 0, 0, 0, 0,
      0, 1, 0, 1, 0, 2, 0, 0, 0, 2, 0x4e, 0, 0, 0, 0, 0, 0, 0];
    const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
    const app1 = [0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
    const file = new Blob([plain.slice(0, 2), new Uint8Array(app1), plain.slice(2)], { type: 'image/jpeg' });
    const has = async (b: Blob) => new TextDecoder('latin1').decode(await b.arrayBuffer()).includes('Exif');

    const out = await compress(file);
    const bmp = await createImageBitmap(out.full);
    [c.width, c.height] = [bmp.width, bmp.height];
    g.drawImage(bmp, 0, 0);
    const at = (y: number) => { const [red, , blue] = g.getImageData(bmp.width / 2, y, 1, 1).data; return red > blue ? '紅' : '藍'; };
    const t = await createImageBitmap(out.thumb);
    return { before: await has(file), after: (await has(out.full)) || (await has(out.thumb)), size: [out.width, out.height], real: [bmp.width, bmp.height],
      thumb: [t.width, t.height], top: at(50), bottom: at(bmp.height - 50), type: out.full.type };
  });
  expect(r).toEqual({ before: true, after: false, size: [800, 1600], real: [800, 1600], thumb: [128, 256], top: '紅', bottom: '藍', type: 'image/jpeg' });
});

test('不是圖片的檔案會說明無法讀取', async ({ page }) => {
  await page.goto('/blank.html');
  const name = await page.evaluate(async () => {
    const { compress, PhotoUnreadable } = await import('/src/data/photos.ts' as string);
    const err = await compress(new Blob(['不是圖片'])).catch((e: unknown) => e);
    // 前一張失敗不可影響下一張
    const c = document.createElement('canvas');
    const ok = await compress(await new Promise<Blob>((r) => c.toBlob((b) => r(b!))));
    return [err instanceof PhotoUnreadable, ok.width];
  });
  expect(name).toEqual([true, 300]);
});
