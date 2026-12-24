import { useEffect, useState } from 'react';
import { prefs, setPref } from '../data/prefs';
import { dueCount } from '../domain/tasks';
import { useData } from './data';
import { isApple, isInstalled } from './device';

/** Safari 要允許通知才能顯示數字，其他瀏覽器不用。 */
const asksFirst = (): boolean => navigator.vendor.startsWith('Apple');
const allowed = (): boolean => !asksFirst() || (typeof Notification !== 'undefined' && Notification.permission === 'granted');

const show = (count: number): Promise<void> => (count ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => {});
export const clearBadge = (): Promise<void> => ('clearAppBadge' in navigator ? show(0) : Promise.resolve());

function useDue() {
  const { tasks, today } = useData();
  const due = dueCount(tasks, today);
  return { ...due, total: due.today + due.late };
}

/** 打勾、同步進來或換日時更新圖示上的數字。 */
export function Badge() {
  const { total } = useDue();
  useEffect(() => { if (prefs.badge && 'setAppBadge' in navigator) void show(total); }, [total]);
  return null;
}

/** 這台裝置不能顯示數字的原因；可以時是空字串。 */
function whyNot(): string {
  if (isApple() && !isInstalled()) return '要從主畫面的圖示打開，才能顯示數字。加到主畫面的方法在這一頁最上面。';
  if (!('setAppBadge' in navigator)) return isApple() ? '這台裝置不支援，需要 iOS 16.4 以上。' : '這台裝置的瀏覽器不支援。';
  if (!isInstalled()) return '安裝後才能顯示數字。請用 Chrome 或 Edge 打開，按網址列右邊的安裝圖示。';
  return '';
}

export function BadgeSection() {
  const { today, late, total } = useDue();
  const [on, setOn] = useState(prefs.badge && allowed());
  const [refused, setRefused] = useState(false);
  const reason = whyNot();

  const toggle = async (want: boolean) => {
    setRefused(false);
    // 只有點擊當下可以詢問，所以要排在最前面
    if (want && !allowed() && (await Notification.requestPermission().catch(() => 'denied')) !== 'granted') return setRefused(true);
    await setPref('badge', want);
    await show(want ? total : 0);
    setOn(want);
  };

  return (
    <section aria-label="圖示上的數字">
      <h2>圖示上的數字</h2>
      {reason ? <p className="muted">{reason}</p> : (
        <>
          <label className="switch">在 App 圖示顯示到期件數<input type="checkbox" role="switch" checked={on} onChange={(e) => void toggle(e.target.checked)} /></label>
          {refused && <p role="alert" className="error">沒有允許通知，所以不能顯示數字。請到這台裝置的「設定」→「通知」→「人脈地圖」，打開「允許通知」，再回來打開這個開關。</p>}
          {on && (
            <div className="badge-demo">
              <span><img src={`${import.meta.env.BASE_URL}icons/apple-touch-icon.png`} alt="" />{total > 0 && <i>{total}</i>}</span>
              <p>今天到期 {today} 件<br />逾期 {late} 件</p>
            </div>
          )}
          {asksFirst() && <p className="muted">第一次打開時，{isApple() ? 'iPhone ' : '這台裝置'}會問要不要允許通知。只用來顯示數字，不會傳通知給你。</p>}
          <p className="muted">數字在你打開 App 時更新。</p>
        </>
      )}
    </section>
  );
}
