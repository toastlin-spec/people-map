import { useEffect, useRef, useState } from 'react';
import { loadDrafts } from './data/draft';
import { loadPrefs } from './data/prefs';
import { init } from './data/repo';
import { purgeExpired } from './sync/purge';
import { returned } from './sync/returned';
import { Badge } from './ui/badge';
import { CheckScreen } from './ui/CheckScreen';
import { DataProvider, useData } from './ui/data';
import { MapScreen } from './ui/MapScreen';
import { Icon } from './ui/parts/Icon';
import { NavBar } from './ui/parts/NavBar';
import { UpdateBar } from './ui/parts/UpdateBar';
import { PersonForm } from './ui/PersonForm';
import { PersonScreen } from './ui/PersonScreen';
import { RecordScreen, TalkScreen } from './ui/RecordScreen';
import { go, useRoute, type Route } from './ui/route';
import { SearchScreen } from './ui/SearchScreen';
import { SettingsScreen } from './ui/SettingsScreen';
import { resumeSync } from './ui/syncer';
import { TasksScreen } from './ui/TasksScreen';
import { WeekScreen } from './ui/WeekScreen';

function useWide(): boolean {
  const query = '(min-width: 1000px)';
  const [wide, setWide] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const f = () => setWide(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return wide;
}

function FormPage({ id }: { id?: string }) {
  const { people } = useData();
  if (id && (!people.get(id) || people.get(id)!.deletedAt)) return <PersonScreen id={id} />;
  return (
    <div className="page">
      <header className="page-head">
        <button className="icon-btn" aria-label="返回" onClick={() => (history.length > 1 ? history.back() : go('#map'))}><Icon name="back" /></button>
        <h1>{id === 'me' ? '編輯自己' : id ? '編輯人物' : '新增人物'}</h1>
      </header>
      <PersonForm id={id} onSaved={(saved) => go(`#person-${saved}`, true)} />
    </div>
  );
}

const isRecord = (r: Route) => r.name === 'record' || r.name === 'talk';
/** 正在填寫的畫面，按「更新」會弄丟內容。 */
const isForm = (r: Route) => isRecord(r) || r.name === 'edit' || r.name === 'new-person';
const isSide = (r: Route) => r.name === 'person' || r.name === 'edit' || r.name === 'new-person';

function Side({ route }: { route: Route }) {
  if (route.name === 'person') return <PersonScreen id={route.id!} />;
  return <FormPage key={route.id ?? ''} id={route.name === 'edit' ? route.id : undefined} />;
}

function Main({ route, wide, personId }: { route: Route; wide: boolean; personId: string | null }) {
  switch (route.name) {
    case 'record': return <RecordScreen key={route.id ?? ''} id={route.id} />;
    case 'talk': return <TalkScreen key={route.id} id={route.id!} />;
    case 'search': return <SearchScreen />;
    case 'tasks': return <TasksScreen />;
    case 'week': return <WeekScreen />;
    case 'settings': return <SettingsScreen />;
    case 'check': return <CheckScreen />;
    default: return <MapScreen wide={wide} personId={personId} />;
  }
}

function Shell() {
  const route = useRoute();
  const wide = useWide();
  const lastMain = useRef<Route>({ name: 'map' });
  if (!isSide(route) && !isRecord(route)) lastMain.current = route;
  const main = isSide(route) ? lastMain.current : route;

  // 換畫面時回到最上方；電腦版只換右欄時，左邊不動
  const key = `${route.name}-${route.id ?? ''}`;
  useEffect(() => { if (!wide || !isSide(route)) scrollTo(0, 0); }, [key]);

  const bare = !wide && isForm(route);
  return (
    <div className={`app ${bare ? 'bare' : ''}`}>
      {!isForm(route) && <UpdateBar />}
      {!bare && <NavBar current={main.name === 'week' ? 'tasks' : main.name} />}
      {(wide || !isSide(route)) && <main><Main route={main} wide={wide} personId={isSide(route) ? (route.id ?? null) : null} /></main>}
      {isSide(route) && <aside key={key} role="region" aria-label="人物卡"><Side route={route} /></aside>}
    </div>
  );
}

export function App() {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  useEffect(() => {
    if (returned?.forCheck) go('#check', true);
    init().then(() => Promise.all([loadDrafts(), loadPrefs()])).then(() => {
      setState('ready');
      resumeSync();
      void purgeExpired(Date.now()).catch(() => {}); // 下次啟動或同步時會再清一次
    }, () => setState('failed'));
  }, []);
  if (state === 'loading') return null;
  if (state === 'failed') {
    return (
      <main className="page">
        <h1>無法開啟資料</h1>
        <p>這個瀏覽器不允許儲存資料。請關閉「無痕瀏覽」，或改用 Safari、Chrome 開啟。</p>
      </main>
    );
  }
  return <DataProvider><Badge /><Shell /></DataProvider>;
}
