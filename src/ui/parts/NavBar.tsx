import type { Route } from '../route';
import { Icon, type IconName } from './Icon';

const ITEMS: { name: Route['name']; label: string; icon: IconName }[] = [
  { name: 'map', label: '地圖', icon: 'map' },
  { name: 'search', label: '搜尋', icon: 'search' },
  { name: 'record', label: '語音記錄', icon: 'mic' },
  { name: 'tasks', label: '待辦', icon: 'task' },
  { name: 'settings', label: '設定', icon: 'gear' },
];

export function NavBar({ current }: { current: Route['name'] }) {
  return (
    <nav className="nav" aria-label="主選單">
      <p className="brand">人脈地圖</p>
      {ITEMS.map((i) => (
        <a key={i.name} href={`#${i.name}`} className={i.name === 'record' ? 'mic' : ''} aria-current={i.name === current ? 'page' : undefined}>
          <Icon name={i.icon} size={i.name === 'record' ? 30 : 24} />
          <span>{i.label}</span>
        </a>
      ))}
    </nav>
  );
}
