import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clearDraft, currentDraft, saveDraft, type Draft } from '../data/draft';
import { compress, PhotoUnreadable, useBlobUrl } from '../data/photos';
import { prefs } from '../data/prefs';
import { remove, saveRecord, type RecordInput, type TaskInput } from '../data/repo';
import { formatDay, toLocalInput } from '../domain/dates';
import { displayName, resolveId } from '../domain/names';
import type { parseUtterance, Parsed } from '../domain/parse/parse';
import { directionText } from '../domain/tasks';
import type { Id, PhotoBlobs } from '../domain/types';
import { useData } from './data';
import { cancelListening, listen, stopListening, useListening } from './listener';
import { useDeptStyle } from './parts/Avatar';
import { Confirm, Dialog } from './parts/Dialog';
import { Icon } from './parts/Icon';
import { PersonPicker } from './parts/PersonPicker';
import { PersonRow } from './parts/PersonRow';
import { PhotoThumb } from './parts/PhotoThumb';
import { PersonScreen } from './PersonScreen';
import { go } from './route';
import { TaskDialog } from './TaskDialog';

const blank = (step: Draft['step'], text = ''): Draft => ({
  step, text, asks: [], savedAt: 0, input: { occurredAt: Date.now(), personIds: [], content: '', tasks: [], photos: [] },
});
const isEmpty = (d: Draft) => !d.text.trim() && !d.input.content.trim() && !d.input.personIds.length && !d.input.tasks.length && !d.input.photos.length;

/** 先打字再用說的，兩段都留著。 */
const append = (a: string, b: string) => [a.trim(), b].filter(Boolean).join('，');

/** 讀音資料較大，只在這個畫面載入。 */
function useParser() {
  const { alive, today } = useData();
  const [parse, setParse] = useState<typeof parseUtterance | null>(null);
  useEffect(() => {
    void import('../domain/parse/parse').then((m) => setParse(() => m.parseUtterance));
  }, []);
  const refs = useMemo(() => alive.map((p) => ({ id: p.id, names: [p.name, p.alias].filter(Boolean) })), [alive]);
  return useMemo(() => parse && ((text: string) => parse(text, refs, today)), [parse, refs, today]);
}

function organize(d: Draft, parsed: Parsed): Draft {
  const single = parsed.names.filter((n) => n.candidates.length === 1).map((n) => n.candidates[0]);
  const asks = new Map<string, Draft['asks'][number]>();
  const t = parsed.task;
  for (const { candidates } of parsed.names) {
    if (candidates.length > 1) asks.set(candidates.join(), { candidates, forTask: t?.candidates.join() === candidates.join() });
  }
  const tasks: TaskInput[] = t ? [{ personId: t.candidates.length === 1 ? t.candidates[0] : '', direction: t.direction, content: t.content, dueDate: t.dueDate }] : [];
  return { ...d, step: 'review', asks: [...asks.values()], input: { ...d.input, content: d.text.trim(), personIds: [...new Set(single)], tasks } };
}

export function RecordScreen({ id }: { id?: Id }) {
  return id ? <EditRecord id={id} /> : <NewRecord />;
}

function EditRecord({ id }: { id: Id }) {
  const { people, records, tasks } = useData();
  const [draft, setDraft] = useState<Draft | null>(() => {
    const r = records.find((x) => x.id === id && !x.deletedAt);
    if (!r) return null;
    const own = tasks.filter((t) => t.recordId === id && !t.deletedAt).map(({ id: tid, personId, direction, content, dueDate }) => ({ id: tid, personId: resolveId(personId, people), direction, content, dueDate }));
    return { step: 'review', text: r.content, asks: [], savedAt: 0, input: { id, occurredAt: r.occurredAt, personIds: [...new Set(r.personIds.map((p) => resolveId(p, people)))], content: r.content, tasks: own, photos: r.photoIds.map((p) => ({ id: p })) } };
  });
  if (!draft) {
    return (
      <div className="page">
        <p>這筆記錄已經刪除，或不存在。</p>
        <a className="btn outline" href="#map">回到地圖</a>
      </div>
    );
  }
  const person = draft.input.personIds[0];
  return (
    <Review
      draft={draft}
      onChange={setDraft}
      onBack={() => (history.length > 1 ? history.back() : go('#map'))}
      onSaved={(p) => go(`#person-${p}`, true)}
      onDelete={() => void remove('record', id).then(() => go(person ? `#person-${person}` : '#map', true))}
    />
  );
}

