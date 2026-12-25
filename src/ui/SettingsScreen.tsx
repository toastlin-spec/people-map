import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { GOOGLE_CLIENT_ID } from '../config';
import { db } from '../data/db';
import { prefs, setPref } from '../data/prefs';
import { clearDevice, restore, restoreCopy } from '../data/repo';
import { formatDay, formatMoment, formatStamp, today as dayOf } from '../domain/dates';
import { differences } from '../domain/describe';
import { displayName, ownName } from '../domain/names';
import type { ConflictCopy, EntityMap, EntityType, Id } from '../domain/types';
import { KEEP_MS } from '../sync/purge';
import { hasUnsynced, lastSyncAt, unsyncedCount } from '../sync/sync';
import { BadgeSection, clearBadge } from './badge';
import { useData } from './data';
import { Confirm, Dialog } from './parts/Dialog';
import { InstallHint } from './parts/InstallHint';
import { explain, prepareSync, startSync, useSync } from './syncer';
import { checkNow, releasedAt, useUpdate, type CheckState } from './updater';

function DriveSection() {
  const { today } = useData();
  const state = useSync();
  const last = useLiveQuery(lastSyncAt);
  const waiting = useLiveQuery(unsyncedCount);
  useEffect(prepareSync, []);
  const now = explain(state);
  const busy = state.phase === 'running' || state.phase === 'auth';
  return (
    <section aria-label="Google 雲端硬碟">
      <h2>Google 雲端硬碟</h2>
      {!GOOGLE_CLIENT_ID ? (
        <p className="muted">還沒設定 Google 用戶端 ID，資料目前只存在這台裝置。</p>
      ) : (
        <>
          {last ? (
            <p>上次同步：{formatMoment(last, today)}{!!waiting && <><br />有 {waiting} 筆還沒同步</>}</p>
          ) : (
            <p>資料目前只存在這台裝置。連結後會備份到你的雲端硬碟，手機和電腦也能看到同樣的內容。</p>
          )}
          {now && <p role="status" className={`sync-status ${state.phase}`}>{now.text}</p>}
          <div className="wrap">
            {now?.actions.length ? now.actions.map((a, i) => (
              <button key={a.label} className={`btn ${i || busy ? 'outline' : ''}`} onClick={a.run}>{a.label}</button>
            )) : (
              <button className="btn" disabled={busy} onClick={startSync}>{prefs.linked ? '立即同步' : '連結 Google 帳號'}</button>
            )}
          </div>
          <p className="muted small-note">你的雲端硬碟會出現「人脈地圖」資料夾，請不要手動修改裡面的檔案。App 只能存取自己建立的檔案。</p>
        </>
      )}
    </section>
  );
}

const KIND: { [T in EntityType]?: string } = { person: '人物', record: '記錄', task: '待辦', relation: '關係' };

