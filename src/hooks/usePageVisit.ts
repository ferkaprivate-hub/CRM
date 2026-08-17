import { useEffect } from 'react';
import { supabase } from '@/lib/supabase';

function getVisitorHash(): string {
  const stored = localStorage.getItem('visitor_hash');
  if (stored) return stored;
  const hash = Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
  localStorage.setItem('visitor_hash', hash);
  return hash;
}

export function usePageVisit(path: string) {
  useEffect(() => {
    supabase.from('page_visits').insert({
      path,
      visitor_hash: getVisitorHash(),
    }).then(() => {}, () => {});
  }, [path]);
}
