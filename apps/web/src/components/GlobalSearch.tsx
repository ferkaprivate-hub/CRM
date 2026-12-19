import { useState, useRef, useEffect } from 'react';
import { Search, Users, UserCog, BookOpen, UserCircle, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useSearch } from '@/queries/hooks';
import { useI18n } from '@/i18n';

type EntityType = 'student' | 'teacher' | 'group' | 'staff';

interface SearchResult {
  id: string;
  type: EntityType;
  title: string;
  subtitle: string;
}

const typeConfig: Record<EntityType, { icon: typeof Users; color: string; bg: string }> = {
  student: { icon: Users, color: 'text-sky-700', bg: 'bg-sky-100' },
  teacher: { icon: UserCog, color: 'text-emerald-700', bg: 'bg-emerald-100' },
  group: { icon: BookOpen, color: 'text-amber-700', bg: 'bg-amber-100' },
  staff: { icon: UserCircle, color: 'text-violet-700', bg: 'bg-violet-100' },
};

/** Where each kind of hit lives, now that detail views are real routes. */
const routeFor: Record<EntityType, (id: string) => string> = {
  student: (id) => `/students/${id}`,
  teacher: () => '/teachers',
  group: (id) => `/groups/${id}`,
  staff: () => '/staff',
};

/** `onPick` runs after a result is opened: the phone menu closes itself with it. */
export function GlobalSearch({ onPick }: { onPick?: () => void } = {}) {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
      if (e.key === 'Escape') {
        setOpen(false);
        setQuery('');
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // One endpoint instead of four parallel queries, and the term is a bound
  // parameter rather than interpolated into filter syntax. Debouncing happens
  // inside the hook, on the query key, so results are cached per settled term.
  const { data, isFetching: loading } = useSearch(query);

  const results: SearchResult[] = (data ?? []).map((hit) => ({
    id: hit.id,
    type: hit.kind as EntityType,
    title: hit.title,
    subtitle: hit.subtitle ?? t.search.kinds[hit.kind as EntityType],
  }));

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleSelect = (r: SearchResult) => {
    navigate(routeFor[r.type](r.id));
    setOpen(false);
    setQuery('');
    onPick?.();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault();
      handleSelect(results[activeIndex]);
    }
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <div className={`flex w-full items-center gap-2 rounded-lg border bg-white px-3 py-2 transition ${open ? 'border-sky-400 ring-2 ring-sky-100' : 'border-slate-200'}`}>
        <Search size={16} className="flex-shrink-0 text-slate-400" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={t.search.placeholder}
          className="w-full bg-transparent text-sm text-slate-900 placeholder-slate-400 focus:outline-none"
        />
        {query ? (
          <button onClick={() => { setQuery(''); }} className="flex-shrink-0 text-slate-400 hover:text-slate-600">
            <X size={14} />
          </button>
        ) : (
          <kbd className="hidden flex-shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-400 sm:inline">⌘K</kbd>
        )}
      </div>

      {open && (query.trim().length > 0) && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-96 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
          {loading ? (
            <div className="px-4 py-6 text-center text-sm text-slate-400">{t.search.searching}</div>
          ) : results.length === 0 ? (
            <div className="px-4 py-6 text-center text-sm text-slate-400">{t.search.noResults}</div>
          ) : (
            <div className="py-1">
              {results.map((r, idx) => {
                const cfg = typeConfig[r.type];
                const Icon = cfg.icon;
                return (
                  <button
                    key={`${r.type}-${r.id}`}
                    onClick={() => handleSelect(r)}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition ${idx === activeIndex ? 'bg-slate-50' : ''}`}
                  >
                    <div className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg ${cfg.bg}`}>
                      <Icon size={16} className={cfg.color} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">{r.title}</p>
                      <p className="truncate text-xs text-slate-500">{r.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
