import { Moon } from 'lucide-react';
import { useI18n } from '@/i18n';

/**
 * The light/dark switch — a placeholder for now.
 *
 * It is in the header so the layout is final, but it deliberately does
 * nothing yet: dark mode is a later piece of work. The tooltip says so, so a
 * click that changes nothing does not read as a bug.
 */
export function ThemeToggle() {
  const { t } = useI18n();
  return (
    <button
      type="button"
      aria-label={t.common.theme}
      title={t.common.themeSoon}
      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
    >
      <Moon size={18} />
    </button>
  );
}
