import type { Id } from '../domain/types';
import { db } from './db';
import type { RecordInput } from './repo';

/** 讀音相同、還沒決定是誰的名字。 */
export interface Ask {
  candidates: Id[];
  /** 選好後，也填入還沒有對象的交辦。 */
  forTask: boolean;
}
export interface Draft {
  step: 'listen' | 'type' | 'review';
  text: string;
  input: RecordInput;
  asks: Ask[];
  savedAt: number;
}

const KEY = 'draft';
let current: Draft | null = null;

export async function loadDraft(): Promise<Draft | null> {
  current = ((await db.meta.get(KEY))?.value as Draft | undefined) ?? null;
  return current;
}
export async function saveDraft(d: Draft): Promise<void> {
  current = d;
  await db.meta.put({ key: KEY, value: d });
}
export async function clearDraft(): Promise<void> {
  current = null;
  await db.meta.delete(KEY);
}
/** 不必等待資料庫；App 啟動時已先讀取。 */
export const currentDraft = (): Draft | null => current;
export const hasDraft = (): boolean => current !== null;
