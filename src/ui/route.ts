import { useSyncExternalStore } from 'react';

const NAMES = ['map', 'search', 'record', 'new-person', 'tasks', 'week', 'settings', 'check'] as const;
export type Route = { name: (typeof NAMES)[number]; id?: string } | { name: 'person' | 'edit' | 'talk'; id: string };

export function parseRoute(hash: string): Route {
  const h = decodeURIComponent(hash.replace(/^#/, ''));
  const withId = /^(person|edit|record|talk)-(.+)$/.exec(h);
  if (withId) return { name: withId[1], id: withId[2] } as Route;
  return { name: NAMES.find((n) => n === h) ?? 'map' };
}

const subscribe = (f: () => void) => {
  addEventListener('hashchange', f);
  return () => removeEventListener('hashchange', f);
};
export const useRoute = (): Route => parseRoute(useSyncExternalStore(subscribe, () => location.hash));

/** replace：不留下上一頁，例如儲存表單之後。 */
export function go(hash: string, replace = false): void {
  if (!replace) {
    location.hash = hash;
    return;
  }
  history.replaceState(null, '', hash);
  dispatchEvent(new HashChangeEvent('hashchange'));
}
