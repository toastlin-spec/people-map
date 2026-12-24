import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startSpeech } from './speech';

class FakeRecognition {
  static last: FakeRecognition;
  lang = '';
  interimResults = false;
  continuous = false;
  onstart: (() => void) | null = null;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();
  constructor() {
    FakeRecognition.last = this;
  }
  say(...parts: [string, boolean][]) {
    this.onresult?.({ results: parts.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal })) });
  }
}

const cb = () => ({ onText: vi.fn(), onEnd: vi.fn(), onFail: vi.fn() });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('沒有語音辨識時回報 unsupported', () => {
  vi.stubGlobal('webkitSpeechRecognition', undefined);
  const c = cb();
  startSpeech(c);
  expect(c.onFail).toHaveBeenCalledWith('unsupported');
});

it('以繁體中文即時辨識，並把片段接成完整文字', () => {
  const c = cb();
  startSpeech(c);
  const r = FakeRecognition.last;
  expect([r.lang, r.interimResults, r.continuous]).toEqual(['zh-TW', true, true]);
  r.onstart?.();
  r.say(['跟阿明說，', true], ['下週三', false]);
  expect(c.onText).toHaveBeenLastCalledWith('跟阿明說，下週三', false);
  r.say(['跟阿明說，', true], ['下週三前', true]);
  expect(c.onText).toHaveBeenLastCalledWith('跟阿明說，下週三前', true);
});

it('4000ms 內沒有 start 事件時回報 no-start，之後的事件一律忽略', () => {
  const c = cb();
  startSpeech(c);
  vi.advanceTimersByTime(3999);
  expect(c.onFail).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(c.onFail).toHaveBeenCalledWith('no-start');
  const r = FakeRecognition.last;
  expect(r.abort).toHaveBeenCalled();
  r.onstart?.();
  r.say(['太晚了', true]);
  r.onend?.();
  expect(c.onText).not.toHaveBeenCalled();
  expect(c.onEnd).not.toHaveBeenCalled();
});

it('第一次使用可以放寬等待時間，讓人有時間按允許', () => {
  const c = cb();
  startSpeech(c, { startTimeoutMs: 20000 });
  vi.advanceTimersByTime(15000);
  FakeRecognition.last.onstart?.();
  vi.advanceTimersByTime(60000);
  expect(c.onFail).not.toHaveBeenCalled();
});

it.each([
  ['not-allowed', 'denied'],
  ['service-not-allowed', 'denied'],
  ['network', 'error'],
])('%s 錯誤回報 %s', (error, why) => {
  const c = cb();
  startSpeech(c);
  FakeRecognition.last.onerror?.({ error });
  expect(c.onFail).toHaveBeenCalledWith(why);
});

it('沒聽到聲音不算失敗，照常結束', () => {
  const c = cb();
  startSpeech(c);
  const r = FakeRecognition.last;
  r.onstart?.();
  r.onerror?.({ error: 'no-speech' });
  r.onend?.();
  expect(c.onFail).not.toHaveBeenCalled();
  expect(c.onEnd).toHaveBeenCalledTimes(1);
});

it('onFail 最多只呼叫一次，且失敗後不再呼叫 onEnd', () => {
  const c = cb();
  startSpeech(c);
  const r = FakeRecognition.last;
  r.onerror?.({ error: 'network' });
  r.onerror?.({ error: 'not-allowed' });
  r.onend?.();
  vi.advanceTimersByTime(10000);
  expect(c.onFail).toHaveBeenCalledTimes(1);
  expect(c.onEnd).not.toHaveBeenCalled();
});

it('start() 直接拋出錯誤時回報 error', () => {
  vi.stubGlobal('webkitSpeechRecognition', class extends FakeRecognition {
    start = vi.fn(() => {
      throw new Error('InvalidState');
    });
  });
  const c = cb();
  startSpeech(c);
  expect(c.onFail).toHaveBeenCalledWith('error');
});

it('取消後不再有任何回呼', () => {
  const c = cb();
  const s = startSpeech(c);
  const r = FakeRecognition.last;
  s.cancel();
  r.say(['x', true]);
  r.onend?.();
  vi.advanceTimersByTime(10000);
  expect([c.onText, c.onEnd, c.onFail].some((f) => f.mock.calls.length)).toBe(false);
});

it('說話停頓的地方補上逗號，已有標點或還在變動的文字不補', () => {
  const c = cb();
  startSpeech(c);
  FakeRecognition.last.say(['跟阿明說', true], ['給我報價單', true], ['。', true], ['王副', false], ['總', false]);
  expect(c.onText).toHaveBeenLastCalledWith('跟阿明說，給我報價單。王副總', false);
});

it('麥克風真正開始時通知一次', () => {
  const c = { ...cb(), onStart: vi.fn() };
  startSpeech(c);
  expect(c.onStart).not.toHaveBeenCalled();
  FakeRecognition.last.onstart?.();
  expect(c.onStart).toHaveBeenCalledTimes(1);
});
