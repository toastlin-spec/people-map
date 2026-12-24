import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Parsed, PersonRef, prepare } from '../domain/parse/parse';
import { useData } from './data';

export type Parse = (text: string, day?: string) => Parsed;
type Prepare = typeof prepare;

let loaded: Prepare | undefined;
/** 讀音資料較大，用到時才載入；失敗時是 null，下次再試。 */
const load = (): Promise<Prepare | null> => import('../domain/parse/parse').then((m) => (loaded = m.prepare), () => null);

/**
 * parse 在載入完成前是 null。存檔等不能漏掉的地方用 ready，它會等到載入完成。
 * extra 是還沒存檔的人，讓內容裡也認得他。
 */
export function useParser(extra?: PersonRef): { parse: Parse | null; ready(): Promise<Parse | null> } {
  const { alive, today } = useData();
  const [prepared, setPrepared] = useState<Prepare | null>(() => loaded ?? null);
  useEffect(() => {
    if (!loaded) void load().then((p) => setPrepared(() => p));
  }, []);
  const extraNames = extra?.names.join('\n');
  const refs = useMemo(() => {
    const list = alive.map((p) => ({ id: p.id, names: [p.name, p.alias].filter(Boolean) }));
    return extra ? [...list, extra] : list;
    // extra 每次都是新的物件，只看內容
  }, [alive, extra?.id, extraNames]);
  const build = useCallback((p: Prepare): Parse => {
    const run = p(refs);
    return (text, day = today) => run(text, day);
  }, [refs, today]);
  const parse = useMemo(() => prepared && build(prepared), [prepared, build]);
  return { parse, ready: async () => parse ?? (await load().then((p) => p && build(p))) };
}
