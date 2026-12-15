import { type ReactNode, useState, useRef, useEffect } from 'react';
import { Activity, AlertTriangle, BookMarked, BookOpen, CalendarCheck, CalendarDays, CheckSquare, ChevronDown, ClipboardList, GraduationCap, HandCoins, LayoutDashboard, LogOut, Menu, MessageCircle, PanelLeftClose, PanelLeftOpen, Receipt, ShieldCheck, FileSignature, Settings as SettingsIcon, UserCircle, UserCircle as StaffIcon, UserCog, Users, Video, Wallet, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/auth';
import { useCan } from '@/lib/permissions';
import type { OrgPermission } from '@edu/contracts';
import type { Me } from '@/api/auth';
import { ProfileEditor } from '@/components/ProfileEditor';
import { ChatWidget } from '@/components/ChatWidget';
import { GlobalSearch } from '@/components/GlobalSearch';
import { NotificationBell } from '@/components/NotificationBell';
import { useI18n } from '@/i18n';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { ThemeToggle } from '@/components/ThemeToggle';
import { OrgLogo } from '@/components/BrandLogo';
import { useCloseOnBack } from '@/lib/backStack';

/** Route paths, so the sidebar and the router cannot disagree. */
export type PageKey =
  | '/dashboard' | '/students' | '/teachers' | '/groups' | '/staff' | '/cameras' | '/tasks'
  | '/finance/payments' | '/finance/expenses' | '/finance/debtors' | '/finance/salaries' | '/settings'
  | '/school/home' | '/school/grades' | '/school/curriculum' | '/school/classes' | '/school/schedule'
  | '/school/journal' | '/school/monitoring' | '/permissions' | '/contracts' | '/my-lessons';

interface SidebarProps {
  children: ReactNode;
}

/** Which permission opens each finance page. */
const FINANCE_PERM = { payments: 'payments.view', debtors: 'debtors.view', expenses: 'expenses.view', salaries: 'salaries.view' } as const;

/** Salaries are a course centre's: a school's director holds every permission and still never sees them. */
const financeItems: { key: PageKey; label: 'payments' | 'debtors' | 'expenses' | 'salaries'; icon: ReactNode; centreOnly?: boolean }[] = [
  { key: '/finance/payments', label: 'payments', icon: <Wallet size={20} /> },
  { key: '/finance/debtors', label: 'debtors', icon: <AlertTriangle size={20} /> },
  { key: '/finance/expenses', label: 'expenses', icon: <Receipt size={20} /> },
  { key: '/finance/salaries', label: 'salaries', icon: <HandCoins size={20} />, centreOnly: true },
];

function ProfileMenu({ profile, onOpenProfile, onSignOut }: { profile: Me | null; onOpenProfile: () => void; onSignOut: () => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label={t.nav.accountMenu}
        aria-haspopup="menu"
        aria-expanded={open}
        title={profile?.fullName ?? t.nav.accountMenu}
        className="flex items-center gap-2 rounded-lg p-1 pr-2 transition hover:bg-slate-100"
      >
        {profile?.avatarUrl ? (
          <img src={profile.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
        ) : (
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-100 text-sm font-medium text-sky-700">
            {profile?.fullName?.charAt(0) ?? '?'}
          </div>
        )}
        <ChevronDown size={16} className="hidden text-slate-400 sm:block" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-56 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="truncate text-sm font-medium text-slate-900">{profile?.fullName ?? t.nav.user}</p>
          </div>
          <button
            onClick={() => { setOpen(false); onOpenProfile(); }}
            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-slate-700 transition hover:bg-slate-50"
          >
            <UserCircle size={18} className="text-slate-400" />
            {t.nav.profile}
          </button>
          <button
            onClick={() => { setOpen(false); onSignOut(); }}
            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-rose-600 transition hover:bg-rose-50"
          >
            <LogOut size={18} />
            {t.nav.signOut}
          </button>
        </div>
      )}
    </div>
  );
}

