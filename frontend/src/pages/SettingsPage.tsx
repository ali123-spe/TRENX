import React, { useEffect, useState } from 'react';
import { ShieldCheck, RefreshCw } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest } from '../lib/api';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorBanner,
  Input,
} from '../components/ui';

interface HealthStatus {
  status: string;
  integrations: {
    supabaseConfigured: boolean;
    aiProvider: string;
    aiConfigured: boolean;
    trendsService: { status: string; provider?: string };
  };
}

export const SettingsPage: React.FC = () => {
  const { user, signIn, signUp, signOut, isConfigured } = useAuth();
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [health, setHealth] = useState<HealthStatus | null>(null);

  const checkHealth = () => {
    apiRequest<HealthStatus>('/health')
      .then(setHealth)
      .catch(() => setHealth(null));
  };

  useEffect(() => {
    checkHealth();
  }, []);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setAuthError(null);
    setAuthSuccess(null);
    const res =
      authMode === 'signin'
        ? await signIn(email, password)
        : await signUp(email, password, fullName);
    if (res.error) {
      setAuthError(res.error);
    } else if (authMode === 'signup') {
      setAuthSuccess('Account created. Check your email if confirmation is enabled.');
    }
    setSubmitting(false);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-white">Settings &amp; Auth</h1>
        <p className="text-xs text-gray-400">
          Supabase authentication and live backend integration diagnostics.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Authentication</CardTitle>
              <CardDescription>
                {isConfigured
                  ? 'Authenticated sessions unlock persistent projects, collections, and RLS-protected storage.'
                  : 'Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env to enable sign-in.'}
              </CardDescription>
            </div>
            <ShieldCheck className="h-4 w-4 text-indigo-400" />
          </CardHeader>

          {user ? (
            <div className="space-y-4">
              <div className="rounded-md border border-[#1F2430] bg-[#0B0D13] p-3 text-xs">
                <p className="text-gray-400">Signed in as</p>
                <p className="mt-0.5 font-medium text-white">{user.email}</p>
                <p className="mt-1 font-mono text-[11px] text-gray-500">UID: {user.id}</p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => signOut()}>
                Sign Out
              </Button>
            </div>
          ) : (
            <form onSubmit={handleAuth} className="space-y-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAuthMode('signin')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                    authMode === 'signin'
                      ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/40'
                      : 'text-gray-400 border border-[#252B3B]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('signup')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                    authMode === 'signup'
                      ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/40'
                      : 'text-gray-400 border border-[#252B3B]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {authMode === 'signup' && (
                <Input
                  label="Full Name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="INGSOL Team Member"
                />
              )}
              <Input
                label="Email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@ingsol.com"
              />
              <Input
                label="Password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />

              {authError && <ErrorBanner message={authError} />}
              {authSuccess && (
                <div className="rounded border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                  {authSuccess}
                </div>
              )}

              <Button type="submit" isLoading={submitting}>
                {authMode === 'signin' ? 'Sign In' : 'Sign Up'}
              </Button>
            </form>
          )}
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>System &amp; Service Health</CardTitle>
              <CardDescription>Live status of TRENX backend, AI, and Trends services</CardDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={checkHealth}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Refresh
            </Button>
          </CardHeader>

          {health ? (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between rounded border border-[#1F2430] bg-[#0B0D13] px-3 py-2.5">
                <span className="text-gray-300">Express API</span>
                <Badge variant="success">{health.status}</Badge>
              </div>
              <div className="flex items-center justify-between rounded border border-[#1F2430] bg-[#0B0D13] px-3 py-2.5">
                <span className="text-gray-300">Supabase Database &amp; Auth</span>
                <Badge variant={health.integrations.supabaseConfigured ? 'success' : 'warning'}>
                  {health.integrations.supabaseConfigured ? 'Configured' : 'Not Configured'}
                </Badge>
              </div>
              <div className="flex items-center justify-between rounded border border-[#1F2430] bg-[#0B0D13] px-3 py-2.5">
                <span className="text-gray-300">
                  AI Provider ({health.integrations.aiProvider})
                </span>
                <Badge variant={health.integrations.aiConfigured ? 'success' : 'warning'}>
                  {health.integrations.aiConfigured ? 'Configured' : 'API Key Missing'}
                </Badge>
              </div>
              <div className="flex items-center justify-between rounded border border-[#1F2430] bg-[#0B0D13] px-3 py-2.5">
                <span className="text-gray-300">
                  Python Trends Service ({health.integrations.trendsService.provider || 'offline'})
                </span>
                <Badge
                  variant={
                    health.integrations.trendsService.status === 'ok' ? 'success' : 'danger'
                  }
                >
                  {health.integrations.trendsService.status}
                </Badge>
              </div>
            </div>
          ) : (
            <ErrorBanner message="Express backend is unreachable on /api/health." />
          )}
        </Card>
      </div>
    </div>
  );
};
