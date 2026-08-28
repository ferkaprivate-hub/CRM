import { useState } from 'react';
import { GraduationCap, ShieldCheck, ArrowRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button, Input } from '@/components/ui';
import { phoneToEmail, normalizePhone } from '@/lib/phone';

export function Setup() {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const { data: existing } = await supabase.from('platform_admins').select('id').limit(1);
    if (existing && existing.length > 0) {
      setError('Admin already exists. This setup page is disabled.');
      setLoading(false);
      return;
    }

    const normalizedPhone = normalizePhone(phone);
    const email = phoneToEmail(normalizedPhone);

    const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({ email, password });
    if (signUpErr || !signUpData.user) {
      setError(signUpErr?.message ?? 'Failed to create account');
      setLoading(false);
      return;
    }

    const { error: adminErr } = await supabase.from('platform_admins').insert({
      id: signUpData.user.id,
      email,
      phone: normalizedPhone,
    });

    if (adminErr) {
      setError('Account created but failed to set admin role. Contact support.');
      setLoading(false);
      return;
    }

    const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password });
    if (signInErr) {
      setError('Admin account created. Please sign in on the login page.');
    }
    setLoading(false);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 px-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-500 text-white shadow-lg shadow-sky-500/20">
            <GraduationCap size={32} />
          </div>
          <h1 className="text-2xl font-bold text-white">Platform Setup</h1>
          <p className="mt-1 text-sm text-slate-400">Create the first admin account to get started</p>
        </div>

        <div className="rounded-2xl border border-slate-700 bg-slate-800/50 p-8 shadow-sm">
          <div className="mb-6 flex items-center gap-3 rounded-lg bg-sky-500/10 px-4 py-3">
            <ShieldCheck size={20} className="text-sky-400" />
            <p className="text-sm text-sky-200">This page is only available when no admin exists yet.</p>
          </div>

          <form onSubmit={handleSetup} className="space-y-5">
            <Input
              label="Admin phone number"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+998901234567"
              required
            />
            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
            />
            {error && (
              <div className="rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</div>
            )}
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? 'Setting up...' : 'Create Admin Account'}
              {!loading && <ArrowRight size={18} />}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
