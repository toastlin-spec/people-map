import { useData } from './data';
import { Icon } from './parts/Icon';
import { PersonRow } from './parts/PersonRow';

/** 地圖完成前先以清單顯示。 */
export function MapScreen() {
  const { alive } = useData();
  return (
    <div className="page">
      <header className="page-head">
        <h1>人脈地圖</h1>
        <a className="btn plain" href="#new-person"><Icon name="plus" size={20} />新增人物</a>
      </header>
      {alive.length ? (
        <ul className="plain rows">
          {alive.map((p) => <li key={p.id}><a className="person-row" href={`#person-${p.id}`}><PersonRow person={p} /></a></li>)}
        </ul>
      ) : <p className="empty">按麥克風記下第一個人</p>}
    </div>
  );
}