export function Layout({ children }: SidebarProps) {
  const { user, organization, signOut } = useAuth();
  const { t } = useI18n();
  // Private schools get the academic pages; a teacher gets only their own.
  const isSchool = organization?.type === 'private_school';
  const isTeacher = user?.role === 'teacher';
  const can = useCan();
  const visibleFinance = financeItems.filter((item) => can(FINANCE_PERM[item.label]) && !(item.centreOnly && isSchool));
  const schoolItems = [
    { path: '/school/curriculum', match: ['/school/curriculum'], perm: 'curriculum.view', icon: <BookMarked size={20} />, label: t.nav.curriculum },
    { path: '/school/classes', match: ['/school/classes'], perm: 'classes.view', icon: <GraduationCap size={20} />, label: t.nav.schoolClasses },
    { path: '/school/schedule', match: ['/school/schedule'], perm: 'schedule.view', icon: <CalendarDays size={20} />, label: t.nav.schedule },
    { path: '/school/journal', match: ['/school/journal', '/school/lesson'], perm: 'journal.view', icon: <CalendarCheck size={20} />, label: t.nav.lessonJournal },
    { path: '/school/grades', match: ['/school/grades'], perm: 'grades.view', icon: <ClipboardList size={20} />, label: t.nav.grades },
    { path: '/school/monitoring', match: ['/school/monitoring'], perm: 'monitoring.view', icon: <Activity size={20} />, label: t.nav.monitoring },
  ].filter((item) => can(item.perm as OrgPermission));
  const navigate = useNavigate();
  const location = useLocation();
  // A notification's link inside the panel (`/my-lessons` from an attendance reminder).
  const openLink = (link: string) => {
    // Tasks' notifications carry the page's name, not its address.
    if (link === 'tasks') navigate('/tasks');
    else if (link.startsWith('/')) navigate(link);
  };
  // The active item comes from the URL rather than a prop, so a deep link or a
  // back-button press highlights the right thing without anyone syncing state.
  const current = location.pathname as PageKey;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [financeOpen, setFinanceOpen] = useState(location.pathname.startsWith('/finance'));
  const [profileOpen, setProfileOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatUnread, setChatUnread] = useState(0);
  // The phone menu closes on "back" in the Telegram Mini App, before the page changes.
  useCloseOnBack(mobileOpen, () => setMobileOpen(false));

  const handleNav = (page: PageKey) => {
    navigate(page);
    setMobileOpen(false);
  };

  const sidebarWidth = desktopCollapsed ? 'lg:w-16' : 'lg:w-64';

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Mobile top bar */}
      {/* The name has two lines before it gives way, and on a phone the
          language and theme move into the menu to leave it room; the menu
          button must never be pushed off the edge, since it is the only way
          to navigate. */}
      <div className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 pb-3 pt-[calc(0.75rem_+_var(--safe-top))] lg:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <OrgLogo organization={organization} className="h-9 w-9 shrink-0" />
          <span className="line-clamp-2 break-words text-base font-bold leading-tight text-slate-900 sm:text-lg">{organization?.name ?? 'EduWay'}</span>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-2">
          <div className="hidden items-center gap-2 sm:flex">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
          <NotificationBell onOpenChat={() => setChatOpen(true)} onNavigate={openLink} />
          <ProfileMenu profile={user} onOpenProfile={() => setProfileOpen(true)} onSignOut={signOut} />
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label={mobileOpen ? t.nav.closeMenu : t.nav.openMenu}
            aria-expanded={mobileOpen}
            className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"
          >
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
            {/* Support has answered: the chat is in the menu now. */}
            {!mobileOpen && chatUnread > 0 && (
              <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white">
                <span className="sr-only">{t.nav.unreadChat(chatUnread)}</span>
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Desktop top bar */}
      <div className={`sticky top-0 z-30 hidden items-center border-b border-slate-200 bg-white py-3 transition-all duration-200 lg:flex ${desktopCollapsed ? 'lg:ml-16' : 'lg:ml-64'}`} style={{ paddingLeft: 24, paddingRight: 24 }}>
        <div className="min-w-0 flex-1">{can('students.view', 'teachers.view', 'groups.view') && <GlobalSearch />}</div>
        <div className="flex shrink-0 items-center gap-2 pl-4">
          <LanguageSwitcher />
          <ThemeToggle />
          <NotificationBell onOpenChat={() => setChatOpen(true)} onNavigate={openLink} />
          <ProfileMenu profile={user} onOpenProfile={() => setProfileOpen(true)} onSignOut={signOut} />
        </div>
      </div>

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 transform border-r border-slate-200 bg-white pb-[var(--safe-bottom)] pt-[var(--safe-top)] transition-all duration-200 lg:translate-x-0 ${sidebarWidth} ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-full flex-col">
          {/* Logo */}
          <div className={`flex items-center border-b border-slate-100 ${desktopCollapsed ? 'justify-center px-2' : 'gap-3 px-6'} py-5`}>
            <OrgLogo organization={organization} className="h-10 w-10" />
            {!desktopCollapsed && (
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-lg font-bold text-slate-900">{organization?.name ?? 'EduWay'}</h1>
                <p className="text-xs text-slate-400">{t.nav.tagline}</p>
              </div>
            )}
          </div>
          {/* Search, which a phone has nowhere else: the desktop top bar holds it. */}
          {mobileOpen && can('students.view', 'teachers.view', 'groups.view') && (
            <div className="px-3 pt-3 lg:hidden">
              <GlobalSearch onPick={() => setMobileOpen(false)} />
            </div>
          )}
          {/* Nav */}
          <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
            {/* Every item is the role's to open. The director holds all of them. */}
            {isTeacher && isSchool && can('myLessons.view') && (
              <NavButton active={current.startsWith('/school/home')} onClick={() => handleNav('/school/home')} icon={<LayoutDashboard size={20} />} label={t.school.nav.home} collapsed={desktopCollapsed} />
            )}

            {isTeacher && !isSchool && can('myLessons.view') && (
              <NavButton active={current.startsWith('/my-lessons')} onClick={() => handleNav('/my-lessons')} icon={<CalendarCheck size={20} />} label={t.schedules.my.title} collapsed={desktopCollapsed} />
            )}

            {/* Tasks first, because it is the answer to "what should I be doing". */}
            {can('tasks.view') && <NavButton active={current.startsWith('/tasks')} onClick={() => handleNav('/tasks')} icon={<CheckSquare size={20} />} label={t.nav.tasks} collapsed={desktopCollapsed} />}
            {can('dashboard.view') && <NavButton active={current.startsWith('/dashboard')} onClick={() => handleNav('/dashboard')} icon={<LayoutDashboard size={20} />} label={t.nav.dashboard} collapsed={desktopCollapsed} />}
            {can('students.view') && <NavButton active={current.startsWith('/students')} onClick={() => handleNav('/students')} icon={<Users size={20} />} label={t.nav.students} collapsed={desktopCollapsed} />}
            {can('teachers.view') && <NavButton active={current.startsWith('/teachers')} onClick={() => handleNav('/teachers')} icon={<UserCog size={20} />} label={t.nav.teachers} collapsed={desktopCollapsed} />}
            {can('staff.view') && <NavButton active={current.startsWith('/staff')} onClick={() => handleNav('/staff')} icon={<StaffIcon size={20} />} label={t.nav.staff} collapsed={desktopCollapsed} />}
            {can('groups.view') && <NavButton active={current.startsWith('/groups')} onClick={() => handleNav('/groups')} icon={<BookOpen size={20} />} label={t.nav.groups} collapsed={desktopCollapsed} />}
            {can('contracts.view') && <NavButton active={current.startsWith('/contracts')} onClick={() => handleNav('/contracts')} icon={<FileSignature size={20} />} label={t.nav.contracts} collapsed={desktopCollapsed} />}
            {can('cameras.view') && <NavButton active={current.startsWith('/cameras')} onClick={() => handleNav('/cameras')} icon={<Video size={20} />} label={t.nav.cameras} collapsed={desktopCollapsed} />}

            {visibleFinance.length > 0 && (
              <>
            {/* Finance submenu */}
                {desktopCollapsed ? (
                  <div className="space-y-1">
                    {visibleFinance.map((item) => {
                      const isActive = current === item.key;
                      return (
                        <button
                          key={item.key}
                          onClick={() => handleNav(item.key)}
                          title={t.nav[item.label]}
                          className={`flex w-full items-center justify-center rounded-lg px-0 py-2.5 text-sm font-medium transition ${
                            isActive ? 'bg-sky-50 text-sky-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'
                          }`}
                        >
                          <span className={isActive ? 'text-sky-600' : 'text-slate-400'}>{item.icon}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div>
                    <button
                      onClick={() => setFinanceOpen(!financeOpen)}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                        financeOpen ? 'bg-sky-50 text-sky-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <span className={financeOpen ? 'text-sky-600' : 'text-slate-400'}><Wallet size={20} /></span>
                      {t.nav.finance}
                      <ChevronDown size={16} className={`ml-auto transition-transform ${financeOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {financeOpen && (
                      <div className="mt-1 space-y-1 pl-4">
                        {visibleFinance.map((item) => {
                          const isActive = current === item.key;
                          return (
                            <button
                              key={item.key}
                              onClick={() => handleNav(item.key)}
                              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                                isActive ? 'bg-sky-50 text-sky-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'
                              }`}
                            >
                              <span className={isActive ? 'text-sky-600' : 'text-slate-400'}>{item.icon}</span>
                              {t.nav[item.label]}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {isSchool && schoolItems.length > 0 && (
              <>
                {!desktopCollapsed && (
                  <p className="px-3 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-slate-400">{t.nav.school}</p>
                )}
                {schoolItems.map((item) => (
                  <NavButton key={item.path} active={item.match.some((m) => current.startsWith(m))} onClick={() => handleNav(item.path as PageKey)} icon={item.icon} label={item.label} collapsed={desktopCollapsed} />
                ))}
              </>
            )}

            {can('settings.view') && <NavButton active={current.startsWith('/settings')} onClick={() => handleNav('/settings')} icon={<SettingsIcon size={20} />} label={t.nav.settings} collapsed={desktopCollapsed} />}
            {user?.isDirector && <NavButton active={current.startsWith('/permissions')} onClick={() => handleNav('/permissions')} icon={<ShieldCheck size={20} />} label={t.nav.permissions} collapsed={desktopCollapsed} />}

            {/* Below lg the chat has no corner button (it covered the pages), so it is here. */}
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setChatOpen(true);
              }}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 lg:hidden"
            >
              <span className="text-slate-400"><MessageCircle size={20} /></span>
              {t.chat.title}
              {chatUnread > 0 && (
                <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white" aria-label={t.nav.unreadChat(chatUnread)}>
                  {chatUnread > 9 ? '9+' : chatUnread}
                </span>
              )}
            </button>
          </nav>

          {/* A phone's language and theme: its top bar has no room for them. */}
          <div className="flex items-center gap-1 border-t border-slate-100 px-4 py-3 sm:hidden">
            <LanguageSwitcher placement="above" />
            <ThemeToggle />
          </div>

          {/* Collapse button at bottom: a desktop's, since below lg the menu is a drawer. */}
          <div className={`hidden border-t border-slate-100 lg:block ${desktopCollapsed ? 'px-2' : 'px-6'} py-3`}>
            <button
              onClick={() => setDesktopCollapsed(!desktopCollapsed)}
              className={`flex items-center rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 ${desktopCollapsed ? 'mx-auto' : 'w-full justify-start gap-2 text-xs font-medium'}`}
              aria-label={desktopCollapsed ? t.nav.expandSidebar : t.nav.collapseSidebar}
              title={desktopCollapsed ? t.nav.expand : t.nav.collapse}
            >
              {desktopCollapsed ? <PanelLeftOpen size={18} /> : <><PanelLeftClose size={18} /> {t.nav.collapse}</>}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setMobileOpen(false)} />}

      <ProfileEditor open={profileOpen} onClose={() => setProfileOpen(false)} />

      {/* Main content */}
      <div className={`transition-all duration-200 ${desktopCollapsed ? 'lg:ml-16' : 'lg:ml-64'}`}>
        <main className="min-h-screen px-4 pb-[calc(1.5rem_+_var(--safe-bottom))] pt-5 sm:px-6 sm:pt-6">
          {children}
        </main>
      </div>

      <ChatWidget open={chatOpen} onOpenChange={setChatOpen} buttonOnPhones={false} onUnreadChange={setChatUnread} />
    </div>
  );
}

function NavButton({ active, onClick, icon, label, collapsed }: { active: boolean; onClick: () => void; icon: ReactNode; label: string; collapsed?: boolean }) {
  if (collapsed) {
    return (
      <button
        onClick={onClick}
        title={label}
        className={`flex w-full items-center justify-center rounded-lg px-0 py-2.5 text-sm font-medium transition ${
          active ? 'bg-sky-50 text-sky-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
        }`}
      >
        <span className={active ? 'text-sky-600' : 'text-slate-400'}>{icon}</span>
      </button>
    );
  }
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
        active ? 'bg-sky-50 text-sky-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
      }`}
    >
      <span className={active ? 'text-sky-600' : 'text-slate-400'}>{icon}</span>
      {label}
    </button>
  );
}