/** 寫到一半離開或重新整理，草稿都要在。keep 決定內容值不值得留。 */
function useDraft(slot: Id, start: () => Draft, keep: (d: Draft) => boolean) {
  const [draft, setDraft] = useState<Draft>(() => currentDraft(slot) ?? start());
  const closed = useRef(false);
  const latest = useRef({ draft, keep });
  latest.current = { draft, keep };
  const storedAt = useRef(0);
  const store = useCallback(() => {
    const { draft: d, keep: ok } = latest.current;
    if (closed.current) return;
    storedAt.current = performance.now();
    if (ok(d)) void saveDraft({ ...d, savedAt: Date.now() }, slot);
    else if (d.step !== 'listen') void clearDraft(slot);
  }, [slot]);
  useEffect(() => {
    // 最多每 0.3 秒寫一次，連續輸入時也不會拖到最後才存
    const timer = setTimeout(store, Math.max(0, storedAt.current + 300 - performance.now()));
    return () => clearTimeout(timer);
  }, [draft, store]);
  useEffect(() => {
    document.addEventListener('visibilitychange', store);
    addEventListener('pagehide', store);
    return () => {
      document.removeEventListener('visibilitychange', store);
      removeEventListener('pagehide', store);
      store();
    };
  }, [store]);
  const close = () => {
    closed.current = true;
    void clearDraft(slot);
  };
  return { draft, setDraft, close };
}

/** 從某個人直接新增對話：對象和時間已經填好，寫完就能儲存。 */
export function TalkScreen({ id }: { id: Id }) {
  const { people } = useData();
  const who = resolveId(id, people);
  const p = people.get(who);
  if (!p || p.deletedAt || p.isMe) return <PersonScreen id={who} />;
  return <Talk key={who} who={who} />;
}

function Talk({ who }: { who: Id }) {
  const { people } = useData();
  const parse = useParser();
  const written = (d: Draft) => !!(d.input.content.trim() || d.input.tasks.length || d.input.photos.length);
  const { draft, setDraft, close } = useDraft(who, () => {
    const d = blank('review');
    return { ...d, input: { ...d.input, personIds: [who] } };
  }, written);
  // 存檔途中就按了返回，存完不能再多退一頁
  const left = useRef(false);
  const back = () => {
    if (left.current) return;
    left.current = true;
    if (history.length > 1) history.back();
    else go(`#person-${who}`, true);
  };
  const leave = () => {
    close();
    back();
  };

  /** 說的內容接在後面；聽出的其他人和交辦也帶進來，沒說是誰的就算他的。 */
  const heard = (text: string) =>
    setDraft((d) => {
      const input = { ...d.input, content: append(d.input.content, text) };
      if (!parse) return { ...d, input };
      const o = organize({ ...blank('review'), text }, parse(text));
      const asks = o.asks.filter((a) => !a.candidates.includes(who));
      const tasks = o.input.tasks.map((t) => (t.personId || asks.some((a) => a.forTask) ? t : { ...t, personId: who }));
      return { ...d, asks: [...d.asks, ...asks], input: { ...input, personIds: [...new Set([...input.personIds, ...o.input.personIds])], tasks: [...input.tasks, ...tasks] } };
    });

  return (
    <Review
      title={`和${displayName(who, people)}的對話`}
      draft={draft}
      onChange={setDraft}
      onBack={back}
      onSaved={leave}
      onDiscard={written(draft) ? leave : undefined}
      onHeard={heard}
    />
  );
}

