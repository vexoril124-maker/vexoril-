import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Hexagon, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { ErrorNote } from '@/components/Feedback';

interface FormValues {
  password: string;
  confirm: string;
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const [done, setDone] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<FormValues>();
  const navigate = useNavigate();

  const onSubmit = async (values: FormValues) => {
    const code = params.get('code') ?? new URLSearchParams(window.location.hash.slice(1)).get('code');
    if (code) {
      const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
      if (exchangeError) {
        setError('root', { message: 'This reset link is invalid or has expired.' });
        return;
      }
    }
    const { error } = await supabase.auth.updateUser({ password: values.password });
    if (error) {
      setError('root', { message: error.message });
      return;
    }
    setDone(true);
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 aurora">
      <div className="glass w-full max-w-md rounded-3xl p-8 shadow-glow animate-fade-up">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-accent-600 to-primary-600 shadow-glow-accent">
            <Hexagon className="text-white" size={28} />
          </div>
          <p className="font-display text-2xl font-bold tracking-wide text-white">
            Set a new password
          </p>
        </div>

        {done ? (
          <div className="space-y-6 text-center">
            <p className="text-sm text-ink-200">Your password has been updated.</p>
            <button onClick={() => navigate('/auth')} className="btn-primary w-full">
              Go to sign in
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <div>
              <label htmlFor="new-password" className="mb-1.5 block text-sm font-medium text-ink-200">
                New password
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                className="input-dark"
                placeholder="••••••••"
                {...register('password', {
                  required: 'Password is required',
                  minLength: { value: 8, message: 'Use at least 8 characters' },
                })}
              />
              {errors.password && (
                <p className="mt-1 text-xs text-error-300">{errors.password.message}</p>
              )}
            </div>
            <div>
              <label htmlFor="confirm-password" className="mb-1.5 block text-sm font-medium text-ink-200">
                Confirm password
              </label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                className="input-dark"
                placeholder="••••••••"
                {...register('confirm', {
                  required: 'Please confirm your password',
                  validate: (v, form) => v === form.password || 'Passwords do not match',
                })}
              />
              {errors.confirm && (
                <p className="mt-1 text-xs text-error-300">{errors.confirm.message}</p>
              )}
            </div>
            {errors.root && <ErrorNote message={String(errors.root.message)} />}
            <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
              {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : null}
              Update password
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
