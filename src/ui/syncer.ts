import { useSyncExternalStore } from 'react';
import { GOOGLE_CLIENT_ID } from '../config';
import { prefs, setPref } from '../data/prefs';
import { AuthError, forgetToken, getToken, heldToken, preloadAuth, startRedirect } from '../sync/auth';
import { DriveStore, SyncError, type SyncErrorCode } from '../sync/drive';
import { returned } from '../sync/returned';
import { runSync, type Progress, type SyncResult } from '../sync/sync';

export type FailCode = SyncErrorCode | 'popup' | 'denied' | 'scope' | 'device-full';
export type SyncState =
  | { phase: 'idle' | 'auth' }
  | { phase: 'running'; progress: Progress | null }
  | { phase: 'done'; result: SyncResult }
  | { phase: 'failed'; code: FailCode };

let state: SyncState = { phase: 'idle' };
const subs = new Set<() => void>();
const set = (s: SyncState) => {
  state = s;
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
export const useSync = (): SyncState => useSyncExternalStore(subscribe, () => state);

const authCode = (why: string): FailCode => (why === 'scope-missing' ? 'scope' : why === 'popup_closed' || why === 'access_denied' ? 'denied' : 'popup');
function codeOf(e: unknown): FailCode {
  if (e instanceof SyncError) return e.code;
  const x = e as { name?: string; inner?: { name?: string } };
  return x?.name === 'QuotaExceededError' || x?.inner?.name === 'QuotaExceededError' ? 'device-full' : 'unknown';
}

async function run(token: string): Promise<void> {
  set({ phase: 'running', progress: null });
  try {
    await setPref('linked', true);
    const result = await runSync(new DriveStore(token), (progress) => set({ phase: 'running', progress }));
    const done: SyncState = { phase: 'done', result };
    set(done);
    setTimeout(() => { if (state === done) set({ phase: 'idle' }); }, 6000);
  } catch (e) {
    const code = codeOf(e);
    if (code === 'auth') forgetToken();
    set({ phase: 'failed', code });
  }
}

/** 顯示同步按鈕時先呼叫；等按下才載入授權程式，視窗會被 Safari 擋掉。 */
export function prepareSync(): void {
  if (GOOGLE_CLIENT_ID && !prefs.authRedirect && !heldToken()) preloadAuth().catch(() => {}); // 沒有網路時，按下後再說明
}

/** 必須直接由點擊呼叫。 */
export function startSync(): void {
  if (state.phase === 'running') return;
  if (!navigator.onLine) return set({ phase: 'failed', code: 'offline' });
  if (prefs.authRedirect && !heldToken()) return startRedirect(location.hash || '#map');
  set({ phase: 'auth' });
  const mine = state;
  getToken().then(
    (token) => { if (state === mine) void run(token); },
    (e) => {
      if (state !== mine) return;
      set({ phase: 'failed', code: authCode(e instanceof AuthError ? e.message : '') });
      prepareSync();
    },
  );
}

/** 彈出視窗和整頁跳轉互換，並記住這台裝置適合哪一種。必須直接由點擊呼叫。 */
export function switchMethod(): void {
  const saved = setPref('authRedirect', !prefs.authRedirect);
  // 跳轉會離開頁面，要等寫好才走；彈出視窗則要馬上開，否則會被瀏覽器擋掉
  if (prefs.authRedirect) void saved.catch(() => {}).then(startSync);
  else startSync();
}

/** 從 Google 跳轉回來時接續同步，不必再按一次。 */
export function resumeSync(): void {
  if (!returned || returned.forCheck || state.phase !== 'idle') return;
  if (returned.token) void run(returned.token);
  else set({ phase: 'failed', code: authCode(returned.error ?? '') });
}

const FAILED: Record<FailCode, string> = {
  offline: '目前沒有網路，資料都還在這台裝置',
  auth: '需要重新連結 Google',
  quota: '你的 Google 雲端硬碟空間已滿，這台裝置仍可正常使用',
  'newer-version': '另一台裝置的 App 較新，請先更新這台',
  'api-off': '這個 Google 專案還沒啟用雲端硬碟 API。請照設定說明 B 段第 3 步啟用，過幾分鐘再試',
  busy: '另一個分頁正在同步，請稍後再試',
  unknown: '同步沒有完成，資料都還在這台裝置，請稍後再試',
  popup: 'Google 視窗沒有打開',
  denied: '還沒完成 Google 連結',
  scope: '還沒允許使用雲端硬碟。請再連結一次，並勾選雲端硬碟的權限',
  'device-full': '這台裝置的空間不足，請清出空間後再同步',
};

export interface Action {
  label: string;
  run(): void;
}
/** 目前狀態的說明和下一步；idle 時回傳 null。 */
export function explain(s: SyncState): { text: string; actions: Action[] } | null {
  const again = (label: string): Action => ({ label, run: startSync });
  const other: Action = { label: '換一種方式連結', run: switchMethod };
  switch (s.phase) {
    case 'idle': return null;
    case 'auth': return { text: '等待 Google 授權…', actions: [other] };
    case 'running': {
      const p = s.progress;
      const text = p?.stage === 'photos' ? `正在同步相片 ${p.done}／${p.total}` : p?.stage === 'write' ? '正在上傳…' : '正在同步…';
      return { text, actions: [] };
    }
    case 'done': {
      const { received, sent, conflicts } = s.result;
      const what = received || sent ? `收到 ${received} 筆、送出 ${sent} 筆` : '沒有新的變更';
      return { text: `已同步，${what}${conflicts ? `。有 ${conflicts} 筆兩邊都改過，舊版留在設定裡` : ''}`, actions: [] };
    }
    case 'failed':
      return { text: FAILED[s.code], actions: s.code === 'auth' ? [again('重新連結')] : s.code === 'popup' || s.code === 'denied' ? [again('再試一次'), other] : [again('再試一次')] };
  }
}
