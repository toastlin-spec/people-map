import { DRIVE_SCOPE, GOOGLE_CLIENT_ID } from '../config';

/** message 是給人和程式看的簡短代碼，絕不含權杖。 */
export class AuthError extends Error {}

interface TokenResponse {
  access_token?: string;
  scope?: string;
  expires_in?: number | string;
  error?: string;
}
interface Gis {
  accounts: {
    oauth2: {
      initTokenClient(c: {
        client_id: string;
        scope: string;
        prompt: string;
        callback(r: TokenResponse): void;
        error_callback(e: { type: string }): void;
      }): { requestAccessToken(): void };
    };
  };
}
const gis = () => (globalThis as { google?: Gis }).google?.accounts?.oauth2;

let loading: Promise<void> | null = null;

/** 事先載入授權程式；等按下按鈕才載入，彈出視窗會被 Safari 擋掉。 */
export function preloadAuth(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      s.remove();
      reject(new AuthError('script-blocked'));
    };
    document.head.append(s);
  });
  return loading;
}

/** 權杖只放在記憶體；提早一分鐘視為過期，避免同步到一半失效。 */
let held: { token: string; until: number } | null = null;
export const heldToken = (): string | null => (held && Date.now() < held.until ? held.token : null);
export const forgetToken = (): void => {
  held = null;
};

function checked(r: TokenResponse): string {
  if (r.error || !r.access_token) throw new AuthError(r.error ?? 'no-token');
  if (!r.scope?.split(' ').includes(DRIVE_SCOPE)) throw new AuthError('scope-missing');
  held = { token: r.access_token, until: Date.now() + (Number(r.expires_in) || 3600) * 1000 - 60_000 };
  return r.access_token;
}

/** 必須直接由點擊呼叫，且先完成 preloadAuth()。 */
export function tokenByPopup(): Promise<string> {
  return new Promise((resolve, reject) => {
    const api = gis();
    if (!api) return reject(new AuthError('not-loaded'));
    api
      .initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: DRIVE_SCOPE,
        prompt: '', // 同意過之後就不再詢問
        callback: (r) => {
          try {
            resolve(checked(r));
          } catch (e) {
            reject(e);
          }
        },
        error_callback: (e) => reject(new AuthError(e.type)),
      })
      .requestAccessToken();
  });
}

/** 還沒過期就沿用，否則開啟授權視窗。必須直接由點擊呼叫。 */
export function getToken(): Promise<string> {
  const token = heldToken();
  return token ? Promise.resolve(token) : tokenByPopup();
}

const PENDING = 'auth-pending';
const PENDING_MS = 10 * 60 * 1000;

/** 離開目前頁面前往 Google；回來後由 takeRedirectToken() 接手。 */
export function startRedirect(returnHash: string): void {
  const state = crypto.randomUUID();
  // 用 localStorage：iPhone 跳出再回來時，sessionStorage 不一定還在
  localStorage.setItem(PENDING, JSON.stringify({ state, returnHash, at: Date.now() }));
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: location.origin + location.pathname.replace(/index\.html$/, ''),
    response_type: 'token',
    scope: DRIVE_SCOPE,
    include_granted_scopes: 'true',
    state,
  }).toString();
  location.assign(url);
}

/** 從網址取出權杖並立刻清掉。不是授權返回時回傳 null；授權失敗時拋出 AuthError。 */
export function takeRedirectToken(): string | null {
  const p = new URLSearchParams(location.hash.slice(1));
  if (!p.has('state') || !(p.has('access_token') || p.has('error'))) return null;

  let pending: { state: string; returnHash: string; at: number } | null = null;
  try {
    pending = JSON.parse(localStorage.getItem(PENDING) ?? 'null');
  } catch {
    // 內容損壞時視為沒有等待中的授權
  }
  localStorage.removeItem(PENDING);
  history.replaceState(null, '', location.pathname + location.search + (pending?.returnHash ?? ''));

  if (!pending || pending.state !== p.get('state') || Date.now() - pending.at > PENDING_MS) throw new AuthError('state-mismatch');
  return checked({
    access_token: p.get('access_token') ?? undefined,
    scope: p.get('scope') ?? undefined,
    expires_in: p.get('expires_in') ?? undefined,
    error: p.get('error') ?? undefined,
  });
}
