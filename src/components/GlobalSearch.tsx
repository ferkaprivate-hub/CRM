import { useState, useRef, useEffect } from 'react';
import { Search, Users, UserCog, BookOpen, UserCircle, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';

type EntityType = 'student' | 'teacher' | 'group' | 'staff';

interface SearchResult {
  id: string;
  type: EntityType;
  title: string;
  subtitle: string;
}

const typeConfig: Record<EntityType, { label: string; icon: typeof Users; color: string; bg: string }> = {
  student: { label: 'Student', icon: Users, color: 'text-sky-700', bg: 'bg-sky-100' },
  teacher: { label: 'Teacher', icon: UserCog, color: 'text-emerald-700', bg: 'bg-emerald-100' },
  group: { label: 'Group', icon: BookOpen, color: 'text-amber-700', bg: 'bg-amber-100' },
  staff: { label: 'Staff', icon: UserCircle, color: 'text-violet-700', bg: 'bg-violet-100' },
};

interface GlobalSearchProps {
  onNavigate: (type: EntityType, id: string) => void;
}

export function GlobalSearch({ onNavigate }: GlobalSearchProps) {
  const { organization } = useAuth();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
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

  useEffect(() => {
    if (!query.trim() || !organization?.id) {
      setResults([]);
      return;
    }

    const q = query.trim();
    setLoading(true);
    setActiveIndex(0);

    const run = async () => {
      const [students, teachers, courses, staff] = await Promise.all([
        supabase
          .from('students')
          .select('id, first_name, last_name, phone')
          .eq('organization_id', organization.id)
          .or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%,phone.ilike.%${q}%`)
          .limit(5),
        supabase
          .from('teachers')
          .select('id, first_name, last_name, subject')
          .eq('organization_id', organization.id)
          .or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%,subject.ilike.%${q}%`)
          .limit(5),
        supabase
          .from('courses')
          .select('id, name, level, subject')
          .eq('organization_id', organization.id)
          .or(`name.ilike.%${q}%,subject.ilike.%${q}%,level.ilike.%${q}%`)
          .limit(5),
        supabase
          .from('profiles')
          .select('id, full_name, position')
          .eq('organization_id', organization.id)
          .or(`full_name.ilike.%${q}%,position.ilike.%${q}%`)
          .limit(5),
      ]);

      const res: SearchResult[] = [
        ...(students.data || []).map((s) => ({
          id: s.id, type: 'student' as EntityType,
          title: `${s.first_name} ${s.last_name}`,
          subtitle: s.phone || 'Student',
        })),
        ...(teachers.data || []).map((t) => ({
          id: t.id, type: 'teacher' as EntityType,
          title: `${t.first_name} ${t.last_name}`,
          subtitle: t.subject || 'Teacher',
        })),
        ...(courses.data || []).map((c) => ({
          id: c.id, type: 'group' as EntityType,
          title: c.name,
          subtitle: [c.level, c.subject].filter(Boolean).join(' • ') || 'Group',
        })),
        ...(staff.data || []).map((p) => ({
          id: p.id, type: 'staff' as EntityType,
          title: p.full_name,
          subtitle: p.position || 'Staff',
        })),
      ];
      setResults(res);
      setLoading(false);
    };

    const timer = setTimeout(run, 250);
    return () => clearTimeout(timer);
  }, [query, organization?.id]);

  const handleSelect = (r: SearchResult) => {
    onNavigate(r.type, r.id);
    setOpen(false);
    setQuery('');
    setResults([]);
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
          placeholder="Search students, teachers, groups, staff..."
          className="w-full bg-transparent text-sm text-slate-900 placeholder-slate-400 focus:outline-none"
        />
        {query ? (
          <button onClick={() => { setQuery(''); setResults([]); }} className="flex-shrink-0 text-slate-400 hover:text-slate-600">
            <X size={14} />
          </button>
        ) : (
          <kbd className="hidden flex-shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-400 sm:inline">⌘K</kbd>
        )}
      </div>

      {open && (query.trim().length > 0) && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-96 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
          {loading ? (
            <div className="px-4 py-6 text-center text-sm text-slate-400">Searching...</div>
          ) : results.length === 0 ? (
            <div className="px-4 py-6 text-center text-sm text-slate-400">No results found</div>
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
