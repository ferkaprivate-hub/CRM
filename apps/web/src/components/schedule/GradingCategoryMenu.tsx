import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import type { GradingCategoryDto } from '@edu/contracts';
import { Button } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useCloseOnBack } from '@/lib/backStack';
import { useCan } from '@/lib/permissions';

const GAP = 6;
const EDGE = 8;
const WIDTH = 290;

/**
 * "+ Grading category": the categories not yet on this lesson. Only whoever
 * may open Settings gets the link to the tab they are made in.
 */
export function GradingCategoryMenu({
  categories,
  chosen,
  onPick,
  className,
}: {
  categories: GradingCategoryDto[];
  /** Ids already on the lesson. */
  chosen: string[];
  onPick: (category: GradingCategoryDto) => void;
  className?: string;
}) {
  const { t } = useI18n();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  return (
    <>
      <Button
        type="button"
        size="sm"
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        className={className}
      >
        <Plus size={15} className="shrink-0" /> {t.grading.window.add}
      </Button>
      {anchor && (
        <Menu
          anchor={anchor}
          none={categories.length === 0}
          left={categories.filter((c) => !chosen.includes(c.id))}
          onPick={(category) => {
            onPick(category);
            setAnchor(null);
            anchor.focus({ preventScroll: true });
          }}
          onClose={() => setAnchor(null)}
        />
      )}
    </>
  );
}

/**
 * Drawn over the page rather than inside the window, which scrolls and would
 * cut it off; it keeps inside the screen and follows its button.
 */
function Menu({
  anchor,
  none,
  left,
  onPick,
  onClose,
}: {
  anchor: HTMLElement;
  none: boolean;
  left: GradingCategoryDto[];
  onPick: (category: GradingCategoryDto) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const w = t.grading.window;
  const can = useCan();
  const box = useRef<HTMLDivElement>(null);
  const latestClose = useRef(onClose);
  latestClose.current = onClose;
  useCloseOnBack(true, onClose);

  useLayoutEffect(() => {
    const place = () => {
      const el = box.current;
      if (!el) return;
      const at = anchor.getBoundingClientRect();
      const width = Math.min(WIDTH, window.innerWidth - 2 * EDGE);
      const below = window.innerHeight - at.bottom - GAP - EDGE;
      const above = at.top - GAP - EDGE;
      const up = below < 240 && above > below;
      el.style.width = `${width}px`;
      el.style.left = `${Math.min(Math.max(at.right - width, EDGE), window.innerWidth - width - EDGE)}px`;
      el.style.maxHeight = `${Math.max(up ? above : below, 120)}px`;
      el.style.top = up ? 'auto' : `${at.bottom + GAP}px`;
      el.style.bottom = up ? `${window.innerHeight - at.top + GAP}px` : 'auto';
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [anchor]);

  useEffect(() => {
    const items = () => Array.from(box.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? []);
    (items()[0] ?? box.current)?.focus({ preventScroll: true });

    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!box.current?.contains(target) && !anchor.contains(target)) latestClose.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        e.preventDefault();
        latestClose.current();
        anchor.focus({ preventScroll: true });
        return;
      }
      const list = items();
      const at = list.indexOf(document.activeElement as HTMLElement);
      const steps: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 };
      const next = steps[e.key];
      if (next === undefined || list.length === 0) return;
      e.preventDefault();
      list[(next + list.length) % list.length]?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [anchor]);

  return createPortal(
    <div
      ref={box}
      role="menu"
      aria-label={w.pick}
      tabIndex={-1}
      className="fixed z-[55] flex flex-col overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl focus:outline-none"
    >
      <p aria-hidden className="shrink-0 px-2 pb-1 pt-1.5 text-xs font-medium text-slate-500">
        {w.pick}
      </p>
      {left.map((category) => (
        <button
          key={category.id}
          type="button"
          role="menuitem"
          onClick={() => onPick(category)}
          className="flex min-h-[44px] w-full shrink-0 items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-sm transition hover:bg-slate-50 focus:bg-slate-100 focus:outline-none"
        >
          <span className="min-w-0 font-medium text-slate-900 [overflow-wrap:anywhere]">{category.name}</span>
          <span className="shrink-0 text-slate-500">{t.grading.pointsOf(category.maxPoints)}</span>
        </button>
      ))}
      {left.length === 0 && <p className="shrink-0 px-2 py-3 text-sm text-slate-600">{none ? w.none : w.allChosen}</p>}
      {can('settings.view') && (
        <p className="mt-1 shrink-0 border-t border-slate-100 px-2 pb-1 pt-2 text-xs leading-relaxed text-slate-500">
          {w.madeIn.before}
          <Link
            to="/settings/gradingCategories"
            role="menuitem"
            className="rounded text-sky-700 underline focus:outline-none focus:ring-2 focus:ring-sky-500"
          >
            {t.settings.title} → {t.settings.tabs.gradingCategories}
          </Link>
          {w.madeIn.after}
        </p>
      )}
    </div>,
    document.body,
  );
}
