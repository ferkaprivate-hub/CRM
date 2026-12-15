import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PaymentStopDto } from '@edu/contracts';
import { useI18n } from '@/i18n';
import { owesLine, stopDetail, stopLabel } from '@/lib/paymentStops';

const TONE = {
  stopped: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  extraTime: 'bg-amber-50 text-amber-700 ring-amber-600/20',
} as const;

/** Round on one line, a tidy box when a narrow column breaks it into two. */
const PILL = 'rounded-xl px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset';

/** "Stopped" or "Extra time until …" as a plain pill, where the words beside it already say why. */
export function PaymentStopPill({ stop }: { stop: Pick<PaymentStopDto, 'state' | 'since' | 'extraUntil' | 'extraByName'> }) {
  const { t } = useI18n();
  return <span className={`${PILL} inline-block ${TONE[stop.state]}`}>{stopLabel(t, stop)}</span>;
}

/** "Stopped" on a lesson's day, for a register row or a student's lesson. Nothing about money. */
export function StoppedPill() {
  const { t } = useI18n();
  return <span className={`${PILL} shrink-0 ${TONE.stopped}`}>{t.paymentStops.stopped}</span>;
}

const GAP = 8;

/**
 * A student's state in a group while a fee is unpaid, in place of "Active".
 *
 * The reason opens on hover, on keyboard focus and on a tap. Below 640 px there
 * is no room for it beside the tag and nothing to hover with, so it is always
 * written underneath. What is owed is there only when the server sent it.
 */
export function PaymentStopTag({ stop }: { stop: PaymentStopDto }) {
  const { t } = useI18n();
  const reasonId = useId();
  const tag = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const owes = owesLine(t, stop);
  const detail = stopDetail(t, stop);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    // A phone has no "mouse left": the next tap anywhere else closes it.
    const onPress = (e: PointerEvent) => !tag.current?.contains(e.target as Node) && close();
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPress);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPress);
    };
  }, [open]);

  return (
    <div>
      <button
        ref={tag}
        type="button"
        aria-describedby={reasonId}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
        className={`${PILL} text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${TONE[stop.state]}`}
      >
        {stopLabel(t, stop)}
      </button>
      <p id={reasonId} className="mt-1 text-xs text-slate-600 sm:hidden">
        {t.paymentStops.reason}
        {owes && <span className="block">{owes}</span>}
      </p>
      {open && tag.current && (
        <Tip anchor={tag.current}>
          <b className="block font-semibold">{t.paymentStops.reason}</b>
          {owes && <span className="block">{owes}</span>}
          {detail && <span className="block">{detail}</span>}
        </Tip>
      )}
    </div>
  );
}

/**
 * The reason beside the tag. Drawn over the page rather than inside the table,
 * which scrolls sideways on a tablet and would cut it off; it keeps inside the
 * window and follows the tag when the page scrolls.
 */
function Tip({ anchor, children }: { anchor: HTMLElement; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const place = () => {
      const el = box.current;
      if (!el) return;
      const at = anchor.getBoundingClientRect();
      const below = at.bottom + GAP;
      const top = below + el.offsetHeight > window.innerHeight - GAP ? at.top - GAP - el.offsetHeight : below;
      const left = Math.min(Math.max(at.right - el.offsetWidth, GAP), window.innerWidth - el.offsetWidth - GAP);
      el.style.top = `${top}px`;
      el.style.left = `${left}px`;
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [anchor]);

  return createPortal(
    <div
      ref={box}
      role="tooltip"
      className="pointer-events-none fixed z-40 hidden w-72 rounded-lg bg-slate-900 px-3 py-2.5 text-xs leading-relaxed text-slate-50 shadow-lg sm:block"
    >
      {children}
    </div>,
    document.body,
  );
}
