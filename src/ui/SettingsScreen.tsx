export function SettingsScreen() {
  return (
    <div className="page">
      <header className="page-head"><h1>設定</h1></header>
      <p className="muted">資料目前只存在這台裝置。Google 雲端硬碟同步完成後，會在這裡連結帳號。</p>
      <p><a className="btn outline" href="#check">裝置檢查</a></p>
    </div>
  );
}
