import { useSyncExternalStore } from 'react';
import { prefs, setPref } from '../data/prefs';
import { startSpeech, type SpeechFail, type SpeechSession } from '../voice/speech';

export interface Listening {
  phase: 'idle' | 'starting' | 'on' | 'done' | 'failed';
  text: string;
  why?: SpeechFail;
}

let state: Listening = { phase: 'idle', text: '' };
let session: SpeechSession | null = null;
let stopTimer: ReturnType<typeof setTimeout> | undefined;
const subs = new Set<() => void>();
const set = (s: Listening) => {
  state = s;
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
export const useListening = (): Listening => useSyncExternalStore(subscribe, () => state);

/** 必須直接由點擊呼叫；換畫面後才開始，iPhone 會拒絕。 */
export function listen(): void {
  cancelListening();
  set({ phase: 'starting', text: '' });
  session = startSpeech(
    {
      onStart: () => {
        set({ ...state, phase: 'on' });
        if (!prefs.speechWorked) void setPref('speechWorked', true);
        if (prefs.speechFallback) void setPref('speechFallback', false);
      },
      onText: (text) => set({ ...state, text }),
      onEnd: finish,
      onFail: (why) => {
        clearTimeout(stopTimer);
        // 曾經成功過的裝置，網路等暫時的錯誤不改變下次的做法
        if (why !== 'error' || !prefs.speechWorked) void setPref('speechFallback', true);
        set({ phase: 'failed', text: state.text, why });
      },
    },
    // 第一次使用要等人按「允許使用麥克風」
    { startTimeoutMs: prefs.speechWorked ? 4000 : 20000 },
  );
}

function finish(): void {
  clearTimeout(stopTimer);
  set({ ...state, phase: 'done' });
}

export function stopListening(): void {
  session?.stop();
  // 有些瀏覽器停止後不會通知結束
  stopTimer = setTimeout(() => {
    session?.cancel();
    finish();
  }, 1500);
}

export function cancelListening(): void {
  clearTimeout(stopTimer);
  session?.cancel();
  session = null;
  if (state.phase !== 'idle') set({ phase: 'idle', text: '' });
}

addEventListener('hashchange', () => {
  if (location.hash !== '#record') cancelListening();
});
