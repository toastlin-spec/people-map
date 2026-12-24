import { takeRedirectToken } from './auth';

/** 從 Google 整頁跳轉回來的結果。載入時只取一次，並立刻從網址清掉權杖。 */
export let returned: { token?: string; error?: string; forCheck: boolean } | null = null;
// 裝置檢查以外的地方出發時，回來後接續同步
const forCheck = () => !location.hash || location.hash === '#check';
try {
  const token = takeRedirectToken();
  if (token) returned = { token, forCheck: forCheck() };
} catch (e) {
  returned = { error: e instanceof Error ? e.message : 'unknown', forCheck: forCheck() };
}
