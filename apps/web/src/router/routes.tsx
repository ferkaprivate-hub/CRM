import { Navigate, Outlet, createBrowserRouter } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { useAuth } from '@/lib/auth';
import { Spinner } from '@/components/ui';
import { AdminDashboard } from '@/pages/AdminDashboard';
import { Cameras } from '@/pages/Cameras';
import { Courses } from '@/pages/Courses';
import { Dashboard } from '@/pages/Dashboard';
import { Debtors } from '@/pages/Debtors';
import { Expenses } from '@/pages/Expenses';
import { Landing } from '@/pages/Landing';
import { LeadForm } from '@/pages/LeadForm';
import { Login } from '@/pages/Login';
import { Payments } from '@/pages/Payments';
import { PrivateSchool } from '@/pages/PrivateSchool';
import { Register } from '@/pages/Register';
import { Settings } from '@/pages/Settings';
import { Setup } from '@/pages/Setup';
import { Staff } from '@/pages/Staff';
import { Tasks } from '@/pages/Tasks';
import { Students } from '@/pages/Students';
import { Teachers } from '@/pages/Teachers';
import { useI18n } from '@/i18n';
import { SchoolClasses } from '@/pages/school/SchoolClasses';
import { SchoolClassDetail } from '@/pages/school/SchoolClassDetail';
import { SchoolCurriculum } from '@/pages/school/SchoolCurriculum';
import { SchoolGrades } from '@/pages/school/SchoolGrades';
import { SchoolSchedule } from '@/pages/school/SchoolSchedule';
import { TabelPrint } from '@/pages/school/TabelPrint';
import { TeacherHome } from '@/pages/school/TeacherHome';
import { LessonJournal } from '@/pages/school/LessonJournal';
import { LessonSession } from '@/pages/school/LessonSession';
import { SchoolMonitoring } from '@/pages/school/SchoolMonitoring';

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
/**
 * School screens are for private schools; a teacher account is narrower still.
 * The server refuses either way — this only keeps people out of dead pages.
 */
function RequireSchool() {
  const { user, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.organization?.type !== 'private_school') return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}

/** Teachers see their own three pages and nothing else. */
function RequireNotTeacher() {
  const { user, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (user?.role === 'teacher') return <Navigate to="/school/home" replace />;
  return <Outlet />;
}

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
        element: <RequireSchool />,
        children: [{ path: '/school/tabel/:id', element: <TabelPrint /> }],
      },
      {
        element: <CrmLayout />,
        children: [
          // Private-school screens. A teacher reaches only /school/home,
          // /school/grades and /school/my-schedule.
          {
            element: <RequireSchool />,
            children: [
              { path: '/school/home', element: <TeacherHome /> },
              { path: '/school/grades', element: <SchoolGrades /> },
              { path: '/school/my-schedule', element: <TeacherHome /> },
              // The journal and one open lesson are a teacher's daily work.
              { path: '/school/journal', element: <LessonJournal /> },
              { path: '/school/lesson/:id', element: <LessonSession /> },
              {
                element: <RequireNotTeacher />,
                children: [
                  { path: '/school/curriculum', element: <SchoolCurriculum /> },
                  { path: '/school/classes', element: <SchoolClasses /> },
                  { path: '/school/classes/:id', element: <SchoolClassDetail /> },
                  { path: '/school/schedule', element: <SchoolSchedule /> },
                  { path: '/school/monitoring', element: <SchoolMonitoring /> },
                ],
              },
            ],
          },
          {
            element: <RequireNotTeacher />,
            children: [
          { path: '/dashboard', element: <Dashboard /> },
          { path: '/students', element: <Students /> },
          // Detail views are real routes now, so a student can be linked to.
          { path: '/students/:id', element: <Students /> },
          { path: '/teachers', element: <Teachers /> },
          { path: '/staff', element: <Staff /> },
          { path: '/groups', element: <Courses /> },
          { path: '/groups/:id', element: <Courses /> },
          { path: '/cameras', element: <Cameras /> },
          { path: '/tasks', element: <Tasks /> },
          { path: '/finance/payments', element: <Payments /> },
          { path: '/finance/debtors', element: <Debtors /> },
          { path: '/finance/expenses', element: <Expenses /> },
          { path: '/settings', element: <Settings /> },
          { path: '/settings/:tab', element: <Settings /> },
            ],
          },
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
  // Where adverts land. Outside every guard: whoever follows the link is a
  // stranger, and a signed-in customer opening it should still see the form.
  { path: '/apply', element: <LeadForm /> },
  { path: '*', element: <Navigate to="/" replace /> },
]);
