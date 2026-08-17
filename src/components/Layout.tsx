import { type ReactNode, useState, useCallback, useRef, useEffect } from 'react';
import { LayoutDashboard, Users, BookOpen, Wallet, Receipt, GraduationCap, Menu, X, ChevronDown, Settings as SettingsIcon, AlertTriangle, UserCog, LogOut, UserCircle, PanelLeftClose, PanelLeftOpen, ChevronUp, UserCircle as StaffIcon } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import type { Profile } from '@/types/database';
import { ProfileEditor } from '@/components/ProfileEditor';
import { ChatWidget } from '@/components/ChatWidget';
import { GlobalSearch } from '@/components/GlobalSearch';
import { NotificationBell } from '@/components/NotificationBell';

export type PageKey = 'dashboard' | 'students' | 'teachers' | 'courses' | 'payments' | 'expenses' | 'debtors' | 'staff' | 'settings';

export interface SearchNavigation {
  type: 'student' | 'teacher' | 'group' | 'staff';
  id: string;
}

interface SidebarProps {
  current: PageKey;
  onNavigate: (page: PageKey) => void;
  onSearchNavigate?: (nav: SearchNavigation) => void;
  children: ReactNode;
}

const financeItems: { key: PageKey; label: string; icon: ReactNode }[] = [
  { key: 'payments', label: 'Payments', icon: <Wallet size={20} /> },
  { key: 'debtors', label: 'Debtors', icon: <AlertTriangle size={20} /> },
  { key: 'expenses', label: 'Expenses', icon: <Receipt size={20} /> },
];

