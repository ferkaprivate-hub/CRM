import { useState } from 'react';
import { GraduationCap, Building2, School, ArrowRight, ArrowLeft, CheckCircle2, Phone, User, Briefcase } from 'lucide-react';
import { Link } from 'react-router-dom';
import { publicApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { Button, Input } from '@/components/ui';
import type { OrgType } from '@/types/database';
import { useI18n } from '@/i18n';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Rich } from '@/i18n/Rich';

export function Register() {
  const { lang, t } = useI18n();
  const [step, setStep] = useState<'type' | 'form' | 'done'>('type');
  const [orgType, setOrgType] = useState<OrgType | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [position, setPosition] = useState('');
  const [orgName, setOrgName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!orgType) return;
    setLoading(true);

    try {
      await publicApi.register({
        orgType,
        fullName,
        phone,
        position: position || undefined,
        orgName,
        // The approval SMS goes out in the language this form was filled in.
        language: lang,
      });
      setStep('done');
    } catch (err) {
      // The server has a real message for a duplicate pending request and for
      // an invalid phone; showing it beats a generic apology.
      setError(
        err instanceof ApiError
          ? err.message
          : t.register.failed,
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-sky-50 to-slate-100 px-4 py-8">
      <div className="absolute right-4 top-4">
        <div className="flex items-center gap-1">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </div>
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-600 text-white shadow-lg shadow-sky-600/20">
            <GraduationCap size={32} />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{t.register.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{t.register.subtitle}</p>
        </div>

        {step === 'type' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
            <h2 className="mb-1 text-lg font-semibold text-slate-900">{t.register.typeTitle}</h2>
            <p className="mb-6 text-sm text-slate-500">{t.register.typeSubtitle}</p>
            <div className="space-y-3">
              <button
                onClick={() => { setOrgType('course_center'); setStep('form'); }}
                className="flex w-full items-start gap-4 rounded-xl border-2 border-slate-200 p-5 text-left transition hover:border-sky-300 hover:bg-sky-50"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-600">
                  <Building2 size={24} />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900">{t.orgTypes.course_center}</h3>
                  <p className="mt-0.5 text-sm text-slate-500">{t.register.courseCenterBody}</p>
                </div>
              </button>
              <button
                onClick={() => { setOrgType('private_school'); setStep('form'); }}
                className="flex w-full items-start gap-4 rounded-xl border-2 border-slate-200 p-5 text-left transition hover:border-sky-300 hover:bg-sky-50"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600">
                  <School size={24} />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900">{t.orgTypes.private_school}</h3>
                  <p className="mt-0.5 text-sm text-slate-500">{t.register.privateSchoolBody}</p>
                </div>
              </button>
            </div>
            <div className="mt-6 border-t border-slate-100 pt-6">
              <p className="text-center text-sm text-slate-500">
                {t.register.haveAccount}{' '}
                <Link to="/login" className="font-medium text-sky-600 hover:text-sky-700">
                  {t.register.signIn}
                </Link>
              </p>
            </div>
          </div>
        )}

        {step === 'form' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
            <div className="mb-6 flex items-center gap-3">
              <button onClick={() => setStep('type')} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                <ArrowLeft size={20} />
              </button>
              <div className="flex items-center gap-2">
                {orgType === 'course_center' ? <Building2 size={20} className="text-sky-600" /> : <School size={20} className="text-emerald-600" />}
                <span className="font-medium text-slate-700">
                  {t.orgTypes[orgType ?? 'course_center']}
                </span>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <Input
                label={t.register.orgName}
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder={orgType === 'course_center' ? t.register.orgNameCenterPlaceholder : t.register.orgNameSchoolPlaceholder}
                required
              />
              <Input
                label={t.register.fullName}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={t.register.fullNamePlaceholder}
                required
              />
              <Input
                label={t.register.phone}
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={t.register.phonePlaceholder}
                required
              />
              <Input
                label={t.register.position}
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder={t.register.positionPlaceholder}
                required
              />
              {error && (
                <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</div>
              )}
              <Button type="submit" disabled={loading} className="w-full">
                {loading ? t.register.submitting : t.register.submit}
                {!loading && <ArrowRight size={18} />}
              </Button>
            </form>
          </div>
        )}

        {step === 'done' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100">
              <CheckCircle2 size={36} className="text-emerald-600" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">{t.register.doneTitle}</h2>
            <p className="mt-2 text-sm text-slate-500">
              <Rich
                template={t.register.doneBody}
                values={{
                  name: fullName.split(' ')[0] || t.register.there,
                  org: <span className="font-medium text-slate-700">{orgName}</span>,
                  phone: <span className="font-medium text-slate-700">{phone}</span>,
                }}
              />
            </p>
            <div className="mt-6 space-y-2 text-left text-sm text-slate-500">
              <div className="flex items-center gap-2"><Phone size={14} className="text-slate-400" /> {t.register.contactAt(phone)}</div>
              <div className="flex items-center gap-2"><User size={14} className="text-slate-400" /> {t.register.registeredAs(fullName)}</div>
              <div className="flex items-center gap-2"><Briefcase size={14} className="text-slate-400" /> {t.register.positionLine(position)}</div>
            </div>
            <Button onClick={() => { window.location.href = '/login'; }} className="mt-6 w-full">
              {t.register.backToLogin}
              <ArrowRight size={18} />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
