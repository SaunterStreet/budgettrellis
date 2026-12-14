'use client';

import { useActionState } from 'react';
import { loginAction } from '@/app/actions/auth';

export function LoginForm() {
  const [state, action, pending] = useActionState(
    async (_prev: { error?: string } | undefined, formData: FormData) => loginAction(formData),
    undefined,
  );
  return (
    <form
      action={action}
      className="space-y-4 rounded-2xl border border-line-soft bg-surface p-6 shadow-soft"
    >
      <div>
        <label htmlFor="login-email" className="mb-1 block text-sm font-medium">
          Email
        </label>
        <input
          id="login-email"
          name="email"
          type="email"
          autoComplete="username"
          required
          className="w-full rounded-lg border border-line-soft px-3 py-2 focus:border-brand focus:outline-none"
        />
      </div>
      <div>
        <label htmlFor="login-password" className="mb-1 block text-sm font-medium">
          Password
        </label>
        <input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="w-full rounded-lg border border-line-soft px-3 py-2 focus:border-brand focus:outline-none"
        />
      </div>
      {state?.error ? (
        <p
          role="alert"
          className="rounded-lg bg-danger-warm/10 px-3 py-2 text-sm font-medium text-danger-warm"
        >
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="admin-btn-primary w-full">
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
