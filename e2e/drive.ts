import type { Page } from '@playwright/test';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
interface CloudItem { id: string; name: string; mimeType: string; modifiedTime: string; body: string }
interface Sent { url: string; method: string; type: string; body: string }
interface Reply { status: number; json?: unknown; body?: string; type?: string }

/** 假的 Google 雲端硬碟；多個頁面共用同一份，就像同一個帳號的多台裝置。內容以 base64 存放。 */
export class FakeCloud {
  items = new Map<string, CloudItem>();
  /** 下一次起的每個請求都這樣失敗。 */
  fail: 'offline' | { status: number; reason: string } | null = null;
  /** 傳送相片前先等這個完成。 */
  hold: Promise<void> | null = null;
  token = { access_token: 'secret-token', expires_in: 3599, scope: SCOPE };
  /** 授權視窗的結果；字串代表失敗的種類。 */
  popup: 'ok' | string = 'ok';
  #n = 0;

  names = () => [...this.items.values()].map((i) => i.name).sort();
  #save(id: string, meta: { name: string; mimeType?: string }, type: string, body: string): Reply {
    this.items.set(id, { id, name: meta.name, mimeType: meta.mimeType ?? type, modifiedTime: String(++this.#n), body });
    return { status: 200, json: { id } };
  }

  async handle({ url, method, type, body }: Sent): Promise<Reply | 'offline'> {
    if (this.fail === 'offline') return 'offline';
    if (this.fail) return { status: this.fail.status, json: { error: { errors: [{ reason: this.fail.reason }] } } };
    const u = new URL(url);
    const id = /files\/([^/?]+)$/.exec(u.pathname)?.[1];
    const raw = Buffer.from(body, 'base64');
    if (u.pathname.startsWith('/upload/')) {
      if (id) return this.#save(id, this.items.get(id)!, type, body);
      const line = Buffer.from(`--${/boundary=(.+)$/.exec(type)![1]}`);
      const head = raw.indexOf('\r\n\r\n', 0);
      const second = raw.indexOf(line, head);
      const meta = JSON.parse(raw.subarray(head + 4, second).toString());
      const start = raw.indexOf('\r\n\r\n', second);
      const mime = /Content-Type: (.+)$/.exec(raw.subarray(second, start).toString())![1];
      if (mime.startsWith('image/')) await this.hold;
      return this.#save(`f${this.#n}`, meta, mime, raw.subarray(start + 4, raw.lastIndexOf(line) - 2).toString('base64'));
    }
    if (method === 'POST') return this.#save(`f${this.#n}`, JSON.parse(raw.toString()), '', '');
    if (method === 'DELETE') return this.items.delete(id!) ? { status: 204 } : { status: 404 };
    if (id) return { status: 200, body: this.items.get(id)!.body, type: this.items.get(id)!.mimeType };
    return { status: 200, json: { files: [...this.items.values()].map(({ body: _, ...f }) => f) } };
  }
}

/** 讓這個頁面使用假的雲端和授權。要在第一次開啟網頁前呼叫。 */
export async function connect(page: Page, cloud: FakeCloud) {
  await page.context().exposeFunction('__drive', (r: Sent) => cloud.handle(r));
  await page.context().exposeFunction('__popup', () => (cloud.popup === 'ok' ? cloud.token : { type: cloud.popup }));
  await page.addInitScript(() => {
    const w = window as never as { fetch: typeof fetch; __drive(r: object): Promise<{ status: number; json?: unknown; body?: string; type?: string } | 'offline'> };
    const real = w.fetch;
    // 攔截請求拿不到 Blob 的內容，所以直接換掉 fetch
    w.fetch = async (url, init) => {
      if (!String(url).startsWith('https://www.googleapis.com/')) return real(url, init);
      const headers = new Headers(init?.headers);
      if (headers.get('authorization') !== 'Bearer secret-token') return new Response('{}', { status: 401 });
      const bytes = new Uint8Array(await new Response(init?.body).arrayBuffer());
      let text = '';
      for (const b of bytes) text += String.fromCharCode(b);
      const r = await w.__drive({ url: String(url), method: init?.method ?? 'GET', type: headers.get('content-type') ?? '', body: btoa(text) });
      if (r === 'offline') throw new TypeError('Failed to fetch');
      const body = r.body === undefined ? (r.status === 204 ? null : JSON.stringify(r.json ?? {})) : Uint8Array.from(atob(r.body), (c) => c.charCodeAt(0));
      return new Response(body, { status: r.status, headers: { 'content-type': r.type ?? 'application/json' } });
    };
  });
  await page.route('https://accounts.google.com/gsi/client', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: 'window.google={accounts:{oauth2:{initTokenClient:(c)=>({requestAccessToken:async()=>{const r=await __popup();r.type?c.error_callback(r):c.callback(r)}})}}}',
    }));
  await page.route('https://accounts.google.com/o/oauth2/**', (r) => {
    const sent = new URL(r.request().url());
    const q = new URLSearchParams({ state: sent.searchParams.get('state')!, access_token: 'secret-token', token_type: 'Bearer', expires_in: '3599', scope: SCOPE });
    return r.fulfill({ status: 302, headers: { location: `${sent.searchParams.get('redirect_uri')}#${q}` } });
  });
}
