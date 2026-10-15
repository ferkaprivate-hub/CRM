import { Moon, Sun } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { authApi, type Me } from '@/api/auth';
import { useAuth } from '@/lib/auth';
import { applyTheme, useTheme } from '@/lib/theme';
import { qk } from '@/queries/keys';
import { useI18n } from '@/i18n';

/**
 * The light/dark switch.
 *
 * Switches at once and remembers the choice in this browser; when signed in it
 * is also saved on the account, the same way the language is, so it follows
 * the person to another device. A failed save leaves the screen as chosen —
 * the next save, or the next sign-in from here, catches it up.
 */
export function ThemeToggle({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const client = useQueryClient();
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  const label = next === 'dark' ? t.common.themeToDark : t.common.themeToLight;

  const toggle = () => {
    applyTheme(next);
    if (!user) return;
    // Keep the session in step, or the account's old choice would be put back
    // the next time the session query settles.
    client.setQueryData<Me | null>(qk.me, (me) => (me ? { ...me, theme: next } : me));
    authApi.updateMe({ theme: next }).catch(() => undefined);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      aria-pressed={theme === 'dark'}
      className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
        tone === 'dark' ? 'text-slate-300 hover:bg-white/10 hover:text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700'
      }`}
    >
      {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
