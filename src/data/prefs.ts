import { db } from './db';

/** 只屬於這台裝置的小設定，不同步。 */
interface Prefs {
  /** 這台裝置的語音辨識不能用，直接使用鍵盤。 */
  speechFallback: boolean;
  /** 語音辨識曾經成功開始。 */
  speechWorked: boolean;
  /** 已經連結過 Google。 */
  linked: boolean;
  /** 授權用整頁跳轉，不用彈出視窗。 */
  authRedirect: boolean;
  /** 看過「加到主畫面」的說明。 */
  installSeen: boolean;
}
export const prefs: Prefs = { speechFallback: false, speechWorked: false, linked: false, authRedirect: false, installSeen: false };
const KEYS = Object.keys(prefs) as (keyof Prefs)[];

export async function loadPrefs(): Promise<void> {
  for (const key of KEYS) prefs[key] = (await db.meta.get(key))?.value === true;
}

export async function setPref(key: keyof Prefs, value: boolean): Promise<void> {
  prefs[key] = value;
  await db.meta.put({ key, value });
}
