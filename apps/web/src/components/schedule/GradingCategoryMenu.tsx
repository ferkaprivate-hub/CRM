import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import type { GradingCategoryDto } from '@edu/contracts';
import { Button } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useCan } from '@/lib/permissions';
import { FloatingMenu } from './FloatingMenu';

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

/** The categories left to pick, under the button. */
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

  return (
    <FloatingMenu anchor={anchor} role="menu" label={w.pick} width={290} align="end" onClose={onClose}>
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
    </FloatingMenu>
  );
}
