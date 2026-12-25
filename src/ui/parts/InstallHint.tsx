import { useState } from 'react';
import { GOOGLE_CLIENT_ID } from '../../config';
import { prefs, setPref } from '../../data/prefs';
import { useData } from '../data';
import { isApple, isInstalled } from '../device';

/** 在 iPhone 的瀏覽器裡打開時，說明怎麼加到主畫面。always 用在設定頁：看過之後仍可查看。 */
export function InstallHint({ always = false }: { always?: boolean }) {
  const { alive } = useData();
  const [seen, setSeen] = useState(prefs.installSeen);
  if (!isApple() || isInstalled() || (seen && !always)) return null;
  const count = alive.filter((p) => !p.isMe).length;
  return (
    <section className="install" aria-label="加到主畫面">
      <h2>加到主畫面，像 App 一樣使用</h2>
      <ol>
        <li>按瀏覽器的「分享」（可能在「⋯」裡面）</li>
        <li>選「加入主畫面」</li>
        <li>之後都從主畫面的圖示打開</li>
      </ol>
      <p>
        瀏覽器和主畫面的資料是分開的。
        {count > 0 && (GOOGLE_CLIENT_ID
          ? `這裡已經有 ${count} 個人的資料，請先連結 Google 同步，再從主畫面打開並同步，資料就會過去。`
          : `這裡已經有 ${count} 個人的資料，不會自動帶過去。同步功能啟用後，就能先同步再換過去。`)}
      </p>
      {!always && <button className="btn outline" onClick={() => void setPref('installSeen', true).then(() => setSeen(true))}>知道了</button>}
    </section>
  );
}
