import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addMonths } from '@edu/core';
import { formatMonth, formatMonthShortName } from '@/lib/format';
import { useI18n } from '@/i18n';

const keyOf = (year: number, month: number) => `${year}-${String(month + 1).padStart(2, '0')}`;

/**
 * A month switcher: ‹ › step one month, and the month itself opens a year of
 * months to jump straight to any of them. A month applies as soon as it is
 * clicked; "this month" comes back in one click.
 *
 * Built by hand rather than `<input type="month">`: that one speaks the
 * operating system's language, not the page's, Chrome has no Uzbek month names
 * to give it, and Firefox on the desktop does not have it at all.
 */
export function MonthPicker({
  value,
  onChange,
  current,
  previousLabel,
  nextLabel,
  min,
  max,
  inCorner = false,
}: {
  /** The month shown, `YYYY-MM`. */
  value: string;
  onChange: (monthKey: string) => void;
  /** This month, for the "this month" button and its marker in the grid. */
  current: string;
  previousLabel: string;
  nextLabel: string;
  /** The earliest month that may be chosen, `YYYY-MM`; none when omitted. */
  min?: string;
  /** The latest month that may be chosen, `YYYY-MM`; none when omitted. */
  max?: string;
  /**
   * At the right end of a card's title: narrower on a phone, so the title fits
   * beside it, and the year opens from its right edge, so the screen never cuts it.
   */
  inCorner?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number(value.slice(0, 4)));
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    // pointerdown covers a tap as well as a click.
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const toggle = () => {
    if (!open) setYear(Number(value.slice(0, 4)));
    setOpen((o) => !o);
  };

  const pick = (monthKey: string) => {
    onChange(monthKey);
    setOpen(false);
    trigger.current?.focus();
  };

  const arrow = 'p-2 text-slate-500 transition hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40';
  const allowed = (key: string) => (!min || key >= min) && (!max || key <= max);
  const atMin = Boolean(min) && value.slice(0, 7) <= min!;
  const atMax = Boolean(max) && value.slice(0, 7) >= max!;
  const yearArrow = 'rounded-md p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900';

  return (
    <div ref={root} className="relative shrink-0">
      <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white">
        <button type="button" onClick={() => onChange(addMonths(value, -1))} disabled={atMin} className={arrow} aria-label={previousLabel}>
          <ChevronLeft size={18} />
        </button>
        <button
          ref={trigger}
          type="button"
          onClick={toggle}
          aria-haspopup="dialog"
          aria-expanded={open}
          title={t.monthPicker.choose}
          className={`rounded-md py-1 text-center text-sm font-medium text-slate-900 transition hover:bg-slate-100 ${
            inCorner ? 'min-w-[7rem] whitespace-nowrap px-1 sm:min-w-[9rem] sm:px-2' : 'min-w-[9rem] px-2'
          }`}
        >
          {formatMonth(value)}
        </button>
        <button type="button" onClick={() => onChange(addMonths(value, 1))} disabled={atMax} className={arrow} aria-label={nextLabel}>
          <ChevronRight size={18} />
        </button>
      </div>

      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label={t.monthPicker.choose}
          className={`absolute top-full z-30 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-lg ${
            inCorner ? 'right-0' : 'left-1/2 -translate-x-1/2'
          }`}
        >
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => setYear((y) => y - 1)} className={yearArrow} aria-label={t.monthPicker.previousYear}>
              <ChevronLeft size={16} />
            </button>
            <span className="text-sm font-semibold text-slate-900">{year}</span>
            <button type="button" onClick={() => setYear((y) => y + 1)} className={yearArrow} aria-label={t.monthPicker.nextYear}>
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {Array.from({ length: 12 }, (_, month) => {
              const key = keyOf(year, month);
              const selected = key === value.slice(0, 7);
              const now = key === current;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => pick(key)}
                  disabled={!allowed(key)}
                  aria-pressed={selected}
                  aria-label={formatMonth(key)}
                  className={`rounded-lg border py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-30 ${
                    selected
                      ? 'border-sky-600 bg-sky-600 text-white'
                      : now
                        ? 'border-sky-300 text-sky-700 hover:bg-sky-50'
                        : 'border-transparent text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {formatMonthShortName(month)}
                </button>
              );
            })}
          </div>

          <div className="mt-3 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => pick(current)}
              disabled={!allowed(current)}
              className="w-full rounded-lg py-1.5 text-sm font-medium text-sky-700 transition hover:bg-sky-50"
            >
              {t.monthPicker.thisMonth}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
