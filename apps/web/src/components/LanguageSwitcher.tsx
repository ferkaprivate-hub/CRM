import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { useI18n } from '@/i18n';
import { LANGUAGE_OPTIONS } from '@/i18n/language';

/**
 * The UZ / RU / EN picker in every header. Signed in, the choice is saved to
 * the account; signed out, it is remembered by this browser only. `above`
 * opens the list upwards from the left, for the foot of the phone menu.
 */
export function LanguageSwitcher({ tone = 'light', placement = 'below' }: { tone?: 'light' | 'dark'; placement?: 'below' | 'above' }) {
  const { lang, setLanguage, t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const current = LANGUAGE_OPTIONS.find((o) => o.code === lang) ?? LANGUAGE_OPTIONS[0];
  const buttonTone =
    tone === 'dark'
      ? 'text-slate-300 hover:bg-white/10 hover:text-white'
      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900';

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t.common.language}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={t.common.language}
        className={`flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium transition ${buttonTone}`}
      >
        <Globe size={16} />
        <span>{current.short}</span>
        <ChevronDown size={14} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div
          role="listbox"
          className={`absolute z-50 w-44 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-xl ${placement === 'above' ? 'bottom-full left-0 mb-1' : 'right-0 top-full mt-1'}`}
        >
          {LANGUAGE_OPTIONS.map((option) => (
            <button
              key={option.code}
              type="button"
              role="option"
              aria-selected={option.code === lang}
              onClick={() => {
                setLanguage(option.code);
                setOpen(false);
              }}
              className="flex w-full items-center justify-between px-3 py-2 text-sm text-slate-700 transition hover:bg-slate-50"
            >
              <span>{option.label}</span>
              {option.code === lang && <Check size={14} className="text-sky-600" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
