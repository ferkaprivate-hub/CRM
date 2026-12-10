import { Suspense } from 'react';
import { Navigate, Outlet, createBrowserRouter, useLocation } from 'react-router-dom';
import { RequireDirector, RequirePermission } from '@/router/guards';
import { useAuth } from '@/lib/auth';
import { firstAllowedPath } from '@/lib/permissions';
import { Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';
import { MarketingPage } from '@/pages/MarketingPage';
import { MARKETING_ROUTES } from '@/seo/site';
import { lazyPage } from '@/router/lazyPage';
import { TelegramBridge } from '@/components/TelegramBridge';

// Every screen but the public pages is fetched the first time it is opened
// (lazyPage), so the front page does not download the whole app first.
const Layout = lazyPage(() => import('@/components/Layout').then((m) => m.Layout));
const Permissions = lazyPage(() => import('@/pages/Permissions').then((m) => m.Permissions));
const AdminDashboard = lazyPage(() => import('@/pages/AdminDashboard').then((m) => m.AdminDashboard));
const Cameras = lazyPage(() => import('@/pages/Cameras').then((m) => m.Cameras));
const Courses = lazyPage(() => import('@/pages/Courses').then((m) => m.Courses));
const Dashboard = lazyPage(() => import('@/pages/Dashboard').then((m) => m.Dashboard));
const Debtors = lazyPage(() => import('@/pages/Debtors').then((m) => m.Debtors));
const Expenses = lazyPage(() => import('@/pages/Expenses').then((m) => m.Expenses));
const LeadForm = lazyPage(() => import('@/pages/LeadForm').then((m) => m.LeadForm));
const MyLessons = lazyPage(() => import('@/pages/MyLessons').then((m) => m.MyLessons));
const Login = lazyPage(() => import('@/pages/Login').then((m) => m.Login));
const Payments = lazyPage(() => import('@/pages/Payments').then((m) => m.Payments));
const PrivateSchool = lazyPage(() => import('@/pages/PrivateSchool').then((m) => m.PrivateSchool));
const Register = lazyPage(() => import('@/pages/Register').then((m) => m.Register));
const Salaries = lazyPage(() => import('@/pages/Salaries').then((m) => m.Salaries));
const Settings = lazyPage(() => import('@/pages/Settings').then((m) => m.Settings));
const Setup = lazyPage(() => import('@/pages/Setup').then((m) => m.Setup));
const Staff = lazyPage(() => import('@/pages/Staff').then((m) => m.Staff));
const Tasks = lazyPage(() => import('@/pages/Tasks').then((m) => m.Tasks));
const Contracts = lazyPage(() => import('@/pages/Contracts').then((m) => m.Contracts));
const Students = lazyPage(() => import('@/pages/Students').then((m) => m.Students));
const Teachers = lazyPage(() => import('@/pages/Teachers').then((m) => m.Teachers));
const SchoolClasses = lazyPage(() => import('@/pages/school/SchoolClasses').then((m) => m.SchoolClasses));
const SchoolClassDetail = lazyPage(() => import('@/pages/school/SchoolClassDetail').then((m) => m.SchoolClassDetail));
const SchoolCurriculum = lazyPage(() => import('@/pages/school/SchoolCurriculum').then((m) => m.SchoolCurriculum));
const SchoolGrades = lazyPage(() => import('@/pages/school/SchoolGrades').then((m) => m.SchoolGrades));
const SchoolSchedule = lazyPage(() => import('@/pages/school/SchoolSchedule').then((m) => m.SchoolSchedule));
const TabelPrint = lazyPage(() => import('@/pages/school/TabelPrint').then((m) => m.TabelPrint));
const TeacherHome = lazyPage(() => import('@/pages/school/TeacherHome').then((m) => m.TeacherHome));
const LessonJournal = lazyPage(() => import('@/pages/school/LessonJournal').then((m) => m.LessonJournal));
const LessonSession = lazyPage(() => import('@/pages/school/LessonSession').then((m) => m.LessonSession));
const SchoolMonitoring = lazyPage(() => import('@/pages/school/SchoolMonitoring').then((m) => m.SchoolMonitoring));

function FullPageSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50">
      <Spinner />
    </div>
  );
}

/**
 * Off to sign in, remembering where the person was going, so a bookmark or a
 * shared link opens that page once they are in (`Login` reads `state.from`).
 */
function ToLogin() {
  const location = useLocation();
  return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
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
  if (!user) return <ToLogin />;
  return <Outlet />;
}

function RequirePlatformAdmin() {
  const { user, loading, isPlatformAdmin } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (!user) return <ToLogin />;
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
  if (!user) return <ToLogin />;
  if (user.organization?.type !== 'private_school') return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}

/** A course centre's own screens. A private school has its timetable and journal instead. */
function RequireCentre() {
  const { user, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (!user) return <ToLogin />;
  if (user.organization?.type === 'private_school') {
    return <Navigate to={firstAllowedPath(user.grants, { isSchool: true, isTeacherAccount: user.role === 'teacher' })} replace />;
  }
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

/** The app shell: sidebar plus whichever route is active. */
function CrmLayout() {
  const { user, isPlatformAdmin } = useAuth();
  if (isPlatformAdmin) return <Navigate to="/admin" replace />;
  if (user && !user.organizationId) {
    return <Navigate to="/no-organization" replace />;
  }
  return (
    <Layout>
      <Suspense fallback={<Spinner />}>
        <Outlet />
      </Suspense>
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
    // What shows while a screen's code is fetched for the first time. The
    // bridge is Telegram's Back button, in the Telegram Mini App only.
    element: (
      <>
        <TelegramBridge />
        <Suspense fallback={<FullPageSpinner />}>
          <Outlet />
        </Suspense>
      </>
    ),
    children: [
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
              {
                element: <RequireCentre />,
                children: [
                  { path: '/my-lessons', element: <RequirePermission any={['myLessons.view']}><MyLessons /></RequirePermission> },
                  // A school's director holds every permission and still has no salaries.
                  { path: '/finance/salaries', element: <RequirePermission any={['salaries.view']}><Salaries /></RequirePermission> },
                ],
              },
              { path: '/dashboard', element: <RequirePermission any={['dashboard.view']}><Dashboard /></RequirePermission> },
              { path: '/students', element: <RequirePermission any={['students.view']}><Students /></RequirePermission> },
              // Detail views are real routes, so a student can be linked to.
              { path: '/students/:id', element: <RequirePermission any={['students.view']}><Students /></RequirePermission> },
              { path: '/teachers', element: <RequirePermission any={['teachers.view']}><Teachers /></RequirePermission> },
              { path: '/teachers/:id', element: <RequirePermission any={['teachers.view']}><Teachers /></RequirePermission> },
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
      // The public pages, one address per language (`@/seo/site`). Outside every
      // guard, so a signed-in customer can still reach them; the header swaps
      // sign-in for a link into the app. Also prerendered to HTML at build time.
      ...MARKETING_ROUTES.map((route) => ({ path: route.path, element: <MarketingPage route={route} /> })),
      // Where adverts land. Outside every guard: whoever follows the link is a
      // stranger, and a signed-in customer opening it should still see the form.
      { path: '/apply', element: <LeadForm /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
