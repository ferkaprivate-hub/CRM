import { Navigate, Outlet, createBrowserRouter } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { RequireDirector, RequirePermission } from '@/router/guards';
import { Permissions } from '@/pages/Permissions';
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
import { Contracts } from '@/pages/Contracts';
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

/** A role that opens no page at all. The director can fix it from Permissions. */
function NoAccess() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <p className="max-w-sm text-center text-sm text-slate-500">{t.permissions.noAccess}</p>
    </div>
  );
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
          // Private-school screens. Each opens to the role that names it; a
          // teacher's role usually names only My lessons, the journal and grades.
          {
            element: <RequireSchool />,
            children: [
              { path: '/school/home', element: <RequirePermission any={['myLessons.view']}><TeacherHome /></RequirePermission> },
              { path: '/school/my-schedule', element: <RequirePermission any={['myLessons.view']}><TeacherHome /></RequirePermission> },
              { path: '/school/grades', element: <RequirePermission any={['grades.view']}><SchoolGrades /></RequirePermission> },
              { path: '/school/journal', element: <RequirePermission any={['journal.view', 'myLessons.view']}><LessonJournal /></RequirePermission> },
              { path: '/school/lesson/:id', element: <RequirePermission any={['journal.view', 'myLessons.view']}><LessonSession /></RequirePermission> },
              { path: '/school/curriculum', element: <RequirePermission any={['curriculum.view']}><SchoolCurriculum /></RequirePermission> },
              { path: '/school/classes', element: <RequirePermission any={['classes.view']}><SchoolClasses /></RequirePermission> },
              { path: '/school/classes/:id', element: <RequirePermission any={['classes.view']}><SchoolClassDetail /></RequirePermission> },
              { path: '/school/schedule', element: <RequirePermission any={['schedule.view']}><SchoolSchedule /></RequirePermission> },
              { path: '/school/monitoring', element: <RequirePermission any={['monitoring.view']}><SchoolMonitoring /></RequirePermission> },
            ],
          },
          { path: '/dashboard', element: <RequirePermission any={['dashboard.view']}><Dashboard /></RequirePermission> },
          { path: '/students', element: <RequirePermission any={['students.view']}><Students /></RequirePermission> },
          // Detail views are real routes, so a student can be linked to.
          { path: '/students/:id', element: <RequirePermission any={['students.view']}><Students /></RequirePermission> },
          { path: '/teachers', element: <RequirePermission any={['teachers.view']}><Teachers /></RequirePermission> },
          { path: '/staff', element: <RequirePermission any={['staff.view']}><Staff /></RequirePermission> },
          { path: '/groups', element: <RequirePermission any={['groups.view']}><Courses /></RequirePermission> },
          { path: '/groups/:id', element: <RequirePermission any={['groups.view']}><Courses /></RequirePermission> },
          { path: '/cameras', element: <RequirePermission any={['cameras.view']}><Cameras /></RequirePermission> },
          { path: '/tasks', element: <RequirePermission any={['tasks.view']}><Tasks /></RequirePermission> },
          { path: '/contracts', element: <RequirePermission any={['contracts.view']}><Contracts /></RequirePermission> },
          { path: '/finance/payments', element: <RequirePermission any={['payments.view']}><Payments /></RequirePermission> },
          { path: '/finance/debtors', element: <RequirePermission any={['debtors.view']}><Debtors /></RequirePermission> },
          { path: '/finance/expenses', element: <RequirePermission any={['expenses.view']}><Expenses /></RequirePermission> },
          { path: '/settings', element: <RequirePermission any={['settings.view']}><Settings /></RequirePermission> },
          { path: '/settings/:tab', element: <RequirePermission any={['settings.view']}><Settings /></RequirePermission> },
          { path: '/permissions', element: <RequireDirector><Permissions /></RequireDirector> },
          { path: '/no-access', element: <NoAccess /> },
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