/** 在寫的地方直接用說的；文字先顯示在下面，說完才接到內容後面。 */
function Speak({ onHeard }: { onHeard(text: string): void }) {
  const { phase, text } = useListening();
  const latest = useRef(onHeard);
  latest.current = onHeard;
  useEffect(() => {
    if (phase !== 'done') return;
    if (text) latest.current(text);
    cancelListening();
  }, [phase, text]);
  if (!canSpeak()) return null;
  if (phase === 'starting' || phase === 'on') {
    return (
      <div className="speaking">
        <p aria-live="polite">{text || (phase === 'on' ? '正在聽…' : '準備麥克風…')}</p>
        <button className="btn dark" disabled={phase !== 'on'} onClick={stopListening}><Icon name="check" size={20} width={2.5} />說完了</button>
      </div>
    );
  }
  return (
    <>
      <button className="btn outline" onClick={listen}><Icon name="mic" size={20} />用說的</button>
      {phase === 'failed' && <p className="muted" role="status">語音辨識沒有啟動，請按鍵盤上的麥克風說話，結果相同。</p>}
    </>
  );
}

function NewRecord() {
  const heard = useListening();
  const parse = useParser();
  const { draft, setDraft, close } = useDraft('', () => blank(heard.phase === 'idle' && prefs.speechFallback ? 'type' : 'listen'), (d) => d.step !== 'listen' && !isEmpty(d));

  useEffect(() => {
    if (heard.phase === 'failed') {
      setDraft((d) => (d.step === 'listen' ? { ...d, step: 'type', text: append(d.text, heard.text) } : d));
    } else if (heard.phase === 'done' && heard.text && parse) {
      setDraft((d) => {
        const text = append(d.text, heard.text);
        return organize({ ...d, text }, parse(text));
      });
      cancelListening();
    }
  }, [heard, parse]);

  const leave = (hash: string) => {
    close();
    go(hash, true);
  };

  if (draft.step === 'review') {
    return (
      <Review
        draft={draft}
        onChange={setDraft}
        onBack={() => setDraft({ ...draft, step: 'type', text: draft.input.content })}
        onSaved={(p) => leave(`#person-${p}`)}
        onDiscard={() => leave('#map')}
        backLabel="返回修改文字"
      />
    );
  }
  if (draft.step === 'listen') {
    return <Listen parsed={parse?.(heard.text) ?? null} onType={() => { setDraft({ ...draft, step: 'type', text: append(draft.text, heard.text) }); cancelListening(); }} />;
  }
  return (
    <TypeStep
      text={draft.text}
      failed={heard.phase === 'failed'}
      onText={(text) => setDraft({ ...draft, text })}
      onVoice={() => { listen(); setDraft({ ...draft, step: 'listen' }); }}
      onDone={parse && (() => { cancelListening(); setDraft(organize(draft, parse(draft.text))); })}
      onDiscard={isEmpty(draft) ? undefined : () => leave('#map')}
    />
  );
}

const canSpeak = () => 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window;

/** 標示認出的人名和期限。 */
function Marked({ text, parsed }: { text: string; parsed: Parsed | null }) {
  const hits = [...(parsed?.names ?? []), ...(parsed?.dates ?? [])].sort((a, b) => a.start - b.start);
  const out: React.ReactNode[] = [];
  let at = 0;
  for (const h of hits) {
    out.push(text.slice(at, h.start), <mark key={h.start}>{text.slice(h.start, h.end)}</mark>);
    at = h.end;
  }
  return <>{out}{text.slice(at)}</>;
}

function Listen({ parsed, onType }: { parsed: Parsed | null; onType(): void }) {
  const { phase, text } = useListening();
  const on = phase === 'on';
  const people = new Set(parsed?.names.map((n) => n.candidates.join())).size;
  const found = [people && `${people} 個人`, parsed?.task && '1 項交辦', parsed?.dates.length && `${parsed.dates.length} 個期限`].filter(Boolean).join('、');
  const idle = phase === 'idle' || (phase === 'done' && !text);
  return (
    <div className="listen">
      <header>
        <h1>{on ? '正在聽…' : phase === 'starting' ? '準備麥克風…' : phase === 'done' && !text ? '沒有聽到聲音' : idle ? '語音記錄' : '整理中…'}</h1>
        <a href="#new-person" className="new-person">新增人物</a>
        <a href="#map" className="icon-btn" aria-label="取消"><Icon name="x" /></a>
      </header>
      <p className="heard" aria-live="polite">{text ? <Marked text={text} parsed={parsed} /> : <span className="hint">例如：跟阿明說，下週三前給我報價單</span>}</p>
      <p className="found">{found && `聽出 ${found}`}</p>
      <div className="listen-end">
        <div className="bars" data-on={on} aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <span key={i} style={{ height: 14 + ((i * 29) % 47), animationDelay: `${-i * 0.13}s` }} />)}</div>
        {idle ? (
          <button className="big" onClick={listen}><Icon name="mic" size={40} />開始說話</button>
        ) : (
          <button className="big" disabled={!on} onClick={stopListening}><Icon name="check" size={40} width={2.5} />說完了</button>
        )}
        <button className="btn plain" onClick={onType}><Icon name="kb" />改用鍵盤輸入</button>
        <p className="privacy">App 只留下文字，不保存錄音</p>
      </div>
    </div>
  );
}

