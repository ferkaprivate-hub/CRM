import { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Login } from '@/pages/Login';
import { Register } from '@/pages/Register';
import { Setup } from '@/pages/Setup';
import { AdminDashboard } from '@/pages/AdminDashboard';
import { PrivateSchool } from '@/pages/PrivateSchool';
import { Layout, type PageKey, type SearchNavigation } from '@/components/Layout';
import { Dashboard } from '@/pages/Dashboard';
import { Students } from '@/pages/Students';
import { Teachers } from '@/pages/Teachers';
import { Staff } from '@/pages/Staff';
import { Courses } from '@/pages/Courses';
import { Payments } from '@/pages/Payments';
import { Expenses } from '@/pages/Expenses';
import { Debtors } from '@/pages/Debtors';
import { Settings } from '@/pages/Settings';
import { usePageVisit } from '@/hooks/usePageVisit';
import { Spinner } from '@/components/ui';

type AuthScreen = 'login' | 'register';

function AppContent() {
  const { session, profile, organization, isAdmin, loading, signOut } = useAuth();
  const [authScreen, setAuthScreen] = useState<AuthScreen>('login');
  const [page, setPage] = useState<PageKey>('dashboard');
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [studentDetailId, setStudentDetailId] = useState<string | null>(null);
  const [courseDetailId, setCourseDetailId] = useState<string | null>(null);

  usePageVisit(session ? 'app' : authScreen);

  useEffect(() => {
    if (loading || session) return;
    supabase.from('platform_admins').select('id', { count: 'exact', head: true }).then(({ count }) => {
      setNeedsSetup(count === 0);
    });
  }, [loading, session]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <Spinner />
      </div>
    );
  }

  // Not signed in: show setup, login, or register
  if (!session) {
    if (needsSetup && authScreen !== 'register') {
      return <Setup />;
    }
    if (authScreen === 'register') {
      return <Register onLogin={() => setAuthScreen('login')} />;
    }
    return <Login onRegister={() => setAuthScreen('register')} />;
  }

  // Platform admin: admin dashboard
  if (isAdmin) {
    return <AdminDashboard />;
  }

  // No profile yet (shouldn't happen for approved users, but handle gracefully)
  if (!profile || !organization) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <p className="text-sm text-slate-500">Your account is not linked to an organization yet.</p>
          <button
            onClick={async () => {
              setNeedsSetup(null);
              await signOut();
            }}
            className="mt-4 text-sm font-medium text-sky-600"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  // Private school: placeholder
  if (organization.type === 'private_school') {
    return <PrivateSchool />;
  }

  // Course center: full CRM
  const handleSearchNavigate = (nav: SearchNavigation) => {
    if (nav.type === 'student') {
      setStudentDetailId(nav.id);
      setPage('students');
    } else if (nav.type === 'teacher') {
      setPage('teachers');
    } else if (nav.type === 'group') {
      setCourseDetailId(nav.id);
      setPage('courses');
    } else if (nav.type === 'staff') {
      setPage('settings');
    }
  };

  return (
    <Layout current={page} onNavigate={setPage} onSearchNavigate={handleSearchNavigate}>
      {page === 'dashboard' && <Dashboard />}
      {page === 'students' && <Students initialDetailId={studentDetailId} onDetailConsumed={() => setStudentDetailId(null)} />}
      {page === 'teachers' && <Teachers />}
      {page === 'staff' && <Staff />}
      {page === 'courses' && <Courses initialDetailId={courseDetailId} onDetailConsumed={() => setCourseDetailId(null)} />}
      {page === 'payments' && <Payments />}
      {page === 'debtors' && <Debtors />}
      {page === 'expenses' && <Expenses />}
      {page === 'settings' && <Settings />}
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
