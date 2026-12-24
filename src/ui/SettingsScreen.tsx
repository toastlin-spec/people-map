import { useState } from 'react';
import { prefs, setPref } from '../data/prefs';

export function SettingsScreen() {
  const [fallback, setFallback] = useState(prefs.speechFallback);
  return (
    <div className="page">
      <header className="page-head"><h1>設定</h1></header>
      <p className="muted">資料目前只存在這台裝置。Google 雲端硬碟同步完成後，會在這裡連結帳號。</p>
      {fallback && (
        <p>
          這台裝置目前用鍵盤輸入，不使用語音辨識。
          <button className="btn plain" onClick={() => void setPref('speechFallback', false).then(() => setFallback(false))}>重新使用語音</button>
        </p>
      )}
      <p><a className="btn outline" href="#check">裝置檢查</a></p>
    </div>
  );
}
