import { useState } from 'react';
import { School, LogOut, Bell, Search, UserCircle } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui';
import { ProfileEditor } from '@/components/ProfileEditor';
import { ChatWidget } from '@/components/ChatWidget';
import { useI18n } from '@/i18n';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { ThemeToggle } from '@/components/ThemeToggle';

export function PrivateSchool() {
  const { user: profile, organization, signOut } = useAuth();
  const { t } = useI18n();
  const [profileOpen, setProfileOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <School size={20} />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">{organization?.name ?? t.school.fallbackName}</h1>
              <p className="text-xs text-slate-400">{t.school.tagline}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <LanguageSwitcher />
            <ThemeToggle />
            <button className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><Search size={18} /></button>
            <button className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><Bell size={18} /></button>
            <div className="flex items-center gap-2">
              <button onClick={() => setProfileOpen(true)} className="flex items-center gap-2 rounded-lg p-1 transition hover:bg-slate-100">
                {profile?.avatarUrl ? (
                  <img src={profile.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
                ) : (
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 text-sm font-medium text-emerald-700">
                    {profile?.fullName?.charAt(0) ?? '?'}
                  </div>
                )}
                <span className="hidden text-sm font-medium text-slate-700 sm:block">{profile?.fullName ?? t.nav.user}</span>
                <UserCircle size={16} className="text-slate-300" />
              </button>
            </div>
            <Button variant="ghost" size="sm" onClick={signOut}>
              <LogOut size={16} />
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
          <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <School size={40} />
          </div>
          <h2 className="text-2xl font-bold text-slate-900">{t.school.welcome(organization?.name ?? t.school.yourSchool)}</h2>
          <p className="mx-auto mt-3 max-w-md text-sm text-slate-500">
            {t.school.comingSoon}
          </p>
          <div className="mx-auto mt-8 max-w-sm rounded-xl bg-slate-50 p-4">
            <p className="text-sm text-slate-500">
              {t.school.signedInAs} <span className="font-medium text-slate-700">{profile?.fullName}</span>
              {' '}({profile?.phone})
            </p>
          </div>
        </div>
      </div>

      <ProfileEditor open={profileOpen} onClose={() => setProfileOpen(false)} />

      <ChatWidget />
    </div>
  );
}
