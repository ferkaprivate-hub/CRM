import { useState } from 'react';
import { GraduationCap, Building2, School, ArrowRight, ArrowLeft, CheckCircle2, Phone, User, Briefcase } from 'lucide-react';
import { Link } from 'react-router-dom';
import { publicApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { Button, Input } from '@/components/ui';
import type { OrgType } from '@/types/database';

export function Register() {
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
      });
      setStep('done');
    } catch (err) {
      // The server has a real message for a duplicate pending request and for
      // an invalid phone; showing it beats a generic apology.
      setError(
        err instanceof ApiError
          ? err.message
          : 'Something went wrong submitting your request. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-sky-50 to-slate-100 px-4 py-8">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-600 text-white shadow-lg shadow-sky-600/20">
            <GraduationCap size={32} />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Register your organization</h1>
          <p className="mt-1 text-sm text-slate-500">Tell us about your organization and we'll set up your account</p>
        </div>

        {step === 'type' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
            <h2 className="mb-1 text-lg font-semibold text-slate-900">Choose your organization type</h2>
            <p className="mb-6 text-sm text-slate-500">This determines which features are available to you</p>
            <div className="space-y-3">
              <button
                onClick={() => { setOrgType('course_center'); setStep('form'); }}
                className="flex w-full items-start gap-4 rounded-xl border-2 border-slate-200 p-5 text-left transition hover:border-sky-300 hover:bg-sky-50"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-600">
                  <Building2 size={24} />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900">Course Center</h3>
                  <p className="mt-0.5 text-sm text-slate-500">Manage students, groups, teachers, payments, and expenses</p>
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
                  <h3 className="font-semibold text-slate-900">Private School</h3>
                  <p className="mt-0.5 text-sm text-slate-500">Full school management system (coming soon)</p>
                </div>
              </button>
            </div>
            <div className="mt-6 border-t border-slate-100 pt-6">
              <p className="text-center text-sm text-slate-500">
                Already have an account?{' '}
                <Link to="/login" className="font-medium text-sky-600 hover:text-sky-700">
                  Sign in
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
                  {orgType === 'course_center' ? 'Course Center' : 'Private School'}
                </span>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <Input
                label="Organization name"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder={orgType === 'course_center' ? 'e.g. Bright Future Academy' : 'e.g. St. Mary School'}
                required
              />
              <Input
                label="Your full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. John Smith"
                required
              />
              <Input
                label="Your phone number (this will be your login)"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. +998901234567"
                required
              />
              <Input
                label="Your position"
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder="e.g. Director, Principal, Teacher"
                required
              />
              {error && (
                <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</div>
              )}
              <Button type="submit" disabled={loading} className="w-full">
                {loading ? 'Submitting...' : 'Submit Registration Request'}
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
            <h2 className="text-xl font-bold text-slate-900">Request submitted!</h2>
            <p className="mt-2 text-sm text-slate-500">
              Thank you, {fullName.split(' ')[0] || 'there'}. We've received your registration request for <span className="font-medium text-slate-700">{orgName}</span>.
              Our team will review it and send your password to <span className="font-medium text-slate-700">{phone}</span> via SMS. You will log in using this phone number.
            </p>
            <div className="mt-6 space-y-2 text-left text-sm text-slate-500">
              <div className="flex items-center gap-2"><Phone size={14} className="text-slate-400" /> We'll contact you at {phone}</div>
              <div className="flex items-center gap-2"><User size={14} className="text-slate-400" /> Registered as {fullName}</div>
              <div className="flex items-center gap-2"><Briefcase size={14} className="text-slate-400" /> Position: {position}</div>
            </div>
            <Button onClick={() => { window.location.href = '/login'; }} className="mt-6 w-full">
              Back to Login
              <ArrowRight size={18} />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
