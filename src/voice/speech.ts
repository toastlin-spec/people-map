export type SpeechFail = 'unsupported' | 'denied' | 'no-start' | 'error';

export interface SpeechCallbacks {
  onText(text: string, final: boolean): void;
  onEnd(): void;
  onFail(why: SpeechFail): void;
}

export interface SpeechSession {
  stop(): void;
  cancel(): void;
}

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

const DENIED = new Set(['not-allowed', 'service-not-allowed']);
/** 沒說話或自己取消，不算故障。 */
const HARMLESS = new Set(['no-speech', 'aborted']);

/** 必須直接由點擊呼叫，否則 iPhone 不允許使用麥克風。 */
export function startSpeech(cb: SpeechCallbacks, opts: { startTimeoutMs?: number } = {}): SpeechSession {
  const g = globalThis as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  const Ctor = g.SpeechRecognition ?? g.webkitSpeechRecognition;
  if (!Ctor) {
    cb.onFail('unsupported');
    return { stop() {}, cancel() {} };
  }

  const rec = new Ctor();
  let live = true;
  const finish = () => {
    live = false;
    clearTimeout(timer);
  };
  const fail = (why: SpeechFail) => {
    if (!live) return;
    finish();
    try {
      rec.abort();
    } catch {
      // 還沒開始就中止，部分瀏覽器會拋錯，可以忽略
    }
    cb.onFail(why);
  };
  const timer = setTimeout(() => fail('no-start'), opts.startTimeoutMs ?? 4000);

  rec.lang = 'zh-TW';
  rec.interimResults = true;
  rec.continuous = true;
  rec.onstart = () => clearTimeout(timer);
  rec.onresult = (e) => {
    if (!live) return;
    const parts = Array.from(e.results);
    cb.onText(parts.map((p) => p[0].transcript).join(''), parts.every((p) => p.isFinal));
  };
  rec.onerror = (e) => {
    if (!HARMLESS.has(e.error)) fail(DENIED.has(e.error) ? 'denied' : 'error');
  };
  rec.onend = () => {
    if (!live) return;
    finish();
    cb.onEnd();
  };

  try {
    rec.start();
  } catch {
    fail('error');
  }
  return {
    stop: () => {
      if (live) rec.stop();
    },
    cancel: () => {
      if (!live) return;
      finish();
      rec.abort();
    },
  };
}
