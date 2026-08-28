import { useState } from 'react';
import { GraduationCap, ShieldCheck, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '@/api/auth';
import { ApiError } from '@/api/http';
import { Button, Input } from '@/components/ui';

export function Setup() {
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      // One call. The endpoint creates the first platform admin, signs them in
      // and then 404s forever after — there is no window where a second one
      // can be created.
      await authApi.setup({
        phone,
        fullName,
        password,
        setupToken: setupToken || undefined,
      });
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not complete setup.');
    } finally {
      setLoading(false);
    }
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
              label="Full name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Platform Owner"
              required
            />
            <Input
              label="Admin phone number"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+998 90 123 45 67"
              required
            />
            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 10 characters"
              required
            />
            {/* A second factor for the one endpoint that can mint an
                administrator. Set SETUP_TOKEN on the server to require it. */}
            <Input
              label="Setup token"
              type="password"
              value={setupToken}
              onChange={(e) => setSetupToken(e.target.value)}
              placeholder="From the server configuration"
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
