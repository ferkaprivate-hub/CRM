import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useCloseOnBack } from '@/lib/backStack';

const GAP = 6;
const EDGE = 8;

/**
 * What a button in the attendance window opens: a menu of things to do, or a
 * list to choose one from. Its items are the elements with `role="menuitem"` or
 * `role="option"`, and the selected one is focused first.
 *
 * Drawn over the page rather than inside the window, which scrolls and would
 * cut it off; it keeps inside the screen and follows its button.
 */
export function FloatingMenu({
  anchor,
  role,
  label,
  width,
  align,
  onClose,
  children,
}: {
  anchor: HTMLElement;
  role: 'menu' | 'listbox';
  label: string;
  /** In pixels. A menu is never narrower than its button when it starts with it. */
  width: number;
  /** Which edge of the button it lines up with. */
  align: 'start' | 'end';
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const latestClose = useRef(onClose);
  latestClose.current = onClose;
  useCloseOnBack(true, onClose);

  useLayoutEffect(() => {
    const place = () => {
      const el = box.current;
      if (!el) return;
      const at = anchor.getBoundingClientRect();
      const wide = Math.min(align === 'start' ? Math.max(width, at.width) : width, window.innerWidth - 2 * EDGE);
      const left = align === 'start' ? at.left : at.right - wide;
      const below = window.innerHeight - at.bottom - GAP - EDGE;
      const above = at.top - GAP - EDGE;
      const up = below < 240 && above > below;
      el.style.width = `${wide}px`;
      el.style.left = `${Math.min(Math.max(left, EDGE), window.innerWidth - wide - EDGE)}px`;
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
  }, [anchor, width, align]);

  useEffect(() => {
    const items = () => Array.from(box.current?.querySelectorAll<HTMLElement>('[role=menuitem], [role=option]') ?? []);
    const selected = box.current?.querySelector<HTMLElement>('[aria-selected=true]');
    selected?.scrollIntoView({ block: 'nearest' });
    (selected ?? items()[0] ?? box.current)?.focus({ preventScroll: true });

    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!box.current?.contains(target) && !anchor.contains(target)) latestClose.current();
    };
    const onKey = (e: KeyboardEvent) => {
      // An arrow that opened this on its button is still on its way up here.
      if (e.defaultPrevented) return;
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
      role={role}
      aria-label={label}
      tabIndex={-1}
      className="fixed z-[55] flex flex-col overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl focus:outline-none"
    >
      {children}
    </div>,
    document.body,
  );
}