function OldVersions() {
  const { people, records, tasks, relations, today } = useData();
  const copies = useLiveQuery(() => db.conflictCopy.toArray());
  const [open, setOpen] = useState<ConflictCopy | null>(null);
  const rows: Partial<Record<EntityType, ReadonlyMap<Id, EntityMap[EntityType]>>> = {
    person: people, record: new Map(records.map((r) => [r.id, r])), task: new Map(tasks.map((t) => [t.id, t])), relation: new Map(relations.map((r) => [r.id, r])),
  };
  const current = (c: ConflictCopy) => rows[c.entityType]?.get(c.entityId);
  const list = (copies ?? []).filter((c) => !c.deletedAt && c.snapshot && current(c)).sort((a, b) => b.replacedAt - a.replacedAt);
  if (!list.length) return null;
  const nameOf = (c: ConflictCopy) => (c.entityType === 'person' ? ownName(people.get(c.entityId)!) : KIND[c.entityType]!);
  const textOf = (c: ConflictCopy) => (c.entityType === 'person' ? '人物資料' : ((c.snapshot as { content?: string }).content ?? ''));
  return (
    <section aria-label="被覆蓋的舊版">
      <h2>被覆蓋的舊版</h2>
      <p className="muted">兩台裝置都改過同一筆時，較新的留下，較舊的在這裡保留 30 天。</p>
      <ul className="kept">
        {list.map((c) => (
          <li key={c.id}>
            <button className="kept-open" onClick={() => setOpen(c)}><strong>{nameOf(c)}</strong><span>{textOf(c)}</span><span className="muted">{formatDay(dayOf(new Date(c.replacedAt)), today)}被覆蓋</span></button>
          </li>
        ))}
      </ul>
      {open && current(open) && (
        <Dialog title={`${nameOf(open)}的舊版`} onClose={() => setOpen(null)}>
          <table className="compare">
            <thead><tr><th scope="col" /><th scope="col">舊版</th><th scope="col">現在</th></tr></thead>
            <tbody>
              {differences(open.entityType, open.snapshot as EntityMap[EntityType], current(open)!, people, today).map((d) => (
                <tr key={d.label}><th scope="row">{d.label}</th><td>{d.old}</td><td>{d.now}</td></tr>
              ))}
            </tbody>
          </table>
          <p>還原後，整筆會換成舊版的內容。</p>
          <div className="row">
            <button className="btn outline grow" onClick={() => setOpen(null)}>取消</button>
            <button className="btn grow" onClick={() => { void restoreCopy(open.id); setOpen(null); }}>還原舊版</button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

function Deleted() {
  const { people, records, tasks, today } = useData();
  const recordAt = new Map(records.map((r) => [r.id, r.deletedAt]));
  const list = [
    ...[...people.values()].map((p) => ({ type: 'person' as const, id: p.id, at: p.deletedAt, name: ownName(p), note: p.mergedInto ? `已合併到${displayName(p.mergedInto, people)}` : '人物' })),
    ...records.map((r) => ({ type: 'record' as const, id: r.id, at: r.deletedAt, name: r.content || '沒有文字的記錄', note: `和${r.personIds.map((p) => displayName(p, people)).join('、')}的對話` })),
    // 跟著記錄一起刪除的交辦，還原記錄時會一起回來
    ...tasks.filter((t) => t.deletedAt !== recordAt.get(t.recordId ?? '')).map((t) => ({ type: 'task' as const, id: t.id, at: t.deletedAt, name: t.content, note: '待辦' })),
  ].filter((x) => x.at && Date.now() - x.at < KEEP_MS).sort((a, b) => b.at! - a.at!);
  if (!list.length) return null;
  return (
    <section aria-label="最近刪除">
      <h2>最近刪除</h2>
      <p className="muted">刪除後保留 30 天。</p>
      <ul className="kept">
        {list.map((x) => (
          <li key={x.type + x.id}>
            <div><strong>{x.name}</strong><span className="muted">{x.note}，{formatDay(dayOf(new Date(x.at!)), today)}刪除</span></div>
            <button className="btn plain" aria-label={`還原：${x.name}`} onClick={() => void restore(x.type, x.id)}>還原</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ClearDevice() {
  const [ask, setAsk] = useState<{ risky: boolean } | null>(null);
  const clear = () => void clearBadge().then(clearDevice).then(() => {
    location.hash = '';
    location.reload();
  });
  return (
    <section aria-label="這台裝置">
      <h2>這台裝置</h2>
      <div className="wrap">
        <a className="btn outline" href="#check">裝置檢查</a>
        <button className="btn plain red" onClick={() => void hasUnsynced().then((risky) => setAsk({ risky }))}>清除這台裝置的資料</button>
      </div>
      {ask && (
        <Confirm
          title="清除這台裝置的資料？"
          text={ask.risky ? '還沒同步到雲端的資料會永久消失，無法還原。建議先同步。' : '雲端的資料不受影響，之後重新連結 Google 就能取回。'}
          action="清除"
          onNo={() => setAsk(null)}
          onYes={clear}
        />
      )}
    </section>
  );
}

const CHECKED: { [S in CheckState]?: string } = { checking: '檢查中…', latest: '已經是最新版本', found: '有新版本，請按上方的「更新」', failed: '檢查不到新版本，請確認網路後再試' };

function Version() {
  const { check } = useUpdate();
  return (
    <section aria-label="版本">
      <h2>版本</h2>
      <p>{formatStamp(releasedAt)}</p>
      <button className="btn outline" disabled={check === 'checking'} onClick={() => void checkNow()}>檢查更新</button>
      {CHECKED[check] && <p role="status">{CHECKED[check]}</p>}
    </section>
  );
}

export function SettingsScreen() {
  const [fallback, setFallback] = useState(prefs.speechFallback);
  return (
    <div className="page settings">
      <header className="page-head"><h1>設定</h1></header>
      <InstallHint always />
      <DriveSection />
      <BadgeSection />
      <OldVersions />
      <Deleted />
      {fallback && (
        <section aria-label="語音">
          <h2>語音</h2>
          <p>這台裝置目前用鍵盤輸入，不使用語音辨識。</p>
          <button className="btn outline" onClick={() => void setPref('speechFallback', false).then(() => setFallback(false))}>重新使用語音</button>
        </section>
      )}
      <ClearDevice />
      <Version />
    </div>
  );
}
