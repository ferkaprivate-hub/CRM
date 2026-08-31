import { useEffect } from 'react';
import { publicApi } from '@/api/resources';

/** A per-browser id, so repeat visits are not counted as new visitors. */
function getVisitorHash(): string {
  const stored = localStorage.getItem('visitorHash');
  if (stored) return stored;
  const hash = Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
  localStorage.setItem('visitorHash', hash);
  return hash;
}

export function usePageVisit(path: string) {
  useEffect(() => {
    // Analytics must never surface an error to the user.
    void publicApi.recordVisit(path, getVisitorHash()).catch(() => {});
  }, [path]);
}
