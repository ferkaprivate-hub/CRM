import { useEffect, useState } from 'react';
import { Lock, ArrowRight } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, Input } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { sessionEndedNote } from '@/lib/sessionEnded';
import { ApiError } from '@/api/http';
import { useI18n } from '@/i18n';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { ThemeToggle } from '@/components/ThemeToggle';
import { BrandLogo } from '@/components/BrandLogo';

/**
 * Where to go once signed in: the page the person was sent here from, when
 * it is one of ours and belongs to their kind of account, else their home.
 * Only an in-app path is followed — never `//other.site` — so a crafted link
 * cannot bounce someone elsewhere.
 */
function afterSignIn(state: unknown, isAdmin: boolean): string {
  const from = (state as { from?: unknown } | null)?.from;
  const home = isAdmin ? '/admin' : '/dashboard';
  if (typeof from !== 'string' || !from.startsWith('/') || from.startsWith('//') || from.startsWith('/login')) return home;
  return from.startsWith('/admin') === isAdmin ? from : home;
}

export function Login() {
  const { login } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Read once on arrival, then forgotten, so it is said only for this visit.
  const [sessionEnded] = useState(sessionEndedNote.pending);
  useEffect(() => sessionEndedNote.clear(), []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      // The phone IS the username now — the server normalizes it, so the same
      // person typing 901234567 or +998 90 123 45 67 lands on one identity.
      const user = await login(loginId.trim(), password);
      navigate(afterSignIn(location.state, user.actorType === 'admin'), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.login.failed);
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-sky-50 to-slate-100 px-4">
      <div className="absolute right-4 top-4">
        <div className="flex items-center gap-1">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </div>
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <BrandLogo className="mx-auto mb-4 block h-16 w-16" />
          <h1 className="text-2xl font-bold text-slate-900">{t.login.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{t.login.subtitle}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <form onSubmit={handleSubmit} className="space-y-5">
            {sessionEnded && (
              <div data-session-ended role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
                {t.login.sessionEnded}
              </div>
            )}
            <Input
              label={t.login.phone}
              type="text"
              value={loginId}
              onChange={(e) => setLoginId(e.target.value)}
              placeholder="+998 90 123 45 67"
              required
            />
            <Input
              label={t.login.password}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
            />
            {error && (
              <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</div>
            )}
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? t.login.submitting : t.login.submit}
              {!loading && <ArrowRight size={18} />}
            </Button>
          </form>

          <div className="mt-6 border-t border-slate-100 pt-6">
            <p className="text-center text-sm text-slate-500">
              {t.login.noAccount}{' '}
              <Link to="/register" className="font-medium text-sky-600 hover:text-sky-700">
                {t.login.register}
              </Link>
            </p>
          </div>
        </div>

        <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-slate-400">
          <Lock size={12} />
          {t.login.secure}
        </p>
      </div>
    </div>
  );
}
