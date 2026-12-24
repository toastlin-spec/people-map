import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { GOOGLE_CLIENT_ID } from '../../config';
import { prefs } from '../../data/prefs';
import { today } from '../../domain/dates';
import { lastSyncAt, unsyncedCount } from '../../sync/sync';
import { useData } from '../data';
import { explain, prepareSync, startSync, useSync } from '../syncer';
import { Icon } from './Icon';

function Reminder() {
  const count = useLiveQuery(unsyncedCount);
  useEffect(prepareSync, []);
  return (
    <section className="sync-banner" aria-label="同步">
      <p>今天還沒同步{!!count && `，有 ${count} 筆新資料`}</p>
      <button className="btn plain" onClick={startSync}>同步</button>
    </section>
  );
}

/** 每天第一次打開時提醒；同步中、完成、失敗也在這裡顯示。從未連結 Google 時不出現。 */
export function SyncBanner() {
  const day = useData().today;
  const state = useSync();
  const last = useLiveQuery(lastSyncAt);
  const now = explain(state);
  if (now) {
    return (
      <section className={`sync-banner ${state.phase}`} aria-label="同步">
        <p role="status">{state.phase === 'done' && <Icon name="check" size={20} width={2.5} />}{now.text}</p>
        {now.actions.map((a) => <button key={a.label} className="btn plain" onClick={a.run}>{a.label}</button>)}
      </section>
    );
  }
  if (!GOOGLE_CLIENT_ID || !prefs.linked || last === undefined || (last !== null && today(new Date(last)) === day)) return null;
  return <Reminder />;
}
