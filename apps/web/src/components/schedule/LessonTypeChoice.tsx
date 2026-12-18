import { useId, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import type { CentreLessonTypeDto } from '@edu/contracts';
import { useI18n } from '@/i18n';
import { centreLessonTypeLabel } from '@/lib/lessonTypes';
import { FloatingMenu } from './FloatingMenu';

/**
 * Which type of lesson this is, above the register. One button and its list,
 * for two types or for ten; a long name wraps in both.
 */
export function LessonTypeChoice({
  value,
  options,
  onPick,
}: {
  value: CentreLessonTypeDto;
  options: CentreLessonTypeDto[];
  onPick: (type: CentreLessonTypeDto) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const label = (type: CentreLessonTypeDto) => {
    const name = centreLessonTypeLabel(t, type);
    return type.deleted ? t.lessonTypes.deleted(name) : name;
  };

  return (
    <div className="mb-3 flex items-center gap-3">
      <span id={`${id}-label`} className="shrink-0 text-sm font-medium text-slate-700">
        {t.lessonTypes.one}
      </span>
      <button
        id={`${id}-value`}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={anchor !== null}
        aria-labelledby={`${id}-label ${id}-value`}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        onKeyDown={(e) => {
          if (anchor || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
          e.preventDefault();
          setAnchor(e.currentTarget);
        }}
        className="flex min-h-[2.5rem] min-w-0 items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-left text-sm font-medium text-slate-900 transition hover:bg-slate-50 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 max-sm:min-h-[44px] max-sm:flex-1 sm:min-w-[14rem] sm:max-w-md"
      >
        <span className="min-w-0 [overflow-wrap:anywhere]">{label(value)}</span>
        <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform ${anchor ? 'rotate-180' : ''}`} />
      </button>
      {anchor && (
        <FloatingMenu anchor={anchor} role="listbox" label={t.lessonTypes.one} width={224} align="start" onClose={() => setAnchor(null)}>
          {options.map((type) => (
            <button
              key={type.id}
              type="button"
              role="option"
              aria-selected={type.id === value.id}
              onClick={() => {
                onPick(type);
                setAnchor(null);
                anchor.focus({ preventScroll: true });
              }}
              className={`flex min-h-[44px] w-full shrink-0 items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-sm font-medium transition hover:bg-slate-50 focus:bg-slate-100 focus:outline-none ${
                type.id === value.id ? 'text-sky-700' : 'text-slate-900'
              }`}
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">{label(type)}</span>
              {type.id === value.id && <Check size={16} className="shrink-0 text-sky-600" />}
            </button>
          ))}
        </FloatingMenu>
      )}
    </div>
  );
}
