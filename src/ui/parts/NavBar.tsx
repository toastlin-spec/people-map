import { hasDraft } from '../../data/draft';
import { prefs } from '../../data/prefs';
import { listen } from '../listener';
import type { Route } from '../route';
import { Icon, type IconName } from './Icon';

const ITEMS: { name: Route['name']; label: string; icon: IconName }[] = [
  { name: 'map', label: '地圖', icon: 'map' },
  { name: 'search', label: '搜尋', icon: 'search' },
  { name: 'record', label: '語音記錄', icon: 'mic' },
  { name: 'tasks', label: '待辦', icon: 'task' },
  { name: 'settings', label: '設定', icon: 'gear' },
];

/** 按下就開始聽；有沒寫完的草稿，或這台裝置不能用語音時除外。 */
const onMic = () => {
  if (location.hash !== '#record' && !hasDraft() && !prefs.speechFallback) listen();
};

export function NavBar({ current }: { current: Route['name'] }) {
  return (
    <nav className="nav" aria-label="主選單">
      <p className="brand">人脈地圖</p>
      {ITEMS.map((i) => (
        <a key={i.name} href={`#${i.name}`} className={i.name === 'record' ? 'mic' : ''} aria-current={i.name === current ? 'page' : undefined} onClick={i.name === 'record' ? onMic : undefined}>
          <Icon name={i.icon} size={i.name === 'record' ? 30 : 24} />
          <span>{i.label}</span>
        </a>
      ))}
    </nav>
  );
}
