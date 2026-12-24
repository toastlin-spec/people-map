import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import type { Id, PhotoBlobs } from '../domain/types';
import { db } from './db';

export class PhotoUnreadable extends Error {}

export function fitWithin(w: number, h: number, max: number): { width: number; height: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

/** 重新畫過一次，拍攝地點等隱藏資訊就不會留下。 */
function toJpeg(src: ImageBitmap, max: number): Promise<Blob> {
  const { width, height } = fitWithin(src.width, src.height, max);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ffffff'; // JPEG 沒有透明，透明處補白色
  g.fillRect(0, 0, width, height);
  g.drawImage(src, 0, 0, width, height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        canvas.width = canvas.height = 0; // iPhone 不會立即回收畫布記憶體
        if (b) resolve(b);
        else reject(new PhotoUnreadable());
      },
      'image/jpeg',
      0.8,
    );
  });
}

async function withBitmap<T>(file: Blob, use: (bmp: ImageBitmap) => Promise<T>): Promise<T> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new PhotoUnreadable();
  }
  try {
    return await use(bmp);
  } finally {
    bmp.close();
  }
}

const compressOne = (file: Blob): Promise<PhotoBlobs> =>
  withBitmap(file, async (bmp) => ({ full: await toJpeg(bmp, 1600), thumb: await toJpeg(bmp, 256), ...fitWithin(bmp.width, bmp.height, 1600) }));

let queue: Promise<unknown> = Promise.resolve();

/** 一次只處理一張，避免手機記憶體不足。無法讀取時拋出 PhotoUnreadable。 */
function oneByOne<T>(work: () => Promise<T>): Promise<T> {
  const job = queue.then(work);
  queue = job.catch(() => {});
  return job;
}
export const compress = (file: Blob): Promise<PhotoBlobs> => oneByOne(() => compressOne(file));
/** 從雲端下載的相片已經壓縮過，只需要縮圖。 */
export const thumbOf = (full: Blob): Promise<Blob> => oneByOne(() => withBitmap(full, (bmp) => toJpeg(bmp, 256)));

/** Blob 的暫時網址；元件卸載時釋放。 */
export function useBlobUrl(blob: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return setUrl(null);
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

/** 還沒從雲端下載的相片回傳 null。 */
export function usePhotoUrl(id: Id | null, size: 'full' | 'thumb'): string | null {
  const row = useLiveQuery(() => (id ? db.blobs.get(id) : undefined), [id]);
  return useBlobUrl(row?.id === id ? row?.[size] : null);
}
