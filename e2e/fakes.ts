import type { Page } from '@playwright/test';

/** 假的語音辨識；start 為 false 時永遠不會開始。 */
export const fakeSpeech = (page: Page, start = true) =>
  page.addInitScript((starts) => {
    const w = window as never as Record<string, unknown>;
    w.SpeechRecognition = w.webkitSpeechRecognition = class {
      onstart?: () => void;
      onend?: () => void;
      constructor() { w.__speech = this; }
      start() {
        w.__starts = ((w.__starts as number) ?? 0) + 1;
        if (starts) setTimeout(() => this.onstart?.(), 0);
      }
      stop() { setTimeout(() => this.onend?.(), 0); }
      abort() {}
    };
  }, start);

/** 每個片段是 [文字, 是否確定]。 */
export const say = (page: Page, ...parts: [string, boolean][]) =>
  page.evaluate((all) => {
    (window as never as { __speech: { onresult(e: unknown): void } }).__speech.onresult({
      results: all.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal })),
    });
  }, parts);
