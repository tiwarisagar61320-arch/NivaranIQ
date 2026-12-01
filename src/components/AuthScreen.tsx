import React, { useEffect, useState } from 'react';
import { Droplets, KeyRound, ShieldCheck, UserPlus } from 'lucide-react';
import { apiRequest, setApiToken } from '@/src/lib/api';
import type { UserProfile, Ward } from '@/src/types';
import { Button } from './ui/button';
import { Input, SelectNative } from './ui/inputs';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';

interface AuthScreenProps {
  onAuthenticated: (user: UserProfile) => void;
}

const DEMO_ACCOUNTS = [
  {
    role: 'Admin',
    email: 'admin@nivaraniq.demo',
    scope: 'Users, departments, wards, audit logs',
  },
  {
    role: 'Officer',
    email: 'officer@nivaraniq.demo',
    scope: 'AI root-cause review & action approval',
  },
  {
    role: 'Engineer',
    email: 'engineer@nivaraniq.demo',
    scope: 'Assigned field inspections & repair updates',
  },
  {
    role: 'Citizen',
    email: 'citizen@nivaraniq.demo',
    scope: 'Submit grievances & track personal status',
  },
];

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('officer@nivaraniq.demo');
  const [password, setPassword] = useState('Demo@NivaranIQ2026');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [wardId, setWardId] = useState<string>('');
  const [wards, setWards] = useState<Ward[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiRequest<{ wards: Ward[] }>('/meta/wards')
      .then((res) => {
        setWards(res.wards);
        if (res.wards.length > 0) setWardId(String(res.wards[0].id));
      })
      .catch(() => {});
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setApiToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email,
          full_name: fullName,
          password,
          ward_id: wardId ? Number(wardId) : undefined,
          phone: phone || undefined,
        }),
      });
      setApiToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  function applyDemoAccount(demoEmail: string) {
    setTab('login');
    setEmail(demoEmail);
    setPassword('Demo@NivaranIQ2026');
    setError(null);
  }

  return (
    <div className="min-h-screen bg-[#070D19] text-slate-100 grid lg:grid-cols-12">
      {/* Left civic context panel */}
      <div className="relative lg:col-span-7 flex flex-col justify-between overflow-hidden border-b lg:border-b-0 lg:border-r border-slate-800/80 min-h-[340px]">
        <img
          src="/src/assets/images/bhopal_water_hero_1796102409657.jpg"
          alt="Municipal water treatment facility at dusk"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070D19] via-[#070D19]/75 to-[#070D19]/50" />

        <div className="relative z-10 p-8 lg:p-12">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-cyan-500/15 border border-cyan-400/30 text-cyan-300">
              <Droplets className="h-5 w-5" />
            </div>
            <span className="text-xl font-bold tracking-tight font-display text-white">
              NivaranIQ
            </span>
          </div>
        </div>

        <div className="relative z-10 p-8 lg:p-12 max-w-2xl">
          <p className="text-xs font-medium text-cyan-300 mb-3">
            Bhopal Municipal Water Supply · Synthetic Demo Environment
          </p>
          <h1 className="text-3xl lg:text-4xl font-bold tracking-tight text-white font-display leading-tight text-balance">
            From recurring complaints to permanent solutions.
          </h1>
          <p className="mt-4 text-sm lg:text-base text-slate-300 leading-relaxed max-w-xl">
            NivaranIQ groups similar citizen water grievances with TF-IDF cosine clustering, surfaces probable infrastructure root causes with explicit alternatives, and measures whether field interventions reduce repeat failures.
          </p>

          <div className="mt-8 grid grid-cols-3 gap-6 pt-6 border-t border-slate-800/90">
            <div>
              <div className="text-xl font-semibold text-white font-mono tabular-nums">500</div>
              <div className="text-xs text-slate-400 mt-0.5">Synthetic demo complaints</div>
            </div>
            <div>
              <div className="text-xl font-semibold text-white font-mono tabular-nums">10 Wards</div>
              <div className="text-xs text-slate-400 mt-0.5">Bhopal service zones</div>
            </div>
            <div>
              <div className="text-xl font-semibold text-white font-mono tabular-nums">4 Roles</div>
              <div className="text-xs text-slate-400 mt-0.5">Server-enforced RBAC</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right auth form panel */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-14 bg-[#081020]">
        <div className="w-full max-w-md mx-auto">
          <div className="mb-6">
            <h2 className="text-2xl font-bold font-display text-white">Workspace Access</h2>
            <p className="text-sm text-slate-400 mt-1">
              Sign in with a role account or register as a citizen.
            </p>
          </div>

          <Tabs value={tab} onValueChange={(v) => { setTab(v as 'login' | 'register'); setError(null); }}>
            <TabsList className="w-full grid grid-cols-2">
              <TabsTrigger value="login">Sign In</TabsTrigger>
              <TabsTrigger value="register">Citizen Sign Up</TabsTrigger>
            </TabsList>

            <TabsContent value="login">
              <form onSubmit={handleLogin} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Email address
                  </label>
                  <Input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="officer@nivaraniq.demo"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Password
                  </label>
                  <Input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                  />
                </div>

                {error && (
                  <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                    {error}
                  </div>
                )}

                <Button type="submit" className="w-full" disabled={loading}>
                  <KeyRound className="h-4 w-4" />
                  {loading ? 'Verifying credentials...' : 'Sign In'}
                </Button>
              </form>

              <div className="mt-7 pt-6 border-t border-slate-800/90">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-medium text-slate-300">
                    Demo Role Accounts
                  </span>
                  <span className="text-xs font-mono text-slate-400">
                    Pass: Demo@NivaranIQ2026
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {DEMO_ACCOUNTS.map((acc) => {
                    const active = email === acc.email;
                    return (
                      <button
                        key={acc.email}
                        type="button"
                        onClick={() => applyDemoAccount(acc.email)}
                        className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                          active
                            ? 'border-cyan-500/60 bg-cyan-500/10'
                            : 'border-slate-800 bg-[#0D1628] hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-white">{acc.role}</span>
                          <ShieldCheck className={`h-3.5 w-3.5 ${active ? 'text-cyan-400' : 'text-slate-500'}`} />
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                          {acc.scope}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </TabsContent>

            <TabsContent value="register">
              <form onSubmit={handleRegister} className="space-y-4 mt-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Full Name
                  </label>
                  <Input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Rohan Shrivastava"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Email address
                  </label>
                  <Input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="citizen@example.com"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Bhopal Ward
                    </label>
                    <SelectNative value={wardId} onChange={(e) => setWardId(e.target.value)}>
                      {wards.map((w) => (
                        <option key={w.id} value={w.id}>
                          Ward {w.ward_number} · {w.name}
                        </option>
                      ))}
                    </SelectNative>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Phone (Optional)
                    </label>
                    <Input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91-98..."
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Password (min 8 chars)
                  </label>
                  <Input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Choose a strong password"
                  />
                </div>

                {error && (
                  <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                    {error}
                  </div>
                )}

                <Button type="submit" className="w-full" disabled={loading}>
                  <UserPlus className="h-4 w-4" />
                  {loading ? 'Creating Citizen Account...' : 'Register as Citizen'}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
