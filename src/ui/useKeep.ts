import { useCallback, useEffect, useRef } from 'react';

/**
 * 寫到一半離開或重新整理，內容都要在。value 改變後會呼叫 store，由它決定要存還是清掉。
 * 回傳的函式用在已經存檔或捨棄時，之後不再存。
 */
export function useKeep(value: unknown, store: () => void): () => void {
  const closed = useRef(false);
  const latest = useRef(store);
  latest.current = store;
  const storedAt = useRef(0);
  const run = useCallback(() => {
    if (closed.current) return;
    storedAt.current = performance.now();
    latest.current();
  }, []);
  useEffect(() => {
    // 最多每 0.3 秒寫一次，連續輸入時也不會拖到最後才存
    const timer = setTimeout(run, Math.max(0, storedAt.current + 300 - performance.now()));
    return () => clearTimeout(timer);
  }, [value, run]);
  useEffect(() => {
    document.addEventListener('visibilitychange', run);
    addEventListener('pagehide', run);
    return () => {
      document.removeEventListener('visibilitychange', run);
      removeEventListener('pagehide', run);
      run();
    };
  }, [run]);
  return useCallback(() => void (closed.current = true), []);
}
