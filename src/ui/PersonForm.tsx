import { useMemo, useState } from 'react';
import { clearForm, currentForm, saveForm } from '../data/draft';
import { compress, PhotoUnreadable, useBlobUrl, usePhotoUrl } from '../data/photos';
import { remove, savePerson } from '../data/repo';
import { displayName } from '../domain/names';
import { relationFields } from '../domain/relations';
import { ME, type Id, type Person, type PhotoBlobs } from '../domain/types';
import { useData } from './data';
import { Confirm } from './parts/Dialog';
import { Icon } from './parts/Icon';
import { PersonPicker } from './parts/PersonPicker';
import { RelationSelect } from './RelationsDialog';
import { find, TodoSection, type TodoState } from './parts/TodoSection';
import { useParser } from './parser';
import { go } from './route';
import { useKeep } from './useKeep';

const TEXT = [
  { key: 'name', label: '姓名' },
  { key: 'title', label: '職務', placeholder: '顯示在圓圈裡，例如：會計' },
  { key: 'alias', label: '簡稱', placeholder: '平常怎麼叫，例如：阿明' },
  { key: 'department', label: '部門', list: 'departments' },
  { key: 'clue', label: '記憶線索', placeholder: '例如：三樓、戴眼鏡、養兩隻貓' },
  { key: 'extension', label: '分機', type: 'tel' },
  { key: 'mobile', label: '手機', type: 'tel' },
  { key: 'email', label: 'Email', type: 'email' },
] as const;

/** 前幾欄用來記住這個人，聯絡方式放在對話內容後面。 */
const MAIN = 5;
/** 還沒存檔的這個人，在內容和待辦裡先用這個代號。 */
const SELF = 'new';

/** 表單的全部內容；寫到一半離開也會留著。 */
interface Kept {
  f: Record<(typeof TEXT)[number]['key'], string>;
  tags: string;
  avatar: PhotoBlobs | null | undefined;
  via: { on: boolean; id?: Id; choice: string; custom: string };
  talk: string;
  todos: TodoState;
}
interface FormProps {
  id?: Id;
  onSaved(id: Id): void;
}

export function PersonForm(p: FormProps) {
  const [round, setRound] = useState(0);
  return <Form key={round} {...p} onReset={() => setRound(round + 1)} />;
}

