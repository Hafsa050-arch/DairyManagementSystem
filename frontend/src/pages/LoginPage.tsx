import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Milk, Loader2, Eye, EyeOff } from 'lucide-react';
import { useAuth, getHomePathForRole } from '@/lib/auth';
import { Button, Card, CardContent, Input, Label } from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!username.trim() || !password) {
      setErrorMsg('Please enter both username and password.');
      return;
    }
    setSubmitting(true);
    try {
      const user = await login(username.trim(), password);
      toast.success(`Welcome back, ${user.full_name}`);
      navigate(getHomePathForRole(user.role), { replace: true });
    } catch (err) {
      setErrorMsg((err as Error).message || 'Invalid credentials');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-50 via-background to-green-100/60 p-4 dark:from-emerald-950/30 dark:via-background dark:to-background">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg">
            <Milk className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Dairy Shop Management</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Sign in to manage milk, deliveries, sales & billing
          </p>
        </div>

        <Card className="shadow-xl">
          <CardContent className="pt-6">
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
                >
                  {errorMsg}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="username">Username</Label>
                <Input
                  id="username"
                  autoComplete="username"
                  placeholder="e.g. admin1"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoFocus
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button type="submit" className="w-full" size="lg" disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Sign In
              </Button>
            </form>

            <div className="mt-5 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
              <div className="mb-1 font-semibold text-foreground">Demo Accounts</div>
              <div className="grid grid-cols-2 gap-1">
                <span>Admin: <code>admin1</code></span>
                <span>Manager: <code>manager1</code></span>
                <span>Cashier: <code>cashier1</code></span>
                <span>Rider: <code>rider1</code> / <code>rider2</code></span>
              </div>
              <div className="mt-1">Check README for default password configuration.</div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
