export type SyncErrorCode = 'offline' | 'auth' | 'quota' | 'newer-version' | 'busy' | 'api-off' | 'unknown';

/** message 只放步驟和代碼，絕不含權杖或人脈資料。 */
export class SyncError extends Error {
  constructor(public code: SyncErrorCode, message: string = code) {
    super(message);
  }
}

export interface CloudFile {
  id: string;
  name: string;
  modifiedTime: string;
}
export interface CloudStore {
  list(): Promise<CloudFile[]>;
  read(id: string): Promise<Blob>;
  /** 有 existingId 時更新原檔。 */
  write(name: string, body: Blob, existingId?: string): Promise<void>;
  remove(id: string): Promise<void>;
}

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder';
const TAG = { app: 'people-map' };
/** 官方規定單次上傳最多 5 MB，更大的要用可續傳的方式。 */
const SMALL = 5 * 1024 * 1024;
const RETRY_MS = [1000, 2000, 4000];
const TIMEOUT_MS = 120_000;

export class DriveStore implements CloudStore {
  #token: string;
  #fetch: typeof fetch;
  /** undefined：還沒查過。 */
  #folder: string | null | undefined;

  constructor(token: string, fetchFn: typeof fetch = (...a) => fetch(...a)) {
    this.#token = token;
    this.#fetch = fetchFn;
  }

  async #call(step: string, url: string, init: RequestInit = {}): Promise<Response> {
    for (let tries = 0; ; tries++) {
      let r: Response;
      try {
        r = await this.#fetch(url, {
          ...init, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: { ...init.headers, Authorization: `Bearer ${this.#token}` },
        });
      } catch {
        throw new SyncError('offline', step);
      }
      if (r.ok) return r;

      const reason: string = await r.json().then((j) => j?.error?.errors?.[0]?.reason ?? '', () => '');
      const wait = r.status === 429 || r.status >= 500 || /rateLimitExceeded$/i.test(reason);
      if (wait && tries < RETRY_MS.length) {
        await new Promise((ok) => setTimeout(ok, RETRY_MS[tries]));
        continue;
      }
      const code: SyncErrorCode = wait ? 'unknown' : reason === 'storageQuotaExceeded' ? 'quota' : reason === 'accessNotConfigured' ? 'api-off' : r.status === 401 || r.status === 403 ? 'auth' : 'unknown';
      throw new SyncError(code, `${step}-${r.status}${reason && `-${reason}`}`);
    }
  }

  async list(): Promise<CloudFile[]> {
    const out: CloudFile[] = [];
    let pageToken = '';
    this.#folder = null;
    do {
      const q = new URLSearchParams({
        q: "appProperties has { key='app' and value='people-map' } and trashed=false",
        spaces: 'drive', pageSize: '1000', fields: 'nextPageToken,files(id,name,modifiedTime,mimeType)',
        ...(pageToken && { pageToken }),
      });
      const page = (await (await this.#call('list', `${API}?${q}`)).json()) as { files: (CloudFile & { mimeType: string })[]; nextPageToken?: string };
      for (const { id, name, modifiedTime, mimeType } of page.files) {
        if (mimeType === FOLDER) this.#folder ??= id;
        else out.push({ id, name, modifiedTime });
      }
      pageToken = page.nextPageToken ?? '';
    } while (pageToken);
    return out;
  }

  async read(id: string): Promise<Blob> {
    try {
      return await (await this.#call('read', `${API}/${id}?alt=media`)).blob();
    } catch (e) {
      throw e instanceof SyncError ? e : new SyncError('offline', 'read'); // 下載到一半斷線
    }
  }

  async #folderId(): Promise<string> {
    if (this.#folder === undefined) await this.list();
    if (!this.#folder) {
      const r = await this.#call('folder', `${API}?fields=id`, {
        method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({ name: '人脈地圖', mimeType: FOLDER, appProperties: TAG }),
      });
      this.#folder = (await r.json()).id as string;
    }
    return this.#folder;
  }

  async write(name: string, body: Blob, existingId?: string): Promise<void> {
    const method = existingId ? 'PATCH' : 'POST';
    const url = (type: string) => `${UPLOAD}${existingId ? `/${existingId}` : ''}?uploadType=${type}&fields=id`;
    const meta = existingId ? '' : JSON.stringify({ name, parents: [await this.#folderId()], appProperties: TAG });

    if (body.size > SMALL) {
      const start = await this.#call('write', url('resumable'), {
        method, headers: { 'X-Upload-Content-Type': body.type, ...(meta && { 'Content-Type': 'application/json; charset=UTF-8' }) }, body: meta || undefined,
      });
      const session = start.headers.get('location');
      if (!session) throw new SyncError('unknown', 'write-no-session');
      await this.#call('write', session, { method: 'PUT', body });
    } else if (existingId) {
      await this.#call('write', url('media'), { method, headers: { 'Content-Type': body.type }, body });
    } else {
      const line = `people-map-${crypto.randomUUID()}`;
      const parts = new Blob([
        `--${line}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${line}\r\nContent-Type: ${body.type}\r\n\r\n`, body, `\r\n--${line}--`,
      ]);
      await this.#call('write', url('multipart'), { method, headers: { 'Content-Type': `multipart/related; boundary=${line}` }, body: parts });
    }
  }

  async remove(id: string): Promise<void> {
    try {
      await this.#call('remove', `${API}/${id}`, { method: 'DELETE' });
    } catch (e) {
      if (!(e instanceof SyncError && e.message.startsWith('remove-404'))) throw e;
    }
  }
}
