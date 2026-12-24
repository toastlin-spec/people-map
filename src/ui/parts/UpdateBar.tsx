import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

let waiting = false;
const subs = new Set<() => void>();
const setWaiting = (v: boolean) => {
  waiting = v;
  subs.forEach((f) => f());
};

const update = registerSW({
  onNeedRefresh: () => setWaiting(true),
  onRegisteredSW: (_, reg) => {
    // 主畫面的 App 常常只是切到背景，回來時才檢查新版
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg?.update().catch(() => {}); // 沒有網路時略過
    });
  },
});

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

export function UpdateBar() {
  const show = useSyncExternalStore(subscribe, () => waiting);
  if (!show) return null;
  return (
    <div className="update" role="status">
      <p>有新版本</p>
      <button className="btn plain" onClick={() => void update(true)}>更新</button>
      <button className="btn plain" onClick={() => setWaiting(false)}>稍後</button>
    </div>
  );
}
