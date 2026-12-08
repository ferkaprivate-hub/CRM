import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi, type Me, type OrganizationSummary } from '@/api/auth';
import { ApiError, onSessionEnded } from '@/api/http';
import { qk } from '@/queries/keys';
import { applyTheme } from '@/lib/theme';
import { sessionEndedNote } from '@/lib/sessionEnded';

interface AuthContextValue {
  user: Me | null;
  organization: OrganizationSummary | null;
  /** The caller's organization id, or null for a platform admin. */
  organizationId: string | null;
  isPlatformAdmin: boolean;
  loading: boolean;
  login: (phone: string, password: string) => Promise<Me>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/**
 * Session state.
 *
 * There is no `session` object and no token anywhere in JavaScript: the access
 * and refresh tokens are httpOnly cookies the browser attaches on its own,
 * which is what makes them unreadable to any script on the page. "Am I signed
 * in?" is answered by whether `GET /auth/me` succeeds.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();

  const { data, isLoading } = useQuery<Me | null>({
    queryKey: qk.me,
    queryFn: authApi.me,
    // A 401 here means "not signed in", which is an answer, not a failure to
    // retry. Retrying would delay the login screen for every signed-out visitor.
    retry: (_count, error) => !(error instanceof ApiError && error.isAuthError),
    staleTime: 5 * 60 * 1000,
  });

  // Adopt the account's theme when a session resolves — on sign-in, or on a
  // fresh load. Never chosen (null) leaves whatever this browser shows.
  const accountTheme = data?.theme ?? null;
  useEffect(() => {
    if (accountTheme) applyTheme(accountTheme);
  }, [accountTheme]);

  const login = useCallback(
    async (phone: string, password: string) => {
      await authApi.login(phone, password);
      // The login response carries a slim principal — no organization, avatar
      // or language. The session query must hold the full `/auth/me`, or the
      // account's language (and the organization name) would only appear once
      // the query next went stale, minutes later.
      return client.fetchQuery({ queryKey: qk.me, queryFn: authApi.me, staleTime: 0 });
    },
    [client],
  );

  /** The session is over on screen: the guards send the person to sign-in. */
  const endSessionOnScreen = useCallback(() => {
    // Writing null is what ends the session *on screen*. `client.clear()`
    // alone was not enough: removing a query does not notify the components
    // already observing it, so this provider kept handing the router the
    // session it had resolved before, the route guard saw a signed-in user,
    // and nothing moved until the page was reloaded by hand. Setting the data
    // re-renders the guard, which redirects to /login on its own.
    client.setQueryData(qk.me, null);
    // Then drop everything else: leaving one organization's rows cached while
    // another signs in would be a cross-tenant leak in the client. The session
    // query itself is kept — it now holds "signed out".
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== qk.me[0] });
  }, [client]);

  const signOut = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      // Regardless of whether the request succeeded: the cookies may be gone either way.
      endSessionOnScreen();
    }
  }, [endSessionOnScreen]);

  // A session that ended under the person — renewal refused — takes them to
  // sign-in instead of leaving the page up for the next save to fail with a
  // 401. Only a session this tab had: an anonymous visitor's refused renewal
  // (a public page, the sign-in page) is no news and must not loop.
  useEffect(
    () =>
      onSessionEnded(() => {
        if (!client.getQueryData(qk.me)) return;
        sessionEndedNote.set();
        endSessionOnScreen();
      }),
    [client, endSessionOnScreen],
  );

  const refresh = useCallback(async () => {
    await client.invalidateQueries({ queryKey: qk.me });
  }, [client]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: data ?? null,
      organization: data?.organization ?? null,
      organizationId: data?.organizationId ?? null,
      isPlatformAdmin: data?.actorType === 'admin',
      loading: isLoading,
      login,
      signOut,
      refresh,
    }),
    [data, isLoading, login, signOut, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside an AuthProvider');
  return ctx;
}
