import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DriveStore, SyncError } from './drive';

const TOKEN = 'secret-token';
interface Call { url: URL; method: string; headers: Headers; body: string; size: number }
let calls: Call[];

/** 依序回傳準備好的回應；函式代表直接失敗。 */
function fake(...replies: ([number, unknown?, Record<string, string>?] | (() => never))[]) {
  calls = [];
  return (async (url: string, init: RequestInit = {}) => {
    const body = init.body as Blob | string | undefined;
    calls.push({ url: new URL(url), method: init.method ?? 'GET', headers: new Headers(init.headers), body: body instanceof Blob ? await body.text() : (body ?? ''), size: body instanceof Blob ? body.size : 0 });
    const r = replies.shift();
    if (!r) throw new Error('多餘的呼叫');
    if (typeof r === 'function') r();
    const [status, json, headers] = r as [number, unknown?, Record<string, string>?];
    return new Response(status === 204 ? null : JSON.stringify(json ?? {}), { status, headers });
  }) as typeof fetch;
}
const store = (...r: Parameters<typeof fake>) => new DriveStore(TOKEN, fake(...r));
const failed = (reason: string) => ({ error: { code: 403, message: 'x', errors: [{ domain: 'global', reason, message: 'x' }] } });
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e instanceof SyncError ? e.code : `不是 SyncError：${e}`));
const folder = { id: 'F', name: '人脈地圖', modifiedTime: 't', mimeType: 'application/vnd.google-apps.folder' };
const json = (text: string) => new Blob([text], { type: 'application/json' });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('list 使用 appProperties 查詢、排除垃圾桶，並讀完所有分頁', async () => {
  const s = store([200, { files: [folder, { id: 'a', name: 'device-1.json', modifiedTime: 't1', mimeType: 'application/json' }], nextPageToken: 'p2' }], [200, { files: [{ id: 'b', name: 'photo-1.jpg', modifiedTime: 't2', mimeType: 'image/jpeg' }] }]);
  expect(await s.list()).toEqual([{ id: 'a', name: 'device-1.json', modifiedTime: 't1' }, { id: 'b', name: 'photo-1.jpg', modifiedTime: 't2' }]);
  expect(calls[0].url.origin + calls[0].url.pathname).toBe('https://www.googleapis.com/drive/v3/files');
  expect(calls[0].url.searchParams.get('q')).toBe("appProperties has { key='app' and value='people-map' } and trashed=false");
  expect(calls[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
  expect(calls[1].url.searchParams.get('pageToken')).toBe('p2');
});

it('write 第一次會建立「人脈地圖」資料夾，並帶 appProperties app=people-map；第二次沿用', async () => {
  const s = store([200, { files: [] }], [200, { id: 'F' }], [200, { id: 'x' }], [200, { id: 'y' }]);
  await s.list();
  await s.write('device-1.json', json('{"名字":"阿明"}'));
  await s.write('photo-1.jpg', new Blob(['jpg'], { type: 'image/jpeg' }));
  expect(calls).toHaveLength(4);
  expect(JSON.parse(calls[1].body)).toEqual({ name: '人脈地圖', mimeType: 'application/vnd.google-apps.folder', appProperties: { app: 'people-map' } });
  const [, up] = calls[2].body.split('\r\n\r\n');
  expect(calls[2]).toMatchObject({ method: 'POST' });
  expect(calls[2].url.href).toBe('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id');
  expect(calls[2].headers.get('content-type')).toMatch(/^multipart\/related; boundary=/);
  expect(JSON.parse(up.split('\r\n')[0])).toEqual({ name: 'device-1.json', parents: ['F'], appProperties: { app: 'people-map' } });
  expect(calls[2].body).toContain('Content-Type: application/json\r\n\r\n{"名字":"阿明"}\r\n--');
  expect(calls[3].body).toContain('"parents":["F"]');
});

it('沒有先 list 就 write，也會先找現有的資料夾', async () => {
  const s = store([200, { files: [folder] }], [200, { id: 'x' }]);
  await s.write('a.json', json('{}'));
  expect(calls[1].body).toContain('"parents":["F"]');
});

it('write 有 existingId 時更新原檔，不會新增', async () => {
  await store([200, { id: 'x' }]).write('device-1.json', json('{"a":1}'), 'x');
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ method: 'PATCH', body: '{"a":1}' });
  expect(calls[0].url.href).toBe('https://www.googleapis.com/upload/drive/v3/files/x?uploadType=media&fields=id');
});