function Form({ id, onSaved, onReset }: FormProps & { onReset(): void }) {
  const { people, colors } = useData();
  const slot = id ?? SELF;
  const [kept] = useState(() => currentForm<Kept & { opened?: Person }>(slot));
  const old = id ? people.get(id) : undefined;
  /** 打開表單時的內容。之後可能被同步更新，存檔時只寫和它不同的欄位。 */
  const [opened] = useState(() => kept?.opened ?? old);
  const [start] = useState((): Kept => ({
    f: Object.fromEntries(TEXT.map(({ key }) => [key, opened?.[key] ?? ''])) as Kept['f'],
    tags: opened?.tags.join('、') ?? '', avatar: undefined, via: { on: false, choice: '同事', custom: '' }, talk: '', todos: { tasks: [] },
  }));
  const [f, setF] = useState((kept ?? start).f);
  const [tags, setTags] = useState((kept ?? start).tags);
  const [avatar, setAvatar] = useState((kept ?? start).avatar);
  const [error, setError] = useState('');
  const [via, setVia] = useState((kept ?? start).via);
  const [picking, setPicking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [talk, setTalk] = useState((kept ?? start).talk);
  const [todos, setTodos] = useState((kept ?? start).todos);
  const now = useMemo((): Kept => ({ f, tags, avatar, via, talk, todos }), [f, tags, avatar, via, talk, todos]);
  const stop = useKeep(now, () => {
    const changed = avatar !== undefined || JSON.stringify({ ...now, avatar: undefined }) !== JSON.stringify(start);
    void (changed ? saveForm(slot, { ...now, opened }) : clearForm(slot));
  });
  const close = () => {
    stop();
    void clearForm(slot);
  };
  const { parse, ready } = useParser(id ? undefined : { id: SELF, names: [f.name.trim(), f.alias.trim()].filter(Boolean) });
  const found = useMemo(() => find(parse, talk, [SELF], todos), [parse, talk, todos]);
  const selfName = f.name.trim() || f.alias.trim() || '這個人';

  const oldUrl = usePhotoUrl(avatar === undefined ? (old?.avatarPhotoId ?? null) : null, 'thumb');
  const newUrl = useBlobUrl(avatar?.thumb);
  const url = newUrl ?? oldUrl;
  const hasAvatar = avatar === undefined ? !!old?.avatarPhotoId : !!avatar;
  const departments = useMemo(() => [...colors.keys()].filter(Boolean), [colors]);

  const isMe = old?.isMe ?? false;
  const empty = !isMe && !f.name.trim() && !f.alias.trim() && !f.clue.trim() && !hasAvatar;
  const viaMissing = via.on && !via.id;
  const whoMissing = found.all.some((t) => !t.personId);

  const pickAvatar = async (file: File | undefined) => {
    if (!file) return;
    try {
      setAvatar(await compress(file));
      setError('');
    } catch (e) {
      setError(e instanceof PhotoUnreadable ? '這張相片無法讀取，請換一張' : '相片處理失敗，請再試一次');
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const { all } = id ? found : find(await ready(), talk, [SELF], todos);
      if (all.some((t) => !t.personId)) return setSaving(false);
      const fields = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()]));
      const saved = await savePerson({
        id,
        opened,
        fields: { ...fields, tags: [...new Set(tags.split(/[\s,，、]+/).filter(Boolean))] },
        avatar,
        talk: (self) => (talk.trim() || all.length ? { content: talk, tasks: all.map((t) => (t.personId === SELF ? { ...t, personId: self } : t)) } : undefined),
        relation: (self) => (via.on ? relationFields(via.id!, self, via.choice, via.custom.trim() || '其他') : relationFields(ME, self, '同事')),
      });
      close();
      onSaved(saved);
    } catch {
      setError('沒有儲存成功，可能是裝置空間不足。內容還在，請再試一次');
      setSaving(false);
    }
  };

  const field = (t: (typeof TEXT)[number]) => (
    <label key={t.key} className="field">
      <span>{t.label}</span>
      <input
        type={'type' in t ? t.type : 'text'}
        placeholder={'placeholder' in t ? t.placeholder : undefined}
        list={'list' in t ? t.list : undefined}
        autoComplete="off"
        value={f[t.key]}
        onChange={(e) => setF({ ...f, [t.key]: e.target.value })}
      />
    </label>
  );
  const viaName = via.id ? displayName(via.id, people) : '';
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); if (!empty && !viaMissing && !whoMissing) void save(); }}>
      {kept && (
        <div className="kept">
          <p className="muted">已帶回上次沒存完的內容</p>
          <button type="button" className="btn plain" onClick={() => { close(); onReset(); }}>捨棄</button>
        </div>
      )}
      <div className="avatar-field">
        <label className="avatar-pick">
          {url ? <img src={url} alt="照片" /> : <Icon name="cam" size={32} />}
          <input type="file" accept="image/*" aria-label="照片" onChange={(e) => { void pickAvatar(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        <div>
          <p>{hasAvatar ? '點照片可以更換' : '點這裡拍照或選相片'}</p>
          {hasAvatar && <button type="button" className="btn plain" onClick={() => setAvatar(null)}>移除照片</button>}
        </div>
      </div>
      {TEXT.slice(0, MAIN).map(field)}
      {!id && (
        <>
          <label className="field">
            <span>聊了什麼、有什麼事</span>
            <textarea rows={3} value={talk} placeholder="例如：在展場認識，請他明天寄型錄" onChange={(e) => setTalk(e.target.value)} />
          </label>
          <TodoSection content={talk} personIds={[SELF]} state={todos} found={found} onChange={setTodos} nameOf={(p) => (p === SELF ? selfName : displayName(p, people))} />
        </>
      )}
      {TEXT.slice(MAIN).map(field)}
      <datalist id="departments">{departments.map((d) => <option key={d} value={d} />)}</datalist>
      <label className="field">
        <span>標籤</span>
        <input value={tags} placeholder="用頓號或空格分開" autoComplete="off" onChange={(e) => setTags(e.target.value)} />
      </label>

      {!id && (
        <fieldset>
          <legend>怎麼認識的？</legend>
          <label className="radio"><input type="radio" name="via" checked={!via.on} onChange={() => setVia({ ...via, on: false })} />直接認識</label>
          <label className="radio"><input type="radio" name="via" checked={via.on} onChange={() => setVia({ ...via, on: true })} />透過某人認識</label>
          {via.on && (
            <div className="via">
              <button type="button" className="btn outline" onClick={() => setPicking(true)}>{via.id ? `${viaName}（更換）` : '選擇是誰'}</button>
              {via.id && <RelationSelect label={`是${viaName}的`} value={via.choice} onChange={(choice) => setVia({ ...via, choice })} />}
              {via.id && via.choice === '自訂' && <input aria-label="關係名稱" placeholder="例如：球友" value={via.custom} onChange={(e) => setVia({ ...via, custom: e.target.value })} />}
            </div>
          )}
        </fieldset>
      )}

      <div className="form-end">
        {error && <p role="alert" className="error">{error}</p>}
        {empty && <p className="muted">姓名、簡稱、線索、照片至少填一項</p>}
        {!empty && viaMissing && <p className="muted">請選擇是透過誰認識的</p>}
        {!empty && !viaMissing && whoMissing && <p className="muted">有一項待辦還沒選擇對象</p>}
        <button className="btn dark wide" disabled={empty || viaMissing || whoMissing || saving}>儲存</button>
        {id && !isMe && <button type="button" className="btn plain red" onClick={() => setDeleting(true)}>刪除人物</button>}
      </div>

      {picking && <PersonPicker exclude={[]} allowCreate={false} onClose={() => setPicking(false)} onPick={(p) => { setVia({ ...via, id: p }); setPicking(false); }} />}
      {deleting && (
        <Confirm
          title={`刪除「${displayName(id!, people)}」？`}
          text="和這個人有關的記錄和待辦都會保留，名稱會顯示為「已刪除的人」。"
          action="刪除"
          onNo={() => setDeleting(false)}
          onYes={() => void remove('person', id!).then(() => { close(); go('#map', true); })}
        />
      )}
    </form>
  );
}
