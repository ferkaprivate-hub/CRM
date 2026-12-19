import { useLayoutEffect, useRef, type RefObject } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui';
import { useI18n } from '@/i18n';
import { Rich } from '@/i18n/Rich';
import { formatNumber } from '@/lib/format';

/** The page sizes a list offers. */
const PER_PAGE = [10, 25, 50, 100];

/**
 * The foot of a paged list: how many rows a page has, which rows these are, and
 * Previous / Next while there is more than one page. The list's screen keeps the
 * page and the page size; this only shows them. Render it only under rows: not
 * while they load, nor under an empty state.
 *
 * Whatever is chosen here starts the list from its top, so `top` (the search row
 * above the list) is brought back into view. It needs a scroll margin as tall as
 * the sticky top bar.
 */
export function Pagination({
  page,
  perPage,
  total,
  onPage,
  onPerPage,
  top,
}: {
  /** The page shown, from 1. */
  page: number;
  perPage: number;
  /** Rows on every page together, after search and filters. */
  total: number;
  onPage: (page: number) => void;
  /** Goes back to page 1 as well: the caller sets both. */
  onPerPage: (perPage: number) => void;
  top: RefObject<HTMLElement>;
}) {
  const { t } = useI18n();
  const pages = Math.max(1, Math.ceil(total / perPage));
  const from = (page - 1) * perPage + 1;
  const to = Math.min(page * perPage, total);
  // `nearest` leaves the page where it is when the top is already in view.
  const toTop = () => top.current?.scrollIntoView({ block: 'nearest' });
  const go = (next: number) => {
    onPage(next);
    toTop();
  };
  // The button in use is switched off on the first and the last page, and the browser would send the
  // keyboard back to the top of the screen. The page number between the buttons takes the focus instead.
  const nav = useRef<HTMLElement>(null);
  const here = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const used = document.activeElement;
    if (used instanceof HTMLButtonElement && used.disabled && nav.current?.contains(used)) here.current?.focus({ preventScroll: true });
  }, [page, pages]);
  // A finger's size on a phone or tablet, the usual small controls from `lg` up.
  const touch = 'min-h-[2.75rem] lg:min-h-0';

  return (
    // From `lg` up the buttons are in the middle, as on the admin dashboard, out of the support chat button's corner.
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-500 sm:px-6 lg:grid lg:grid-cols-[1fr_auto_1fr]">
      <label className="flex items-center gap-2">
        {t.common.perPage}
        <select
          value={perPage}
          onChange={(e) => {
            onPerPage(Number(e.target.value));
            toTop();
          }}
          className={`${touch} rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500`}
        >
          {PER_PAGE.map((size) => (
            <option key={size} value={size}>{size}</option>
          ))}
        </select>
      </label>
      <p aria-live="polite" className="lg:order-last lg:col-start-3 lg:text-right">
        <Rich
          template={t.common.showing}
          values={{
            range: <span className="whitespace-nowrap font-medium text-slate-700">{from === to ? from : `${from}–${to}`}</span>,
            total: <span className="font-medium text-slate-700">{formatNumber(total)}</span>,
          }}
        />
      </p>
      {pages > 1 && (
        <nav ref={nav} aria-label={t.common.pages} className="flex w-full items-center justify-between gap-4 sm:w-auto">
          <Button type="button" variant="secondary" size="sm" className={touch} disabled={page <= 1} onClick={() => go(page - 1)}>
            <ChevronLeft size={16} /> {t.common.previous}
          </Button>
          <span ref={here} tabIndex={-1}>{t.common.pageOf(page, pages)}</span>
          <Button type="button" variant="secondary" size="sm" className={touch} disabled={page >= pages} onClick={() => go(page + 1)}>
            {t.common.next} <ChevronRight size={16} />
          </Button>
        </nav>
      )}
    </div>
  );
}
