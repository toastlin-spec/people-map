import { applyUpdate, remindLater, useUpdate } from '../updater';

export function UpdateBar() {
  if (!useUpdate().remind) return null;
  return (
    <div className="update" role="status">
      <p>有新版本</p>
      <button className="btn plain" onClick={() => void applyUpdate()}>更新</button>
      <button className="btn plain" onClick={remindLater}>稍後</button>
    </div>
  );
}
