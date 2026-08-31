import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi, type Me, type OrganizationSummary } from '@/api/auth';
import { ApiError } from '@/api/http';
import { qk } from '@/queries/keys';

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

  const { data, isLoading } = useQuery({
    queryKey: qk.me,
    queryFn: authApi.me,
    // A 401 here means "not signed in", which is an answer, not a failure to
    // retry. Retrying would delay the login screen for every signed-out visitor.
    retry: (_count, error) => !(error instanceof ApiError && error.isAuthError),
    staleTime: 5 * 60 * 1000,
  });

  const login = useCallback(
    async (phone: string, password: string) => {
      const result = await authApi.login(phone, password);
      client.setQueryData(qk.me, result.user);
      return result.user;
    },
    [client],
  );

  const signOut = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      // Clear regardless: if logout failed the cookies may still be gone, and
      // leaving one organization's data cached while another signs in would be
      // a cross-tenant leak in the client.
      client.clear();
    }
  }, [client]);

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
