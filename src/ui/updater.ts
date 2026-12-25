import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

declare const __RELEASED_AT__: string;
/** 這一版的發佈時間。兩台裝置相同，才能互相比對。 */
export const releasedAt = new Date(__RELEASED_AT__);

const HOUR = 3_600_000;
export type CheckState = 'idle' | 'checking' | 'latest' | 'found' | 'failed';
interface State {
  /** 新版已經下載好，而且現在要提醒。 */
  remind: boolean;
  check: CheckState;
}
let state: State = { remind: false, check: 'idle' };
let laterUntil = 0;
const subs = new Set<() => void>();
const set = (s: Partial<State>) => {
  state = { ...state, ...s };
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
export const useUpdate = (): State => useSyncExternalStore(subscribe, () => state);

const registration = new Promise<ServiceWorkerRegistration | undefined>((ok) => {
  registerSW({
    onNeedRefresh: () => set({ remind: true, check: state.check === 'checking' ? 'found' : state.check }),
    onRegisteredSW: (_, reg) => ok(reg),
    onRegisterError: () => ok(undefined),
  });
  if (!('serviceWorker' in navigator)) ok(undefined);
});

/** 新版下載完才有結果；下載失敗時是 false。 */
const downloaded = (sw: ServiceWorker) => new Promise<boolean>((ok) => {
  const look = () => {
    if (sw.state === 'redundant') ok(false);
    else if (sw.state !== 'installing') ok(true);
  };
  sw.addEventListener('statechange', look);
  look();
});

/** App 常常一直開著，或只是切到背景，所以回到前景時和每小時都檢查。 */
async function look(): Promise<void> {
  const reg = await registration;
  await reg?.update().catch(() => {}); // 沒有網路時略過
  if (reg?.waiting && Date.now() >= laterUntil) set({ remind: true });
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void look(); });
setInterval(() => void look(), HOUR);

/** 使用者自己按的，一定要有回答。 */
export async function checkNow(): Promise<void> {
  set({ check: 'checking' });
  try {
    const reg = await registration;
    if (!reg) throw new Error('no service worker');
    await reg.update();
    if (reg.installing && !(await downloaded(reg.installing))) throw new Error('download failed');
    set(reg.waiting ? { check: 'found', remind: true } : { check: 'latest' });
  } catch {
    set({ check: 'failed' });
  }
}

export function remindLater(): void {
  laterUntil = Date.now() + HOUR;
  set({ remind: false, check: 'idle' });
}

/** 換成新版並重新載入。 */
export async function applyUpdate(): Promise<void> {
  const next = (await registration)?.waiting;
  if (!next) return location.reload(); // 已經在另一個分頁更新過
  next.addEventListener('statechange', () => { if (next.state === 'activated') location.reload(); });
  next.postMessage({ type: 'SKIP_WAITING' });
}