function TypeStep(p: { text: string; failed: boolean; onText(t: string): void; onVoice(): void; onDone: (() => void) | null; onDiscard?(): void }) {
  const touch = matchMedia('(pointer: coarse)').matches;
  return (
    <div className="page record">
      <header className="page-head">
        <a href="#map" className="icon-btn" aria-label="取消"><Icon name="x" /></a>
        <h1>記一筆</h1>
        {p.onDiscard ? <DiscardButton onYes={p.onDiscard} /> : <a className="btn plain" href="#new-person">新增人物</a>}
      </header>
      <div className="tip">
        <Icon name={touch ? 'mic' : 'kb'} size={32} />
        <p>{touch ? '按鍵盤右下角的麥克風開始說話' : '直接輸入，再按「幫我整理」'}</p>
      </div>
      {p.failed && <p className="muted" role="status">語音辨識沒有啟動，改用鍵盤輸入，結果相同。</p>}
      <label className="field">
        <span>聊了什麼</span>
        <textarea rows={5} autoFocus value={p.text} placeholder="例如：跟阿明說，下週三前給我報價單" onChange={(e) => p.onText(e.target.value)} />
      </label>
      <button className="btn dark wide" disabled={!p.onDone} onClick={p.onDone ?? undefined}>幫我整理</button>
      <p className="muted">一樣會找出人名、交辦和期限。</p>
      {canSpeak() && <button className="btn plain" onClick={p.onVoice}><Icon name="mic" size={20} />{prefs.speechFallback ? '再試一次語音' : '重新用說的'}</button>}
    </div>
  );
}

function DiscardButton({ onYes }: { onYes(): void }) {
  const [ask, setAsk] = useState(false);
  return (
    <>
      <button className="btn plain" onClick={() => setAsk(true)}>捨棄</button>
      {ask && <Confirm title="捨棄這筆記錄？" text="已輸入的內容和相片都會清除，無法還原。" action="捨棄" onNo={() => setAsk(false)} onYes={onYes} />}
    </>
  );
}

function Chip({ id, onRemove }: { id: Id; onRemove(): void }) {
  const { people } = useData();
  const p = people.get(resolveId(id, people));
  const name = displayName(id, people);
  return (
    <span className="chip" style={useDeptStyle(p ?? people.get('me')!)}>
      {name}
      <button aria-label={`移除${name}`} onClick={onRemove}><Icon name="x" size={18} width={2.5} /></button>
    </span>
  );
}

function NewPhoto({ blobs }: { blobs: PhotoBlobs }) {
  const url = useBlobUrl(blobs.thumb);
  const full = useBlobUrl(blobs.full);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="thumb" aria-label="放大相片" onClick={() => setOpen(true)}>{url && <img src={url} alt="" />}</button>
      {open && full && (
        <Dialog title="相片" full onClose={() => setOpen(false)}>
          <img className="photo-full" src={full} alt="相片" />
          <button className="btn outline" onClick={() => setOpen(false)}>關閉</button>
        </Dialog>
      )}
    </>
  );
}

interface ReviewProps {
  draft: Draft;
  onChange: React.Dispatch<React.SetStateAction<Draft>> | ((d: Draft) => void);
  onBack(): void;
  onSaved(firstPerson: Id): void;
  onDiscard?(): void;
  onDelete?(): void;
  title?: string;
  backLabel?: string;
  /** 提供時顯示「用說的」，並一開始就把游標放在內容。 */
  onHeard?(text: string): void;
}