function ProfileMenu({ profile, onOpenProfile, onSignOut }: { profile: Profile | null; onOpenProfile: () => void; onSignOut: () => void }) {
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
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 rounded-lg p-1 pr-2 transition hover:bg-slate-100"
      >
        {profile?.avatar_url ? (
          <img src={profile.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover" />
        ) : (
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-100 text-sm font-medium text-sky-700">
            {profile?.full_name?.charAt(0) ?? '?'}
          </div>
        )}
        <ChevronDown size={16} className="text-slate-400" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-56 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="truncate text-sm font-medium text-slate-900">{profile?.full_name ?? 'User'}</p>
          </div>
          <button
            onClick={() => { setOpen(false); onOpenProfile(); }}
            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-slate-700 transition hover:bg-slate-50"
          >
            <UserCircle size={18} className="text-slate-400" />
            Profile
          </button>
          <button
            onClick={() => { setOpen(false); onSignOut(); }}
            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-rose-600 transition hover:bg-rose-50"
          >
            <LogOut size={18} />
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
}

export function Layout({ current, onNavigate, onSearchNavigate, children }: SidebarProps) {
  const { profile, organization, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [financeOpen, setFinanceOpen] = useState(
    current === 'payments' || current === 'expenses' || current === 'debtors'
  );
  const [profileOpen, setProfileOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  const handleSearchNavigate = useCallback((type: 'student' | 'teacher' | 'group' | 'staff', id: string) => {
    if (onSearchNavigate) {
      onSearchNavigate({ type, id });
    } else if (type === 'student') {
      onNavigate('students');
    } else if (type === 'teacher') {
      onNavigate('teachers');
    } else if (type === 'group') {
      onNavigate('courses');
    } else if (type === 'staff') {
      onNavigate('staff');
    }
  }, [onSearchNavigate, onNavigate]);

  const handleNav = (page: PageKey) => {
    onNavigate(page);
    setMobileOpen(false);
  };

  const sidebarWidth = desktopCollapsed ? 'lg:w-16' : 'lg:w-64';
  const contentPad = desktopCollapsed ? 'lg:pl-16' : 'lg:pl-64';

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-600 text-white">
            <GraduationCap size={20} />
          </div>
          <span className="text-lg font-bold text-slate-900">{organization?.name ?? 'EduCenter'}</span>
        </div>
        <div className="flex items-center gap-2">
          <NotificationBell onOpenChat={() => setChatOpen(true)} />
          <ProfileMenu profile={profile} onOpenProfile={() => setProfileOpen(true)} onSignOut={signOut} />
          <button onClick={() => setMobileOpen(!mobileOpen)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {/* Desktop top bar */}
      <div className={`sticky top-0 z-30 hidden items-center border-b border-slate-200 bg-white py-3 transition-all duration-200 lg:flex ${desktopCollapsed ? 'lg:ml-16' : 'lg:ml-64'}`} style={{ paddingLeft: 24, paddingRight: 24 }}>
        <div className="min-w-0 flex-1">
          <GlobalSearch onNavigate={handleSearchNavigate} />
        </div>
        <div className="flex shrink-0 items-center gap-2 pl-4">
          <NotificationBell onOpenChat={() => setChatOpen(true)} />
          <ProfileMenu profile={profile} onOpenProfile={() => setProfileOpen(true)} onSignOut={signOut} />
        </div>
      </div>

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 transform border-r border-slate-200 bg-white transition-all duration-200 lg:translate-x-0 ${sidebarWidth} ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-full flex-col">
          {/* Logo */}
          <div className={`flex items-center border-b border-slate-100 ${desktopCollapsed ? 'justify-center px-2' : 'gap-3 px-6'} py-5`}>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm">
              <GraduationCap size={22} />
            </div>
            {!desktopCollapsed && (
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-lg font-bold text-slate-900">{organization?.name ?? 'EduCenter'}</h1>
                <p className="text-xs text-slate-400">CRM & Finance</p>
              </div>
            )}
          </div>
          {/* Nav */}
          <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
            <NavButton active={current === 'dashboard'} onClick={() => handleNav('dashboard')} icon={<LayoutDashboard size={20} />} label="Dashboard" collapsed={desktopCollapsed} />

            <NavButton active={current === 'students'} onClick={() => handleNav('students')} icon={<Users size={20} />} label="Students" collapsed={desktopCollapsed} />

            <NavButton active={current === 'teachers'} onClick={() => handleNav('teachers')} icon={<UserCog size={20} />} label="Teachers" collapsed={desktopCollapsed} />

            <NavButton active={current === 'staff'} onClick={() => handleNav('staff')} icon={<StaffIcon size={20} />} label="Staff" collapsed={desktopCollapsed} />

            <NavButton active={current === 'courses'} onClick={() => handleNav('courses')} icon={<BookOpen size={20} />} label="Groups" collapsed={desktopCollapsed} />

            {/* Finance submenu */}
            {desktopCollapsed ? (
              <div className="space-y-1">
                {financeItems.map((item) => {
                  const isActive = current === item.key;
                  return (
                    <button
                      key={item.key}
                      onClick={() => handleNav(item.key)}
                      title={item.label}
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
                  Finance
                  <ChevronDown size={16} className={`ml-auto transition-transform ${financeOpen ? 'rotate-180' : ''}`} />
                </button>
                {financeOpen && (
                  <div className="mt-1 space-y-1 pl-4">
                    {financeItems.map((item) => {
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
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <NavButton active={current === 'settings'} onClick={() => handleNav('settings')} icon={<SettingsIcon size={20} />} label="Settings" collapsed={desktopCollapsed} />
          </nav>

          {/* Collapse button at bottom */}
          <div className={`border-t border-slate-100 ${desktopCollapsed ? 'px-2' : 'px-6'} py-3`}>
            <button
              onClick={() => setDesktopCollapsed(!desktopCollapsed)}
              className={`flex items-center rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 ${desktopCollapsed ? 'mx-auto' : 'w-full justify-start gap-2 text-xs font-medium'}`}
              aria-label={desktopCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={desktopCollapsed ? 'Expand' : 'Collapse'}
            >
              {desktopCollapsed ? <PanelLeftOpen size={18} /> : <><PanelLeftClose size={18} /> Collapse</>}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && <div className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden" onClick={() => setMobileOpen(false)} />}

      <ProfileEditor open={profileOpen} onClose={() => setProfileOpen(false)} />

      {/* Main content */}
      <div className={`transition-all duration-200 ${desktopCollapsed ? 'lg:ml-16' : 'lg:ml-64'}`}>
        <main className="min-h-screen px-6 py-6">
          {children}
        </main>
      </div>

      <ChatWidget open={chatOpen} onOpenChange={setChatOpen} />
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
