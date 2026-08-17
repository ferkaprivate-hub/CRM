import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Profile, Organization } from '@/types/database';

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  organization: Organization | null;
  isAdmin: boolean;
  loading: boolean;
}

interface AuthContextValue extends AuthState {
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    session: null,
    profile: null,
    organization: null,
    isAdmin: false,
    loading: true,
  });

  const loadProfile = async (session: Session | null): Promise<AuthState> => {
    if (!session) {
      return { session: null, profile: null, organization: null, isAdmin: false, loading: false };
    }

    const userId = session.user.id;

    const [profileRes, adminRes] = await Promise.all([
      supabase.from('profiles').select('*, organization:organizations(*)').eq('id', userId).maybeSingle(),
      supabase.from('platform_admins').select('id').eq('id', userId).maybeSingle(),
    ]);

    const profile = profileRes.data as Profile | null;
    const isAdmin = adminRes.data !== null;

    return {
      session,
      profile,
      organization: profile?.organization ?? null,
      isAdmin,
      loading: false,
    };
  };

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      loadProfile(data.session).then(setState);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      loadProfile(session).then(setState);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
    setState({ session: null, profile: null, organization: null, isAdmin: false, loading: false });
  };

  const refresh = async () => {
    const { data } = await supabase.auth.getSession();
    setState(await loadProfile(data.session));
  };

  return (
    <AuthContext.Provider value={{ ...state, signOut, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
