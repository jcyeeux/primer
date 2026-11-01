import { useSyncExternalStore } from 'react';

const subscribe = (fn: () => void) => {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
};
const read = () => window.location.hash.replace(/^#\/?/, '') || 'home';

/** Hash routes keep the app working from any static host and offline. */
export function useRoute(): string[] {
  const hash = useSyncExternalStore(subscribe, read);
  return hash.split('/').map(decodeURIComponent);
}

export function go(path: string) {
  window.location.hash = '/' + path;
}

export const href = (path: string) => '#/' + path;
