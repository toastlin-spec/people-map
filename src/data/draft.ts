import type { Handled } from '../domain/found';
import type { Id } from '../domain/types';
import { db } from './db';
import type { RecordInput } from './repo';

/** 讀音相同、還沒決定是誰的名字。 */
export interface Ask {
  candidates: Id[];
}
export interface Draft extends Handled {
  step: 'listen' | 'type' | 'review';
  text: string;
  input: RecordInput;
  asks: Ask[];
  /** 上次整理時認出的人；再整理一次才分得出哪些是使用者自己加的或移除的。 */
  seen?: Id[];
  savedAt: number;
}

/** 語音記錄用 '' 這一格；從某個人新增對話時，用他的 id，各自保留。 */
const key = (slot: Id) => (slot ? `draft-${slot}` : 'draft');
const drafts = new Map<string, Draft>();

/** 沒存完的人物表單；內容的格式由表單決定。 */
const forms = new Map<string, unknown>();
const formKey = (slot: string) => `form-${slot}`;

export async function loadDrafts(): Promise<void> {
  drafts.clear();
  forms.clear();
  for (const m of await db.meta.where('key').startsWith('form-').toArray()) forms.set(m.key, m.value);
  for (const m of await db.meta.where('key').startsWith('draft').toArray()) drafts.set(m.key, m.value as Draft);
}
export async function saveDraft(d: Draft, slot: Id = ''): Promise<void> {
  drafts.set(key(slot), d);
  await db.meta.put({ key: key(slot), value: d });
}
export async function clearDraft(slot: Id = ''): Promise<void> {
  drafts.delete(key(slot));
  await db.meta.delete(key(slot));
}
/** 不必等待資料庫；App 啟動時已先讀取。 */
export const currentDraft = (slot: Id = ''): Draft | null => drafts.get(key(slot)) ?? null;
export const hasDraft = (slot: Id = ''): boolean => drafts.has(key(slot));

export async function saveForm(slot: string, value: unknown): Promise<void> {
  forms.set(formKey(slot), value);
  await db.meta.put({ key: formKey(slot), value });
}
export async function clearForm(slot: string): Promise<void> {
  if (forms.delete(formKey(slot))) await db.meta.delete(formKey(slot));
}
export const currentForm = <T>(slot: string): T | undefined => forms.get(formKey(slot)) as T | undefined;
