import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { Hexagon, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { ErrorNote } from '@/components/Feedback';

type Mode = 'signin' | 'signup' | 'forgot';

interface FormValues {
  fullName: string;
  email: string;
  password: string;
}

export function AuthPage() {
  const [mode, setMode] = useState<Mode>('signin');
  const [sent, setSent] = useState(false);
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<FormValues>();

  const navigate = useNavigate();

  const onSubmit = async (values: FormValues) => {
    const email = values.email.trim().toLowerCase();
    if (mode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({ email, password: values.password });
      if (error) {
        setError('root', { message: error.message });
        return;
      }
      navigate('/app', { replace: true });
      return;
    }
    if (mode === 'signup') {
      const { error } = await supabase.auth.signUp({
        email,
        password: values.password,
        options: { data: { full_name: values.fullName?.trim() ?? '' } },
      });
      if (error) {
        setError('root', { message: error.message });
        return;
      }
      navigate('/app', { replace: true });
      return;
    }
    // forgot password
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) {
      setError('root', { message: error.message });
      return;
    }
    setSent(true);
  };

  const titles: Record<Mode, { heading: string; sub: string; cta: string }> = {
    signin: {
      heading: 'Welcome back',
      sub: 'Sign in to continue your conversations.',
      cta: 'Sign in',
    },
    signup: {
      heading: 'Create your account',
      sub: 'Start building with VEXORIL AI in minutes.',
      cta: 'Create account',
    },
    forgot: {
      heading: 'Reset your password',
      sub: 'We will email you a secure reset link.',
      cta: 'Send reset link',
    },
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 aurora">
      <div className="pointer-events-none absolute -top-32 left-1/2 h-96 w-[40rem] -translate-x-1/2 rounded-full bg-accent-600/20 blur-[120px] animate-pulse-slow" />
      <div className="glass w-full max-w-md rounded-3xl p-8 shadow-glow animate-fade-up">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-accent-600 to-primary-600 shadow-glow-accent">
            <Hexagon className="text-white" size={28} />
          </div>
          <div>
            <p className="font-display text-2xl font-bold tracking-wide text-white">
              VEXORIL <span className="text-accent-300">AI</span>
            </p>
            <p className="mt-1 text-xs uppercase tracking-[0.25em] text-ink-400">
              Your Intelligence. Without Limits.
            </p>
          </div>
        </div>

        {mode === 'forgot' && sent ? (
          <div className="space-y-6 text-center">
            <p className="text-sm text-ink-200">
              If an account exists for <span className="font-semibold text-white">{getValues('email')}</span>,
              a password reset link is on its way. Check your inbox.
            </p>
            <button onClick={() => setMode('signin')} className="btn-primary w-full">
              Back to sign in
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <div>
              <h2 className="font-display text-xl font-semibold text-white">{titles[mode].heading}</h2>
              <p className="mt-1 text-sm text-ink-400">{titles[mode].sub}</p>
            </div>

            {mode === 'signup' && (
              <div>
                <label htmlFor="fullName" className="mb-1.5 block text-sm font-medium text-ink-200">
                  Full name
                </label>
                <input
                  id="fullName"
                  type="text"
                  className="input-dark"
                  placeholder="Ada Lovelace"
                  {...register('fullName', { maxLength: 80 })}
                />
              </div>
            )}

            <div>
              <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-ink-200">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                className="input-dark"
                placeholder="you@example.com"
                {...register('email', {
                  required: 'Email is required',
                  pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email' },
                })}
              />
              {errors.email && <p className="mt-1 text-xs text-error-300">{errors.email.message}</p>}
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="password" className="block text-sm font-medium text-ink-200">
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => setMode('forgot')}
                      className="text-xs text-primary-300 hover:text-primary-200"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  id="password"
                  type="password"
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  className="input-dark"
                  placeholder="••••••••"
                  {...register('password', {
                    required: 'Password is required',
                    ...(mode === 'signup'
                      ? { minLength: { value: 8, message: 'Use at least 8 characters' } }
                      : {}),
                  })}
                />
                {errors.password && (
                  <p className="mt-1 text-xs text-error-300">{errors.password.message}</p>
                )}
              </div>
            )}

            {errors.root && <ErrorNote message={String(errors.root.message)} />}

            <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
              {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : null}
              {titles[mode].cta}
            </button>

            <div className="flex items-center justify-center gap-1 text-sm text-ink-400">
              {mode === 'signin' ? (
                <>
                  New to VEXORIL?{' '}
                  <button type="button" onClick={() => setMode('signup')} className="font-medium text-accent-300 hover:text-accent-200">
                    Create an account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button type="button" onClick={() => setMode('signin')} className="font-medium text-accent-300 hover:text-accent-200">
                    Sign in
                  </button>
                </>
              )}
            </div>
          </form>
        )}

        <p className="mt-6 text-center text-xs text-ink-500">
          Protected by row-level security. <Link to="/" className="underline">Home</Link>
        </p>
      </div>
    </div>
  );
}