it('超過 5 MB 時改用可續傳的方式上傳', async () => {
  const big = new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: 'application/json' });
  await store([200, {}, { location: 'https://www.googleapis.com/upload/session-1' }], [200, { id: 'x' }]).write('device-1.json', big, 'x');
  expect(calls[0]).toMatchObject({ method: 'PATCH' });
  expect(calls[0].url.href).toBe('https://www.googleapis.com/upload/drive/v3/files/x?uploadType=resumable&fields=id');
  expect(calls[1]).toMatchObject({ method: 'PUT', size: big.size });
  expect(calls[1].url.href).toBe('https://www.googleapis.com/upload/session-1');
  await store([200, { files: [folder] }], [200, {}, { location: 'https://www.googleapis.com/upload/session-2' }], [200, { id: 'x' }]).write('new.json', big);
  expect(calls[1]).toMatchObject({ method: 'POST' });
  expect(JSON.parse(calls[1].body)).toMatchObject({ name: 'new.json', parents: ['F'] });
});

it('read 取回檔案內容；remove 刪除，已經不在時不算失敗', async () => {
  expect(await (await store([200, { a: 1 }]).read('x')).text()).toBe('{"a":1}');
  expect(calls[0].url.href).toBe('https://www.googleapis.com/drive/v3/files/x?alt=media');
  await store([204]).remove('x');
  expect(calls[0].method).toBe('DELETE');
  expect(await code(store([404]).remove('x'))).toBe('ok');
});

it.each([
  [401, failed('authError'), 'auth'],
  [403, failed('storageQuotaExceeded'), 'quota'],
  [403, failed('insufficientFilePermissions'), 'auth'],
  [404, failed('notFound'), 'unknown'],
  [403, failed('accessNotConfigured'), 'api-off'],
])('%i 回報對應的原因', async (status, body, want) => {
  expect(await code(store([status, body]).read('x'))).toBe(want);
  expect(calls).toHaveLength(1);
});

it.each([[429, {}], [500, {}], [503, {}], [403, failed('userRateLimitExceeded')], [403, failed('rateLimitExceeded')]])('%i 以 1、2、4 秒重試，最多三次', async (status, body) => {
  const got = code(store([status, body], [status, body], [status, body], [status, body]).read('x'));
  for (const [ms, n] of [[0, 1], [999, 1], [1, 2], [1999, 2], [1, 3], [3999, 3], [1, 4]]) {
    await vi.advanceTimersByTimeAsync(ms);
    expect(calls).toHaveLength(n);
  }
  expect(await got).toBe('unknown');
});

it('重試後成功就繼續', async () => {
  const got = store([500], [200, { a: 1 }]).read('x');
  await vi.advanceTimersByTimeAsync(1000);
  expect(await (await got).text()).toBe('{"a":1}');
});

it('連線失敗回報 offline', async () => {
  expect(await code(store(() => { throw new TypeError('Failed to fetch'); }).list())).toBe('offline');
});

it('錯誤訊息不含權杖', async () => {
  const e = await store([401, failed('authError')]).list().catch((x: Error) => x) as Error;
  expect(`${e.message}${e.stack}${JSON.stringify(e)}`).not.toContain(TOKEN);
  expect(JSON.stringify(store())).not.toContain(TOKEN);
});
