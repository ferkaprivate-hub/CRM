import { Navigate, Outlet, createBrowserRouter } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { useAuth } from '@/lib/auth';
import { Spinner } from '@/components/ui';
import { AdminDashboard } from '@/pages/AdminDashboard';
import { Courses } from '@/pages/Courses';
import { Dashboard } from '@/pages/Dashboard';
import { Debtors } from '@/pages/Debtors';
import { Expenses } from '@/pages/Expenses';
import { Landing } from '@/pages/Landing';
import { Login } from '@/pages/Login';
import { Payments } from '@/pages/Payments';
import { PrivateSchool } from '@/pages/PrivateSchool';
import { Register } from '@/pages/Register';
import { Settings } from '@/pages/Settings';
import { Setup } from '@/pages/Setup';
import { Staff } from '@/pages/Staff';
import { Students } from '@/pages/Students';
import { Teachers } from '@/pages/Teachers';
import { useI18n } from '@/i18n';

function FullPageSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50">
      <Spinner />
    </div>
  );
}

/**
 * Gate for the signed-in area.
 *
 * Renders a spinner while the session is still being resolved rather than
 * redirecting: bouncing to /login on first paint and back again is what makes a
 * refresh flicker through the sign-in screen.
 */
function RequireAuth() {
  const { user, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function RequirePlatformAdmin() {
  const { user, loading, isPlatformAdmin } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (!isPlatformAdmin) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}

/** Signed-out only, so a signed-in user never lands back on the login form. */
function RequireAnonymous() {
  const { user, loading, isPlatformAdmin } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (user) return <Navigate to={isPlatformAdmin ? '/admin' : '/dashboard'} replace />;
  return <Outlet />;
}

/** The CRM shell: sidebar plus whichever route is active. */
function CrmLayout() {
  const { user, isPlatformAdmin } = useAuth();
  if (isPlatformAdmin) return <Navigate to="/admin" replace />;
  if (user && !user.organizationId) {
    return <Navigate to="/no-organization" replace />;
  }
  return (
    <Layout>
      <Outlet />
    </Layout>
  );
}

function NoOrganization() {
  const { signOut } = useAuth();
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50">
      <div className="text-center">
        <p className="text-sm text-slate-500">
          {t.noOrganization.body}
        </p>
        <button onClick={() => void signOut()} className="mt-4 text-sm font-medium text-sky-600">
          {t.noOrganization.signOut}
        </button>
      </div>
    </div>
  );
}

export const router = createBrowserRouter([
  {
    element: <RequireAnonymous />,
    children: [
      { path: '/login', element: <Login /> },
      { path: '/register', element: <Register /> },
      { path: '/setup', element: <Setup /> },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      { path: '/no-organization', element: <NoOrganization /> },
      { path: '/school', element: <PrivateSchool /> },
      {
        element: <CrmLayout />,
        children: [
          { path: '/dashboard', element: <Dashboard /> },
          { path: '/students', element: <Students /> },
          // Detail views are real routes now, so a student can be linked to.
          { path: '/students/:id', element: <Students /> },
          { path: '/teachers', element: <Teachers /> },
          { path: '/staff', element: <Staff /> },
          { path: '/groups', element: <Courses /> },
          { path: '/groups/:id', element: <Courses /> },
          { path: '/finance/payments', element: <Payments /> },
          { path: '/finance/debtors', element: <Debtors /> },
          { path: '/finance/expenses', element: <Expenses /> },
          { path: '/settings', element: <Settings /> },
          { path: '/settings/:tab', element: <Settings /> },
        ],
      },
    ],
  },
  {
    element: <RequirePlatformAdmin />,
    children: [{ path: '/admin', element: <AdminDashboard /> }],
  },
  // The public front page. Deliberately outside every guard, so a signed-in
  // customer can still reach it; the header swaps sign-in for a link into the app.
  { path: '/', element: <Landing /> },
  { path: '*', element: <Navigate to="/" replace /> },
]);
