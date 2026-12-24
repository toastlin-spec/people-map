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
  /** 以前的對話已經找過待辦。 */
  oldTodosSeen: boolean;
  /** 已經提醒過回顧的那週，以週一的日期表示。 */
  weekSeen: string;
  /** 在 App 圖示顯示到期件數。 */
  badge: boolean;
}
export const prefs: Prefs = { speechFallback: false, speechWorked: false, linked: false, authRedirect: false, installSeen: false, oldTodosSeen: false, weekSeen: '', badge: false };
const KEYS = Object.keys(prefs) as (keyof Prefs)[];

/** 從這個時間起，寫對話時就會自動加入待辦；更早的對話要另外找。 */
export let todosSince = 0;

export async function loadPrefs(): Promise<void> {
  todosSince = ((await db.meta.get('todosSince'))?.value as number | undefined) ?? Date.now();
  await db.meta.put({ key: 'todosSince', value: todosSince });
  for (const key of KEYS) {
    const value = (await db.meta.get(key))?.value;
    if (typeof value === typeof prefs[key]) Object.assign(prefs, { [key]: value });
  }
}

export async function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): Promise<void> {
  prefs[key] = value;
  await db.meta.put({ key, value });
}