function Review({ draft, onChange, onBack, onSaved, onDiscard, onDelete, title, backLabel = '返回', onHeard }: ReviewProps) {
  const { people, today } = useData();
  const { input, asks } = draft;
  const [picking, setPicking] = useState(false);
  const [task, setTask] = useState<number | 'new' | null>(null);
  const [busy, setBusy] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [deleting, setDeleting] = useState(false);

  // 相片處理是非同步的，完成時要接在最新的內容後面
  const latest = useRef(draft);
  latest.current = draft;
  const change = (d: Draft) => {
    latest.current = d;
    onChange(d);
  };
  const patch = (p: Partial<RecordInput>) => change({ ...latest.current, input: { ...latest.current.input, ...p } });

  const answer = (index: number, id: Id | null) => {
    const { forTask } = asks[index];
    change({
      ...draft,
      asks: asks.filter((_, i) => i !== index),
      input: {
        ...input,
        personIds: id ? [...new Set([...input.personIds, id])] : input.personIds,
        tasks: forTask && id ? input.tasks.map((t) => (t.personId ? t : { ...t, personId: id })) : input.tasks,
      },
    });
  };
  const addPerson = (id: Id) => {
    setPicking(false);
    // 只有一個人時，還沒有對象的交辦就是他
    const only = !input.personIds.length && !asks.length;
    patch({ personIds: [...new Set([...input.personIds, id])], tasks: only ? input.tasks.map((t) => (t.personId ? t : { ...t, personId: id })) : input.tasks });
  };
  const dropPerson = (id: Id) => patch({ personIds: input.personIds.filter((p) => p !== id), tasks: input.tasks.map((t) => (t.personId === id ? { ...t, personId: '' } : t)) });

  const addPhotos = async (files: File[]) => {
    setPhotoError('');
    setBusy((n) => n + files.length);
    let unreadable = 0;
    for (const f of files) {
      try {
        const blobs = await compress(f);
        patch({ photos: [...latest.current.input.photos, { blobs }] });
      } catch (e) {
        if (e instanceof PhotoUnreadable) unreadable++;
        else setPhotoError('相片處理失敗，請再試一次');
      }
      setBusy((n) => n - 1);
    }
    if (unreadable) setPhotoError(files.length > 1 ? `有 ${unreadable} 張相片無法讀取，其他內容不受影響` : '這張相片無法讀取，其他內容不受影響');
  };
  const picker = (label: string, icon: 'cam' | 'pic', camera: boolean) => (
    <label className="btn outline">
      <Icon name={icon} />{label}
      <input type="file" accept="image/*" aria-label={label} multiple={!camera} capture={camera ? 'environment' : undefined} onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.target.value = '';
        void addPhotos(files);
      }} />
    </label>
  );

  const nothing = !input.content.trim() && !input.tasks.length && !input.photos.length;
  const missing = asks.length ? '請先選擇是哪一位' : !input.personIds.length ? '請選擇和誰' : input.tasks.some((t) => !t.personId) ? '有一項交辦還沒選擇對象' : nothing ? '請寫下內容，或加上交辦、相片' : '';

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const r = await saveRecord(latest.current.input);
      onSaved(r.personIds[0]);
    } catch (e) {
      const err = e as { name?: string; inner?: { name?: string } };
      const full = err.name === 'QuotaExceededError' || err.inner?.name === 'QuotaExceededError';
      setError(full ? '裝置空間不足，內容還沒儲存。請清出空間後再按一次儲存' : '內容還沒儲存，請再按一次儲存');
      setSaving(false);
    }
  };

  const whom = (
    <section aria-label="和誰">
      <h2 className="label">和誰</h2>
      <div className="chips">
        {input.personIds.map((p) => <Chip key={p} id={p} onRemove={() => dropPerson(p)} />)}
        <button className="chip add" onClick={() => setPicking(true)}><Icon name="plus" size={18} width={2.5} />加人</button>
      </div>
    </section>
  );

  return (
    <div className="page record">
      <header className="page-head">
        <button className="icon-btn" aria-label={backLabel} onClick={onBack}><Icon name="back" /></button>
        <h1>{title ?? (onDelete ? '修改記錄' : '確認這筆記錄')}</h1>
        {onDiscard && <DiscardButton onYes={onDiscard} />}
      </header>

      {asks.map((a, i) => (
        <section key={a.candidates.join()} className="ask" aria-label="你說的是哪一位？">
          <h2>你說的是哪一位？</h2>
          {a.candidates.map((c) => <button key={c} className="person-row" onClick={() => answer(i, c)}><PersonRow person={people.get(c)!} /></button>)}
          <button className="btn plain" onClick={() => answer(i, null)}>都不是</button>
        </section>
      ))}

      {!onHeard && whom}

      <label className="field">
        <span>聊了什麼</span>
        <textarea rows={onHeard ? 4 : 3} autoFocus={!!onHeard} value={input.content} onChange={(e) => patch({ content: e.target.value })} />
      </label>
      {onHeard && <Speak onHeard={onHeard} />}

      <label className="field">
        <span>日期和時間</span>
        <input type="datetime-local" value={toLocalInput(input.occurredAt)} onChange={(e) => {
          const at = new Date(e.target.value).getTime();
          if (!Number.isNaN(at)) patch({ occurredAt: at });
        }} />
      </label>

      {onHeard && whom}

      <section aria-label="交辦">
        <h2 className="label">交辦</h2>
        {input.tasks.map((t, i) => (
          <button key={t.id ?? i} className="task-card" onClick={() => setTask(i)}>
            <strong>{t.content}</strong>
            <span>{t.personId ? directionText(t, displayName(t.personId, people)) : '請選擇對象'}</span>
            {t.dueDate && <span className="due"><Icon name="cal" size={20} />{formatDay(t.dueDate, today)}前</span>}
          </button>
        ))}
        <button className="btn plain" onClick={() => setTask('new')}><Icon name="plus" size={20} />加交辦</button>
      </section>

      <section aria-label="相片">
        <div className="two">{picker('拍照', 'cam', true)}{picker('選相片', 'pic', false)}</div>
        {!!input.photos.length && (
          <div className="thumbs">
            {input.photos.map((p, i) => (
              <span key={p.id ?? i} className="with-remove">
                {p.id ? <PhotoThumb id={p.id} /> : <NewPhoto blobs={p.blobs!} />}
                <button className="icon-btn" aria-label={`移除第 ${i + 1} 張相片`} onClick={() => patch({ photos: input.photos.filter((_, k) => k !== i) })}><Icon name="x" size={18} width={2.5} /></button>
              </span>
            ))}
          </div>
        )}
        {busy > 0 && <p className="muted" role="status">正在處理相片…</p>}
        {photoError && <p className="error" role="alert">{photoError}</p>}
      </section>

      <div className="save-bar">
        {error ? <p className="error" role="alert">{error}</p> : missing && <p className="muted">{missing}</p>}
        <button className="btn dark wide" disabled={!!missing || busy > 0 || saving} onClick={() => void save()}>儲存</button>
      </div>
      {onDelete && <button className="btn plain red" onClick={() => setDeleting(true)}>刪除記錄</button>}

      {picking && <PersonPicker exclude={input.personIds} allowCreate onClose={() => setPicking(false)} onPick={addPerson} />}
      {task !== null && (
        <TaskDialog
          value={task === 'new' ? { personId: input.personIds.length === 1 ? input.personIds[0] : '', direction: 'byMe', content: '', dueDate: null } : input.tasks[task]}
          suggest={input.personIds}
          onClose={() => setTask(null)}
          onDone={(t) => { patch({ tasks: task === 'new' ? [...input.tasks, t] : input.tasks.map((x, i) => (i === task ? t : x)) }); setTask(null); }}
          onDelete={task === 'new' ? undefined : () => { patch({ tasks: input.tasks.filter((_, i) => i !== task) }); setTask(null); }}
        />
      )}
      {deleting && <Confirm title="刪除這筆記錄？" text="它的交辦和相片也會一起刪除。" action="刪除" onNo={() => setDeleting(false)} onYes={onDelete!} />}
    </div>
  );
}
