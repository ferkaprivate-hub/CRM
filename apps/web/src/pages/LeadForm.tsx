import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, CheckCircle2, GraduationCap, School } from 'lucide-react';
import { isUzPhone } from '@edu/core';
import type { OrgType } from '@edu/contracts';
import { publicApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { Button, Input, Textarea } from '@/components/ui';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useI18n } from '@/i18n';

/**
 * The page an advert points at.
 *
 * Public and deliberately plain: a person arriving from Instagram on a phone
 * wants five fields and a button. The advert's campaign code travels in the
 * address (`?c=…`) and is sent along untouched; the server decides whether it
 * means anything, so a mistyped one costs a label and never a lead.
 */
export function LeadForm() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const campaign = params.get('c') ?? undefined;

  const [orgType, setOrgType] = useState<OrgType | null>(null);
  const [name, setName] = useState('');
  const [position, setPosition] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  // A honeypot: people never see it, so only a script fills it in.
  const [website, setWebsite] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!orgType || !name.trim() || !position.trim() || !message.trim()) {
      setError(t.leadForm.fillAll);
      return;
    }
    if (!isUzPhone(phone)) {
      setError(t.leadForm.invalidPhone);
      return;
    }
    setSending(true);
    try {
      await publicApi.submitLead({ orgType, name, position, phone, message, campaign, website });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? t.leadForm.tooMany : t.leadForm.failed);
    } finally {
      setSending(false);
    }
  };

  const again = () => {
    setOrgType(null);
    setName('');
    setPosition('');
    setPhone('');
    setMessage('');
    setDone(false);
  };

  const options: { value: OrgType; label: string; icon: React.ReactNode }[] = [
    { value: 'private_school', label: t.leadForm.privateSchool, icon: <School size={22} /> },
    { value: 'course_center', label: t.leadForm.courseCenter, icon: <Building2 size={22} /> },
  ];

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-sky-50 to-slate-100 px-4 py-8">
      <div className="absolute right-4 top-4">
        <div className="flex items-center gap-1">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </div>

      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-600 text-white shadow-lg shadow-sky-600/20">
            <GraduationCap size={32} />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{t.leadForm.pageTitle}</h1>
          <p className="mt-1 text-sm text-slate-500">{t.leadForm.subtitle}</p>
        </div>

        {done ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <CheckCircle2 size={48} className="mx-auto mb-4 text-emerald-500" />
            <h2 className="text-xl font-semibold text-slate-900">{t.leadForm.thanksTitle}</h2>
            <p className="mt-2 text-sm text-slate-500">{t.leadForm.thanksBody}</p>
            <button onClick={again} className="mt-6 text-sm font-medium text-sky-600 hover:text-sky-700">
              {t.leadForm.sendAnother}
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <div>
              <p className="mb-1.5 text-sm font-medium text-slate-700">{t.leadForm.orgType}</p>
              <div className="grid grid-cols-2 gap-3">
                {options.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    onClick={() => setOrgType(o.value)}
                    aria-pressed={orgType === o.value}
                    className={`flex flex-col items-center gap-2 rounded-xl border-2 px-3 py-4 text-sm font-medium transition ${
                      orgType === o.value
                        ? 'border-sky-500 bg-sky-50 text-sky-700'
                        : 'border-slate-200 text-slate-600 hover:border-sky-300'
                    }`}
                  >
                    {o.icon}
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            <Input label={t.leadForm.name} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoComplete="name" />
            <Input label={t.leadForm.position} value={position} onChange={(e) => setPosition(e.target.value)} maxLength={200} autoComplete="organization-title" />
            <Input
              label={t.leadForm.phone}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="90 123 45 67"
              inputMode="tel"
              autoComplete="tel"
              maxLength={20}
            />
            <Textarea
              label={t.leadForm.message}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t.leadForm.messagePlaceholder}
              rows={4}
              maxLength={2000}
            />

            {/* Off-screen rather than display:none, which some bots skip. */}
            <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
              <label>
                Website
                <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </label>
            </div>

            {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

            <Button type="submit" disabled={sending} className="w-full">
              {sending ? t.leadForm.sending : t.leadForm.submit}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
