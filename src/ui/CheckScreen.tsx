import { useEffect, useRef, useState } from 'react';
import { GOOGLE_CLIENT_ID } from '../config';
import { AuthError, preloadAuth, startRedirect, takeRedirectToken, tokenByPopup } from '../sync/auth';
import { startSpeech, type SpeechSession } from '../voice/speech';

type Key = 'installed' | 'camera' | 'speech' | 'popup' | 'redirect' | 'drive';
interface Result {
  ok: boolean;
  note: string;
}
const NAMES: Record<Key, string> = {
  installed: '從主畫面開啟',
  camera: '拍照',
  speech: '語音辨識',
  popup: 'Google 授權（彈出視窗）',
  redirect: 'Google 授權（整頁跳轉）',
  drive: '雲端硬碟寫入和讀回',
};
const KEYS = Object.keys(NAMES) as Key[];
const SAVED = 'check-results';

const isInstalled = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const codeOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

// 只在載入時取一次；放在元件外，開發模式重複執行也不會取兩次
let returned: { token?: string; error?: string } | null = null;
try {
  const token = takeRedirectToken();
  if (token) returned = { token };
} catch (e) {
  returned = { error: codeOf(e) };
}

export const returnedFromAuth = returned !== null;

function loadSaved(): Partial<Record<Key, Result>> {
  try {
    return JSON.parse(localStorage.getItem(SAVED) ?? '{}');
  } catch {
    return {};
  }
}

async function driveRoundTrip(token: string): Promise<void> {
  const auth = { Authorization: `Bearer ${token}` };
  const must = async (step: string, r: Response) => {
    if (!r.ok) throw new Error(`${step}-${r.status}`);
    return r;
  };
  const text = `測試 ${Date.now()}`;
  const boundary = 'people-map-check';
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name: '人脈地圖測試檔.txt', mimeType: 'text/plain' }) +
    `\r\n--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${text}\r\n--${boundary}--`;
  const made = await must('write', await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST', headers: { ...auth, 'Content-Type': `multipart/related; boundary=${boundary}` }, body,
  }));
  const file = `https://www.googleapis.com/drive/v3/files/${(await made.json()).id}`;
  const back = await (await must('read', await fetch(`${file}?alt=media`, { headers: auth }))).text();
  await must('delete', await fetch(file, { method: 'DELETE', headers: auth }));
  if (back.trim() !== text) throw new Error('read-mismatch');
}

export function CheckScreen() {
  const [results, setResults] = useState<Partial<Record<Key, Result>>>(() => {
    const r = loadSaved();
    r.installed = isInstalled()
      ? { ok: true, note: '' }
      : { ok: false, note: '請用 Safari 開啟這一頁，按「分享」，選「加入主畫面」，再從主畫面的圖示打開。' };
    if (returned) r.redirect = returned.token ? { ok: true, note: '' } : { ok: false, note: `錯誤代碼：${returned.error}` };
    return r;
  });
  const [token, setToken] = useState<string | null>(returned?.token ?? null);
  const [heard, setHeard] = useState('');
  const [session, setSession] = useState<SpeechSession | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const heardRef = useRef('');

  const set = (k: Key, ok: boolean, note = '') => setResults((r) => ({ ...r, [k]: { ok, note } }));

  useEffect(() => {
    const { installed: _, ...keep } = results;
    localStorage.setItem(SAVED, JSON.stringify(keep));
  }, [results]);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    preloadAuth().then(
      () => setAuthReady(true),
      (e) => set('popup', false, `錯誤代碼：${codeOf(e)}`),
    );
  }, []);

  const testCamera = async (file: File | undefined) => {
    if (!file) return;
    try {
      const bmp = await createImageBitmap(file);
      set('camera', true, `相片大小 ${bmp.width} × ${bmp.height}`);
      bmp.close();
    } catch {
      set('camera', false, '這張相片無法讀取');
    }
  };

  const testSpeech = () => {
    heardRef.current = '';
    setHeard('');
    setSession(
      startSpeech(
        {
          onText: (t) => {
            heardRef.current = t;
            setHeard(t);
          },
          onEnd: () => {
            setSession(null);
            set('speech', heardRef.current !== '', heardRef.current ? `聽到：${heardRef.current}` : '有開啟麥克風，但沒有聽到內容');
          },
          onFail: (why) => {
            setSession(null);
            set('speech', false, `錯誤代碼：${why}`);
          },
        },
        { startTimeoutMs: 20000 },
      ),
    );
  };

  const testPopup = async () => {
    try {
      setToken(await tokenByPopup());
      set('popup', true);
    } catch (e) {
      set('popup', false, `錯誤代碼：${e instanceof AuthError ? e.message : 'unknown'}`);
    }
  };

  const testDrive = async () => {
    setBusy(true);
    try {
      await driveRoundTrip(token!);
      set('drive', true);
    } catch (e) {
      set('drive', false, `錯誤代碼：${codeOf(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    const lines = KEYS.map((k) => {
      const r = results[k];
      return `${NAMES[k]}：${r ? (r.ok ? '通過' : '沒通過') : '還沒測'}${r?.note && k !== 'installed' ? `（${r.note}）` : ''}`;
    });
    await navigator.clipboard.writeText([...lines, navigator.userAgent].join('\n'));
    setCopied(true);
  };

  const noId = !GOOGLE_CLIENT_ID;
  const action: Record<Key, React.ReactNode> = {
    installed: null,
    camera: (
      <label className="btn">
        測試
        <input type="file" accept="image/*" capture="environment" onChange={(e) => void testCamera(e.target.files?.[0])} />
      </label>
    ),
    speech: session ? (
      <button className="btn" onClick={() => session.stop()}>說完了</button>
    ) : (
      <button className="btn" onClick={testSpeech}>測試</button>
    ),
    popup: <button className="btn" disabled={noId || !authReady} onClick={() => void testPopup()}>測試</button>,
    redirect: <button className="btn" disabled={noId} onClick={() => startRedirect('#check')}>測試</button>,
    drive: <button className="btn" disabled={!token || busy} onClick={() => void testDrive()}>測試</button>,
  };
  const hint: Partial<Record<Key, string>> = {
    speech: session ? heard || '請說一句話，例如「今天天氣很好」' : '第一次會詢問能不能使用麥克風，請按允許',
    popup: noId ? '還沒設定 Google 用戶端 ID' : '',
    redirect: noId ? '還沒設定 Google 用戶端 ID' : '會離開這一頁，完成後自動回來',
    drive: token ? '會建立一個測試檔，讀回後刪除' : '先完成上面任一種 Google 授權',
  };

  return (
    <div className="check">
      <h1>裝置檢查</h1>
      <p>由上到下按一次「測試」，最後按「複製結果」傳回來。</p>
      <ul>
        {KEYS.map((k) => {
          const r = results[k];
          const testing = k === 'speech' && session;
          return (
            <li key={k}>
              <h2>{NAMES[k]}</h2>
              <span className={`status ${r && !testing ? (r.ok ? 'ok' : 'bad') : ''}`}>
                {testing ? '正在聽…' : r ? (r.ok ? '通過' : '沒通過') : '還沒測'}
              </span>
              {action[k]}
              <span className="note">{(!testing && r?.note) || hint[k]}</span>
            </li>
          );
        })}
      </ul>
      <button className="btn wide" onClick={() => void copy()}>複製結果</button>
      <p role="status">{copied ? '已複製，貼到對話裡就可以了' : ''}</p>
    </div>
  );
}
