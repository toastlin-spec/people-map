import { pinyin } from 'pinyin-pro';

const cache = new Map<string, string>();

/** 國語常混淆的音視為相同：zh/ch/sh 與 z/c/s、ing/eng 與 in/en。 */
function sound(ch: string): string {
  let s = cache.get(ch);
  if (s === undefined) {
    s = /\p{Script=Han}/u.test(ch)
      ? pinyin(ch, { toneType: 'none' }).replace(/^([zcs])h/, '$1').replace(/([ie])ng$/, '$1n')
      : ch.normalize('NFKC').toLowerCase();
    cache.set(ch, s);
  }
  return s;
}

/** 每個 UTF-16 字元對應一個讀音，位置才對得上原文。 */
export const toTokens = (text: string): string[] => text.split('').map(sound);
